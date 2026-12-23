import { dataDir } from "@/lib/db";
import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import type { NextRequest } from "next/server";
import { serverT } from "@/lib/i18n-server";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; name: string }> }
) {
  const { id, name } = await params;
  if (!/^[\w.-]+$/.test(name)) return new Response(serverT("imageMissing"), { status: 404 });

  const mediaDir = path.resolve(dataDir(), "files", id, "media");
  const absolute = path.resolve(mediaDir, name);
  const root = mediaDir + path.sep;
  if (!absolute.startsWith(root)) return new Response(serverT("imageMissing"), { status: 404 });

  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type = TYPES[ext];
  if (!type) return new Response(serverT("imageMissing"), { status: 404 });

  try {
    const size = statSync(absolute).size;
    const stream = createReadStream(absolute);
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Content-Type": type,
        "Content-Length": String(size),
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return new Response(serverT("imageMissing"), { status: 404 });
  }
}
