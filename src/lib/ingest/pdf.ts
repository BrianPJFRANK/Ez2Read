import { extractText } from "unpdf";
import { buildBlocks } from "./blocks";
import type { Block } from "@/lib/types";
import { serverT } from "@/lib/i18n-server";

export interface PdfIngestResult {
  title: string;
  blocks: Block[];
  error?: string;
}

export async function ingestPdf(buffer: ArrayBuffer, fileName: string): Promise<PdfIngestResult> {
  try {
    const { text, totalPages } = await extractText(new Uint8Array(buffer), { mergePages: false });
    const pages = text as string[];

    const segments: { type: "heading" | "paragraph"; text: string; page: number }[] = [];
    for (let i = 0; i < pages.length; i++) {
      const pageText = pages[i].trim();
      if (!pageText) continue;
      const paras = pageText.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 0);
      for (const p of paras) {
        segments.push({ type: "paragraph", text: p, page: i + 1 });
      }
    }

    if (segments.length === 0) {
      return { title: fileName.replace(/\.pdf$/i, ""), blocks: [] };
    }

    return {
      title: fileName.replace(/\.pdf$/i, ""),
      blocks: buildBlocks(segments),
    };
  } catch (err) {
    return { title: fileName, blocks: [], error: serverT("pdfFailed") };
  }
}
