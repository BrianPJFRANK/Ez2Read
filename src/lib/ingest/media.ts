import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "@/lib/db";
import type { ReaderNode } from "@/lib/types";
import type { PendingImage } from "./html-reader";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGES = 30;

export async function materializeImages(documentId: string, images: PendingImage[]) {
  const dir = path.join(dataDir(), "files", documentId, "media");
  mkdirSync(dir, { recursive: true });
  const saved = new Map<string, string>();
  for (const image of images.slice(0, MAX_IMAGES)) {
    const payload = image.bytes
      ? { bytes: image.bytes, type: image.contentType ?? "image/jpeg" }
      : await fetchImage(image.remoteUrl);
    if (!payload || !payload.type.startsWith("image/") || payload.type === "image/svg+xml") continue;
    const name = `${image.key}.${extensionFor(payload.type)}`;
    writeFileSync(path.join(dir, name), payload.bytes);
    saved.set(image.key, name);
  }
  return saved;
}

export function rewriteImageNodes(nodes: ReaderNode[], saved: Map<string, string>, documentId: string): ReaderNode[] {
  const next: ReaderNode[] = [];
  for (const node of nodes) {
    if (node.type === "audio") {
      const file = node.poster ? saved.get(node.poster) : undefined;
      next.push({ ...node, poster: file ? `/api/documents/${documentId}/media/${file}` : "" });
      continue;
    }
    if (node.type !== "image") {
      next.push(node);
      continue;
    }
    const file = saved.get(node.src);
    if (!file) continue;
    next.push({ ...node, src: `/api/documents/${documentId}/media/${file}` });
  }
  return next;
}

async function fetchImage(remoteUrl: string | undefined) {
  if (!remoteUrl || !isPublicHttp(remoteUrl)) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(remoteUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": "Ez2Read/1.0 (local reading tool)" },
    });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!type.startsWith("image/")) return null;
    const length = Number(res.headers.get("content-length") ?? "0");
    if (length > MAX_IMAGE_BYTES) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
    return { bytes, type };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function isPublicHttp(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host === "0.0.0.0" || host === "::1") return false;
    if (/^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function extensionFor(type: string) {
  if (type.includes("png")) return "png";
  if (type.includes("gif")) return "gif";
  if (type.includes("webp")) return "webp";
  if (type.includes("avif")) return "avif";
  return "jpg";
}
