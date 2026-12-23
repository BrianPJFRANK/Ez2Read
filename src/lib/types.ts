export type BlockType = "heading" | "paragraph";

export interface Block {
  id: string;
  ordinal: number;
  type: BlockType;
  text: string;
  page: number | null;
}

export interface BlockLink {
  blockId: string;
  start: number;
  end: number;
  href: string;
}

export type SourceType = "url" | "pdf" | "docx" | "markdown" | "text";

export type ReaderNode =
  | { type: "heading"; level: number; blockId: string }
  | { type: "paragraph"; blockId: string }
  | { type: "list"; ordered: boolean; items: { blockId: string }[] }
  | { type: "quote"; blockId: string }
  | { type: "code"; blockId: string }
  | { type: "table"; blockId: string; rows: string[][] }
  | { type: "image"; src: string; alt: string }
  | { type: "video"; src: string; kind: "file" | "youtube" | "vimeo" }
  | { type: "audio"; src: string; kind: "file" | "embed"; poster: string; title: string; duration: string };

export interface DocumentRow {
  id: string;
  title: string;
  sourceType: SourceType;
  source: string;
  lowConfidence: boolean;
  scrollTop: number;
  pinned: boolean;
  reader: ReaderNode[] | null;
  createdAt: string;
  updatedAt: string;
}

export type HighlightCategory = "claim" | "evidence" | "definition" | "conclusion";

export interface Highlight {
  id: string;
  blockId: string;
  start: number;
  end: number;
  quote: string;
  category: HighlightCategory;
  reason: string;
  ordinal: number;
}

export interface KeyPoint {
  text: string;
  blockId: string;
}

export interface OutlineItem {
  title: string;
  blockId: string;
}

export interface GlossaryItem {
  term: string;
  definition: string;
  blockId: string;
}

export interface Coverage {
  analyzedBlocks: number;
  totalBlocks: number;
  truncated: boolean;
  failedRanges?: { startBlock: number; endBlock: number }[];
}

export interface Analysis {
  id: string;
  documentId: string;
  summary: string;
  keyPoints: KeyPoint[];
  outline: OutlineItem[];
  glossary: GlossaryItem[];
  questions: string[];
  dropped: number;
  coverage: Coverage;
  model: string;
  createdAt: string;
}

export interface Note {
  id: string;
  documentId: string;
  blockId: string;
  quote: string;
  start: number;
  end: number;
  content: string;
  pinned: boolean;
  createdAt: string;
}

export interface Mark {
  id: string;
  documentId: string;
  blockId: string;
  quote: string;
  start: number;
  end: number;
  color: string | null;
  fontSize: number | null;
  fontWeight: number | null;
  createdAt: string;
}

export type SummaryLanguage = "follow" | "en" | "zh-Hans" | "zh-Hant";
export type UiLanguage = "en" | "zh-Hans" | "zh-Hant";
export type ReaderWidth = "narrow" | "medium" | "wide";
export type ThemeMode = "light" | "dark" | "system";

export interface Settings {
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyLength: number;
  model: string;
  summaryLanguage: SummaryLanguage;
  uiLanguage: UiLanguage;
  contextTokens: number;
  fontSize: number;
  readerWidth: ReaderWidth;
  theme: ThemeMode;
}

export interface DocumentListItem {
  id: string;
  title: string;
  source: string;
  sourceType: SourceType;
  hasAnalysis: boolean;
  hasNotes: boolean;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}
