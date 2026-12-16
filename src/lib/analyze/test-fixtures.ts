import { chunkBlocks, estimateTokens } from "./chunk";
import { alignQuote } from "./align";
import type { Block } from "@/lib/types";

const blocks: Block[] = [
  { id: "b1", ordinal: 1, type: "heading", text: "方法", page: null },
  { id: "b2", ordinal: 2, type: "paragraph", text: "先看每段的主旨，再決定要不要細讀。", page: null },
  { id: "b3", ordinal: 3, type: "paragraph", text: "一項觀察發現，這樣做的回憶正確率更高。", page: null },
  { id: "b4", ordinal: 4, type: "heading", text: "限制", page: null },
  { id: "b5", ordinal: 5, type: "paragraph", text: "掃描檔沒有文字層時無法分析。", page: null },
];

console.log("=== 切批測試 ===");
const chunks = chunkBlocks(blocks, 24);
console.log("批數:", chunks.length);
chunks.forEach((c, i) => {
  console.log(`批 ${i + 1}:`, c.blocks.map((b) => b.id).join(","), "tokens:", c.tokenEstimate, "context:", c.contextBlocks.map((b) => b.id).join(","));
});

console.log("\n=== 引文對齊測試 ===");

const testBlock = { id: "b2", ordinal: 2, type: "paragraph" as const, text: "人讀不下去，常常不是因為文章難，而是因為不知道哪幾句才是作者真正要你記住的。", page: null };
const r1 = alignQuote([{ blockId: "b2", quote: "常常不是因為文章難", category: "claim", reason: "" }], [testBlock], new Set(["b2"]));
console.log("對得上:", r1.aligned[0]?.start, r1.aligned[0]?.end, r1.dropped);

const wsBlock = { id: "b2", ordinal: 2, type: "paragraph" as const, text: "資料  顯示回憶正確率更高。", page: null };
const r2 = alignQuote([{ blockId: "b2", quote: "資料 顯示回憶正確率更高。", category: "evidence", reason: "" }], [wsBlock], new Set(["b2"]));
console.log("空白不同:", r2.aligned[0]?.start, r2.aligned[0]?.end, r2.aligned[0]?.quote, r2.dropped);

const overlapBlock = { id: "b2", ordinal: 2, type: "paragraph" as const, text: "作者認為先看主旨再讀細節，回憶會更準。", page: null };
const r3 = alignQuote([
  { blockId: "b2", quote: "先看主旨再讀細節", category: "claim", reason: "" },
  { blockId: "b2", quote: "再讀細節，回憶會更準", category: "claim", reason: "" },
], [overlapBlock], new Set(["b2"]));
console.log("重疊:", r3.aligned.map((h) => `${h.start}-${h.end}`), "dropped:", r3.dropped);

const r4 = alignQuote([{ blockId: "b99", quote: "不存在的段落", category: "claim", reason: "" }], [testBlock], new Set(["b2"]));
console.log("段落不存在:", r4.aligned.length, "dropped:", r4.dropped);

const dupBlock = { id: "b2", ordinal: 2, type: "paragraph" as const, text: "重點在第一句。後面又說重點在第一句。", page: null };
const r5 = alignQuote([{ blockId: "b2", quote: "重點在第一句", category: "claim", reason: "" }], [dupBlock], new Set(["b2"]));
console.log("同句兩次:", r5.aligned[0]?.start, r5.aligned[0]?.end, r5.dropped);
