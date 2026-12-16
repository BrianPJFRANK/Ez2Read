import { getDb } from "./index";
import { randomUUID } from "node:crypto";
import type { Note } from "@/lib/types";

interface NoteRowRaw {
  id: string;
  document_id: string;
  block_id: string;
  quote: string;
  start: number;
  end: number;
  content: string;
  created_at: string;
}

function toNote(r: NoteRowRaw): Note {
  return {
    id: r.id,
    documentId: r.document_id,
    blockId: r.block_id,
    quote: r.quote,
    start: r.start,
    end: r.end,
    content: r.content,
    createdAt: r.created_at,
  };
}

export function createNote(input: {
  documentId: string;
  blockId: string;
  quote: string;
  start: number;
  end: number;
  content: string;
}): Note {
  const db = getDb();
  const id = randomUUID();
  const t = new Date().toISOString();
  db.prepare(
    "INSERT INTO notes (id, document_id, block_id, quote, start, end, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(id, input.documentId, input.blockId, input.quote, input.start, input.end, input.content, t);
  return { id, ...input, createdAt: t };
}

export function listNotes(documentId: string): Note[] {
  const db = getDb();
  const rows = db.prepare(
    "SELECT * FROM notes WHERE document_id = ? ORDER BY created_at"
  ).all(documentId) as unknown as NoteRowRaw[];
  return rows.map(toNote);
}
