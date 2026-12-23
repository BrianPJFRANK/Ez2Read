"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { Block, Highlight, Mark, Note } from "@/lib/types";
import { findCompactRange, locateQuote } from "@/lib/text-match";
import { useI18n } from "@/components/LanguageProvider";

export type PdfFocus = { blockId: string; start: number | null; end: number | null };

export type PdfSelection = {
  blockId: string;
  start: number;
  end: number;
  quote: string;
  x: number;
  y: number;
  copyOnly: boolean;
};

type Props = {
  documentId: string;
  zoom: number;
  erasing: boolean;
  blocks: Block[];
  highlights: Highlight[];
  marks: Mark[];
  notes: Note[];
  focus: PdfFocus | null;
  readerRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (selection: PdfSelection | null) => void;
  onNoteHover: (bubble: { content: string; x: number; y: number } | null) => void;
};

const CATEGORY_COLOR: Record<string, string> = {
  claim: "rgba(252, 211, 77, 0.55)",
  evidence: "rgba(147, 197, 253, 0.55)",
  definition: "rgba(134, 239, 172, 0.55)",
  conclusion: "rgba(216, 180, 254, 0.55)",
};

type Paint = { text: string; color: string; note?: string; focus?: boolean; markId?: string };

type Box = {
  key: string;
  left: number;
  top: number;
  width: number;
  height: number;
  color: string;
  note?: string;
  focus?: boolean;
  markId?: string;
};

export function PdfReader({ documentId, zoom, erasing, blocks, highlights, marks, notes, focus, readerRef, onSelect, onNoteHover }: Props) {
  const { t } = useI18n();
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState(false);
  const dragAnchor = useRef<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectionPaintRef = useRef<HTMLDivElement>(null);
  const dragSelect = useRef<{ anchor: { node: Text; offset: number } | null } | null>(null);
  const customDragged = useRef(false);
  const erasingRef = useRef(erasing);
  erasingRef.current = erasing;

  // Custom drag selection: native hit-testing against the absolutely
  // positioned text layer is unreliable — a pointer in any blank area (line
  // margins, gaps between lines) jumps the selection to a faraway DOM
  // position. Instead we hit-test the pointer against the measured line and
  // span geometry and move the selection ourselves; blank areas simply keep
  // the previous focus, so a shaky drag never selects unintended text.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onMouseDown = (event: MouseEvent) => {
      // Keep native double/triple-click and shift-click behaviour.
      if (event.button !== 0 || event.detail > 1 || event.shiftKey || erasingRef.current) return;
      const target = event.target;
      if (!(target instanceof Element) || !target.closest(".textLayer")) return;
      // Preventing the mousedown default stops the browser's own drag
      // selection; mouseup still fires, so the selection menu flow is intact.
      event.preventDefault();
      const selection = window.getSelection();
      if (!selection) return;
      const caret = caretFromPoint(root, event.clientX, event.clientY);
      if (caret) selection.setBaseAndExtent(caret.node, caret.offset, caret.node, caret.offset);
      else selection.removeAllRanges();
      dragSelect.current = { anchor: caret };
    };
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragSelect.current;
      if (!drag) return;
      if (!(event.buttons & 1)) {
        dragSelect.current = null;
        return;
      }
      const caret = caretFromPoint(root, event.clientX, event.clientY);
      if (!caret) return; // blank area: freeze the selection where it was
      const selection = window.getSelection();
      if (!selection) return;
      if (!drag.anchor) {
        drag.anchor = caret;
        selection.setBaseAndExtent(caret.node, caret.offset, caret.node, caret.offset);
      } else {
        selection.setBaseAndExtent(drag.anchor.node, drag.anchor.offset, caret.node, caret.offset);
      }
      customDragged.current = true;
    };
    const onPointerUp = () => {
      dragSelect.current = null;
    };
    root.addEventListener("mousedown", onMouseDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      root.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
    // The root div only renders once the PDF has loaded.
  }, [pdf]);

  useEffect(() => {
    let cancelled = false;
    let loading: { destroy: () => Promise<void> } | null = null;
    setPdf(null);
    setError(false);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const task = pdfjs.getDocument({ url: `/api/documents/${documentId}/file` });
        loading = task;
        const doc = await task.promise;
        if (cancelled) {
          await doc.destroy();
          return;
        }
        setPdf(doc);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
      void loading?.destroy().catch(() => undefined);
    };
  }, [documentId]);

  useEffect(() => {
    const paint = () => {
      const host = selectionPaintRef.current;
      const root = rootRef.current;
      if (!host || !root) return;
      host.replaceChildren();
      for (const box of selectionBoxes(root)) {
        const mark = document.createElement("div");
        mark.style.position = "absolute";
        mark.style.left = `${box.left}px`;
        mark.style.top = `${box.top}px`;
        mark.style.width = `${box.width}px`;
        mark.style.height = `${box.height}px`;
        mark.style.background = "rgba(0, 0, 255, 0.18)";
        host.appendChild(mark);
      }
    };
    document.addEventListener("selectionchange", paint);
    return () => document.removeEventListener("selectionchange", paint);
  }, []);

  function onPointerDown(event: React.PointerEvent) {
    if (event.button !== 0 || !(event.target instanceof Element) || !event.target.closest(".textLayer")) {
      dragAnchor.current = null;
      return;
    }
    dragAnchor.current = { x: event.clientX, y: event.clientY };
  }

  function onMouseUp(event: React.MouseEvent) {
    const anchor = dragAnchor.current;
    dragAnchor.current = null;
    if (erasing) return;
    const selection = window.getSelection();
    // Custom drags already land exactly on glyphs — trimming would undo that.
    const skipTrim = customDragged.current;
    customDragged.current = false;
    if (selection && anchor && event.button === 0 && !skipTrim && Math.hypot(event.clientX - anchor.x, event.clientY - anchor.y) >= 4) {
      trimSelectionToCenters(selection, anchor, { x: event.clientX, y: event.clientY });
    }
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      onSelect(null);
      return;
    }
    const pageEl = (event.target as HTMLElement).closest("[data-pdf-page]");
    const page = Number(pageEl?.getAttribute("data-pdf-page") ?? "0");
    const raw = selection.toString();
    if (!raw.trim()) {
      onSelect(null);
      return;
    }
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const located = page ? locateQuote(blocks, page, raw) : null;
    if (!located) {
      onSelect({ blockId: "", start: 0, end: 0, quote: raw.trim(), x: rect.left + rect.width / 2, y: rect.top, copyOnly: true });
      return;
    }
    onSelect({ ...located, x: rect.left + rect.width / 2, y: rect.top, copyOnly: false });
  }

  if (error) return <p className="text-center text-sm text-neutral-500">{t("pdfLoadFailed")}</p>;
  if (!pdf) return <p className="text-center text-sm text-neutral-500">{t("pdfLoading")}</p>;

  return (
    <div ref={rootRef} data-pdf-root className="relative flex w-full flex-col gap-4" onPointerDown={onPointerDown} onMouseUp={onMouseUp}>
      {Array.from({ length: pdf.numPages }, (_, index) => (
        <PdfPage
          key={`${documentId}-${index + 1}`}
          pdf={pdf}
          pageNumber={index + 1}
          zoom={zoom}
          paints={paintsForPage(blocks, highlights, marks, notes, focus, index + 1)}
          erasing={erasing}
          readerRef={readerRef}
          focused={blocks.find((block) => block.id === focus?.blockId)?.page === index + 1}
          onNoteHover={onNoteHover}
        />
      ))}
      <div ref={selectionPaintRef} className="pointer-events-none absolute inset-0 z-[3]" />
    </div>
  );
}

function paintsForPage(blocks: Block[], highlights: Highlight[], marks: Mark[], notes: Note[], focus: PdfFocus | null, page: number): Paint[] {
  const onPage = new Set(blocks.filter((block) => block.page === page).map((block) => block.id));
  const paints: Paint[] = [];
  for (const highlight of highlights) {
    if (!onPage.has(highlight.blockId) || !highlight.quote) continue;
    const mark = marks.find((item) => item.blockId === highlight.blockId && item.start < highlight.end && item.end > highlight.start && item.color);
    paints.push({ text: highlight.quote, color: mark?.color ?? CATEGORY_COLOR[highlight.category] ?? "rgba(253, 230, 138, 0.55)" });
  }
  for (const mark of marks) {
    if (!onPage.has(mark.blockId) || !mark.color || !mark.quote) continue;
    paints.push({ text: mark.quote, color: mark.color, markId: mark.id });
  }
  for (const note of notes) {
    if (!onPage.has(note.blockId) || !note.quote) continue;
    paints.push({ text: note.quote, color: "transparent", note: note.content });
  }
  if (focus?.start != null && focus.end != null) {
    const block = blocks.find((item) => item.id === focus.blockId && item.page === page);
    if (block) paints.push({ text: block.text.slice(focus.start, focus.end), color: "rgba(120, 120, 120, 0.35)", focus: true });
  }
  return paints;
}

function PdfPage({
  pdf,
  pageNumber,
  zoom,
  paints,
  erasing,
  readerRef,
  focused,
  onNoteHover,
}: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  paints: Paint[];
  erasing: boolean;
  readerRef: React.RefObject<HTMLDivElement | null>;
  focused: boolean;
  onNoteHover: Props["onNoteHover"];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [aspect, setAspect] = useState(1 / 1.414);
  const [width, setWidth] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const paintKey = useMemo(() => paints.map((paint) => `${paint.focus ? "f" : ""}${paint.color}|${paint.note ?? ""}|${paint.text}`).join("\n"), [paints]);

  useEffect(() => {
    let cancelled = false;
    pdf.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const viewport = page.getViewport({ scale: 1 });
      setAspect(viewport.width / viewport.height);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pdf, pageNumber]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setVisible(true);
    }, { root: readerRef.current, rootMargin: "900px 0px" });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [readerRef]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new ResizeObserver(() => setWidth(Math.round(wrap.clientWidth)));
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [zoom]);

  useEffect(() => {
    if (!visible || width < 8) return;
    const canvas = canvasRef.current;
    const layer = layerRef.current;
    if (!canvas || !layer) return;
    const job: { cancelled: boolean; render: RenderTask | null; text: { cancel: () => void } | null } = { cancelled: false, render: null, text: null };

    (async () => {
      const pdfjs = await import("pdfjs-dist");
      const page = await pdf.getPage(pageNumber);
      if (job.cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / base.width });
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      const pixelRatio = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * pixelRatio);
      canvas.height = Math.floor(viewport.height * pixelRatio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const pageEl = wrapRef.current;
      pageEl?.style.setProperty("--scale-factor", String(viewport.scale));
      layer.replaceChildren();
      layer.style.width = `${viewport.width}px`;
      layer.style.height = `${viewport.height}px`;
      job.render = page.render({
        canvasContext: context,
        viewport,
        transform: pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0],
      });
      try {
        await job.render.promise;
      } catch {
        return;
      }
      if (job.cancelled) return;
      const textContent = await page.getTextContent();
      if (job.cancelled) return;
      const textLayer = new pdfjs.TextLayer({ textContentSource: textContent, container: layer, viewport });
      job.text = textLayer;
      layer.style.width = `${viewport.width}px`;
      layer.style.height = `${viewport.height}px`;
      await textLayer.render();
      if (job.cancelled || !wrapRef.current) return;
      setBoxes(measureBoxes(layer, wrapRef.current, paints));
    })().catch(() => undefined);

    return () => {
      job.cancelled = true;
      job.render?.cancel();
      job.text?.cancel();
    };
  }, [visible, pdf, pageNumber, width, paintKey]);

  useLayoutEffect(() => {
    if (!focused) return;
    const pageEl = wrapRef.current;
    const scroller = scrollParent(pageEl);
    if (!scroller || !pageEl) return;
    const marked = pageEl.querySelectorAll("[data-pdf-focus]");
    const rect = marked.length ? unionRects(marked) : pageEl.getBoundingClientRect();
    const mid = (rect.top + rect.bottom) / 2;
    const viewMid = scroller.getBoundingClientRect().top + scroller.clientHeight / 2;
    if (Math.abs(mid - viewMid) > 8) scroller.scrollTop += mid - viewMid;
  }, [focused, boxes]);

  return (
    <div
      ref={wrapRef}
      id={`pdf-page-${pageNumber}`}
      data-pdf-page={pageNumber}
      className="relative mx-auto bg-white shadow-sm [direction:ltr]"
      style={{ width: `${Math.round(zoom * 100)}%`, aspectRatio: String(aspect) }}
    >
      {visible && (
        <>
          <canvas ref={canvasRef} className="block" />
          <div ref={layerRef} className="textLayer" />
          {boxes.map((box) => (
            <div
              key={box.key}
              data-pdf-focus={box.focus ? "" : undefined}
              data-mark-id={box.markId || undefined}
              className={`absolute ${erasing && box.markId ? "pointer-events-auto" : box.note ? "border-b-2 border-dotted border-neutral-700" : "pointer-events-none"}`}
              style={{
                left: box.left,
                top: box.top,
                width: box.width,
                height: box.height,
                background: box.color,
                mixBlendMode: box.focus || box.note ? undefined : "multiply",
                zIndex: erasing && box.markId ? 20 : 1,
              }}
              onMouseEnter={box.note ? (event) => onNoteHover({ content: box.note ?? "", x: event.clientX, y: event.clientY }) : undefined}
              onMouseLeave={box.note ? () => onNoteHover(null) : undefined}
            />
          ))}
        </>
      )}
    </div>
  );
}

function measureBoxes(layer: HTMLElement, page: HTMLElement, paints: Paint[]): Box[] {
  const spans: { el: HTMLElement; start: number; end: number }[] = [];
  let text = "";
  for (const el of layer.querySelectorAll("span")) {
    if (el.querySelector("span")) continue;
    const value = el.textContent ?? "";
    if (!value) continue;
    const start = text.length;
    text += value;
    spans.push({ el, start, end: text.length });
  }
  const pageRect = page.getBoundingClientRect();
  const items = spanItems(layer);
  const itemOf = new Map(items.map((item) => [item.el, item]));
  const lines = lineBands(items);
  const lineOf = new Map<HTMLElement, (typeof lines)[number]>();
  for (const line of lines) for (const el of line.spans) lineOf.set(el, line);
  const boxes: Box[] = [];
  paints.forEach((paint, paintIndex) => {
    const range = findCompactRange(text, paint.text);
    if (!range) return;
    // One entry per covered span, then merge by visual row: a paint covers
    // contiguous text, so everything on the same row becomes one box even
    // when pdf.js splits the line into word spans with wide space gaps.
    const rows: { top: number; bottom: number; left: number; right: number }[] = [];
    for (const span of spans) {
      if (span.end <= range.start || span.start >= range.end) continue;
      const line = lineOf.get(span.el);
      const item = itemOf.get(span.el);
      if (!line || !item) continue;
      const localStart = Math.max(0, range.start - span.start);
      const localEnd = Math.min(span.end - span.start, range.end - span.start);
      const rects = characterRects(span.el, localStart, localEnd);
      if (!rects.length) continue;
      const snapped = snapToInk(item, Math.min(...rects.map((rect) => rect.left)), Math.max(...rects.map((rect) => rect.right)));
      const center = (line.top + line.bottom) / 2;
      const row = rows.find((entry) => Math.abs((entry.top + entry.bottom) / 2 - center) <= Math.min(entry.bottom - entry.top, line.bottom - line.top) * 0.25);
      if (row) {
        row.top = Math.min(row.top, line.top);
        row.bottom = Math.max(row.bottom, line.bottom);
        row.left = Math.min(row.left, snapped.left);
        row.right = Math.max(row.right, snapped.right);
      } else {
        rows.push({ top: line.top, bottom: line.bottom, left: snapped.left, right: snapped.right });
      }
    }
    rows.forEach((row, piece) => {
      if (row.right - row.left < 0.5 || row.bottom - row.top < 0.5) return;
      boxes.push({
        key: `${paintIndex}-${piece}`,
        left: row.left - pageRect.left,
        top: row.top - pageRect.top,
        width: row.right - row.left,
        height: row.bottom - row.top,
        color: paint.color,
        note: paint.note,
        focus: paint.focus,
        markId: paint.markId,
      });
    });
  });
  return boxes;
}

type SpanItem = {
  el: HTMLElement;
  left: number;
  right: number;
  top: number;
  bottom: number;
  charLeft: number;
  charRight: number;
};

// Measured span geometry per text layer, cached until the canvas re-renders
// at a different size. Horizontal edges are snapped to the actual ink on the
// canvas, because some PDFs ship fonts whose text layer is stretched or
// shrunk relative to the rendered glyphs; the ink is the ground truth.
const spanItemsCache = new WeakMap<HTMLElement, { canvasWidth: number; firstSpan: HTMLSpanElement | null; items: SpanItem[] }>();

function spanItems(layer: HTMLElement): SpanItem[] {
  const page = layer.closest("[data-pdf-page]");
  const canvas = page ? page.querySelector("canvas") : null;
  const canvasWidth = canvas ? canvas.width : 0;
  const pageRect = page ? page.getBoundingClientRect() : new DOMRect();
  // The text layer is rebuilt whenever paints change (mark added/erased),
  // which replaces every span — cached geometry for removed elements is
  // useless, so validate against the layer's current first span.
  const firstSpan = layer.querySelector("span");
  const cached = spanItemsCache.get(layer);
  if (cached && cached.canvasWidth === canvasWidth && cached.firstSpan === firstSpan) {
    return cached.items.map((item) => ({
      ...item,
      left: item.left + pageRect.left,
      right: item.right + pageRect.left,
      top: item.top + pageRect.top,
      bottom: item.bottom + pageRect.top,
      charLeft: item.charLeft + pageRect.left,
      charRight: item.charRight + pageRect.left,
    }));
  }
  const measured = [...layer.querySelectorAll("span")]
    .filter((el) => !el.querySelector("span") && el.textContent)
    .map((el) => {
      const rect = el.getBoundingClientRect();
      return { el, band: charBand(el, rect), extent: charExtent(el, rect) };
    })
    .filter((item) => item.extent.right - item.extent.left > 0.2 && item.band.bottom - item.band.top > 0.2);
  const items: SpanItem[] = measured.map((item) => {
    // Ink from a neighbouring column must not leak into the scan window, so
    // cap the window at the next span's left edge on the same visual row.
    // Span left edges are reliable even when widths are stretched.
    let nextLeft = Infinity;
    for (const other of measured) {
      if (other === item || other.extent.left <= item.extent.left + 1) continue;
      // Whitespace spans have no ink to exclude, and their left edge can sit
      // inside this span's ink — capping there would truncate the scan.
      if (/^\s*$/.test(other.el.textContent ?? "")) continue;
      const overlap = Math.min(other.band.bottom, item.band.bottom) - Math.max(other.band.top, item.band.top);
      if (overlap <= Math.min(other.band.bottom - other.band.top, item.band.bottom - item.band.top) * 0.3) continue;
      if (other.extent.left < nextLeft) nextLeft = other.extent.left;
    }
    let left = item.extent.left;
    let right = item.extent.right;
    if (canvas) {
      const scanned = scanInkX(canvas, item.extent.left, Math.min(item.extent.right + 3, nextLeft - 1), item.band.top, item.band.bottom);
      // Ignore scans that land entirely outside the span's own text extent;
      // that ink belongs to a neighbour (e.g. a space span scanning the
      // previous word's last glyph).
      if (scanned && scanned.right >= item.extent.left && scanned.left <= item.extent.right) {
        left = scanned.left;
        right = scanned.right;
      }
    }
    return { el: item.el, left, right, top: item.band.top, bottom: item.band.bottom, charLeft: item.extent.left, charRight: item.extent.right };
  });
  spanItemsCache.set(layer, {
    canvasWidth,
    firstSpan,
    items: items.map((item) => ({
      ...item,
      left: item.left - pageRect.left,
      right: item.right - pageRect.left,
      top: item.top - pageRect.top,
      bottom: item.bottom - pageRect.top,
      charLeft: item.charLeft - pageRect.left,
      charRight: item.charRight - pageRect.left,
    })),
  });
  return items;
}

type LineBand = { top: number; bottom: number; left: number; right: number; members: SpanItem[] };

// Line geometry per text layer, cached like spanItems and re-offset when the
// page moves (scroll), so pointermove hit-testing stays cheap.
const lineCache = new WeakMap<HTMLElement, { canvasWidth: number; firstSpan: HTMLSpanElement | null; lines: LineBand[] }>();

function lineGeometry(layer: HTMLElement): LineBand[] {
  const page = layer.closest("[data-pdf-page]");
  const canvas = page ? page.querySelector("canvas") : null;
  const canvasWidth = canvas ? canvas.width : 0;
  const pageRect = page ? page.getBoundingClientRect() : new DOMRect();
  const firstSpan = layer.querySelector("span");
  const cached = lineCache.get(layer);
  if (cached && cached.canvasWidth === canvasWidth && cached.firstSpan === firstSpan) {
    // Coordinates are stored relative to the page; re-anchor to the page's
    // current viewport position (it moves on scroll and layout shifts).
    return cached.lines.map((line) => ({
      top: line.top + pageRect.top,
      bottom: line.bottom + pageRect.top,
      left: line.left + pageRect.left,
      right: line.right + pageRect.left,
      members: line.members.map((member) => ({
        ...member,
        left: member.left + pageRect.left,
        right: member.right + pageRect.left,
        top: member.top + pageRect.top,
        bottom: member.bottom + pageRect.top,
        charLeft: member.charLeft + pageRect.left,
        charRight: member.charRight + pageRect.left,
      })),
    }));
  }
  const lines = lineBands(spanItems(layer)).map((band) => ({
    top: band.top,
    bottom: band.bottom,
    left: Math.min(...band.members.map((member) => member.left)),
    right: Math.max(...band.members.map((member) => member.right)),
    members: band.members,
  }));
  lineCache.set(layer, {
    canvasWidth,
    firstSpan,
    lines: lines.map((line) => ({
      top: line.top - pageRect.top,
      bottom: line.bottom - pageRect.top,
      left: line.left - pageRect.left,
      right: line.right - pageRect.left,
      members: line.members.map((member) => ({
        ...member,
        left: member.left - pageRect.left,
        right: member.right - pageRect.left,
        top: member.top - pageRect.top,
        bottom: member.bottom - pageRect.top,
        charLeft: member.charLeft - pageRect.left,
        charRight: member.charRight - pageRect.left,
      })),
    })),
  });
  return lines;
}

// Caret position under a point, from measured geometry rather than the
// browser's hit-testing. Returns null over blank areas (gaps between lines,
// page margins) so the caller can leave the selection untouched.
function caretFromPoint(root: HTMLElement, x: number, y: number): { node: Text; offset: number } | null {
  for (const layer of root.querySelectorAll(".textLayer")) {
    const rect = layer.getBoundingClientRect();
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
    return caretInLayer(layer as HTMLElement, x, y);
  }
  return null;
}

function caretInLayer(layer: HTMLElement, x: number, y: number): { node: Text; offset: number } | null {
  let best: { line: LineBand; dist: number } | null = null;
  for (const line of lineGeometry(layer)) {
    if (y < line.top - 2 || y > line.bottom + 2) continue;
    const dist = x < line.left ? line.left - x : x > line.right ? x - line.right : 0;
    if (!best || dist < best.dist) best = { line, dist };
  }
  if (!best) return null;
  let span: SpanItem | null = null;
  let spanDist = Infinity;
  for (const member of best.line.members) {
    const dist = x < member.left ? member.left - x : x > member.right ? x - member.right : 0;
    if (dist < spanDist) {
      spanDist = dist;
      span = member;
    }
  }
  const node = span?.el.firstChild;
  if (!span || !node || node.nodeType !== Node.TEXT_NODE) return null;
  const text = node as Text;
  if (!text.length) return null;
  // Inverse of snapToInk: pointer x in ink space -> fraction of the span's
  // characters, then to the nearest caret offset.
  const inkWidth = span.right - span.left;
  const charWidth = span.charRight - span.charLeft;
  const fraction = inkWidth >= 0.5 ? (x - span.left) / inkWidth : charWidth > 0 ? (x - span.charLeft) / charWidth : 0;
  return { node: text, offset: Math.max(0, Math.min(text.length, Math.round(fraction * text.length))) };
}

// First and last ink column inside the given window, measured on the canvas.
function scanInkX(canvas: HTMLCanvasElement, left: number, right: number, top: number, bottom: number) {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x0 = Math.max(0, Math.floor((left - 3 - rect.left) * scaleX));
  const x1 = Math.min(canvas.width, Math.ceil((right - rect.left) * scaleX));
  const height = bottom - top;
  const y0 = Math.max(0, Math.floor((top + height * 0.2 - rect.top) * scaleY));
  const y1 = Math.min(canvas.height, Math.ceil((bottom - rect.top) * scaleY));
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  let data: Uint8ClampedArray;
  try {
    data = context.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  } catch {
    return null;
  }
  let first = -1;
  let last = -1;
  for (let x = 0; x < x1 - x0; x += 1) {
    let dark = false;
    for (let y = 0; y < y1 - y0; y += 1) {
      const index = (y * (x1 - x0) + x) * 4;
      if (data[index] < 140 && data[index + 1] < 140 && data[index + 2] < 140) {
        dark = true;
        break;
      }
    }
    if (dark) {
      if (first < 0) first = x;
      last = x;
    }
  }
  if (first < 0) return null;
  return { left: (x0 + first) / scaleX + rect.left, right: (x0 + last + 1) / scaleX + rect.left };
}

// Map a char-rect range into ink space using the span's measured correction.
function snapToInk(item: SpanItem, left: number, right: number) {
  const charWidth = item.charRight - item.charLeft;
  if (charWidth < 0.5) return { left: item.left, right: item.right };
  const scale = (item.right - item.left) / charWidth;
  return { left: item.left + (left - item.charLeft) * scale, right: item.left + (right - item.charLeft) * scale };
}

function lineBands(items: SpanItem[]) {
  // Clamp each band's bottom to the next line below it in the same column,
  // so tall glyph boxes never bleed into the following line. Cross-column
  // pairs barely overlap horizontally, so demand a real overlap.
  for (const item of items) {
    let next = Infinity;
    const need = Math.min(8, (item.right - item.left) * 0.3);
    const itemCenter = (item.top + item.bottom) / 2;
    for (const other of items) {
      if (other === item || other.top <= item.top + 1) continue;
      // Same-line runs (small-caps, sub/superscripts) sit lower or higher but
      // share the line's center band — they must not clamp each other.
      const otherCenter = (other.top + other.bottom) / 2;
      if (Math.abs(otherCenter - itemCenter) <= Math.min(other.bottom - other.top, item.bottom - item.top) * 0.25) continue;
      const overlapX = Math.min(item.right, other.right) - Math.max(item.left, other.left);
      if (overlapX < need) continue;
      if (other.top < next) next = other.top;
    }
    if (next < item.bottom) item.bottom = next;
  }
  items.sort((a, b) => a.top - b.top || a.left - b.left);
  const whitespaces = items.filter((item) => /^\s*$/.test(item.el.textContent ?? ""));
  const lines: { spans: HTMLElement[]; members: typeof items; top: number; bottom: number }[] = [];
  for (const item of items) {
    const line = lines.find((group) => {
      // Two-column pages interleave lines from each column with heavily
      // overlapping vertical bands, so compare band centers instead of
      // raw overlap, and still require a horizontal connection.
      const groupCenter = (group.top + group.bottom) / 2;
      const itemCenter = (item.top + item.bottom) / 2;
      const tolerance = Math.min(group.bottom - group.top, item.bottom - item.top) * 0.25;
      if (Math.abs(groupCenter - itemCenter) > tolerance) return false;
      if (group.members.some((member) => member.left <= item.right + 6 && item.left <= member.right + 6)) return true;
      // Justified text can leave word gaps wider than a column gutter, so a
      // wide gap only counts as a line break when no whitespace span sits in
      // it — gutters never contain spans.
      const groupLeft = Math.min(...group.members.map((member) => member.left));
      const groupRight = Math.max(...group.members.map((member) => member.right));
      const gap = item.left >= groupRight - 0.5 ? [groupRight, item.left] : item.right <= groupLeft + 0.5 ? [item.right, groupLeft] : null;
      if (!gap || gap[1] - gap[0] > 30) return false;
      return whitespaces.some((space) => {
        if (space.right < gap[0] - 1 || space.left > gap[1] + 1) return false;
        const spaceCenter = (space.top + space.bottom) / 2;
        return Math.abs(spaceCenter - itemCenter) <= tolerance;
      });
    });
    if (line) {
      line.spans.push(item.el);
      line.members.push(item);
      line.top = Math.min(line.top, item.top);
      line.bottom = Math.max(line.bottom, item.bottom);
    } else {
      lines.push({ spans: [item.el], members: [item], top: item.top, bottom: item.bottom });
    }
  }
  lines.sort((a, b) => a.top - b.top);
  return lines;
}

function charBand(el: HTMLElement, bounds: DOMRect) {
  const node = el.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE || !node.textContent) return { top: bounds.top, bottom: bounds.bottom };
  const range = document.createRange();
  range.setStart(node, 0);
  range.setEnd(node, Math.min(1, node.textContent.length));
  const rect = [...range.getClientRects()].find((item) => item.width > 0.1 && item.height > 0.1);
  if (!rect) return { top: bounds.top, bottom: bounds.bottom };
  return { top: rect.top, bottom: rect.bottom };
}

// Some PDFs emit span boxes far wider than their glyphs, so horizontal
// decisions (column overlap, line adjacency) must use the glyph extent.
function charExtent(el: HTMLElement, bounds: DOMRect) {
  const node = el.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE || !node.textContent) return { left: bounds.left, right: bounds.right };
  const range = document.createRange();
  range.setStart(node, 0);
  range.setEnd(node, node.textContent.length);
  const rects = [...range.getClientRects()].filter((item) => item.width > 0.1 && item.height > 0.1);
  if (!rects.length) return { left: bounds.left, right: bounds.right };
  return {
    left: Math.min(...rects.map((item) => item.left)),
    right: Math.max(...rects.map((item) => item.right)),
  };
}

function characterRects(el: HTMLElement, start: number, end: number) {
  const node = el.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE || end <= start) return [clippedBounds(el)];
  const length = node.textContent?.length ?? 0;
  const range = document.createRange();
  range.setStart(node, Math.min(start, length));
  range.setEnd(node, Math.min(end, length));
  const rects = [...range.getClientRects()].filter((rect) => rect.width > 0.2 && rect.height > 0.2);
  const bounds = clippedBounds(el);
  const clipped = (rects.length ? rects : [el.getBoundingClientRect()]).map((rect) => intersectRect(rect, bounds)).filter((rect): rect is DOMRect => !!rect);
  return clipped.length ? clipped : [bounds];
}

function clippedBounds(el: HTMLElement) {
  return el.getBoundingClientRect();
}

function selectionBoxes(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return [];
  const range = selection.getRangeAt(0);
  const ancestor = range.commonAncestorContainer;
  if (!root.contains(ancestor)) return [];
  const scope = ancestor.nodeType === Node.ELEMENT_NODE ? ancestor : ancestor.parentElement;
  if (!scope) return [];
  const rootRect = root.getBoundingClientRect();
  const selected: { el: HTMLElement; text: Text; start: number; end: number }[] = [];
  const layers = new Set<HTMLElement>();
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE && range.intersectsNode(node)) {
      const text = node as Text;
      const span = text.parentElement;
      const layer = span?.closest(".textLayer");
      if (span && layer instanceof HTMLElement) {
        const start = text === range.startContainer ? range.startOffset : 0;
        const end = text === range.endContainer ? range.endOffset : text.length;
        if (end > start) {
          selected.push({ el: span, text, start, end });
          layers.add(layer);
        }
      }
    }
    node = walker.nextNode();
  }
  if (!selected.length) return [];
  const lineOf = new Map<HTMLElement, { top: number; bottom: number }>();
  const itemOf = new Map<HTMLElement, SpanItem>();
  for (const layer of layers) {
    const items = spanItems(layer);
    for (const item of items) itemOf.set(item.el, item);
    for (const line of lineBands(items)) for (const el of line.spans) lineOf.set(el, line);
  }
  // One box per visual line: contiguous selections cover the spaces between
  // words, and line grouping already keeps columns apart, so per-line extents
  // give continuous bars that start and end exactly at the selected glyphs.
  const perLine = new Map<{ top: number; bottom: number }, { left: number; right: number }>();
  const measure = document.createRange();
  for (const item of selected) {
    const line = lineOf.get(item.el);
    const spanItem = itemOf.get(item.el);
    if (!line || !spanItem) continue;
    measure.setStart(item.text, item.start);
    measure.setEnd(item.text, item.end);
    const rects = [...measure.getClientRects()].filter((rect) => rect.width > 0.3 && rect.height > 0.3);
    if (!rects.length) continue;
    const snapped = snapToInk(spanItem, Math.min(...rects.map((rect) => rect.left)), Math.max(...rects.map((rect) => rect.right)));
    const entry = perLine.get(line);
    if (entry) {
      entry.left = Math.min(entry.left, snapped.left);
      entry.right = Math.max(entry.right, snapped.right);
    } else {
      perLine.set(line, { left: snapped.left, right: snapped.right });
    }
  }
  const boxes: { left: number; top: number; width: number; height: number }[] = [];
  for (const [line, extent] of perLine) {
    if (extent.right - extent.left < 0.5 || line.bottom - line.top < 0.5) continue;
    boxes.push({
      left: extent.left - rootRect.left,
      top: line.top - rootRect.top,
      width: extent.right - extent.left,
      height: line.bottom - line.top,
    });
  }
  return boxes;
}

function intersectRect(rect: DOMRect, bounds: DOMRect) {
  const left = Math.max(rect.left, bounds.left);
  const top = Math.max(rect.top, bounds.top);
  const right = Math.min(rect.right, bounds.right);
  const bottom = Math.min(rect.bottom, bounds.bottom);
  if (right - left < 0.5 || bottom - top < 0.5) return null;
  return new DOMRect(left, top, right - left, bottom - top);
}

function trimSelectionToCenters(selection: Selection, anchor: { x: number; y: number }, focus: { x: number; y: number }) {
  if (selection.rangeCount === 0 || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const root = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
    ? range.commonAncestorContainer
    : range.commonAncestorContainer.parentElement;
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const chars: { node: Text; offset: number; cx: number; cy: number; height: number }[] = [];
  const measure = document.createRange();
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE && range.intersectsNode(node)) {
      const text = node as Text;
      const start = text === range.startContainer ? range.startOffset : 0;
      const end = text === range.endContainer ? range.endOffset : text.length;
      for (let offset = start; offset < end; offset += 1) {
        measure.setStart(text, offset);
        measure.setEnd(text, offset + 1);
        const rect = [...measure.getClientRects()].find((item) => item.width > 0.2 && item.height > 0.2);
        if (!rect) continue;
        chars.push({ node: text, offset, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2, height: rect.height });
      }
    }
    node = walker.nextNode();
  }
  let start = 0;
  while (start < chars.length && !centerInsideDrag(chars[start], anchor, focus)) start += 1;
  let end = chars.length - 1;
  while (end >= start && !centerInsideDrag(chars[end], anchor, focus)) end -= 1;
  selection.removeAllRanges();
  if (start > end) return;
  const next = document.createRange();
  next.setStart(chars[start].node, chars[start].offset);
  next.setEnd(chars[end].node, chars[end].offset + 1);
  selection.addRange(next);
}

function centerInsideDrag(char: { cx: number; cy: number; height: number }, anchor: { x: number; y: number }, focus: { x: number; y: number }) {
  const band = Math.max(char.height, 8);
  if (Math.abs(anchor.y - focus.y) <= band) {
    return Math.abs(char.cy - (anchor.y + focus.y) / 2) <= band && char.cx >= Math.min(anchor.x, focus.x) - 1 && char.cx <= Math.max(anchor.x, focus.x) + 1;
  }
  const downward = focus.y >= anchor.y;
  const startY = downward ? anchor.y : focus.y;
  const endY = downward ? focus.y : anchor.y;
  const startX = downward ? anchor.x : focus.x;
  const endX = downward ? focus.x : anchor.x;
  if (char.cy < startY - band || char.cy > endY + band) return false;
  const onStart = char.cy <= startY + band;
  const onEnd = char.cy >= endY - band;
  if (onStart && !onEnd) return char.cx >= startX - 1;
  if (onEnd && !onStart) return char.cx <= endX + 1;
  if (onStart && onEnd) return char.cx >= Math.min(startX, endX) - 1 && char.cx <= Math.max(startX, endX) + 1;
  return true;
}

function scrollParent(start: HTMLElement | null) {
  let node = start?.parentElement ?? null;
  while (node) {
    const style = getComputedStyle(node);
    if ((style.overflowY === "auto" || style.overflowY === "scroll") && node.scrollHeight > node.clientHeight + 2) return node;
    node = node.parentElement;
  }
  return null;
}

function unionRects(nodes: NodeListOf<Element>) {
  const rects = [...nodes].map((node) => node.getBoundingClientRect());
  return {
    top: Math.min(...rects.map((rect) => rect.top)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  };
}
