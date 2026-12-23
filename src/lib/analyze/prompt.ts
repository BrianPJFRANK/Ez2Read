import type { Block, SummaryLanguage } from "@/lib/types";
import type { ChatMessage } from "./llm";

function languageInstruction(language: SummaryLanguage, extra: string) {
  if (language === "zh-Hant") return `${extra}一律使用繁體中文。`;
  if (language === "zh-Hans") return `${extra}一律使用简体中文。`;
  if (language === "en") return `${extra}一律使用英文。`;
  return `${extra}使用與文章正文相同的語言。`;
}

export function buildChunkPrompt(
  title: string,
  language: SummaryLanguage,
  blocks: Block[],
  contextBlocks: Block[],
  truncated: boolean
): ChatMessage[] {
  const langInstruction = languageInstruction(language, "摘要、要點、大綱、詞彙、思考問題、以及每則重點的理由，");

  const blockJson = JSON.stringify(
    blocks.map((b) => ({ id: b.id, type: b.type, text: b.text }))
  );

  const contextNote =
    contextBlocks.length > 0
      ? `這批段落屬於章節「${contextBlocks[0].text}」。此標題僅供上下文，不算本批負責的段落，不可在它上面產生高亮。\n`
      : "";

  const truncatedNote = truncated
    ? "這只是全文的其中一批。請只根據送出的段落判斷，不要假設後續內容。\n"
    : "";

  const system = `你是閱讀輔助工具。你只根據送出的段落，判斷哪些地方不能漏。回傳必須是 JSON，沒有其他文字。${langInstruction}`;

  const user = `文章標題：${title}\n${contextNote}${truncatedNote}\n段落（JSON）：\n${blockJson}\n\n請回傳 JSON，格式如下：\n{\n  "chunkSummary": "這一批的短摘要",\n  "keyPoints": [{"text": "要點", "blockId": "b3"}],\n  "candidates": [{"blockId": "b2", "quote": "必須能在該 blockId 的 text 裡逐字找到的原句", "category": "claim|evidence|definition|conclusion", "reason": "一句話說明為什麼重要"}],\n  "outline": [{"title": "這一節在做什麼", "blockId": "b1"}],\n  "glossary": [{"term": "術語", "definition": "依文章意思的短解釋", "blockId": "b4"}],\n  "questions": ["一個能用本文回答的問題"]\n}\n\ncandidates 4 到 6 則。quote 必須是該 blockId 的 text 裡一段連續原文，不改寫、不加省略號。只根據送出的段落。`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export function buildMergePrompt(
  title: string,
  language: SummaryLanguage,
  chunkSummaries: string[],
  candidates: { id: string; blockId: string; quote: string; category: string; reason: string }[],
  outlines: { title: string; blockId: string }[],
  glossaries: { term: string; definition: string; blockId: string }[],
  allQuestions: string[]
): ChatMessage[] {
  const langInstruction = languageInstruction(language, "摘要、要點、大綱、詞彙、思考問題，");

  const system = `你是閱讀輔助工具。你根據各批摘要與已核對的重點候選，寫出整篇的摘要並選出最重要的重點。回傳必須是 JSON。${langInstruction}`;

  const user = `文章標題：${title}\n\n各批摘要：\n${chunkSummaries.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n已核對的重點候選（JSON）：\n${JSON.stringify(candidates)}\n\n各批大綱：\n${JSON.stringify(outlines)}\n\n各批詞彙：\n${JSON.stringify(glossaries)}\n\n各批思考問題：\n${JSON.stringify(allQuestions)}\n\n請回傳 JSON，格式如下：\n{\n  "summary": "整篇的一段摘要",\n  "keyPoints": [{"text": "要點", "blockId": "b3"}],\n  "selectedHighlights": ["候選 id"],\n  "outline": [{"title": "這一節在做什麼", "blockId": "b1"}],\n  "glossary": [{"term": "術語", "definition": "依文章意思的短解釋", "blockId": "b4"}],\n  "questions": ["一個能用本文回答的問題"]\n}\n\nselectedHighlights 只能從候選 id 裡選，大約 8 到 15 則。blockId 必須存在。`;

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}
