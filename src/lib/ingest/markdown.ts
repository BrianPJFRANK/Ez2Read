import type { Block, ReaderNode } from "@/lib/types";
import type { PendingImage } from "./html-reader";

export function ingestMarkdown(text: string, fileName: string): { title: string; blocks: Block[]; reader: ReaderNode[]; images: PendingImage[] } {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  const nodes: ReaderNode[] = [];
  const images: PendingImage[] = [];
  let ordinal = 0;
  let imageCount = 0;

  function addBlock(type: Block["type"], value: string) {
    const cleaned = value.trim();
    if (!cleaned) return null;
    ordinal += 1;
    const id = `b${ordinal}`;
    blocks.push({ id, ordinal, type, text: cleaned, page: null });
    return id;
  }

  function addImage(alt: string, src: string) {
    imageCount += 1;
    const key = `img-${imageCount}`;
    try {
      const url = new URL(src);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      images.push({ key, alt, remoteUrl: url.toString() });
      nodes.push({ type: "image", src: key, alt });
    } catch {
      // Relative images have no file to fetch.
    }
  }

  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line.trim() === "") {
      index += 1;
      continue;
    }
    const fence = line.match(/^```/);
    if (fence) {
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].startsWith("```")) {
        body.push(lines[index]);
        index += 1;
      }
      index += 1;
      const id = addBlock("paragraph", body.join("\n"));
      if (id) nodes.push({ type: "code", blockId: id });
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const id = addBlock("heading", heading[2]);
      if (id) nodes.push({ type: "heading", level: heading[1].length, blockId: id });
      index += 1;
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: { blockId: string }[] = [];
      while (index < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[index])) {
        const id = addBlock("paragraph", lines[index].replace(/^\s*([-*]|\d+\.)\s+/, ""));
        if (id) items.push({ blockId: id });
        index += 1;
      }
      if (items.length) nodes.push({ type: "list", ordered, items });
      continue;
    }
    if (line.startsWith(">")) {
      const body: string[] = [];
      while (index < lines.length && lines[index].startsWith(">")) {
        body.push(lines[index].replace(/^>\s?/, ""));
        index += 1;
      }
      const id = addBlock("paragraph", body.join(" "));
      if (id) nodes.push({ type: "quote", blockId: id });
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() !== "" && !/^(#{1,6}\s|```|>|\s*([-*]|\d+\.)\s+)/.test(lines[index])) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    const raw = paragraph.join(" ");
    const imageOnly = raw.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imageOnly) {
      addImage(imageOnly[1], imageOnly[2]);
      continue;
    }
    const withoutImages = raw.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_all, alt: string, src: string) => {
      addImage(alt, src);
      return "";
    }).trim();
    const id = addBlock("paragraph", withoutImages);
    if (id) nodes.push({ type: "paragraph", blockId: id });
  }

  return { title: fileName.replace(/\.(md|markdown)$/i, ""), blocks, reader: nodes, images };
}
