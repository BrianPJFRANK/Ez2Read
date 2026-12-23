"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type UIEvent } from "react";
import { useI18n } from "@/components/LanguageProvider";

type Props = {
  className?: string;
  children: ReactNode;
  onScroll?: (event: UIEvent<HTMLDivElement>) => void;
};

export const OverlayScroll = forwardRef<HTMLDivElement, Props>(function OverlayScroll({ className, children, onScroll }, forwarded) {
  const { t } = useI18n();
  const inner = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwarded, () => inner.current as HTMLDivElement);
  const hovering = useRef(false);
  const dragging = useRef(false);
  const timer = useRef<number>(0);
  const [thumb, setThumb] = useState({ height: 0, top: 0, width: 0, left: 0, opacity: 0 });

  function measure(reveal: boolean) {
    const el = inner.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight, scrollLeft, scrollWidth, clientWidth } = el;
    const showY = scrollHeight > clientHeight + 1;
    const showX = scrollWidth > clientWidth + 1;
    const height = showY ? Math.max(28, (clientHeight / scrollHeight) * clientHeight) : 0;
    const maxTop = Math.max(0, clientHeight - height);
    const top = showY && scrollHeight !== clientHeight ? (scrollTop / (scrollHeight - clientHeight)) * maxTop : 0;
    const width = showX ? Math.max(28, (clientWidth / scrollWidth) * clientWidth) : 0;
    const maxLeft = Math.max(0, clientWidth - width);
    const left = showX && scrollWidth !== clientWidth ? (scrollLeft / (scrollWidth - clientWidth)) * maxLeft : 0;
    const opacity = reveal || hovering.current || dragging.current ? 1 : 0;
    setThumb((current) => (
      current.height === height && current.top === top && current.width === width && current.left === left && current.opacity === opacity
        ? current
        : { height, top, width, left, opacity }
    ));
    if (reveal && !hovering.current && !dragging.current) {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (!hovering.current && !dragging.current) setThumb((current) => ({ ...current, opacity: 0 }));
      }, 700);
    }
  }

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(() => measure(false));
    const scan = (node: Element) => {
      observer.observe(node);
      for (const child of node.children) scan(child);
    };
    scan(el);
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node instanceof Element) scan(node);
        });
      }
      measure(false);
    });
    mutations.observe(el, { childList: true, subtree: true });
    measure(false);
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, []);

  function dragX(event: ReactPointerEvent) {
    const el = inner.current;
    if (!el) return;
    event.preventDefault();
    event.stopPropagation();
    dragging.current = true;
    const startX = event.clientX;
    const startLeft = el.scrollLeft;
    const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
    const thumbWidth = Math.max(28, (el.clientWidth / el.scrollWidth) * el.clientWidth);
    const track = Math.max(1, el.clientWidth - thumbWidth);
    function move(e: PointerEvent) {
      if (!el) return;
      el.scrollLeft = startLeft + ((e.clientX - startX) / track) * maxScroll;
    }
    function up() {
      dragging.current = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!hovering.current) measure(false);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <div
      className={`relative min-h-0 ${className ?? ""}`}
      onMouseEnter={() => {
        hovering.current = true;
        measure(true);
      }}
      onMouseLeave={() => {
        hovering.current = false;
        if (!dragging.current) setThumb((current) => ({ ...current, opacity: 0 }));
      }}
    >
      <div
        ref={inner}
        onScroll={(event) => {
          measure(true);
          onScroll?.(event);
        }}
        className="h-full overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {thumb.height > 0 && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 right-0 w-1.5 rounded-full bg-neutral-500/45 transition-opacity duration-200 dark:bg-neutral-300/45"
          style={{ height: thumb.height, transform: `translateY(${thumb.top}px)`, opacity: thumb.opacity }}
        />
      )}
      {thumb.width > 0 && (
        <div
          role="scrollbar"
          aria-orientation="horizontal"
          aria-label={t("scrollHorizontal")}
          onPointerDown={dragX}
          className={`absolute bottom-0 left-0 z-10 h-1.5 cursor-ew-resize rounded-full bg-neutral-500/45 transition-opacity duration-200 dark:bg-neutral-300/45 ${thumb.opacity > 0 ? "" : "pointer-events-none"}`}
          style={{ width: thumb.width, transform: `translateX(${thumb.left}px)`, opacity: thumb.opacity }}
        />
      )}
    </div>
  );
});
