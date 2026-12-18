import { getDb } from "./index";
import { randomUUID } from "node:crypto";
import type { Block, DocumentListItem, DocumentRow, ReaderNode, SourceType } from "@/lib/types";

function now() {
  return new Date().toISOString();
}

interface DocRowRaw {
  id: string;
  title: string;
  source_type: string;
  source: string;
  low_confidence: number;
  scroll_top: number;
  pinned: number;
  reader_json: string | null;
  created_at: string;
  updated_at: string;
}

function parseReader(raw: string | null | undefined): ReaderNode[] | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as unknown;
    return Array.isArray(data) ? (data as ReaderNode[]) : null;
  } catch {
    return null;
  }
}

function toDocument(r: DocRowRaw): DocumentRow {
  return {
    id: r.id,
    title: r.title,
    sourceType: r.source_type as SourceType,
    source: r.source,
    lowConfidence: r.low_confidence === 1,
    scrollTop: r.scroll_top,
    pinned: r.pinned === 1,
    reader: parseReader(r.reader_json),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function createDocument(input: {
  title: string;
  sourceType: SourceType;
  source: string;
  lowConfidence?: boolean;
  blocks: Block[];
  reader?: ReaderNode[] | null;
}): DocumentRow {
  const db = getDb();
  const id = randomUUID();
  const t = now();
  const low = input.lowConfidence ? 1 : 0;
  db.prepare(
    "INSERT INTO documents (id, title, source_type, source, low_confidence, scroll_top, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)"
  ).run(id, input.title, input.sourceType, input.source, low, t, t);

  const insertBlock = db.prepare(
    "INSERT INTO blocks (document_id, block_id, ordinal, type, text, page) VALUES (?, ?, ?, ?, ?, ?)"
  );
  for (const b of input.blocks) {
    insertBlock.run(id, b.id, b.ordinal, b.type, b.text, b.page);
  }
  if (input.reader) {
    db.prepare("UPDATE documents SET reader_json = ? WHERE id = ?").run(JSON.stringify(input.reader), id);
  }
  return getDocument(id)!;
}

export function updateReader(id: string, reader: ReaderNode[]) {
  const db = getDb();
  db.prepare("UPDATE documents SET reader_json = ? WHERE id = ?").run(JSON.stringify(reader), id);
}

export function getStoredFile(documentId: string): { relativePath: string; originalName: string } | null {
  const db = getDb();
  const row = db.prepare("SELECT relative_path, original_name FROM files WHERE document_id = ?").get(documentId) as
    | { relative_path: string; original_name: string }
    | undefined;
  if (!row) return null;
  return { relativePath: row.relative_path, originalName: row.original_name };
}

export function getDocument(id: string): DocumentRow | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocRowRaw | undefined;
  return row ? toDocument(row) : null;
}

export function getBlocks(documentId: string): Block[] {
  const db = getDb();
  const rows = db.prepare(
    "SELECT block_id, ordinal, type, text, page FROM blocks WHERE document_id = ? ORDER BY ordinal"
  ).all(documentId) as { block_id: string; ordinal: number; type: string; text: string; page: number | null }[];
  return rows.map((r) => ({
    id: r.block_id,
    ordinal: r.ordinal,
    type: r.type as Block["type"],
    text: r.text,
    page: r.page,
  }));
}

export function listDocuments(): DocumentListItem[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT d.id, d.title, d.source, d.source_type, d.pinned, d.created_at, d.updated_at,
      (SELECT COUNT(*) FROM analyses a WHERE a.document_id = d.id) as analysis_count,
      (SELECT COUNT(*) FROM notes n WHERE n.document_id = d.id) as note_count
    FROM documents d
    ORDER BY d.created_at DESC
  `).all() as { id: string; title: string; source: string; source_type: string; pinned: number; created_at: string; updated_at: string; analysis_count: number; note_count: number }[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    source: r.source,
    sourceType: r.source_type as SourceType,
    hasAnalysis: r.analysis_count > 0,
    hasNotes: r.note_count > 0,
    pinned: r.pinned === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function findDocumentByUrl(url: string): DocumentRow | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM documents WHERE source_type = 'url' AND source = ?").get(url) as DocRowRaw | undefined;
  return row ? toDocument(row) : null;
}

export function updateScrollTop(id: string, scrollTop: number) {
  const db = getDb();
  db.prepare("UPDATE documents SET scroll_top = ?, updated_at = ? WHERE id = ?").run(scrollTop, now(), id);
}

export function touchDocument(id: string) {
  const db = getDb();
  db.prepare("UPDATE documents SET updated_at = ? WHERE id = ?").run(now(), id);
}

export function renameDocument(id: string, title: string) {
  const db = getDb();
  db.prepare("UPDATE documents SET title = ?, updated_at = ? WHERE id = ?").run(title, now(), id);
}

export function setDocumentPinned(id: string, pinned: boolean) {
  const db = getDb();
  db.prepare("UPDATE documents SET pinned = ? WHERE id = ?").run(pinned ? 1 : 0, id);
}

export function deleteDocument(id: string) {
  const db = getDb();
  db.prepare("DELETE FROM block_links WHERE document_id = ?").run(id);
  db.prepare("DELETE FROM documents WHERE id = ?").run(id);
}
