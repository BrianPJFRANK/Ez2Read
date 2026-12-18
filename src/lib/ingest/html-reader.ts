import { JSDOM } from "jsdom";
import type { Block, ReaderNode } from "@/lib/types";

export interface PendingImage {
  key: string;
  alt: string;
  remoteUrl?: string;
  bytes?: Buffer;
  contentType?: string;
}

export interface ReaderExtract {
  blocks: Block[];
  nodes: ReaderNode[];
  images: PendingImage[];
}

export interface LinkedMedia {
  kind: "audio" | "video";
  name: string;
  duration: string;
  contentUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
  used?: boolean;
}

export interface FigureShot {
  caption: string;
  src: string;
  alt: string;
}

const SKIP = new Set(["script", "style", "noscript", "form", "nav", "footer", "aside", "button", "svg"]);
const AUDIO_FILE = /\.(mp3|m4a|aac|wav|flac|ogg|opus|mpeg|mpga)(\?|$)/i;
const VIDEO_FILE = /\.(mp4|webm|ogv|mov|m4v)(\?|$)/i;

export function htmlToReader(html: string, baseUrl: string, linked: LinkedMedia[] = []): ReaderExtract {
  const dom = new JSDOM(`<body>${html}</body>`, { url: baseUrl });
  const blocks: Block[] = [];
  const nodes: ReaderNode[] = [];
  const images: PendingImage[] = [];
  let ordinal = 0;
  let imageCount = 0;
  let labelFilter: LinkedMedia | null = null;

  function textOf(el: Element) {
    const clone = el.cloneNode(true) as Element;
    clone.querySelectorAll("img, video, audio, iframe, svg, picture, source").forEach((node) => node.remove());
    return clone.textContent ?? "";
  }

  function addBlock(type: Block["type"], text: string, keepLines = false) {
    const value = keepLines ? text.trim() : text.replace(/\s+/g, " ").trim();
    if (!value || /^\[edit\]$/i.test(value)) return null;
    if (labelFilter) {
      if (isMediaLabel(value, labelFilter)) return null;
      labelFilter = null;
    }
    ordinal += 1;
    const id = `b${ordinal}`;
    blocks.push({ id, ordinal, type, text: value, page: null });
    return id;
  }

  function registerImage(src: string, alt: string) {
    imageCount += 1;
    const key = `img-${imageCount}`;
    const pending = imageFromSrc(key, alt, src, baseUrl);
    if (!pending) {
      imageCount -= 1;
      return "";
    }
    images.push(pending);
    return key;
  }

  function pushImage(el: Element) {
    const alt = el.getAttribute("alt")?.trim() ?? "";
    const width = el.getAttribute("width");
    const height = el.getAttribute("height");
    const src = bestImageSource(el, baseUrl);
    if (!src) return;
    if ((width === "1" || height === "1") && !hasSizedCandidate(el)) return;
    const audio = linked.find((item) => !item.used && item.kind === "audio" && sameResource(src, item.thumbnailUrl));
    if (audio) {
      emitLinked(audio, el);
      return;
    }
    const key = registerImage(src, alt);
    if (!key) return;
    nodes.push({ type: "image", src: key, alt });
  }

  function emitLinked(item: LinkedMedia, el: Element) {
    item.used = true;
    labelFilter = item;
    const playback = playbackFromLinked(item, baseUrl);
    if (playback?.node === "video") {
      nodes.push(playback.nodeValue);
      return;
    }
    const posterSrc = bestImageSource(el, baseUrl) || absoluteUrl(item.thumbnailUrl, baseUrl);
    const poster = posterSrc ? registerImage(posterSrc, item.name) : "";
    const duration = formatDuration(item.duration) || clockFrom(plainText(el));
    nodes.push({
      type: "audio",
      src: playback?.node === "audio" ? playback.src : "",
      kind: playback?.node === "audio" && playback.file ? "file" : "embed",
      poster,
      title: item.name,
      duration,
    });
  }

  function findPlayer(el: Element) {
    const matches = linked.filter((item) => !item.used && isPlayerElement(el, item, baseUrl));
    if (!matches.length) return null;
    return matches.find((item) => thumbnailIn(el, item, baseUrl)) ?? matches[0];
  }

  function walk(el: Element) {
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag) || isJunk(el)) return;

    const embed = el.getAttribute("data-ez-embed");
    if (embed) {
      const node = nodeFromMediaUrl(embed, baseUrl);
      if (node) nodes.push(node);
      return;
    }

    const player = findPlayer(el);
    if (player && (tag === "audio" || el.querySelector("img, audio, video, picture"))) {
      emitLinked(player, el);
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      const id = addBlock("heading", textOf(el));
      if (id) nodes.push({ type: "heading", level: Number(tag[1]), blockId: id });
      return;
    }
    if (tag === "p") {
      if (el.querySelector("[data-ez-embed]") || [...el.querySelectorAll("*")].some((node) => findPlayer(node))) {
        for (const child of [...el.children]) walk(child);
        return;
      }
      const id = addBlock("paragraph", textOf(el));
      if (id) nodes.push({ type: "paragraph", blockId: id });
      el.querySelectorAll("img").forEach(pushImage);
      return;
    }
    if (tag === "blockquote") {
      const id = addBlock("paragraph", textOf(el));
      if (id) nodes.push({ type: "quote", blockId: id });
      return;
    }
    if (tag === "pre") {
      const id = addBlock("paragraph", textOf(el), true);
      if (id) nodes.push({ type: "code", blockId: id });
      return;
    }
    if (tag === "ul" || tag === "ol") {
      const items: { blockId: string }[] = [];
      for (const li of el.querySelectorAll(":scope > li")) {
        const id = addBlock("paragraph", textOf(li));
        if (id) items.push({ blockId: id });
      }
      if (items.length) nodes.push({ type: "list", ordered: tag === "ol", items });
      return;
    }
    if (tag === "table") {
      const rows = [...el.querySelectorAll("tr")]
        .map((row) => [...row.children].map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim()))
        .filter((row) => row.some(Boolean));
      const id = addBlock("paragraph", rows.map((row) => row.join(" ")).join("\n"));
      if (id && rows.length) nodes.push({ type: "table", blockId: id, rows });
      return;
    }
    if (tag === "img") {
      pushImage(el);
      return;
    }
    if (tag === "picture") {
      const img = el.querySelector("img") ?? el.querySelector("source");
      if (img) pushImage(img);
      return;
    }
    if (tag === "figure") {
      const img = [...el.querySelectorAll("img")];
      if (img.length === 0) {
        const source = el.querySelector("source");
        if (source) pushImage(source);
      } else {
        img.forEach(pushImage);
      }
      const caption = el.querySelector("figcaption");
      const id = caption ? addBlock("paragraph", textOf(caption)) : null;
      if (id) nodes.push({ type: "paragraph", blockId: id });
      return;
    }
    if (tag === "audio") {
      const node = audioFromElement(el, baseUrl, registerImage);
      if (node) nodes.push(node);
      return;
    }
    if (tag === "video") {
      const video = videoFromElement(el, baseUrl);
      if (video) nodes.push(video);
      return;
    }
    if (tag === "iframe") {
      const video = nodeFromMediaUrl(el.getAttribute("src") || el.getAttribute("data-src") || "", baseUrl);
      if (video) nodes.push(video);
      return;
    }

    const children = [...el.children];
    if (children.length === 0) {
      const id = addBlock("paragraph", textOf(el));
      if (id) nodes.push({ type: "paragraph", blockId: id });
      return;
    }
    for (const child of children) walk(child);
  }

  for (const child of [...dom.window.document.body.children]) walk(child);
  return { blocks, nodes, images };
}

export function recoverFigureImages(extract: ReaderExtract, figures: FigureShot[], baseUrl: string) {
  const norm = (value: string) => value.replace(/\s+/g, " ").trim();
  for (const figure of figures) {
    const caption = norm(figure.caption);
    if (caption.length < 8 || !figure.src) continue;
    const index = extract.nodes.findIndex((node) => {
      if (node.type !== "paragraph") return false;
      const block = extract.blocks.find((item) => item.id === node.blockId);
      return Boolean(block && norm(block.text) === caption);
    });
    if (index < 0) continue;
    const previous = extract.nodes[index - 1];
    if (previous && (previous.type === "image" || previous.type === "audio" || previous.type === "video")) continue;
    const key = `img-${extract.images.length + 1}`;
    const pending = imageFromSrc(key, figure.alt, figure.src, baseUrl);
    if (!pending) continue;
    extract.images.push(pending);
    extract.nodes.splice(index, 0, { type: "image", src: pending.key, alt: figure.alt });
  }
}

export function bestImageSource(el: Element, baseUrl: string) {
  const candidates: { url: string; width: number }[] = [];
  const push = (url: string | null, width = 0) => {
    if (!url) return;
    const trimmed = url.trim();
    if (isPlaceholder(trimmed)) return;
    candidates.push({ url: trimmed, width });
  };
  const collect = (node: Element) => {
    push(node.getAttribute("src"));
    push(node.getAttribute("data-src"));
    push(node.getAttribute("data-original"));
    push(node.getAttribute("data-lazy-src"));
    for (const item of srcsetCandidates(node.getAttribute("srcset"))) push(item.url, item.width);
    for (const item of srcsetCandidates(node.getAttribute("data-srcset"))) push(item.url, item.width);
  };
  collect(el);
  const picture = el.closest("picture");
  if (picture) {
    for (const source of picture.querySelectorAll("source")) collect(source);
  }
  if (!candidates.length) return "";
  const sized = candidates.filter((item) => item.width > 0);
  const pool = sized.length ? sized : candidates;
  const chosen = pool.reduce((best, item) => (item.width >= best.width ? item : best));
  if (chosen.url.startsWith("data:image/")) return chosen.url;
  return absoluteUrl(chosen.url, baseUrl);
}

export function hasContentImage(el: Element, baseUrl: string) {
  if (el.matches("video, audio")) return true;
  const nodes = el.matches("img, source, picture") ? [el] : [...el.querySelectorAll("img, video, audio, picture source")];
  return nodes.some((node) => {
    if (node.closest("svg")) return false;
    if (node.matches("video, audio")) return true;
    const width = Number(node.getAttribute("width") || "0");
    const height = Number(node.getAttribute("height") || "0");
    if ((width > 0 && width <= 2) || (height > 0 && height <= 2)) return false;
    return Boolean(bestImageSource(node, baseUrl));
  });
}

export function nodeFromMediaUrl(raw: string, baseUrl: string): ReaderNode | null {
  const url = absoluteHttp(raw, baseUrl);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0];
    return id ? { type: "video", kind: "youtube", src: id } : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "m.youtube.com") {
    const id = url.searchParams.get("v") || url.pathname.split("/").filter(Boolean).pop() || "";
    if (url.pathname.includes("/embed/") || url.pathname.includes("/shorts/") || url.searchParams.get("v")) {
      return id ? { type: "video", kind: "youtube", src: id } : null;
    }
    return null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = url.pathname.split("/").filter((part) => /^\d+$/.test(part)).pop();
    return id ? { type: "video", kind: "vimeo", src: id } : null;
  }
  if (AUDIO_FILE.test(url.pathname)) {
    return { type: "audio", kind: "file", src: url.toString(), poster: "", title: "", duration: "" };
  }
  if (VIDEO_FILE.test(url.pathname)) {
    return { type: "video", kind: "file", src: url.toString() };
  }
  return null;
}

function playbackFromLinked(item: LinkedMedia, baseUrl: string) {
  const file = nodeFromMediaUrl(item.contentUrl, baseUrl) ?? nodeFromMediaUrl(item.embedUrl, baseUrl);
  if (file?.type === "video") return { node: "video" as const, nodeValue: file };
  if (file?.type === "audio") return { node: "audio" as const, src: file.src, file: true };
  const embed = absoluteHttp(item.embedUrl, baseUrl) ?? absoluteHttp(item.contentUrl, baseUrl);
  if (!embed) return null;
  return { node: "audio" as const, src: withoutAutoplay(embed), file: false };
}

function audioFromElement(el: Element, baseUrl: string, registerImage: (src: string, alt: string) => string): ReaderNode | null {
  const raw = el.getAttribute("src") || [...el.querySelectorAll("source")].map((source) => source.getAttribute("src") || "").find(Boolean) || "";
  const node = nodeFromMediaUrl(raw, baseUrl);
  if (!node || node.type !== "audio") return null;
  const poster = absoluteUrl(el.getAttribute("poster") || "", baseUrl);
  return {
    ...node,
    poster: poster ? registerImage(poster, "") : "",
    title: el.getAttribute("aria-label")?.trim() || el.getAttribute("title")?.trim() || "",
  };
}

function videoFromElement(el: Element, baseUrl: string): ReaderNode | null {
  const direct = nodeFromMediaUrl(el.getAttribute("src") || "", baseUrl);
  if (direct?.type === "video") return direct;
  for (const source of el.querySelectorAll("source")) {
    const video = nodeFromMediaUrl(source.getAttribute("src") || "", baseUrl);
    if (video?.type === "video") return video;
  }
  return null;
}

function isPlayerElement(el: Element, item: LinkedMedia, baseUrl: string) {
  const text = plainText(el);
  if (!text || text.length > 180) return false;
  if (!el.querySelector("img, audio, video, picture") && el.tagName !== "AUDIO") return false;
  const thumb = thumbnailIn(el, item, baseUrl);
  const name = item.name.length > 0 && text.includes(item.name);
  const duration = formatDuration(item.duration);
  const hasDuration = Boolean((duration && text.includes(duration)) || clockFrom(text));
  if (item.kind === "audio") return (thumb && (name || hasDuration)) || (name && hasDuration);
  return thumb && (name || hasDuration) && playbackFromLinked(item, baseUrl)?.node === "video";
}

function thumbnailIn(el: Element, item: LinkedMedia, baseUrl: string) {
  if (!item.thumbnailUrl) return false;
  return [...el.querySelectorAll("img, source")].some((node) => sameResource(bestImageSource(node, baseUrl), item.thumbnailUrl));
}

function isMediaLabel(text: string, item: LinkedMedia) {
  const value = text.replace(/\s+/g, " ").trim();
  if (!value || value.length > 180) return false;
  const name = item.name;
  const duration = formatDuration(item.duration);
  const mentioned = (name && value.includes(name)) || Boolean(clockFrom(value));
  if (!mentioned) return false;
  let rest = value;
  if (name) rest = rest.split(name).join("");
  if (duration) rest = rest.split(duration).join("");
  rest = rest.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, "");
  rest = rest.replace(/[\s|·•,，.。:：\-–—]+/g, "");
  return rest.length <= 40;
}

function plainText(el: Element) {
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
}

function clockFrom(text: string) {
  return /\b(\d{1,2}:\d{2}(?::\d{2})?)\b/.exec(text)?.[1] ?? "";
}

export function formatDuration(raw: string) {
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(raw.trim());
  if (!iso) return clockFrom(raw);
  let seconds = Math.round(Number(iso[3] || 0));
  let minutes = Number(iso[2] || 0);
  let hours = Number(iso[1] || 0);
  minutes += Math.floor(seconds / 60);
  seconds %= 60;
  hours += Math.floor(minutes / 60);
  minutes %= 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function hasSizedCandidate(el: Element) {
  const values = [el.getAttribute("srcset"), el.getAttribute("data-srcset")];
  const picture = el.closest("picture");
  if (picture) {
    for (const source of picture.querySelectorAll("source")) {
      values.push(source.getAttribute("srcset"), source.getAttribute("data-srcset"));
    }
  }
  return values.some((value) => srcsetCandidates(value).some((item) => item.width >= 200 && !isPlaceholder(item.url)));
}

function srcsetCandidates(srcset: string | null) {
  if (!srcset) return [];
  const found: { url: string; width: number }[] = [];
  const described = /(\S+)\s+(\d+(?:\.\d+)?)([wx])/g;
  let match: RegExpExecArray | null;
  let consumed = 0;
  while ((match = described.exec(srcset))) {
    const url = match[1].replace(/^,+/, "");
    const size = Number(match[2]);
    found.push({ url, width: match[3] === "w" ? size : size * 1000 });
    consumed = described.lastIndex;
  }
  const rest = srcset.slice(consumed);
  if (!rest.includes(",")) {
    const url = rest.trim().split(/\s+/)[0]?.replace(/^,+/, "");
    if (url && !found.some((item) => item.url === url)) found.push({ url, width: 0 });
    return found;
  }
  for (const part of rest.split(",")) {
    const url = part.trim().split(/\s+/)[0];
    if (url && !found.some((item) => item.url === url)) found.push({ url, width: 0 });
  }
  return found;
}

function isPlaceholder(url: string) {
  if (!url || url === "null" || url.startsWith("about:")) return true;
  if (/\.svg(?:$|\?)/i.test(url) || url.startsWith("data:image/svg")) return true;
  if (url.startsWith("data:image/")) {
    const payload = url.split(",")[1] ?? "";
    return payload.length < 133;
  }
  return false;
}

function isJunk(el: Element) {
  const hint = `${el.getAttribute("class") ?? ""} ${el.getAttribute("id") ?? ""}`.toLowerCase();
  return /share|social|subscribe|newsletter|related|recommend|comment|popup|modal|advert|\bad-|adsbygoogle/.test(hint);
}

function sameResource(left: string, right: string) {
  const a = absoluteHttp(left, "https://local.invalid/");
  const b = absoluteHttp(right, "https://local.invalid/");
  if (!a || !b) return false;
  return a.hostname === b.hostname && a.pathname === b.pathname;
}

function absoluteUrl(raw: string, baseUrl: string) {
  if (!raw) return "";
  if (raw.startsWith("data:image/")) return raw;
  return absoluteHttp(raw, baseUrl)?.toString() ?? "";
}

function absoluteHttp(raw: string, baseUrl: string) {
  if (!raw) return null;
  try {
    const url = new URL(raw, baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

function withoutAutoplay(url: URL) {
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase() === "autoplay") url.searchParams.delete(key);
  }
  return url.toString();
}

function imageFromSrc(key: string, alt: string, src: string, baseUrl: string): PendingImage | null {
  if (src.startsWith("media:") || /^img-\d+$/.test(src)) return { key: src.replace(/^media:/, ""), alt };
  if (src.startsWith("data:image/")) {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([a-zA-Z0-9+/=\s]+)$/.exec(src);
    if (!match || match[1] === "image/svg+xml") return null;
    const bytes = Buffer.from(match[2], "base64");
    if (bytes.length < 100 || bytes.length > 8 * 1024 * 1024) return null;
    return { key, alt, bytes, contentType: match[1] };
  }
  const url = absoluteHttp(src, baseUrl);
  if (!url) return null;
  return { key, alt, remoteUrl: url.toString() };
}
