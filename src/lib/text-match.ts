import type { Block } from "@/lib/types";

export function locateQuote(blocks: Block[], page: number, raw: string) {
  const trimmed = raw.replace(/\s+/g, " ").trim();
  if (trimmed.length < 1) return null;
  const onPage = blocks.filter((block) => block.page === page);
  const list = onPage.length > 0 ? onPage : blocks.filter((block) => block.page == null);
  const pool = list.length > 0 ? list : blocks;
  for (const block of pool) {
    const exact = block.text.indexOf(trimmed);
    if (exact >= 0) return { blockId: block.id, start: exact, end: exact + trimmed.length, quote: block.text.slice(exact, exact + trimmed.length) };
    const loose = block.text.indexOf(raw.trim());
    if (loose >= 0) return { blockId: block.id, start: loose, end: loose + raw.trim().length, quote: block.text.slice(loose, loose + raw.trim().length) };
  }
  for (const block of pool) {
    const range = findCompactRange(block.text, raw);
    if (!range) continue;
    return { blockId: block.id, start: range.start, end: range.end, quote: block.text.slice(range.start, range.end) };
  }
  return null;
}

export function findCompactRange(haystack: string, needle: string): { start: number; end: number } | null {
  const hay = compact(haystack);
  const ned = compact(needle);
  if (!ned.compact) return null;
  const index = hay.compact.indexOf(ned.compact);
  if (index < 0) return null;
  return { start: hay.map[index], end: hay.map[index + ned.compact.length - 1] + 1 };
}

function compact(text: string) {
  const map: number[] = [];
  let compactText = "";
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) continue;
    compactText += text[i];
    map.push(i);
  }
  return { compact: compactText, map };
}
