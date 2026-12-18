"use client";

import { useEffect, useLayoutEffect, useRef, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import type { DocumentListItem, Settings, DocumentRow, Block, Analysis, Highlight, Note, Mark, SummaryLanguage } from "@/lib/types";
import { OverlayScroll } from "@/components/OverlayScroll";
import { PdfReader } from "@/components/PdfReader";
import { ReaderArticle } from "@/components/ReaderArticle";

const CATEGORIES = [
  { key: "claim", label: "論點", color: "bg-amber-200/60" },
  { key: "evidence", label: "證據", color: "bg-blue-200/60" },
  { key: "definition", label: "定義", color: "bg-green-200/60" },
  { key: "conclusion", label: "結論", color: "bg-purple-200/60" },
] as const;

const FONT_SIZES = [14, 16, 18, 20, 22];

const MARK_COLORS = ["#fde68a", "#bbf7d0", "#bfdbfe", "#fbcfe8", "#ddd6fe"];
const WEIGHTS = [
  { value: 400, label: "常規" },
  { value: 500, label: "中等" },
  { value: 700, label: "粗體" },
] as const;

type FocusTarget = { blockId: string; start: number | null; end: number | null };
type SelectionMenu = { blockId: string; start: number; end: number; quote: string; x: number; y: number; copyOnly?: boolean };
type FrameBox = { top: number; left: number; width: number; height: number };
type FrameBand = { top: number; height: number };

function monthLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function groupLibrary(docs: DocumentListItem[]) {
  const groups: { month: string; items: DocumentListItem[] }[] = [];
  const sorted = [...docs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  for (const item of sorted) {
    const month = monthLabel(item.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.month === month) last.items.push(item);
    else groups.push({ month, items: [item] });
  }
  return groups;
}

function SelectIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
      <path strokeLinecap="round" strokeWidth={1.75} d="M9 6h11M9 12h11M9 18h11M5 6h.01M5 12h.01M5 18h.01" />
    </svg>
  );
}

function LibraryRow({
  item,
  active,
  selecting,
  selected,
  renaming,
  renameText,
  onRenameText,
  onRenameCommit,
  onRenameCancel,
  onOpen,
  onToggle,
  onMenu,
}: {
  item: DocumentListItem;
  active: boolean;
  selecting: boolean;
  selected: boolean;
  renaming: boolean;
  renameText: string;
  onRenameText: (value: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
  onOpen: () => void;
  onToggle: () => void;
  onMenu: (x: number, y: number) => void;
}) {
  return (
    <div className="group relative mb-0.5 flex items-center">
      <span className={`overflow-hidden transition-all duration-200 ${selecting ? "mr-1 w-5 opacity-100" : "w-0 opacity-0"}`}>
        <CheckCircle selected={selected} onClick={onToggle} label="選取" />
      </span>
      {renaming ? (
        <input
          value={renameText}
          onChange={(event) => onRenameText(event.target.value)}
          onBlur={onRenameCommit}
          onKeyDown={(event) => {
            if (event.key === "Enter") onRenameCommit();
            if (event.key === "Escape") onRenameCancel();
          }}
          autoFocus
          className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-base leading-snug text-neutral-900 focus:outline-none dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100"
        />
      ) : (
        <button
          type="button"
          title={item.title}
          onClick={selecting ? onToggle : onOpen}
          className={`min-w-0 flex-1 truncate rounded-lg py-2 text-left text-base leading-snug transition-all ${selecting ? "px-2" : "px-3 group-hover:pr-8"} ${active ? "bg-indigo-50 text-neutral-900 dark:bg-neutral-800 dark:text-white" : "text-neutral-800 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-900"}`}
        >
          {item.title}
        </button>
      )}
      {!selecting && !renaming && (
        <button
          type="button"
          aria-label="更多"
          onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            onMenu(rect.left, rect.bottom);
          }}
          className="absolute right-1 hidden rounded px-1.5 text-lg leading-none text-neutral-500 group-hover:block hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          ⋯
        </button>
      )}
    </div>
  );
}

function CheckCircle({ selected, onClick, label }: { selected: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`flex h-4 w-4 items-center justify-center rounded-full border ${selected ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-400 bg-transparent text-transparent"}`}
    >
      <svg className="h-2.5 w-2.5" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2">
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 6.2l2.2 2.2 4.8-5" />
      </svg>
    </button>
  );
}

function PinIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 4h6l-1 6 3 3v1H7v-1l3-3-1-6zM12 14v6" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M9 7V5h6v2M8 7l1 13h6l1-13" />
    </svg>
  );
}

function ZoomOutIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <circle cx="10" cy="10" r="6" />
      <path strokeLinecap="round" d="M7.5 10h5M14.2 14.2L19 19" />
    </svg>
  );
}

function ZoomInIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <circle cx="10" cy="10" r="6" />
      <path strokeLinecap="round" d="M10 7.5v5M7.5 10h5M14.2 14.2L19 19" />
    </svg>
  );
}

function EraserIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h8" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.2 4.8l4 4L10 18H6.2L3.8 15.6 15.2 4.8z" />
      <path strokeLinecap="round" d="M12.2 7.8l4 4" />
    </svg>
  );
}

function clampZoom(value: number) {
  return Math.min(2, Math.max(0.6, Math.round(value * 100) / 100));
}

function Menu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: { label: string; onClick: () => void; danger?: boolean }[];
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    if (rect.right > window.innerWidth - 8) dx = window.innerWidth - 8 - rect.right;
    if (rect.left + dx < 8) dx = 8 - rect.left;
    if (rect.bottom > window.innerHeight - 8) dy = window.innerHeight - 8 - rect.bottom;
    if (rect.top + dy < 8) dy = 8 - rect.top;
    setOffset({ x: dx, y: dy });
  }, [x, y]);
  return (
    <>
      <button type="button" aria-label="關閉選單" className="fixed inset-0 z-40 cursor-default" onClick={onClose} />
      <div ref={menuRef} className="fixed z-50 min-w-32 overflow-hidden rounded-xl border border-neutral-200 bg-white py-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900" style={{ left: x + offset.x, top: y + offset.y }}>
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => {
              item.onClick();
              onClose();
            }}
            className={`block w-full px-3 py-2 text-left text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 ${item.danger ? "text-red-600" : "text-neutral-800 dark:text-neutral-100"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const docId = searchParams.get("doc");

  const [documents, setDocuments] = useState<DocumentListItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [doc, setDoc] = useState<DocumentRow | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState<{ current: number; total: number } | null>(null);
  const [selectedHighlight, setSelectedHighlight] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<{ blockId: string; quote: string; x: number; y: number } | null>(null);
  const [noteText, setNoteText] = useState("");
  const [fontSize, setFontSize] = useState(18);
  const [viewZoom, setViewZoom] = useState(1);
  const [erasing, setErasing] = useState(false);
  const [readerWidth, setReaderWidth] = useState<"narrow" | "medium" | "wide">("medium");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    baseUrl: "",
    apiKey: "",
    model: "",
    summaryLanguage: "follow" as SummaryLanguage,
    contextTokens: 32000,
  });
  const settingsSeeded = useRef(false);
  const readerRef = useRef<HTMLDivElement>(null);
  const handPan = useRef(false);
  const focusHostRef = useRef<HTMLDivElement>(null);
  const insightRef = useRef<HTMLDivElement>(null);
  const [insightWidth, setInsightWidth] = useState(384);
  const [notesHeight, setNotesHeight] = useState(240);
  const [focus, setFocus] = useState<FocusTarget | null>(null);
  const [focusFrame, setFocusFrame] = useState<{ bands: FrameBand[]; boxes: FrameBox[] }>({ bands: [], boxes: [] });
  const [selectionMenu, setSelectionMenu] = useState<SelectionMenu | null>(null);
  const [menuPanel, setMenuPanel] = useState<"color" | "size" | "weight" | null>(null);
  const [noteBubble, setNoteBubble] = useState<{ content: string; x: number; y: number } | null>(null);
  const [docSelectMode, setDocSelectMode] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [docMenu, setDocMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDocText, setRenameDocText] = useState("");
  // The toolbar and the sidebar row can both show a rename input for the
  // same document; only the one that initiated the rename may render,
  // otherwise two autoFocus inputs fight and the loser's blur commits early.
  const [renameSource, setRenameSource] = useState<"toolbar" | "sidebar" | null>(null);
  const [noteSelectMode, setNoteSelectMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [noteMenu, setNoteMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteText, setEditNoteText] = useState("");
  const eraseLocks = useRef(new Set<string>());

  useEffect(() => {
    fetch("/api/settings").then((r) => r.json()).then((s: Settings) => {
      setSettings(s);
      setFontSize(s.fontSize);
      setReaderWidth(s.readerWidth);
      setTheme(s.theme);
    });
    loadDocuments();
  }, []);

  useEffect(() => {
    setViewZoom(1);
    setErasing(false);
    if (!docId) {
      setDoc(null);
      setBlocks([]);
      setAnalysis(null);
      setHighlights([]);
      setNotes([]);
      setMarks([]);
      return;
    }
    loadDocument(docId);
  }, [docId]);

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    if (searchParams.get("settings") === "1") setSettingsOpen(true);
  }, [searchParams]);

  useEffect(() => {
    const pane = insightRef.current;
    if (!pane) return;
    setNotesHeight(Math.max(160, Math.round(pane.clientHeight / 3)));
  }, [docId]);

  useEffect(() => {
    if (!settingsOpen) {
      settingsSeeded.current = false;
      return;
    }
    if (!settings || settingsSeeded.current) return;
    settingsSeeded.current = true;
    setSettingsForm({
      baseUrl: settings.baseUrl,
      apiKey: "",
      model: settings.model,
      summaryLanguage: settings.summaryLanguage,
      contextTokens: settings.contextTokens,
    });
    setSettingsSaved(false);
  }, [settingsOpen, settings]);

  useEffect(() => {
    if (!settingsOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeSettings();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen]);

  async function loadDocuments() {
    const res = await fetch("/api/documents");
    const data = await res.json();
    setDocuments(data);
  }

  async function loadDocument(id: string) {
    setLoading(true);
    const res = await fetch(`/api/documents/${id}`);
    const data = await res.json();
    setDoc(data.document);
    setBlocks(data.blocks);
    setAnalysis(data.analysis);
    setHighlights(data.highlights);
    setNotes(data.notes);
    setMarks(data.marks ?? []);
    setLoading(false);

    setTimeout(() => {
      window.scrollTo(0, data.document.scrollTop);
    }, 100);
  }

  async function importUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setImporting(true);
    setImportError("");
    const res = await fetch("/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: urlInput.trim() }),
    });
    const data = await res.json();
    setImporting(false);
    if (!res.ok) {
      setImportError(data.error ?? "匯入失敗");
      return;
    }
    setUrlInput("");
    if (data.existing) {
      router.push(`/?doc=${data.id}`);
      return;
    }
    await loadDocuments();
    router.push(`/?doc=${data.id}`);
  }

  async function importFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportError("");
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/documents", { method: "POST", body: formData });
    const data = await res.json();
    setImporting(false);
    if (!res.ok) {
      setImportError(data.error ?? "匯入失敗");
      return;
    }
    await loadDocuments();
    router.push(`/?doc=${data.id}`);
    e.target.value = "";
  }

  async function startAnalysis() {
    if (!doc) return;
    if (!settings?.hasApiKey) {
      router.push("/settings");
      return;
    }
    setAnalyzing(true);
    setAnalyzeProgress(null);

    const res = await fetch(`/api/documents/${doc.id}/analyze`, { method: "POST" });
    if (!res.ok) {
      setAnalyzing(false);
      return;
    }

    const es = new EventSource(`/api/documents/${doc.id}/analyze/stream`);
    es.onmessage = (e) => {
      const data = JSON.parse(e.data);
      if (data.type === "progress") {
        setAnalyzeProgress({ current: data.current, total: data.total });
      } else if (data.type === "done") {
        es.close();
        setAnalyzing(false);
        setAnalyzeProgress(null);
        loadDocument(doc.id);
        loadDocuments();
      } else if (data.type === "error") {
        es.close();
        setAnalyzing(false);
        setAnalyzeProgress(null);
      }
    };
    es.onerror = () => {
      es.close();
      setAnalyzing(false);
    };
  }

  function saveSettings(patch: Partial<Settings>) {
    fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  }

  function changeViewZoom(delta: number) {
    setViewZoom((value) => clampZoom(value + delta));
  }

  function toggleEraser() {
    setSelectionMenu(null);
    setMenuPanel(null);
    window.getSelection()?.removeAllRanges();
    setErasing((value) => !value);
  }

  async function eraseMark(id: string) {
    if (!doc || eraseLocks.current.has(id)) return;
    const mark = marks.find((item) => item.id === id);
    if (!mark?.color) return;
    eraseLocks.current.add(id);
    setMarks((current) => current.map((item) => (item.id === id ? { ...item, color: null } : item)));
    try {
      const res = await fetch(`/api/documents/${doc.id}/marks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blockId: mark.blockId, start: mark.start, end: mark.end, color: null }),
      });
      if (!res.ok) throw new Error("erase failed");
    } catch {
      setMarks((current) => current.map((item) => (item.id === id ? { ...item, color: mark.color } : item)));
    } finally {
      eraseLocks.current.delete(id);
    }
  }

  function eraseMarkAt(target: EventTarget | null) {
    const id = (target as HTMLElement | null)?.closest?.("[data-mark-id]")?.getAttribute("data-mark-id");
    if (id) void eraseMark(id);
  }

  // Erasing only happens while the pointer is pressed, so hovering over a
  // highlight in eraser mode never removes it by accident.
  function onReaderPointerDown(event: React.PointerEvent) {
    if (!erasing || handPan.current) return;
    eraseMarkAt(event.target);
  }

  function onReaderPointerMove(event: React.PointerEvent) {
    if (!erasing || handPan.current || !(event.buttons & 1)) return;
    eraseMarkAt(event.target);
  }

  function chooseTheme(next: "light" | "dark") {
    setTheme(next);
    setSettings((current) => (current ? { ...current, theme: next } : current));
    saveSettings({ theme: next });
  }

  function closeSettings() {
    setSettingsOpen(false);
    if (searchParams.get("settings") === "1") {
      router.replace(docId ? `/?doc=${docId}` : "/");
    }
  }

  async function saveSettingsForm(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settingsForm),
    });
    const next = (await res.json()) as Settings;
    setSettings(next);
    setSettingsForm((current) => ({ ...current, apiKey: "" }));
    setSettingsSaved(true);
  }

  function focusOn(blockId: string, needle?: string, start?: number, end?: number) {
    if (typeof start === "number" && typeof end === "number") {
      setFocus({ blockId, start, end });
      return;
    }
    const block = blocks.find((item) => item.id === blockId);
    if (block && needle) {
      const found = block.text.indexOf(needle);
      if (found >= 0) {
        setFocus({ blockId, start: found, end: found + needle.length });
        return;
      }
    }
    setFocus({ blockId, start: null, end: null });
  }

  function textOffset(root: HTMLElement, node: Node, offset: number) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let count = 0;
    let current = walker.nextNode();
    while (current) {
      if (current === node) return count + offset;
      count += current.textContent?.length ?? 0;
      current = walker.nextNode();
    }
    return count;
  }

  function handleTextSelect(event: React.MouseEvent) {
    if (erasing) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionMenu(null);
      return;
    }
    if ((event.target as HTMLElement).closest("[data-pdf-root]")) return;
    const range = sel.getRangeAt(0);
    let node: Node | null = range.startContainer;
    while (node && node.nodeType !== 1) node = node.parentNode;
    const blockEl = (node as Element | null)?.closest("[id^='block-']");
    if (!blockEl) return;
    const blockId = blockEl.id.replace("block-", "");
    const start = textOffset(blockEl as HTMLElement, range.startContainer, range.startOffset);
    const end = textOffset(blockEl as HTMLElement, range.endContainer, range.endOffset);
    const from = Math.min(start, end);
    const to = Math.max(start, end);
    const block = blocks.find((item) => item.id === blockId);
    const quote = block ? block.text.slice(from, to) : sel.toString();
    if (!quote.trim()) return;
    const rect = range.getBoundingClientRect();
    setSelectionMenu({ blockId, start: from, end: to, quote, x: rect.left + rect.width / 2, y: rect.top });
    setMenuPanel(null);
    setNoteDraft(null);
  }

  async function applyMark(patch: { color?: string | null; fontSize?: number | null; fontWeight?: number | null }) {
    if (!doc || !selectionMenu) return;
    const { blockId, start, end } = selectionMenu;
    setSelectionMenu(null);
    setMenuPanel(null);
    window.getSelection()?.removeAllRanges();
    const res = await fetch(`/api/documents/${doc.id}/marks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ blockId, start, end, ...patch }),
    });
    if (!res.ok) return;
    const mark = (await res.json()) as Mark;
    setMarks((current) => [...current.filter((item) => item.id !== mark.id), mark]);
  }

  function openNoteComposer() {
    if (!selectionMenu) return;
    setNoteDraft({ blockId: selectionMenu.blockId, quote: selectionMenu.quote, x: selectionMenu.x, y: selectionMenu.y });
    setNoteText("");
    setSelectionMenu(null);
    setMenuPanel(null);
  }

  async function copySelection() {
    if (!selectionMenu) return;
    await navigator.clipboard.writeText(selectionMenu.quote);
    setSelectionMenu(null);
  }

  function dragWidth(event: React.PointerEvent) {
    event.preventDefault();
    const startX = event.clientX;
    const startW = insightWidth;
    document.body.style.userSelect = "none";
    function move(e: PointerEvent) {
      setInsightWidth(Math.min(720, Math.max(280, startW - (e.clientX - startX))));
    }
    function up() {
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function dragNotes(event: React.PointerEvent) {
    event.preventDefault();
    const pane = insightRef.current;
    if (!pane) return;
    const heightLimit = pane.clientHeight;
    const startY = event.clientY;
    const startH = notesHeight;
    document.body.style.userSelect = "none";
    function move(e: PointerEvent) {
      const max = Math.max(160, heightLimit - 160);
      setNotesHeight(Math.min(max, Math.max(120, startH - (e.clientY - startY))));
    }
    function up() {
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function startRenameDoc(item: { id: string; title: string }, source: "toolbar" | "sidebar") {
    setRenamingDocId(item.id);
    setRenameDocText(item.title);
    setRenameSource(source);
  }

  async function commitRenameDoc() {
    const id = renamingDocId;
    const title = renameDocText.trim();
    setRenamingDocId(null);
    setRenameSource(null);
    if (!id || !title) return;
    const current = documents.find((entry) => entry.id === id);
    if (current?.title === title) return;
    const res = await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) return;
    if (doc?.id === id) setDoc((value) => (value ? { ...value, title } : value));
    await loadDocuments();
  }

  async function pinDocuments(ids: string[], pinned: boolean) {
    await Promise.all(ids.map((id) => fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned }),
    })));
    await loadDocuments();
  }

  async function removeDocuments(ids: string[]) {
    await Promise.all(ids.map((id) => fetch(`/api/documents/${id}`, { method: "DELETE" })));
    if (doc && ids.includes(doc.id)) router.push("/");
    setSelectedDocIds([]);
    setDocSelectMode(false);
    await loadDocuments();
  }

  async function pinNotes(ids: string[], pinned: boolean) {
    if (!doc) return;
    const updated = await Promise.all(ids.map(async (id) => {
      const res = await fetch(`/api/documents/${doc.id}/notes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned }),
      });
      return res.ok ? (await res.json()) as Note : null;
    }));
    setNotes((current) => current.map((note) => updated.find((item) => item?.id === note.id) ?? note).sort((a, b) => Number(b.pinned) - Number(a.pinned)));
  }

  async function removeNotes(ids: string[]) {
    if (!doc) return;
    await Promise.all(ids.map((id) => fetch(`/api/documents/${doc.id}/notes/${id}`, { method: "DELETE" })));
    setNotes((current) => current.filter((note) => !ids.includes(note.id)));
    setSelectedNoteIds([]);
    setNoteSelectMode(false);
  }

  async function saveEditedNote(id: string) {
    if (!doc || !editNoteText.trim()) return;
    const res = await fetch(`/api/documents/${doc.id}/notes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: editNoteText.trim() }),
    });
    if (!res.ok) return;
    const note = (await res.json()) as Note;
    setNotes((current) => current.map((item) => (item.id === note.id ? note : item)));
    setEditingNoteId(null);
  }

  useLayoutEffect(() => {
    if (!focus || doc?.sourceType === "pdf") {
      setFocusFrame({ bands: [], boxes: [] });
      return;
    }
    const scroller = readerRef.current;
    const host = focusHostRef.current;
    if (!scroller || !host) return;
    const nodes = host.querySelectorAll("[data-focus]");
    if (!nodes.length) return;
    const range = document.createRange();
    range.setStartBefore(nodes[0]);
    range.setEndAfter(nodes[nodes.length - 1]);
    let rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 1 && rect.height > 1);
    if (!rects.length) return;
    const mid = (rects[0].top + rects[rects.length - 1].bottom) / 2;
    const viewMid = scroller.getBoundingClientRect().top + scroller.clientHeight / 2;
    if (Math.abs(mid - viewMid) > 4) scroller.scrollTop += mid - viewMid;
    rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 1 && rect.height > 1);
    const hostRect = host.getBoundingClientRect();
    const bands: FrameBand[] = [];
    for (const rect of rects) {
      const top = rect.top - hostRect.top;
      const last = bands[bands.length - 1];
      if (last && Math.abs(last.top - top) < 3) last.height = Math.max(last.height, rect.height);
      else bands.push({ top, height: rect.height });
    }
    setFocusFrame({
      bands,
      boxes: rects.map((rect) => ({
        top: rect.top - hostRect.top,
        left: rect.left - hostRect.left,
        width: rect.width,
        height: rect.height,
      })),
    });
  }, [focus, blocks, notes, highlights, marks, fontSize, readerWidth, viewZoom, doc?.sourceType]);

  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      const el = readerRef.current;
      if (!el || !(event.target instanceof Node) || !el.contains(event.target)) return;
      event.preventDefault();
      const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 800 : event.deltaY;
      if (!pixels) return;
      setViewZoom((value) => clampZoom(value * Math.exp(-pixels * 0.0015)));
    };
    document.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => document.removeEventListener("wheel", onWheel, { capture: true });
  }, []);

  useEffect(() => {
    let space = false;
    let dragging = false;
    let primaryDown = false;
    let pointerSeen = false;
    let suppressClick = false;
    let blockMouseUp = false;
    let lastX = 0;
    let lastY = 0;
    let pointerId = -1;
    let originX = 0;
    let originY = 0;
    let originLeft = 0;
    let originTop = 0;

    const scroller = () => readerRef.current;
    const frame = () => scroller()?.parentElement ?? null;

    function isTextField(target: EventTarget | null) {
      const el = target instanceof Element ? target.closest("input, textarea, select, [contenteditable]") : null;
      if (!el) return false;
      if (el instanceof HTMLInputElement) {
        return !["button", "checkbox", "radio", "file", "submit", "reset", "range", "color"].includes(el.type);
      }
      return !(el instanceof HTMLElement && el.getAttribute("contenteditable") === "false");
    }

    function insideFrame(target: EventTarget | null) {
      const root = frame();
      return !!root && target instanceof Node && root.contains(target);
    }

    function pointerInside() {
      const root = frame();
      if (!root) return false;
      if (root.matches(":hover")) return true;
      if (!pointerSeen) return false;
      const hit = document.elementFromPoint(lastX, lastY);
      return !!hit && root.contains(hit);
    }

    function remember(event: PointerEvent) {
      pointerSeen = true;
      lastX = event.clientX;
      lastY = event.clientY;
    }

    function syncCursor() {
      const el = scroller();
      el?.classList.toggle("reader-hand", space && (pointerInside() || dragging));
      document.body.classList.toggle("reader-dragging", dragging);
    }

    function endPan() {
      if (!dragging) return;
      dragging = false;
      handPan.current = false;
      const el = scroller();
      if (el && pointerId >= 0 && el.hasPointerCapture(pointerId)) {
        try { el.releasePointerCapture(pointerId); } catch { /* already released */ }
      }
      syncCursor();
    }

    function startPan(x: number, y: number, id: number) {
      const el = scroller();
      if (!el || dragging) return;
      dragging = true;
      handPan.current = true;
      pointerId = id;
      originX = x;
      originY = y;
      originLeft = el.scrollLeft;
      originTop = el.scrollTop;
      suppressClick = true;
      blockMouseUp = true;
      window.getSelection()?.removeAllRanges();
      try { el.setPointerCapture(id); } catch { /* keydown may run outside a pointer handler */ }
      syncCursor();
    }

    function canPanFrom(target: EventTarget | null) {
      if (!insideFrame(target)) return false;
      return !(target instanceof Element && target.closest("[role='scrollbar']"));
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.code !== "Space" || event.isComposing) return;
      if (event.ctrlKey || event.altKey || event.metaKey || isTextField(event.target)) return;
      const armed = space || insideFrame(event.target) || insideFrame(document.activeElement) || pointerInside();
      if (event.repeat) {
        if (!armed) return;
        event.preventDefault();
        if (!space) {
          space = true;
          syncCursor();
        }
        return;
      }
      if (!armed) return;
      event.preventDefault();
      space = true;
      const el = scroller();
      if (el) {
        el.scrollTop = el.scrollTop;
        el.scrollLeft = el.scrollLeft;
      }
      if (primaryDown && canPanFrom(document.elementFromPoint(lastX, lastY))) startPan(lastX, lastY, pointerId);
      syncCursor();
    }

    function onKeyPress(event: KeyboardEvent) {
      if (space && (event.code === "Space" || event.key === " ")) event.preventDefault();
    }

    function onKeyUp(event: KeyboardEvent) {
      if (event.code !== "Space") return;
      if (space) event.preventDefault();
      space = false;
      endPan();
      syncCursor();
    }

    function releaseAll() {
      space = false;
      primaryDown = false;
      endPan();
      syncCursor();
    }

    function onPointerDown(event: PointerEvent) {
      remember(event);
      if (event.button !== 0) return;
      primaryDown = true;
      pointerId = event.pointerId;
      if (!space || !canPanFrom(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      startPan(event.clientX, event.clientY, event.pointerId);
    }

    function onMouseDown(event: MouseEvent) {
      if (!space || event.button !== 0 || !canPanFrom(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    }

    function onPointerMove(event: PointerEvent) {
      remember(event);
      if (dragging && event.pointerId === pointerId && (event.buttons & 1) === 0) {
        endPan();
        return;
      }
      if (!dragging || event.pointerId !== pointerId) {
        if (space) syncCursor();
        return;
      }
      const el = scroller();
      if (!el) return;
      event.preventDefault();
      event.stopPropagation();
      el.scrollLeft = Math.round(originLeft - (event.clientX - originX));
      el.scrollTop = Math.round(originTop - (event.clientY - originY));
    }

    function onPointerUp(event: PointerEvent) {
      if (event.button === 0) primaryDown = false;
      if (event.pointerId !== pointerId) return;
      endPan();
      window.setTimeout(() => { suppressClick = false; }, 0);
    }

    function onMouseUp(event: MouseEvent) {
      if (!blockMouseUp) return;
      blockMouseUp = false;
      event.preventDefault();
      event.stopPropagation();
      window.getSelection()?.removeAllRanges();
    }

    function onClick(event: MouseEvent) {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    }

    function onDragStart(event: DragEvent) {
      if (!space && !dragging) return;
      if (!insideFrame(event.target)) return;
      event.preventDefault();
    }

    function onLostCapture(event: PointerEvent) {
      if (dragging && event.pointerId === pointerId) endPan();
    }

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keypress", onKeyPress, true);
    document.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("pointercancel", onPointerUp, true);
    document.addEventListener("mouseup", onMouseUp, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("dragstart", onDragStart, true);
    document.addEventListener("lostpointercapture", onLostCapture, true);
    window.addEventListener("blur", releaseAll);
    return () => {
      handPan.current = false;
      scroller()?.classList.remove("reader-hand");
      document.body.classList.remove("reader-dragging");
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keypress", onKeyPress, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("pointercancel", onPointerUp, true);
      document.removeEventListener("mouseup", onMouseUp, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("dragstart", onDragStart, true);
      document.removeEventListener("lostpointercapture", onLostCapture, true);
      window.removeEventListener("blur", releaseAll);
    };
  }, []);

  async function saveNote() {
    if (!noteDraft || !doc || !noteText.trim()) return;
    const res = await fetch(`/api/documents/${doc.id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        blockId: noteDraft.blockId,
        quote: noteDraft.quote,
        content: noteText.trim(),
      }),
    });
    if (res.ok) {
      const note = await res.json();
      setNotes([...notes, note]);
      setNoteDraft(null);
      setNoteText("");
      loadDocuments();
    }
  }

  function exportMarkdown() {
    if (!doc) return;
    window.open(`/api/documents/${doc.id}/export`, "_blank");
  }

  function renderBlockText(block: Block) {
    const cuts = new Set<number>([0, block.text.length]);
    const blockHighlights = highlights.filter((item) => item.blockId === block.id);
    const blockNotes = notes.filter((item) => item.blockId === block.id);
    const blockMarks = marks.filter((item) => item.blockId === block.id);
    for (const item of [...blockHighlights, ...blockNotes, ...blockMarks]) {
      cuts.add(Math.max(0, item.start));
      cuts.add(Math.min(block.text.length, item.end));
    }
    const points = [...cuts].sort((a, b) => a - b);
    const parts: React.ReactNode[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const start = points[i];
      const end = points[i + 1];
      if (start === end) continue;
      const text = block.text.slice(start, end);
      const highlight = blockHighlights.find((item) => item.start <= start && item.end >= end);
      const note = blockNotes.find((item) => item.start <= start && item.end >= end);
      const mark = blockMarks.find((item) => item.start <= start && item.end >= end);
      const inFocus = focus?.blockId === block.id && focus.start != null && focus.end != null && start >= focus.start && end <= focus.end;
      const cat = highlight ? CATEGORIES.find((item) => item.key === highlight.category) : undefined;
      const style: React.CSSProperties = {};
      if (mark?.color) style.backgroundColor = mark.color;
      if (mark?.fontSize) style.fontSize = mark.fontSize;
      if (mark?.fontWeight) style.fontWeight = mark.fontWeight;
      parts.push(
        <span
          key={`${start}-${end}`}
          data-mark-id={mark?.color ? mark.id : undefined}
          data-focus={inFocus ? "" : undefined}
          className={`${!mark?.color && cat ? cat.color : ""} ${note ? "underline decoration-dotted decoration-2 underline-offset-4" : ""}`}
          style={style}
          onMouseEnter={note ? (event) => setNoteBubble({ content: note.content, x: event.clientX, y: event.clientY }) : undefined}
          onMouseLeave={note ? () => setNoteBubble(null) : undefined}
        >
          {text}
        </span>
      );
    }
    return parts;
  }

  const widthClass = readerWidth === "narrow" ? "max-w-2xl" : readerWidth === "medium" ? "max-w-3xl" : "max-w-4xl";

  const sidebar = (
    <div className={`flex h-full flex-col border-r border-neutral-200 bg-white transition-all dark:border-neutral-800 dark:bg-neutral-950 ${sidebarCollapsed ? "w-14" : "w-72"}`}>
      <div className={`flex items-center px-3 py-4 ${sidebarCollapsed ? "justify-center" : "justify-between"}`}>
        {!sidebarCollapsed && (
          <div className="text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white">
            Ez<span className="text-neutral-400">2</span>Read
          </div>
        )}
        <button
          onClick={() => setSidebarCollapsed((v) => !v)}
          aria-label={sidebarCollapsed ? "展開側邊欄" : "收起側邊欄"}
          className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            {sidebarCollapsed ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 5l7 7-7 7" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 19l-7-7 7-7" />
            )}
          </svg>
        </button>
      </div>
      {!sidebarCollapsed && (
        <>
          <div className="px-3">
            {docSelectMode ? (
              <div className="flex items-center justify-between px-1 py-2">
                <span className="text-sm font-medium text-neutral-900 dark:text-neutral-100">選擇內容</span>
                <button
                  type="button"
                  aria-label="取消選擇"
                  onClick={() => {
                    setDocSelectMode(false);
                    setSelectedDocIds([]);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-neutral-300 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800"
                >
                  <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
            ) : (
              <button
                onClick={() => router.push("/")}
                className="w-full rounded-lg bg-neutral-900 px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
              >
                開啟新內容
              </button>
            )}
          </div>
          <OverlayScroll className="mt-2 flex-1">
            <div className="px-2 pb-3">
              {documents.some((item) => item.pinned) && (
                <div>
                  <div className="flex items-center justify-between px-3 pb-1 pt-4">
                    <p className="text-xs font-medium tracking-wide text-neutral-400">釘選</p>
                    {documents.every((item) => item.pinned) && !docSelectMode && (
                      <button type="button" aria-label="多選" onClick={() => setDocSelectMode(true)} className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200">
                        <SelectIcon />
                      </button>
                    )}
                  </div>
                  {documents.filter((item) => item.pinned).map((item) => (
                    <LibraryRow
                      key={item.id}
                      item={item}
                      active={item.id === doc?.id}
                      selecting={docSelectMode}
                      selected={selectedDocIds.includes(item.id)}
                      renaming={renamingDocId === item.id && renameSource === "sidebar"}
                      renameText={renameDocText}
                      onRenameText={setRenameDocText}
                      onRenameCommit={() => void commitRenameDoc()}
                      onRenameCancel={() => { setRenamingDocId(null); setRenameSource(null); }}
                      onOpen={() => router.push(`/?doc=${item.id}`)}
                      onToggle={() => setSelectedDocIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}
                      onMenu={(x, y) => setDocMenu({ id: item.id, x, y })}
                    />
                  ))}
                </div>
              )}
              {groupLibrary(documents.filter((item) => !item.pinned)).map((group, index) => (
                <div key={group.month}>
                  <div className="flex items-center justify-between px-3 pb-1 pt-4">
                    <p className="text-xs font-medium tracking-wide text-neutral-400">{group.month}</p>
                    {index === 0 && !docSelectMode && (
                      <button
                        type="button"
                        aria-label="多選"
                        onClick={() => setDocSelectMode(true)}
                        className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                      >
                        <SelectIcon />
                      </button>
                    )}
                  </div>
                  {group.items.map((item) => (
                    <LibraryRow
                      key={item.id}
                      item={item}
                      active={item.id === doc?.id}
                      selecting={docSelectMode}
                      selected={selectedDocIds.includes(item.id)}
                      renaming={renamingDocId === item.id && renameSource === "sidebar"}
                      renameText={renameDocText}
                      onRenameText={setRenameDocText}
                      onRenameCommit={() => void commitRenameDoc()}
                      onRenameCancel={() => { setRenamingDocId(null); setRenameSource(null); }}
                      onOpen={() => router.push(`/?doc=${item.id}`)}
                      onToggle={() => setSelectedDocIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}
                      onMenu={(x, y) => setDocMenu({ id: item.id, x, y })}
                    />
                  ))}
                </div>
              ))}
            </div>
          </OverlayScroll>
          <div className="border-t border-neutral-200 p-3 dark:border-neutral-800">
            {docSelectMode ? (
              <div className="grid grid-cols-2">
                <button type="button" onClick={() => pinDocuments(selectedDocIds, true)} className="flex items-center justify-center gap-2 border-r border-neutral-200 py-1.5 text-sm text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800">
                  <PinIcon />
                  釘選
                </button>
                <button type="button" onClick={() => removeDocuments(selectedDocIds)} className="flex items-center justify-center gap-2 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950">
                  <TrashIcon />
                  刪除
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="block w-full rounded-lg px-2 py-1.5 text-left text-sm text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white"
              >
                設定
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );

  const emptyState = (
    <div className="flex h-full flex-col items-center justify-center bg-white p-8 dark:bg-neutral-950">
      <h1 className="mb-8 text-3xl font-medium text-neutral-900 dark:text-neutral-100">Where should we start?</h1>
      <form onSubmit={importUrl} className="w-full max-w-2xl">
        <div className="flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-4 py-3 shadow-sm focus-within:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:focus-within:border-neutral-500">
          <label className="cursor-pointer rounded-full p-2 text-neutral-900 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <input type="file" accept=".pdf,.docx,.md,.markdown,.txt" onChange={importFile} className="hidden" />
          </label>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="輸入 URL"
            className="flex-1 bg-transparent text-sm text-neutral-900 focus:outline-none placeholder:text-neutral-400 dark:text-neutral-100 dark:placeholder:text-neutral-500"
          />
          <button type="submit" disabled={importing} className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">
            {importing ? "擷取中…" : "匯入"}
          </button>
        </div>
        {importError && <p className="mt-3 text-center text-sm text-red-600 dark:text-red-400">{importError}</p>}
      </form>
    </div>
  );

  const sectionClass = "mb-4 rounded-[20px] border border-neutral-200 p-4 dark:border-neutral-700";

  const insightPanel = (
    <div ref={insightRef} className="flex h-full min-h-0 flex-col bg-white dark:bg-neutral-950">
      <OverlayScroll className="min-h-0 flex-1">
        <div className="p-4">
          {!analysis && !analyzing && <p className="text-sm text-neutral-400">分析後，摘要和重點會出現在這裡。</p>}
          {analyzing && analyzeProgress && <p className="mb-4 text-sm text-blue-600">正在分析 {analyzeProgress.current}/{analyzeProgress.total}</p>}
          {analysis && (
            <div className={sectionClass}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">摘要</h3>
              <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{analysis.summary}</p>
              <p className="mt-3 text-xs font-medium text-green-600">已涵蓋全文</p>
              {analysis.coverage.truncated && analysis.coverage.failedRanges && <p className="text-xs text-amber-600">部分批次失敗</p>}
              {analysis.dropped > 0 && <p className="text-xs text-neutral-500">有 {analysis.dropped} 處重點無法對回原文，沒有標示。</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {CATEGORIES.map((c) => <span key={c.key} className={`rounded-full px-2.5 py-1 text-xs ${c.color}`}>{c.label}</span>)}
              </div>
            </div>
          )}
          {analysis && analysis.keyPoints.length > 0 && (
            <div className={sectionClass}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">要點</h3>
              <ul className="space-y-2">
                {analysis.keyPoints.map((kp, i) => (
                  <li key={i}>
                    <button data-keep-focus onClick={() => focusOn(kp.blockId, kp.text)} className="text-left text-sm text-blue-600 hover:underline dark:text-blue-400">{kp.text}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {analysis && analysis.outline.length > 0 && (
            <div className={sectionClass}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">大綱</h3>
              <ul className="space-y-1.5">
                {analysis.outline.map((o, i) => (
                  <li key={i}>
                    <button data-keep-focus onClick={() => focusOn(o.blockId, o.title)} className="text-left text-sm text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">{o.title}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {highlights.length > 0 && (
            <div className={sectionClass}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">重點</h3>
              <ul className="space-y-3">
                {highlights.map((h) => {
                  const cat = CATEGORIES.find((c) => c.key === h.category);
                  return (
                    <li key={h.id}>
                      <button data-keep-focus onClick={() => { setSelectedHighlight(h.id); focusOn(h.blockId, undefined, h.start, h.end); }} className="text-left text-sm text-neutral-800 dark:text-neutral-200">
                        <span className={`mr-2 rounded-full px-2 py-0.5 text-xs ${cat?.color}`}>{cat?.label}</span>
                        {h.quote}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {analysis && analysis.glossary.length > 0 && (
            <div className={sectionClass}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">詞彙</h3>
              <ul className="space-y-2">
                {analysis.glossary.map((g, i) => (
                  <li key={i}>
                    <button data-keep-focus onClick={() => focusOn(g.blockId, g.term)} className="text-left text-sm text-neutral-700 dark:text-neutral-300">
                      <span className="font-medium">{g.term}</span>：{g.definition}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {analysis && analysis.questions.length > 0 && (
            <div className={sectionClass}>
              <h3 className="mb-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">思考問題</h3>
              <ul className="list-inside list-decimal space-y-1.5 text-sm text-neutral-700 dark:text-neutral-300">
                {analysis.questions.map((q, i) => <li key={i}>{q}</li>)}
              </ul>
            </div>
          )}
        </div>
      </OverlayScroll>
      <div role="separator" aria-orientation="horizontal" onPointerDown={dragNotes} className="relative h-px shrink-0 cursor-row-resize bg-neutral-200 dark:bg-neutral-800">
        <div className="absolute inset-x-0 -top-1.5 h-3" />
      </div>
      <div className="flex shrink-0 flex-col" style={{ height: notesHeight }}>
        <div className="flex items-center justify-between px-4 pt-3">
          <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{noteSelectMode ? "選擇筆記" : "我的筆記"}</h3>
          {noteSelectMode ? (
            <div className="flex items-center">
              <button type="button" onClick={() => pinNotes(selectedNoteIds, true)} className="flex items-center gap-1 border-r border-neutral-200 px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800">
                <PinIcon />
                釘選
              </button>
              <button type="button" onClick={() => removeNotes(selectedNoteIds)} className="flex items-center gap-1 px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950">
                <TrashIcon />
                刪除
              </button>
              <button type="button" onClick={() => { setNoteSelectMode(false); setSelectedNoteIds([]); }} className="ml-1 rounded px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">取消</button>
            </div>
          ) : (
            <button type="button" aria-label="多選筆記" onClick={() => setNoteSelectMode(true)} className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800">
              <SelectIcon />
            </button>
          )}
        </div>
        <OverlayScroll className="min-h-0 flex-1">
          <div className="space-y-3 px-4 py-3">
            {notes.length === 0 && <p className="text-sm text-neutral-400">選取原文即可寫筆記。</p>}
            {notes.map((n) => (
              <div key={n.id} className="group relative rounded-[20px] border border-neutral-200 p-3 dark:border-neutral-700">
                {noteSelectMode && (
                  <span className="absolute top-3 right-3">
                    <CheckCircle selected={selectedNoteIds.includes(n.id)} onClick={() => setSelectedNoteIds((current) => current.includes(n.id) ? current.filter((id) => id !== n.id) : [...current, n.id])} label="選取筆記" />
                  </span>
                )}
                {!noteSelectMode && (
                  <button
                    type="button"
                    aria-label="筆記選單"
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      setNoteMenu({ id: n.id, x: Math.max(8, rect.right - 148), y: rect.bottom });
                    }}
                    className="absolute top-2 right-2 hidden rounded px-1.5 text-neutral-500 group-hover:block hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    ⋯
                  </button>
                )}
                {editingNoteId === n.id ? (
                  <textarea
                    value={editNoteText}
                    onChange={(event) => setEditNoteText(event.target.value)}
                    onBlur={() => saveEditedNote(n.id)}
                    className="w-full rounded-lg border border-neutral-300 bg-transparent p-2 text-base font-bold dark:border-neutral-600"
                    rows={3}
                    autoFocus
                  />
                ) : (
                  <button type="button" data-keep-focus onClick={() => focusOn(n.blockId, undefined, n.start, n.end)} className="block pr-6 text-left">
                    <span className="text-base font-bold text-neutral-900 dark:text-neutral-100">{n.content}</span>
                  </button>
                )}
                <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{n.pinned ? "已釘選 · " : ""}{n.quote}</p>
              </div>
            ))}
          </div>
        </OverlayScroll>
      </div>
    </div>
  );

  const articlePanel = doc ? (
    <div className="flex h-full flex-col bg-white dark:bg-neutral-950">
      <div className="flex items-center gap-2 border-b border-neutral-200 px-6 py-3 dark:border-neutral-800">
        {renamingDocId === doc.id && renameSource === "toolbar" ? (
          <input
            value={renameDocText}
            onChange={(event) => setRenameDocText(event.target.value)}
            onBlur={() => void commitRenameDoc()}
            onKeyDown={(event) => {
              if (event.key === "Enter") void commitRenameDoc();
              if (event.key === "Escape") { setRenamingDocId(null); setRenameSource(null); }
            }}
            autoFocus
            className="min-w-0 max-w-xs rounded-lg border border-neutral-300 bg-white px-2 py-1 text-sm font-medium text-neutral-900 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
          />
        ) : (
          <button
            type="button"
            title="點擊修改標題"
            onClick={() => startRenameDoc(doc, "toolbar")}
            className="min-w-0 max-w-xs truncate rounded-lg px-2 py-1 text-left text-sm font-medium text-neutral-900 hover:bg-neutral-50 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            {doc.title}
          </button>
        )}
        <button type="button" aria-label="縮小" title="縮小" onClick={() => changeViewZoom(-0.1)} className="rounded-lg border border-neutral-300 p-1.5 text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800"><ZoomOutIcon /></button>
        <span className="w-11 text-center text-xs tabular-nums text-neutral-500">{Math.round(viewZoom * 100)}%</span>
        <button type="button" aria-label="放大" title="放大" onClick={() => changeViewZoom(0.1)} className="rounded-lg border border-neutral-300 p-1.5 text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800"><ZoomInIcon /></button>
        <button
          type="button"
          aria-label={erasing ? "結束擦除" : "擦除高亮"}
          aria-pressed={erasing}
          title={erasing ? "結束擦除" : "擦除高亮"}
          onClick={toggleEraser}
          className={`rounded-lg border p-1.5 ${erasing ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900" : "border-neutral-300 text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800"}`}
        >
          <EraserIcon />
        </button>
        <div className="flex-1" />
        <button
          onClick={startAnalysis}
          disabled={analyzing || blocks.length === 0}
          className="rounded-lg bg-neutral-900 px-5 py-1.5 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {analyzing ? (analyzeProgress ? `正在分析 ${analyzeProgress.current}/${analyzeProgress.total}` : "正在分析…") : "分析"}
        </button>
        <button onClick={exportMarkdown} className="rounded-lg border border-neutral-300 px-4 py-1.5 text-sm text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800">匯出</button>
      </div>

      <OverlayScroll ref={readerRef} className="min-h-0 flex-1">
        <div ref={focusHostRef} className={`relative min-h-full ${erasing ? "reader-erasing" : ""} ${doc.sourceType === "pdf" ? "bg-neutral-100 px-6 py-6 dark:bg-neutral-900" : "p-8"}`} onMouseUp={handleTextSelect} onPointerDown={onReaderPointerDown} onPointerMove={onReaderPointerMove}>
          {focusFrame.bands.map((band, index) => (
            <div key={`band-${index}`} className="pointer-events-none absolute right-0 left-0 bg-neutral-200 dark:bg-neutral-800" style={{ top: band.top, height: band.height }} />
          ))}
          {doc.sourceType === "pdf" ? (
            <div className={`mx-auto w-full ${widthClass}`}>
              {blocks.length === 0 && <p className="mb-4 text-center text-sm text-neutral-500">這份 PDF 沒有可選取的文字層，仍可閱讀頁面。</p>}
              <PdfReader
                documentId={doc.id}
                zoom={viewZoom}
                erasing={erasing}
                blocks={blocks}
                highlights={highlights}
                marks={marks}
                notes={notes}
                focus={focus}
                readerRef={readerRef}
                onSelect={(selection) => {
                  setMenuPanel(null);
                  setSelectionMenu(selection && selection.quote ? selection : null);
                }}
                onNoteHover={setNoteBubble}
              />
            </div>
          ) : (
          <div className={`relative mx-auto ${widthClass}`} style={{ fontSize: `${fontSize}px`, lineHeight: 1.75, zoom: viewZoom }}>
          <h1 className="mb-3 text-3xl font-bold text-neutral-900 dark:text-neutral-100">{doc.title}</h1>
          {doc.sourceType === "url" ? (
            <a href={doc.source} target="_blank" rel="noopener noreferrer" className="mb-6 block text-sm text-blue-600 hover:underline dark:text-blue-400">{doc.source}</a>
          ) : (
            <p className="mb-6 text-sm text-neutral-500 dark:text-neutral-400">{doc.source}</p>
          )}

          {doc.lowConfidence && (
            <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
              抽出的內容可能含有網頁其他部分。
              <button onClick={startAnalysis} className="ml-2 underline">仍要分析</button>
            </div>
          )}

          {doc.reader ? (
            <ReaderArticle nodes={doc.reader} blocks={blocks} title={doc.title} focusedBlockId={focus?.blockId} renderBlock={renderBlockText} />
          ) : (
          <div className="font-serif text-neutral-900 dark:text-neutral-100">
            {blocks.map((b) => {
              const prevBlock = blocks.find((x) => x.ordinal === b.ordinal - 1);
              const showPage = b.page && (!prevBlock || prevBlock.page !== b.page);
              return (
                <div key={b.id} id={`block-${b.id}`} data-focus={focus?.blockId === b.id && focus.start == null ? "" : undefined} className="mb-5">
                  {showPage && <p className="mb-2 text-xs text-neutral-400">第 {b.page} 頁</p>}
                  {b.type === "heading" ? (
                    <h2 className="mb-3 mt-8 text-2xl font-bold">{renderBlockText(b)}</h2>
                  ) : (
                    <p className="leading-relaxed">{renderBlockText(b)}</p>
                  )}
                </div>
              );
            })}
          </div>
          )}
          </div>
          )}
        </div>
      </OverlayScroll>

      {noteDraft && (
        <div className="fixed z-50 rounded-lg border border-neutral-300 bg-white p-4 shadow-lg dark:border-neutral-700 dark:bg-neutral-900" style={{ left: noteDraft.x, top: noteDraft.y + 8 }}>
          <p className="mb-3 line-clamp-2 text-xs text-neutral-500 dark:text-neutral-400">{noteDraft.quote}</p>
          <textarea
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="寫下筆記…"
            className="mb-3 w-64 rounded-lg border border-neutral-300 bg-white p-3 text-sm text-neutral-900 focus:border-neutral-400 focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            rows={3}
            autoFocus
            onKeyDown={(e) => { if (e.key === "Escape") setNoteDraft(null); }}
          />
          <div className="flex gap-2">
            <button onClick={saveNote} className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm text-white hover:bg-blue-700">儲存</button>
            <button onClick={() => setNoteDraft(null)} className="rounded-lg border border-neutral-300 px-4 py-1.5 text-sm text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800">取消</button>
          </div>
        </div>
      )}
    </div>
  ) : emptyState;

  const fieldClass = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100";
  const themeCard = (active: boolean) =>
    `flex flex-col items-center gap-2 rounded-xl border px-4 py-5 text-sm ${
      active
        ? "border-neutral-200 bg-neutral-100 text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white"
        : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
    }`;

  return (
    <div
      className="flex h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100"
      onMouseDown={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("[data-keep-focus]")) return;
        setFocus(null);
      }}
    >
      {sidebar}
      <div className="min-w-0 flex-1">{articlePanel}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        onPointerDown={dragWidth}
        className="relative w-px shrink-0 cursor-col-resize bg-neutral-200 dark:bg-neutral-800"
      >
        <div className="absolute inset-y-0 -left-1.5 w-3" />
      </div>
      <div className="shrink-0" style={{ width: insightWidth }}>{insightPanel}</div>
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-6" onMouseDown={closeSettings}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl dark:bg-neutral-900"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between">
              <h2 id="settings-title" className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">設定</h2>
              <button type="button" onClick={closeSettings} aria-label="關閉設定" className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <form onSubmit={saveSettingsForm}>
              <p className="mb-3 text-sm text-neutral-700 dark:text-neutral-300">外觀</p>
              <div className="mb-2 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => chooseTheme("light")}
                  className={themeCard(theme === "light")}
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364-6.364-1.414 1.414M7.05 16.95l-1.414 1.414m0-11.314L7.05 7.05m9.9 9.9 1.414 1.414M12 8a4 4 0 100 8 4 4 0 000-8z" />
                  </svg>
                  淺色
                </button>
                <button
                  type="button"
                  onClick={() => chooseTheme("dark")}
                  className={themeCard(theme === "dark")}
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M21 14.5A8.5 8.5 0 1110.5 3 7 7 0 0021 14.5z" />
                  </svg>
                  深色
                </button>
              </div>
              <label className="mt-4 flex items-center justify-between gap-6 border-t border-neutral-200 py-4 dark:border-neutral-800">
                <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">Base URL</span>
                <input
                  type="text"
                  value={settingsForm.baseUrl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, baseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                  className={`${fieldClass} max-w-xs`}
                />
              </label>
              <label className="flex items-center justify-between gap-6 border-t border-neutral-200 py-4 dark:border-neutral-800">
                <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">API Key</span>
                <input
                  type="password"
                  value={settingsForm.apiKey}
                  onChange={(e) => setSettingsForm({ ...settingsForm, apiKey: e.target.value })}
                  placeholder={settings?.hasApiKey ? "已儲存，留空則不更換" : "sk-..."}
                  className={`${fieldClass} max-w-xs`}
                  autoComplete="off"
                />
              </label>
              <label className="flex items-center justify-between gap-6 border-t border-neutral-200 py-4 dark:border-neutral-800">
                <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">模型名稱</span>
                <input
                  type="text"
                  value={settingsForm.model}
                  onChange={(e) => setSettingsForm({ ...settingsForm, model: e.target.value })}
                  placeholder="gpt-4o-mini"
                  className={`${fieldClass} max-w-xs`}
                />
              </label>
              <label className="flex items-center justify-between gap-6 border-t border-neutral-200 py-4 dark:border-neutral-800">
                <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">上下文長度</span>
                <input
                  type="number"
                  min={1}
                  value={settingsForm.contextTokens}
                  onChange={(e) => setSettingsForm({ ...settingsForm, contextTokens: parseInt(e.target.value, 10) || 32000 })}
                  className={`${fieldClass} max-w-xs`}
                />
              </label>
              <label className="flex items-center justify-between gap-6 border-t border-neutral-200 py-4 dark:border-neutral-800">
                <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">摘要語言</span>
                <select
                  value={settingsForm.summaryLanguage}
                  onChange={(e) => setSettingsForm({ ...settingsForm, summaryLanguage: e.target.value as SummaryLanguage })}
                  className={`${fieldClass} max-w-xs`}
                >
                  <option value="follow">跟著文章</option>
                  <option value="zh-tw">一律繁體中文</option>
                </select>
              </label>
              <div className="mt-2 flex items-center justify-end gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
                {settingsSaved && <span className="text-sm text-neutral-500 dark:text-neutral-400">已儲存</span>}
                <button type="submit" className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">
                  儲存
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {selectionMenu && (
        <div
          className="fixed z-40 -translate-x-1/2 rounded-2xl border border-neutral-200 bg-white p-2 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
          style={{ left: selectionMenu.x, top: Math.max(8, selectionMenu.y - 52) }}
          onMouseDown={(event) => event.preventDefault()}
        >
          <div className="flex items-center gap-1 text-xs">
            {!selectionMenu.copyOnly && <button type="button" onClick={() => setMenuPanel(menuPanel === "color" ? null : "color")} className="rounded-lg px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">高亮</button>}
            {!selectionMenu.copyOnly && doc?.sourceType !== "pdf" && <button type="button" onClick={() => setMenuPanel(menuPanel === "size" ? null : "size")} className="rounded-lg px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">字級</button>}
            {!selectionMenu.copyOnly && doc?.sourceType !== "pdf" && <button type="button" onClick={() => setMenuPanel(menuPanel === "weight" ? null : "weight")} className="rounded-lg px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">粗細</button>}
            <button type="button" onClick={copySelection} className="rounded-lg px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">複製</button>
            {!selectionMenu.copyOnly && <button type="button" onClick={openNoteComposer} className="rounded-lg px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">寫筆記</button>}
          </div>
          {menuPanel === "color" && (
            <div className="mt-2 flex gap-2 px-1">
              <button type="button" aria-label="底色" onClick={() => applyMark({ color: null })} className="h-5 w-5 rounded-full border border-neutral-300 bg-white dark:border-neutral-500 dark:bg-black" />
              {MARK_COLORS.map((color) => (
                <button key={color} type="button" aria-label={color} onClick={() => applyMark({ color })} className="h-5 w-5 rounded-full border border-black/10" style={{ backgroundColor: color }} />
              ))}
            </div>
          )}
          {menuPanel === "size" && (
            <div className="mt-2 flex gap-2 px-1">
              {FONT_SIZES.map((size) => (
                <button key={size} type="button" onClick={() => applyMark({ fontSize: size })} className="rounded px-1.5 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">{size}</button>
              ))}
            </div>
          )}
          {menuPanel === "weight" && (
            <div className="mt-2 flex gap-2 px-1">
              {WEIGHTS.map((item) => (
                <button key={item.value} type="button" onClick={() => applyMark({ fontWeight: item.value })} className="rounded px-1.5 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">{item.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {noteBubble && (
        <div className="pointer-events-none fixed z-40 max-w-xs rounded-2xl border border-neutral-200 bg-white px-3 py-2 text-sm shadow-lg dark:border-neutral-700 dark:bg-neutral-900" style={{ left: noteBubble.x + 12, top: noteBubble.y + 16 }}>
          {noteBubble.content}
        </div>
      )}
      {docMenu && (
        <Menu x={docMenu.x} y={docMenu.y} onClose={() => setDocMenu(null)} items={[
          { label: "更改標題", onClick: () => { const item = documents.find((entry) => entry.id === docMenu.id); if (item) startRenameDoc(item, "sidebar"); } },
          { label: "釘選", onClick: () => { const item = documents.find((entry) => entry.id === docMenu.id); if (item) pinDocuments([item.id], !item.pinned); } },
          { label: "多選", onClick: () => { setDocSelectMode(true); setSelectedDocIds([docMenu.id]); } },
          { label: "刪除", onClick: () => removeDocuments([docMenu.id]), danger: true },
        ]} />
      )}
      {noteMenu && (
        <Menu x={noteMenu.x} y={noteMenu.y} onClose={() => setNoteMenu(null)} items={[
          { label: "修改筆記", onClick: () => { const note = notes.find((entry) => entry.id === noteMenu.id); if (!note) return; setEditingNoteId(note.id); setEditNoteText(note.content); } },
          { label: "釘選", onClick: () => { const note = notes.find((entry) => entry.id === noteMenu.id); if (note) pinNotes([note.id], !note.pinned); } },
          { label: "多選", onClick: () => { setNoteSelectMode(true); setSelectedNoteIds([noteMenu.id]); } },
          { label: "刪除", onClick: () => removeNotes([noteMenu.id]), danger: true },
        ]} />
      )}
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">讀取中…</div>}>
      <HomeContent />
    </Suspense>
  );
}
