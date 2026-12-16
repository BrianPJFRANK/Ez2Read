import mammoth from "mammoth";
import { JSDOM } from "jsdom";
import { buildBlocks } from "./blocks";
import type { Block } from "@/lib/types";

export interface DocxIngestResult {
  title: string;
  blocks: Block[];
  error?: string;
}

export async function ingestDocx(buffer: Buffer, fileName: string): Promise<DocxIngestResult> {
  try {
    const result = await mammoth.convertToHtml({ buffer });
    const dom = new JSDOM(result.value);
    const doc = dom.window.document;

    const segments: { type: "heading" | "paragraph"; text: string }[] = [];
    const walker = doc.createTreeWalker(doc.body, 1);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const el = node as Element;
      const tag = el.tagName?.toLowerCase();
      if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
        segments.push({ type: "heading", text: el.textContent?.trim() ?? "" });
      } else if (tag === "p") {
        const t = el.textContent?.trim() ?? "";
        if (t.length > 0) segments.push({ type: "paragraph", text: t });
      }
    }

    if (segments.length === 0) {
      return { title: fileName, blocks: [], error: "DOCX 沒有內容" };
    }

    return {
      title: fileName.replace(/\.docx$/i, ""),
      blocks: buildBlocks(segments),
    };
  } catch {
    return { title: fileName, blocks: [], error: "DOCX 解析失敗" };
  }
}
