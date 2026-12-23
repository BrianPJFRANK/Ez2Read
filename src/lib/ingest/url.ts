import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import { buildBlocks } from "./blocks";
import {
  bestImageSource,
  hasContentImage,
  htmlToReader,
  nodeFromMediaUrl,
  recoverFigureImages,
  type FigureShot,
  type LinkedMedia,
  type PendingImage,
  type ReaderExtract,
} from "./html-reader";
import type { Block, ReaderNode } from "@/lib/types";
import { serverT } from "@/lib/i18n-server";

const TIMEOUT_MS = 15000;
const MAX_HTML_BYTES = 5 * 1024 * 1024;

export interface UrlIngestResult {
  title: string;
  blocks: Block[];
  reader: ReaderNode[] | null;
  images: PendingImage[];
  lowConfidence: boolean;
  error?: string;
}

function normalizeUrl(url: string): string {
  const u = new URL(url);
  u.hash = "";
  u.pathname = u.pathname.replace(/\/+/g, "/");
  return u.toString();
}

export async function ingestUrl(rawUrl: string): Promise<UrlIngestResult> {
  let url: string;
  try {
    url = normalizeUrl(rawUrl);
  } catch {
    return empty(rawUrl, serverT("invalidUrl"));
  }

  let res: Response;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": "Ez2Read/1.0 (local reading tool)" },
    });
    clearTimeout(timeout);
  } catch (err) {
    const msg = err instanceof Error && err.name === "AbortError" ? serverT("requestTimeout") : serverT("cannotConnect");
    return empty(url, msg);
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) return empty(url, serverT("notHtml"));

  const html = await res.text();
  if (html.length > MAX_HTML_BYTES) return empty(url, serverT("pageTooLarge"));

  const prepared = prepareDocument(html, url);
  const pageTitle = prepared.doc.querySelector("title")?.textContent?.trim()
    || prepared.doc.querySelector("meta[property='og:title']")?.getAttribute("content")?.trim()
    || url;
  const fullTextLen = (prepared.doc.body.textContent ?? "").replace(/\s+/g, " ").trim().length;

  let readable: ReturnType<Readability["parse"]> = null;
  try {
    readable = new Readability(prepared.doc).parse();
  } catch {
    readable = null;
  }
  let extracted: ReaderExtract | null = null;
  let title = readable?.title?.trim() || pageTitle;
  if (readable?.content && (readable.textContent?.trim().length ?? 0) > 80) {
    extracted = htmlToReader(readable.content, url, prepared.linked);
    recoverFigureImages(extracted, prepared.figures, url);
  }
  if (!extracted || extracted.blocks.length === 0) {
    const again = prepareDocument(html, url);
    const article = again.doc.querySelector("article") ?? again.doc.querySelector("main");
    const articleText = article?.textContent?.trim() ?? "";
    if (article && articleText.length > 200) {
      extracted = htmlToReader(article.innerHTML, url, again.linked);
      recoverFigureImages(extracted, again.figures, url);
    }
  }
  if (!extracted || extracted.blocks.length === 0) {
    const fallback = jsonLdText(html, url);
    if (fallback) {
      title = fallback.title || title;
      extracted = paragraphsFromText(fallback.text);
    }
  }

  if (!extracted || extracted.blocks.reduce((sum, block) => sum + block.text.length, 0) < 50) {
    return empty(title || url, serverT("noArticle"));
  }

  const extractedLen = extracted.blocks.reduce((sum, block) => sum + block.text.length, 0);
  return {
    title: title || url,
    blocks: extracted.blocks,
    reader: extracted.nodes,
    images: extracted.images,
    lowConfidence: extractedLen < fullTextLen * 0.3 || extractedLen < 100,
  };
}

function prepareDocument(html: string, url: string) {
  const doc = new JSDOM(html, { url }).window.document;
  const linked = collectLinkedMedia(doc);
  stripChrome(doc);
  keepArticleMedia(doc, url);
  return { doc, linked, figures: figureShots(doc, url) };
}

function stripChrome(doc: Document) {
  for (const sel of ["script", "style", "noscript", "nav", "footer", "form", "aside"]) {
    doc.querySelectorAll(sel).forEach((el) => el.remove());
  }
  doc.querySelectorAll("[class*='share'], [class*='social'], [class*='subscribe'], [class*='newsletter'], [class*='related'], [class*='recommend'], [class*='ad-'], [id*='ad-'], [class*='comment'], [class*='popup'], [class*='modal']").forEach((el) => el.remove());
}

function keepArticleMedia(doc: Document, baseUrl: string) {
  for (const button of [...doc.querySelectorAll("button")]) {
    if (!hasContentImage(button, baseUrl)) continue;
    const media = button.querySelector("picture, img, video, audio");
    if (!media) continue;
    const node = media.closest("picture, video, audio") ?? media;
    button.replaceWith(node);
  }

  for (const el of [...doc.querySelectorAll("*")]) {
    const className = el.getAttribute("class") ?? "";
    const id = el.getAttribute("id") ?? "";
    if (!/media/i.test(className) && !/media/i.test(id)) continue;
    if (!hasContentImage(el, baseUrl)) continue;
    for (const attr of ["class", "id"] as const) {
      const value = el.getAttribute(attr);
      if (!value || !/media/i.test(value)) continue;
      const next = value.replace(/media/gi, "").replace(/\s+/g, " ").trim();
      if (next) el.setAttribute(attr, next);
      else el.removeAttribute(attr);
    }
  }

  for (const iframe of [...doc.querySelectorAll("iframe")]) {
    const raw = iframe.getAttribute("src") || iframe.getAttribute("data-src") || "";
    if (!nodeFromMediaUrl(raw, baseUrl)) continue;
    const absolute = new URL(raw, baseUrl).toString();
    const marker = doc.createElement("p");
    marker.setAttribute("data-ez-embed", absolute);
    marker.textContent = "媒體";
    iframe.replaceWith(marker);
  }
}

function figureShots(doc: Document, baseUrl: string): FigureShot[] {
  const shots: FigureShot[] = [];
  for (const figure of doc.querySelectorAll("figure")) {
    const caption = (figure.querySelector("figcaption")?.textContent ?? "").replace(/\s+/g, " ").trim();
    const image = figure.querySelector("img, source");
    if (!caption || !image) continue;
    const src = bestImageSource(image, baseUrl);
    if (!src) continue;
    shots.push({ caption, src, alt: image.getAttribute("alt")?.trim() ?? "" });
  }
  return shots;
}

function collectLinkedMedia(doc: Document): LinkedMedia[] {
  const found: LinkedMedia[] = [];
  const seen = new Set<string>();
  for (const script of doc.querySelectorAll("script[type='application/ld+json']")) {
    try {
      visit(JSON.parse(script.textContent ?? ""));
    } catch {
      // Ignore malformed metadata and keep looking.
    }
  }
  return found;

  function visit(node: unknown) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const record = node as Record<string, unknown>;
    const types = linkedTypes(record["@type"]);
    if (types.includes("AudioObject") || types.includes("VideoObject")) {
      const item: LinkedMedia = {
        kind: types.includes("AudioObject") ? "audio" : "video",
        name: textValue(record.name),
        duration: textValue(record.duration),
        contentUrl: textValue(record.contentUrl),
        embedUrl: textValue(record.embedUrl),
        thumbnailUrl: textValue(record.thumbnailUrl) || textValue(record.thumbnail),
      };
      const key = `${item.kind}|${item.name}|${item.contentUrl}|${item.embedUrl}|${item.thumbnailUrl}`;
      if ((item.name || item.contentUrl || item.embedUrl || item.thumbnailUrl) && !seen.has(key)) {
        seen.add(key);
        found.push(item);
      }
    }
    for (const value of Object.values(record)) visit(value);
  }
}

function linkedTypes(value: unknown) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.map((item) => String(item));
  return [];
}

function textValue(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = textValue(item);
      if (text) return text;
    }
    return "";
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return textValue(record.url ?? record.contentUrl);
  }
  return "";
}

function empty(title: string, error: string): UrlIngestResult {
  return { title, blocks: [], reader: null, images: [], lowConfidence: false, error };
}

function jsonLdText(html: string, url: string): { title: string; text: string } | null {
  const doc = new JSDOM(html, { url }).window.document;
  for (const script of doc.querySelectorAll("script[type='application/ld+json']")) {
    try {
      const data = JSON.parse(script.textContent ?? "");
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item && (item["@type"] === "NewsArticle" || item["@type"] === "BlogPosting") && item.articleBody) {
          return { title: item.headline ? String(item.headline) : "", text: String(item.articleBody) };
        }
      }
    } catch {
      // Ignore malformed metadata and keep looking.
    }
  }
  return null;
}

function paragraphsFromText(text: string): ReaderExtract {
  const segments = text.split(/\n\s*\n/).map((part) => part.trim()).filter((part) => part.length > 0).map((part) => ({ type: "paragraph" as const, text: part }));
  const blocks = buildBlocks(segments);
  return {
    blocks,
    nodes: blocks.map((block) => ({ type: "paragraph", blockId: block.id })),
    images: [],
  };
}
