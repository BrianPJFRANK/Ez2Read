import { buildBlocks } from "./blocks";
import type { Block } from "@/lib/types";

export function ingestMarkdown(text: string, fileName: string): { title: string; blocks: Block[] } {
  const lines = text.split(/\r?\n/);
  const segments: { type: "heading" | "paragraph"; text: string }[] = [];
  let currentPara: string[] = [];

  function flush() {
    if (currentPara.length > 0) {
      segments.push({ type: "paragraph", text: currentPara.join("\n") });
      currentPara = [];
    }
  }

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flush();
      segments.push({ type: "heading", text: headingMatch[2].trim() });
      continue;
    }
    if (line.trim() === "") {
      flush();
      continue;
    }
    currentPara.push(line.trim());
  }
  flush();

  const title = fileName.replace(/\.(md|markdown)$/i, "");
  return { title, blocks: buildBlocks(segments) };
}
