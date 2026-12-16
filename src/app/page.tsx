"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import type { DocumentListItem, Settings, DocumentRow, Block, Analysis, Highlight, Note, SummaryLanguage } from "@/lib/types";

const CATEGORIES = [
  { key: "claim", label: "論點", color: "bg-amber-200/60" },
  { key: "evidence", label: "證據", color: "bg-blue-200/60" },
  { key: "definition", label: "定義", color: "bg-green-200/60" },
  { key: "conclusion", label: "結論", color: "bg-purple-200/60" },
] as const;

const FONT_SIZES = [14, 16, 18, 20, 22];
const WIDTHS = [
  { key: "narrow", label: "窄" },
  { key: "medium", label: "適中" },
  { key: "wide", label: "寬" },
] as const;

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
    if (!docId) {
      setDoc(null);
      setBlocks([]);
      setAnalysis(null);
      setHighlights([]);
      setNotes([]);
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

  function changeFontSize(delta: number) {
    const idx = FONT_SIZES.indexOf(fontSize);
    const next = FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, idx + delta))];
    setFontSize(next);
    saveSettings({ fontSize: next });
  }

  function changeWidth(w: "narrow" | "medium" | "wide") {
    setReaderWidth(w);
    saveSettings({ readerWidth: w });
  }

  function toggleTheme() {
    chooseTheme(theme === "light" ? "dark" : "light");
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

  function scrollToBlock(blockId: string) {
    const el = document.getElementById(`block-${blockId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("bg-neutral-200/50", "dark:bg-white/10");
      setTimeout(() => el.classList.remove("bg-neutral-200/50", "dark:bg-white/10"), 1500);
    }
  }

  function handleTextSelect() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      setNoteDraft(null);
      return;
    }
    const text = sel.toString().trim();
    if (!text) return;

    let node = sel.anchorNode;
    while (node && node.nodeType !== 1) node = node.parentNode;
    const el = node as Element;
    const blockEl = el?.closest("[id^='block-']");
    if (!blockEl) return;

    const blockId = blockEl.id.replace("block-", "");
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    setNoteDraft({
      blockId,
      quote: text,
      x: rect.left,
      y: rect.bottom + window.scrollY,
    });
    setNoteText("");
  }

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
    const blockHighlights = highlights.filter((h) => h.blockId === block.id).sort((a, b) => a.start - b.start);
    const blockNotes = notes.filter((n) => n.blockId === block.id).sort((a, b) => a.start - b.start);

    const markers: { pos: number; type: "start" | "end"; kind: "highlight" | "note"; data: Highlight | Note }[] = [];
    for (const h of blockHighlights) {
      markers.push({ pos: h.start, type: "start", kind: "highlight", data: h });
      markers.push({ pos: h.end, type: "end", kind: "highlight", data: h });
    }
    for (const n of blockNotes) {
      markers.push({ pos: n.start, type: "start", kind: "note", data: n });
      markers.push({ pos: n.end, type: "end", kind: "note", data: n });
    }
    markers.sort((a, b) => a.pos - b.pos || (a.type === "start" ? -1 : 1));

    const parts: React.ReactNode[] = [];
    let last = 0;
    let key = 0;

    for (const m of markers) {
      if (m.pos > last) {
        parts.push(block.text.slice(last, m.pos));
      }
      if (m.type === "start") {
        const endMarker = markers.find((x) => x.kind === m.kind && x.data === m.data && x.type === "end");
        if (endMarker) {
          const endPos = endMarker.pos;
          const content = block.text.slice(m.pos, endPos);
          if (m.kind === "highlight") {
            const h = m.data as Highlight;
            const cat = CATEGORIES.find((c) => c.key === h.category);
            parts.push(
              <span
                key={key++}
                className={`${cat?.color ?? "bg-neutral-200"} cursor-pointer ${selectedHighlight === h.id ? "ring-1 ring-neutral-400" : ""}`}
                onClick={() => {
                  setSelectedHighlight(h.id);
                  scrollToBlock(block.id);
                }}
              >
                {content}
              </span>
            );
          } else {
            const n = m.data as Note;
            parts.push(
              <span key={key++} className="underline decoration-dotted decoration-2 underline-offset-4 cursor-pointer" title={n.content}>
                {content}
              </span>
            );
          }
          last = endPos;
        }
      }
    }
    if (last < block.text.length) {
      parts.push(block.text.slice(last));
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
            <button
              onClick={() => router.push("/")}
              className="w-full rounded-lg bg-neutral-900 px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
            >
              開啟新內容
            </button>
          </div>
          <div className="mt-2 flex-1 overflow-y-auto px-2 pb-3">
            {groupLibrary(documents).map((group) => (
              <div key={group.month}>
                <p className="px-3 pb-1 pt-4 text-xs font-medium tracking-wide text-neutral-400">{group.month}</p>
                {group.items.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => router.push(`/?doc=${d.id}`)}
                    title={d.title}
                    className={`mb-0.5 w-full rounded-lg px-3 py-2 text-left text-base leading-snug ${d.id === doc?.id ? "bg-indigo-50 text-neutral-900 dark:bg-neutral-800 dark:text-white" : "text-neutral-800 hover:bg-neutral-50 dark:text-neutral-200 dark:hover:bg-neutral-900"}`}
                  >
                    {d.title}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="border-t border-neutral-200 p-3 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="block w-full rounded-lg px-2 py-1.5 text-left text-sm text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-900 dark:hover:text-white"
            >
              設定
            </button>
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

  const insightPanel = (
    <div className="flex h-full flex-col overflow-y-auto border-l border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="mb-6">
        {!analysis && !analyzing && <p className="text-sm text-neutral-400">分析後，摘要和重點會出現在這裡。</p>}
        {analyzing && analyzeProgress && (
          <p className="text-sm text-blue-600">正在分析 {analyzeProgress.current}/{analyzeProgress.total}</p>
        )}
        {analysis && (
          <div className="mb-4">
            <p className="text-sm font-medium text-green-600">已涵蓋全文</p>
            {analysis.coverage.truncated && analysis.coverage.failedRanges && (
              <p className="text-xs text-amber-600">部分批次失敗</p>
            )}
            {analysis.dropped > 0 && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">有 {analysis.dropped} 處重點無法對回原文，沒有標示。</p>
            )}
          </div>
        )}
        {analysis && (
          <div className="mb-4 flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <span key={c.key} className={`rounded-full px-2.5 py-1 text-xs ${c.color}`}>{c.label}</span>
            ))}
          </div>
        )}
      </div>

      {analysis && (
        <>
          <div className="mb-6">
            <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">摘要</h3>
            <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">{analysis.summary}</p>
          </div>

          {analysis.keyPoints.length > 0 && (
            <div className="mb-6">
              <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">要點</h3>
              <ul className="space-y-2">
                {analysis.keyPoints.map((kp, i) => (
                  <li key={i}>
                    <button onClick={() => scrollToBlock(kp.blockId)} className="text-left text-sm text-blue-600 hover:underline dark:text-blue-400">
                      {kp.text}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {analysis.outline.length > 0 && (
            <div className="mb-6">
              <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">大綱</h3>
              <ul className="space-y-1.5">
                {analysis.outline.map((o, i) => (
                  <li key={i}>
                    <button onClick={() => scrollToBlock(o.blockId)} className="text-left text-sm text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">
                      {o.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {highlights.length > 0 && (
            <div className="mb-6">
              <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">重點</h3>
              <ul className="space-y-3">
                {highlights.map((h) => {
                  const cat = CATEGORIES.find((c) => c.key === h.category);
                  return (
                    <li key={h.id} className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
                      <div className="mb-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs ${cat?.color}`}>{cat?.label}</span>
                      </div>
                      <button
                        onClick={() => {
                          setSelectedHighlight(h.id);
                          scrollToBlock(h.blockId);
                        }}
                        className="text-left text-sm text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white"
                      >
                        {h.quote}
                      </button>
                      {selectedHighlight === h.id && <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">{h.reason}</p>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {analysis.glossary.length > 0 && (
            <div className="mb-6">
              <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">詞彙</h3>
              <ul className="space-y-2">
                {analysis.glossary.map((g, i) => (
                  <li key={i}>
                    <button onClick={() => scrollToBlock(g.blockId)} className="text-left text-sm text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">
                      <span className="font-medium">{g.term}</span>：{g.definition}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {analysis.questions.length > 0 && (
            <div className="mb-6">
              <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">思考問題</h3>
              <ul className="list-inside list-decimal space-y-1.5 text-sm text-neutral-700 dark:text-neutral-300">
                {analysis.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <div className="mt-auto">
        <h3 className="mb-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">我的筆記</h3>
        {notes.length === 0 ? (
          <p className="text-sm text-neutral-400">選取原文即可寫筆記。</p>
        ) : (
          <ul className="space-y-3">
            {notes.map((n) => (
              <li key={n.id} className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
                <button onClick={() => scrollToBlock(n.blockId)} className="text-left text-sm text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white">
                  {n.quote}
                </button>
                <p className="mt-2 text-sm text-neutral-900 dark:text-neutral-100">{n.content}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  const articlePanel = doc ? (
    <div className="flex h-full flex-col bg-white dark:bg-neutral-950">
      <div className="flex items-center gap-2 border-b border-neutral-200 px-6 py-3 dark:border-neutral-800">
        <button onClick={() => changeFontSize(-1)} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800">A-</button>
        <button onClick={() => changeFontSize(1)} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800">A+</button>
        <select value={readerWidth} onChange={(e) => changeWidth(e.target.value as typeof readerWidth)} className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100">
          {WIDTHS.map((w) => <option key={w.key} value={w.key}>{w.label}</option>)}
        </select>
        <button onClick={toggleTheme} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800">{theme === "light" ? "深色" : "淺色"}</button>
        <div className="flex-1" />
        <button
          onClick={startAnalysis}
          disabled={analyzing}
          className="rounded-lg bg-blue-600 px-5 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {analyzing ? (analyzeProgress ? `正在分析 ${analyzeProgress.current}/${analyzeProgress.total}` : "正在分析…") : "分析"}
        </button>
        <button onClick={exportMarkdown} className="rounded-lg border border-neutral-300 px-4 py-1.5 text-sm text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800">匯出</button>
      </div>

      <div className="flex-1 overflow-y-auto p-8" onMouseUp={handleTextSelect}>
        <div className={`mx-auto ${widthClass}`} style={{ fontSize: `${fontSize}px`, lineHeight: 1.75 }}>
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

          <div className="font-serif text-neutral-900 dark:text-neutral-100">
            {blocks.map((b) => {
              const prevBlock = blocks.find((x) => x.ordinal === b.ordinal - 1);
              const showPage = b.page && (!prevBlock || prevBlock.page !== b.page);
              return (
                <div key={b.id} id={`block-${b.id}`} className="mb-5">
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
        </div>
      </div>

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
    <div className="flex h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {sidebar}
      <div className="flex-1">{articlePanel}</div>
      <div className="w-96 shrink-0">{insightPanel}</div>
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
