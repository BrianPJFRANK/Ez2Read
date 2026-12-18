import { getDb } from "./index";
import { randomUUID } from "node:crypto";
import type { Mark } from "@/lib/types";

interface MarkRow {
  id: string;
  document_id: string;
  block_id: string;
  quote: string;
  start: number;
  end: number;
  color: string | null;
  font_size: number | null;
  font_weight: number | null;
  created_at: string;
}

function toMark(r: MarkRow): Mark {
  return {
    id: r.id,
    documentId: r.document_id,
    blockId: r.block_id,
    quote: r.quote,
    start: r.start,
    end: r.end,
    color: r.color,
    fontSize: r.font_size,
    fontWeight: r.font_weight,
    createdAt: r.created_at,
  };
}

export function listMarks(documentId: string): Mark[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM marks WHERE document_id = ? ORDER BY start").all(documentId) as unknown as MarkRow[];
  return rows.map(toMark);
}

export function upsertMark(input: {
  documentId: string;
  blockId: string;
  quote: string;
  start: number;
  end: number;
  color?: string | null;
  fontSize?: number | null;
  fontWeight?: number | null;
}): Mark {
  const db = getDb();
  const existing = db.prepare(
    "SELECT * FROM marks WHERE document_id = ? AND block_id = ? AND start = ? AND end = ?"
  ).get(input.documentId, input.blockId, input.start, input.end) as MarkRow | undefined;

  if (existing) {
    const color = input.color === undefined ? existing.color : input.color;
    const fontSize = input.fontSize === undefined ? existing.font_size : input.fontSize;
    const fontWeight = input.fontWeight === undefined ? existing.font_weight : input.fontWeight;
    db.prepare("UPDATE marks SET quote = ?, color = ?, font_size = ?, font_weight = ? WHERE id = ?").run(
      input.quote,
      color,
      fontSize,
      fontWeight,
      existing.id
    );
    return toMark({ ...existing, quote: input.quote, color, font_size: fontSize, font_weight: fontWeight });
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const row: MarkRow = {
    id,
    document_id: input.documentId,
    block_id: input.blockId,
    quote: input.quote,
    start: input.start,
    end: input.end,
    color: input.color === undefined ? null : input.color,
    font_size: input.fontSize === undefined ? null : input.fontSize,
    font_weight: input.fontWeight === undefined ? null : input.fontWeight,
    created_at: createdAt,
  };
  db.prepare(
    "INSERT INTO marks (id, document_id, block_id, quote, start, end, color, font_size, font_weight, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(row.id, row.document_id, row.block_id, row.quote, row.start, row.end, row.color, row.font_size, row.font_weight, row.created_at);
  return toMark(row);
}
