import type { Coverage, GlossaryItem, KeyPoint, OutlineItem } from "@/lib/types";

export interface MergeInput {
  summary: string;
  keyPoints: { text: string; blockId: string }[];
  selectedHighlights: string[];
  outline: { title: string; blockId: string }[];
  glossary: { term: string; definition: string; blockId: string }[];
  questions: string[];
}

export function validateMerge(
  data: unknown,
  candidateIds: Set<string>,
  blockIds: Set<string>
): MergeInput {
  const obj = data as Record<string, unknown>;
  const summary = typeof obj.summary === "string" ? obj.summary : "";
  const keyPoints = Array.isArray(obj.keyPoints)
    ? (obj.keyPoints as unknown[]).filter(
        (kp): kp is { text: string; blockId: string } =>
          typeof kp === "object" && kp !== null &&
          typeof (kp as Record<string, unknown>).text === "string" &&
          typeof (kp as Record<string, unknown>).blockId === "string" &&
          blockIds.has((kp as Record<string, string>).blockId)
      )
    : [];
  const selectedHighlights = Array.isArray(obj.selectedHighlights)
    ? (obj.selectedHighlights as unknown[]).filter(
        (id): id is string => typeof id === "string" && candidateIds.has(id)
      )
    : [];
  const outline = Array.isArray(obj.outline)
    ? (obj.outline as unknown[]).filter(
        (o): o is { title: string; blockId: string } =>
          typeof o === "object" && o !== null &&
          typeof (o as Record<string, unknown>).title === "string" &&
          typeof (o as Record<string, unknown>).blockId === "string" &&
          blockIds.has((o as Record<string, string>).blockId)
      )
    : [];
  const glossary = Array.isArray(obj.glossary)
    ? (obj.glossary as unknown[]).filter(
        (g): g is { term: string; definition: string; blockId: string } =>
          typeof g === "object" && g !== null &&
          typeof (g as Record<string, unknown>).term === "string" &&
          typeof (g as Record<string, unknown>).definition === "string" &&
          typeof (g as Record<string, unknown>).blockId === "string" &&
          blockIds.has((g as Record<string, string>).blockId)
      )
    : [];
  const questions = Array.isArray(obj.questions)
    ? (obj.questions as unknown[]).filter((q): q is string => typeof q === "string")
    : [];

  return { summary, keyPoints, selectedHighlights, outline, glossary, questions };
}

export function mergeKeyPoints(all: { text: string; blockId: string }[], blockIds: Set<string>): KeyPoint[] {
  return all.filter((k) => blockIds.has(k.blockId));
}

export function mergeOutline(all: { title: string; blockId: string }[], blockIds: Set<string>): OutlineItem[] {
  return all.filter((o) => blockIds.has(o.blockId));
}

export function mergeGlossary(all: { term: string; definition: string; blockId: string }[], blockIds: Set<string>): GlossaryItem[] {
  return all.filter((g) => blockIds.has(g.blockId));
}

export function mergeQuestions(all: string[]): string[] {
  return all;
}
