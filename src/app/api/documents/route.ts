import { createDocument, findDocumentByUrl, listDocuments, updateReader } from "@/lib/db/documents";
import { ingestUrl } from "@/lib/ingest/url";
import { ingestPdf } from "@/lib/ingest/pdf";
import { ingestDocx } from "@/lib/ingest/docx";
import { ingestMarkdown } from "@/lib/ingest/markdown";
import { ingestText } from "@/lib/ingest/text";
import { materializeImages, rewriteImageNodes } from "@/lib/ingest/media";
import type { PendingImage } from "@/lib/ingest/html-reader";
import type { ReaderNode } from "@/lib/types";
import { dataDir } from "@/lib/db";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";
import { serverT } from "@/lib/i18n-server";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 30 * 1024 * 1024;

export async function GET() {
  return Response.json(listDocuments());
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const body = await request.json();
    const url = typeof body.url === "string" ? body.url.trim() : "";
    if (!url) return Response.json({ error: serverT("missingUrl") }, { status: 400 });

    const existing = findDocumentByUrl(url);
    if (existing) {
      return Response.json({ id: existing.id, existing: true });
    }

    const result = await ingestUrl(url);
    if (result.error) {
      return Response.json({ error: result.error, title: result.title }, { status: 422 });
    }

    const doc = createDocument({
      title: result.title,
      sourceType: "url",
      source: url,
      lowConfidence: result.lowConfidence,
      blocks: result.blocks,
      reader: result.reader,
    });
    await attachImages(doc.id, result.reader, result.images);
    return Response.json({ id: doc.id, title: doc.title });
  }

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) return Response.json({ error: serverT("missingFile") }, { status: 400 });

    if (file.size > MAX_FILE_SIZE) {
      return Response.json({ error: serverT("fileTooLarge") }, { status: 422 });
    }

    const name = file.name.toLowerCase();
    const ext = name.split(".").pop();
    if (!ext || !["pdf", "docx", "md", "markdown", "txt"].includes(ext)) {
      return Response.json({ error: serverT("unsupportedFile") }, { status: 422 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let result: { title: string; blocks: import("@/lib/types").Block[]; reader?: ReaderNode[] | null; images?: PendingImage[]; error?: string; lowConfidence?: boolean };

    if (ext === "pdf") {
      result = await ingestPdf(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), file.name);
    } else if (ext === "docx") {
      result = await ingestDocx(buffer, file.name);
    } else if (ext === "md" || ext === "markdown") {
      result = ingestMarkdown(buffer.toString("utf-8"), file.name);
    } else {
      result = ingestText(buffer.toString("utf-8"), file.name);
    }

    if (result.error) {
      return Response.json({ error: result.error, title: result.title }, { status: 422 });
    }

    const doc = createDocument({
      title: result.title,
      sourceType: ext === "pdf" ? "pdf" : ext === "docx" ? "docx" : ext === "md" || ext === "markdown" ? "markdown" : "text",
      source: file.name,
      lowConfidence: result.lowConfidence ?? false,
      blocks: result.blocks,
      reader: result.reader,
    });
    await attachImages(doc.id, result.reader ?? null, result.images ?? []);

    const fileDir = path.join(dataDir(), "files", doc.id);
    mkdirSync(fileDir, { recursive: true });
    const filePath = path.join(fileDir, file.name);
    writeFileSync(filePath, buffer);

    const db = (await import("@/lib/db")).getDb();
    db.prepare("INSERT INTO files (document_id, relative_path, original_name) VALUES (?, ?, ?)").run(
      doc.id,
      path.relative(dataDir(), filePath),
      file.name
    );

    return Response.json({ id: doc.id, title: doc.title });
  }

  return Response.json({ error: serverT("unsupportedRequest") }, { status: 400 });
}

async function attachImages(documentId: string, reader: ReaderNode[] | null | undefined, images: PendingImage[]) {
  if (!reader || images.length === 0) return;
  const saved = await materializeImages(documentId, images);
  updateReader(documentId, rewriteImageNodes(reader, saved, documentId));
}
