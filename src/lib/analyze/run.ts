import { getDb } from "@/lib/db";
import { getBlocks, touchDocument } from "@/lib/db/documents";
import { getSettings, getApiKey } from "@/lib/db/settings";
import { randomUUID } from "node:crypto";
import { chunkBlocks } from "./chunk";
import { alignQuote, type RawCandidate } from "./align";
import { buildChunkPrompt, buildMergePrompt } from "./prompt";
import { chatCompletion, parseJson } from "./llm";
import { validateMerge } from "./merge";
import type { Coverage, Highlight } from "@/lib/types";
import { serverT } from "@/lib/i18n-server";

const RESPONSE_RESERVE = 4000;

export interface ProgressEvent {
  type: "progress" | "done" | "error";
  current?: number;
  total?: number;
  message?: string;
}

interface StoredCandidate {
  candidateId: string;
  blockId: string;
  start: number;
  end: number;
  quote: string;
  category: Highlight["category"];
  reason: string;
}

export async function runAnalysis(documentId: string, onEvent: (e: ProgressEvent) => void) {
  const settings = getSettings();
  const apiKey = getApiKey();
  if (!apiKey) throw new Error(serverT("noApiKey"));

  const db = getDb();
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(documentId) as { id: string; title: string } | undefined;
  if (!doc) throw new Error(serverT("documentMissing"));

  const blocks = getBlocks(documentId);
  if (blocks.length === 0) throw new Error(serverT("noBlocks"));

  const contentBudget = settings.contextTokens - RESPONSE_RESERVE;
  const chunks = chunkBlocks(blocks, contentBudget);
  const total = chunks.length;

  const storedCandidates: StoredCandidate[] = [];
  const chunkSummaries: string[] = [];
  const allOutlines: { title: string; blockId: string }[] = [];
  const allGlossaries: { term: string; definition: string; blockId: string }[] = [];
  const allQuestions: string[] = [];
  const failedRanges: { startBlock: number; endBlock: number }[] = [];
  let totalDropped = 0;

  const blockIds = new Set(blocks.map((b) => b.id));

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    onEvent({ type: "progress", current: i + 1, total });

    const allowed = new Set(chunk.blocks.map((b) => b.id));
    const truncated = total > 1;
    const messages = buildChunkPrompt(doc.title, settings.summaryLanguage, chunk.blocks, chunk.contextBlocks, truncated);

    let content: string;
    try {
      content = await chatCompletion(
        { baseUrl: settings.baseUrl, apiKey, model: settings.model },
        messages
      );
    } catch {
      failedRanges.push({
        startBlock: chunk.blocks[0].ordinal,
        endBlock: chunk.blocks[chunk.blocks.length - 1].ordinal,
      });
      continue;
    }

    let data: unknown;
    try {
      data = parseJson(content);
    } catch {
      try {
        content = await chatCompletion(
          { baseUrl: settings.baseUrl, apiKey, model: settings.model },
          messages
        );
        data = parseJson(content);
      } catch {
        failedRanges.push({
          startBlock: chunk.blocks[0].ordinal,
          endBlock: chunk.blocks[chunk.blocks.length - 1].ordinal,
        });
        continue;
      }
    }

    const obj = data as Record<string, unknown>;
    if (typeof obj.chunkSummary === "string") chunkSummaries.push(obj.chunkSummary);

    const rawCandidates: RawCandidate[] = Array.isArray(obj.candidates)
      ? (obj.candidates as unknown[]).filter(
          (c): c is RawCandidate =>
            typeof c === "object" && c !== null &&
            typeof (c as Record<string, unknown>).blockId === "string" &&
            typeof (c as Record<string, unknown>).quote === "string" &&
            typeof (c as Record<string, unknown>).category === "string" &&
            typeof (c as Record<string, unknown>).reason === "string"
        )
      : [];

    const { aligned, dropped } = alignQuote(rawCandidates, chunk.blocks, allowed);
    totalDropped += dropped;

    for (const h of aligned) {
      storedCandidates.push({
        candidateId: `c${storedCandidates.length + 1}`,
        blockId: h.blockId,
        start: h.start,
        end: h.end,
        quote: h.quote,
        category: h.category,
        reason: h.reason,
      });
    }

    if (Array.isArray(obj.outline)) {
      for (const o of obj.outline as unknown[]) {
        if (typeof o === "object" && o !== null && typeof (o as Record<string, unknown>).title === "string" && typeof (o as Record<string, unknown>).blockId === "string" && blockIds.has((o as Record<string, string>).blockId)) {
          allOutlines.push(o as { title: string; blockId: string });
        }
      }
    }
    if (Array.isArray(obj.glossary)) {
      for (const g of obj.glossary as unknown[]) {
        if (typeof g === "object" && g !== null && typeof (g as Record<string, unknown>).term === "string" && typeof (g as Record<string, unknown>).definition === "string" && typeof (g as Record<string, unknown>).blockId === "string" && blockIds.has((g as Record<string, string>).blockId)) {
          allGlossaries.push(g as { term: string; definition: string; blockId: string });
        }
      }
    }
    if (Array.isArray(obj.questions)) {
      for (const q of obj.questions as unknown[]) {
        if (typeof q === "string") allQuestions.push(q);
      }
    }
  }

  if (chunkSummaries.length === 0) throw new Error(serverT("allBatchesFailed"));

  const candidateIds = new Set(storedCandidates.map((c) => c.candidateId));

  let merged;
  try {
    const mergeMessages = buildMergePrompt(
      doc.title,
      settings.summaryLanguage,
      chunkSummaries,
      storedCandidates.map((c) => ({ id: c.candidateId, blockId: c.blockId, quote: c.quote, category: c.category, reason: c.reason })),
      allOutlines,
      allGlossaries,
      allQuestions
    );
    const mergeContent = await chatCompletion(
      { baseUrl: settings.baseUrl, apiKey, model: settings.model },
      mergeMessages
    );
    const mergeData = parseJson(mergeContent);
    merged = validateMerge(mergeData, candidateIds, blockIds);
  } catch {
    merged = {
      summary: chunkSummaries[0],
      keyPoints: [],
      selectedHighlights: storedCandidates.slice(0, 15).map((c) => c.candidateId),
      outline: allOutlines,
      glossary: allGlossaries,
      questions: allQuestions,
    };
  }

  const selectedSet = new Set(merged.selectedHighlights);
  const finalHighlights = storedCandidates.filter((c) => selectedSet.has(c.candidateId));

  const analyzedBlocks = chunks
    .filter((c) => !failedRanges.some((f) => f.startBlock === c.blocks[0].ordinal && f.endBlock === c.blocks[c.blocks.length - 1].ordinal))
    .reduce((sum, c) => sum + c.blocks.length, 0);

  const coverage: Coverage = {
    analyzedBlocks,
    totalBlocks: blocks.length,
    truncated: failedRanges.length > 0,
    failedRanges: failedRanges.length > 0 ? failedRanges : undefined,
  };

  const analysisId = randomUUID();
  const now = new Date().toISOString();

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM highlights WHERE analysis_id IN (SELECT id FROM analyses WHERE document_id = ?)").run(documentId);
    db.prepare("DELETE FROM analyses WHERE document_id = ?").run(documentId);

    db.prepare(
      "INSERT INTO analyses (id, document_id, summary, key_points, outline, glossary, questions, dropped, coverage, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      analysisId,
      documentId,
      merged.summary,
      JSON.stringify(merged.keyPoints),
      JSON.stringify(merged.outline),
      JSON.stringify(merged.glossary),
      JSON.stringify(merged.questions),
      totalDropped,
      JSON.stringify(coverage),
      settings.model,
      now
    );

    const insertH = db.prepare(
      "INSERT INTO highlights (id, analysis_id, block_id, start, end, quote, category, reason, ordinal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    finalHighlights.forEach((h, idx) => {
      insertH.run(randomUUID(), analysisId, h.blockId, h.start, h.end, h.quote, h.category, h.reason, idx);
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  touchDocument(documentId);
  onEvent({ type: "done" });
  return analysisId;
}
