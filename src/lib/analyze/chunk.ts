import type { Block } from "@/lib/types";

const CJK_RE = /[一-鿿㐀-䶿豈-﫿]/;

export function estimateTokens(text: string): number {
  let count = 0;
  for (const ch of text) {
    count += CJK_RE.test(ch) ? 1 : 0.25;
  }
  return Math.max(1, Math.ceil(count));
}

export interface Chunk {
  blocks: Block[];
  contextBlocks: Block[];
  tokenEstimate: number;
}

export function chunkBlocks(blocks: Block[], contentBudget: number): Chunk[] {
  const chunks: Chunk[] = [];
  let i = 0;

  while (i < blocks.length) {
    const current: Block[] = [];
    let tokens = 0;

    while (i < blocks.length) {
      const b = blocks[i];
      const t = estimateTokens(b.text);

      if (current.length === 0) {
        if (t > contentBudget) {
          current.push(b);
          tokens += t;
          i++;
        } else {
          current.push(b);
          tokens += t;
          i++;
        }
        continue;
      }

      if (b.type === "heading") {
        const next = blocks[i + 1];
        const nextT = next ? estimateTokens(next.text) : 0;
        if (tokens + t + nextT > contentBudget) {
          break;
        }
      }

      if (tokens + t > contentBudget) {
        break;
      }

      current.push(b);
      tokens += t;
      i++;
    }

    let contextBlocks: Block[] = [];
    if (current.length > 0 && current[0].type === "paragraph") {
      const firstIdx = blocks.indexOf(current[0]);
      for (let j = firstIdx - 1; j >= 0; j--) {
        if (blocks[j].type === "heading") {
          contextBlocks = [blocks[j]];
          break;
        }
      }
    }

    chunks.push({ blocks: current, contextBlocks, tokenEstimate: tokens });
  }

  return chunks;
}
