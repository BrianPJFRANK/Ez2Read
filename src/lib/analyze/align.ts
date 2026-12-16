import type { Block, HighlightCategory } from "@/lib/types";

export interface RawCandidate {
  blockId: string;
  quote: string;
  category: HighlightCategory;
  reason: string;
}

export interface AlignedHighlight {
  blockId: string;
  start: number;
  end: number;
  quote: string;
  category: HighlightCategory;
  reason: string;
}

export function alignQuote(
  candidates: RawCandidate[],
  blocks: Block[],
  allowedBlockIds: Set<string>
): { aligned: AlignedHighlight[]; dropped: number } {
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const aligned: AlignedHighlight[] = [];
  let dropped = 0;

  for (const c of candidates) {
    if (!allowedBlockIds.has(c.blockId)) {
      dropped++;
      continue;
    }
    const block = blockMap.get(c.blockId);
    if (!block) {
      dropped++;
      continue;
    }

    let start = block.text.indexOf(c.quote);
    let quote = c.quote;

    if (start === -1) {
      const norm = (s: string) => s.replace(/\s+/g, " ");
      const normText = norm(block.text);
      const normQuote = norm(c.quote);
      const normIdx = normText.indexOf(normQuote);
      if (normIdx === -1) {
        dropped++;
        continue;
      }

      const mapping = buildNormMapping(block.text);
      const origStart = mapping[normIdx] ?? 0;
      const normEnd = normIdx + normQuote.length;
      const origEnd = mapping[normEnd - 1] !== undefined ? mapping[normEnd - 1] + 1 : block.text.length;

      start = origStart;
      quote = block.text.slice(origStart, origEnd);
      aligned.push({
        blockId: c.blockId,
        start,
        end: origEnd,
        quote,
        category: c.category,
        reason: c.reason,
      });
      continue;
    }

    aligned.push({
      blockId: c.blockId,
      start,
      end: start + c.quote.length,
      quote,
      category: c.category,
      reason: c.reason,
    });
  }

  const final: AlignedHighlight[] = [];
  for (const h of aligned) {
    const overlapping = final.filter(
      (f) => f.blockId === h.blockId && !(h.end <= f.start || h.start >= f.end)
    );
    if (overlapping.length > 0) {
      const maxLen = Math.max(...overlapping.map((o) => o.end - o.start));
      const hLen = h.end - h.start;
      if (hLen > maxLen) {
        for (const o of overlapping) {
          final.splice(final.indexOf(o), 1);
        }
        final.push(h);
      } else {
        dropped++;
      }
      continue;
    }
    final.push(h);
  }

  return { aligned: final, dropped };
}

function buildNormMapping(text: string): number[] {
  const mapping: number[] = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      let j = i;
      while (j < text.length && /\s/.test(text[j])) j++;
      mapping.push(i);
      i = j;
    } else {
      mapping.push(i);
      i++;
    }
  }
  return mapping;
}
