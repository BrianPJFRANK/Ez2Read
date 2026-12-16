import { getDb } from "./index";
import type { Analysis, Coverage, GlossaryItem, Highlight, KeyPoint, OutlineItem } from "@/lib/types";

interface AnalysisRowRaw {
  id: string;
  document_id: string;
  summary: string;
  key_points: string;
  outline: string;
  glossary: string;
  questions: string;
  dropped: number;
  coverage: string;
  model: string;
  created_at: string;
}

interface HighlightRowRaw {
  id: string;
  analysis_id: string;
  block_id: string;
  start: number;
  end: number;
  quote: string;
  category: string;
  reason: string;
  ordinal: number;
}

export function getAnalysis(documentId: string): { analysis: Analysis; highlights: Highlight[] } | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM analyses WHERE document_id = ?").get(documentId) as AnalysisRowRaw | undefined;
  if (!row) return null;

  const highlights = db.prepare("SELECT * FROM highlights WHERE analysis_id = ? ORDER BY ordinal").all(row.id) as unknown as HighlightRowRaw[];

  return {
    analysis: {
      id: row.id,
      documentId: row.document_id,
      summary: row.summary,
      keyPoints: JSON.parse(row.key_points) as KeyPoint[],
      outline: JSON.parse(row.outline) as OutlineItem[],
      glossary: JSON.parse(row.glossary) as GlossaryItem[],
      questions: JSON.parse(row.questions) as string[],
      dropped: row.dropped,
      coverage: JSON.parse(row.coverage) as Coverage,
      model: row.model,
      createdAt: row.created_at,
    },
    highlights: highlights.map((h) => ({
      id: h.id,
      blockId: h.block_id,
      start: h.start,
      end: h.end,
      quote: h.quote,
      category: h.category as Highlight["category"],
      reason: h.reason,
      ordinal: h.ordinal,
    })),
  };
}
