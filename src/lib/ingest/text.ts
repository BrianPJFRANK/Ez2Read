import { buildBlocks } from "./blocks";
import type { Block } from "@/lib/types";

export function ingestText(text: string, fileName: string): { title: string; blocks: Block[] } {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 0);
  const segments = paras.map((p) => ({ type: "paragraph" as const, text: p }));
  const title = fileName.replace(/\.txt$/i, "");
  return { title, blocks: buildBlocks(segments) };
}
