import { getStoredFile } from "@/lib/db/documents";
import { dataDir } from "@/lib/db";
import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import type { NextRequest } from "next/server";
import { serverT } from "@/lib/i18n-server";

export const runtime = "nodejs";

function contentType(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "application/octet-stream";
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const stored = getStoredFile(id);
  if (!stored) return new Response(serverT("fileMissing"), { status: 404 });

  const absolute = path.resolve(dataDir(), stored.relativePath);
  const root = path.resolve(dataDir()) + path.sep;
  if (!absolute.startsWith(root)) return new Response(serverT("fileMissing"), { status: 404 });

  let size = 0;
  try {
    size = statSync(absolute).size;
  } catch {
    return new Response(serverT("fileMissing"), { status: 404 });
  }

  const type = contentType(stored.originalName);
  const range = request.headers.get("range");
  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (!match) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const boundedEnd = Math.min(end, size - 1);
    const stream = createReadStream(absolute, { start, end: boundedEnd });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Length": String(boundedEnd - start + 1),
        "Content-Range": `bytes ${start}-${boundedEnd}/${size}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const stream = createReadStream(absolute);
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(size),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
