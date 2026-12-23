import { getDocument, getBlocks, updateScrollTop, setDocumentPinned, renameDocument, deleteDocument } from "@/lib/db/documents";
import { getAnalysis } from "@/lib/db/analyses";
import { listNotes } from "@/lib/db/notes";
import { listMarks } from "@/lib/db/marks";
import { dataDir } from "@/lib/db";
import { rmSync } from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";
import { serverT } from "@/lib/i18n-server";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const doc = getDocument(id);
  if (!doc) return Response.json({ error: serverT("documentMissing") }, { status: 404 });

  const blocks = getBlocks(id);
  const analysisData = getAnalysis(id);
  const notes = listNotes(id);

  return Response.json({
    document: doc,
    blocks,
    analysis: analysisData?.analysis ?? null,
    highlights: analysisData?.highlights ?? [],
    notes,
    marks: listMarks(id),
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();
  if (typeof body.scrollTop === "number" && Number.isFinite(body.scrollTop)) {
    updateScrollTop(id, Math.max(0, Math.floor(body.scrollTop)));
  }
  if (typeof body.pinned === "boolean") {
    setDocumentPinned(id, body.pinned);
  }
  if (typeof body.title === "string" && body.title.trim()) {
    renameDocument(id, body.title.trim());
  }
  return Response.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!getDocument(id)) return Response.json({ error: serverT("documentMissing") }, { status: 404 });
  rmSync(path.join(dataDir(), "files", id), { recursive: true, force: true });
  deleteDocument(id);
  return Response.json({ ok: true });
}
