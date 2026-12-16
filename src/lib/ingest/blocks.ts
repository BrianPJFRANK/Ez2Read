import type { Block } from "@/lib/types";

export function buildBlocks(
  segments: { type: "heading" | "paragraph"; text: string; page?: number | null }[]
): Block[] {
  return segments
    .filter((s) => s.text.trim().length > 0)
    .map((s, i) => ({
      id: `b${i + 1}`,
      ordinal: i + 1,
      type: s.type,
      text: s.text.trim(),
      page: s.page ?? null,
    }));
}
