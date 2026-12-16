import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import { buildBlocks } from "./blocks";
import type { Block } from "@/lib/types";

const TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 5 * 1024 * 1024;

export interface UrlIngestResult {
  title: string;
  blocks: Block[];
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
    return { title: rawUrl, blocks: [], lowConfidence: false, error: "網址格式不正確" };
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
    const msg = err instanceof Error && err.name === "AbortError" ? "請求逾時" : "無法連線";
    return { title: url, blocks: [], lowConfidence: false, error: msg };
  }

  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) {
    return { title: url, blocks: [], lowConfidence: false, error: "這個網址不是 HTML 頁面" };
  }

  const html = await res.text();
  if (html.length > MAX_HTML_BYTES) {
    return { title: url, blocks: [], lowConfidence: false, error: "網頁過大" };
  }

  const dom = new JSDOM(html, { url });
  const doc = dom.window.document;

  const removeSelectors = [
    "script", "style", "nav", "footer", "aside", "iframe", "form",
    "[class*='share']", "[class*='social']", "[class*='subscribe']", "[class*='newsletter']",
    "[class*='related']", "[class*='recommend']", "[class*='ad-']", "[id*='ad-']",
    "[class*='comment']", "[class*='popup']", "[class*='modal']", "[class*='banner']",
  ];
  for (const sel of removeSelectors) {
    doc.querySelectorAll(sel).forEach((el) => el.remove());
  }

  let title = doc.querySelector("title")?.textContent?.trim() ?? "";
  let articleText = "";
  let articleHtml = "";

  const ldJson = doc.querySelectorAll("script[type='application/ld+json']");
  for (const s of ldJson) {
    try {
      const data = JSON.parse(s.textContent ?? "");
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item && (item["@type"] === "NewsArticle" || item["@type"] === "BlogPosting") && item.articleBody) {
          articleText = String(item.articleBody);
          if (item.headline) title = String(item.headline);
          break;
        }
      }
      if (articleText) break;
    } catch {}
  }

  if (!articleText) {
    const articleEl = doc.querySelector("article") ?? doc.querySelector("main");
    if (articleEl) {
      const text = articleEl.textContent?.trim() ?? "";
      if (text.length > 200) {
        articleText = text;
        articleHtml = articleEl.innerHTML;
      }
    }
  }

  if (!articleText) {
    const reader = new Readability(doc);
    const parsed = reader.parse();
    if (parsed && parsed.textContent && parsed.textContent.length > 100) {
      articleText = parsed.textContent.trim();
      articleHtml = parsed.content ?? "";
      if (parsed.title) title = parsed.title;
    }
  }

  if (!articleText || articleText.length < 50) {
    return { title: title || url, blocks: [], lowConfidence: false, error: "抽不到正文" };
  }

  const segments: { type: "heading" | "paragraph"; text: string }[] = [];
  const sourceEl = articleHtml
    ? new JSDOM(articleHtml).window.document.body
    : null;

  if (sourceEl) {
    const walker = doc.createTreeWalker(sourceEl, 1);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const el = node as Element;
      const tag = el.tagName?.toLowerCase();
      if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
        segments.push({ type: "heading", text: el.textContent?.trim() ?? "" });
      } else if (tag === "p") {
        const t = el.textContent?.trim() ?? "";
        if (t.length > 20) segments.push({ type: "paragraph", text: t });
      }
    }
  }

  if (segments.length === 0) {
    const paras = articleText.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 0);
    for (const p of paras) {
      segments.push({ type: "paragraph", text: p });
    }
  }

  const blocks = buildBlocks(segments);
  const fullTextLen = articleText.length;
  const extractedLen = blocks.reduce((sum, b) => sum + b.text.length, 0);
  const lowConfidence = extractedLen < fullTextLen * 0.3 || extractedLen < 100;

  return {
    title: title || url,
    blocks,
    lowConfidence,
  };
}
