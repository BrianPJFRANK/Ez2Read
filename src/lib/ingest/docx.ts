import mammoth from "mammoth";
import { htmlToReader, type PendingImage } from "./html-reader";
import type { Block, ReaderNode } from "@/lib/types";

export interface DocxIngestResult {
  title: string;
  blocks: Block[];
  reader: ReaderNode[] | null;
  images: PendingImage[];
  error?: string;
}

export async function ingestDocx(buffer: Buffer, fileName: string): Promise<DocxIngestResult> {
  try {
    const result = await mammoth.convertToHtml(
      { buffer },
      {
        convertImage: mammoth.images.imgElement(async (image) => {
          const base64 = await image.readAsBase64String();
          return { src: `data:${image.contentType};base64,${base64}` };
        }),
      }
    );
    const extracted = htmlToReader(result.value, "https://local.invalid/");
    if (extracted.blocks.length === 0) {
      return { title: fileName, blocks: [], reader: null, images: [], error: "DOCX 沒有內容" };
    }
    return {
      title: fileName.replace(/\.docx$/i, ""),
      blocks: extracted.blocks,
      reader: extracted.nodes,
      images: extracted.images,
    };
  } catch {
    return { title: fileName, blocks: [], reader: null, images: [], error: "DOCX 解析失敗" };
  }
}
