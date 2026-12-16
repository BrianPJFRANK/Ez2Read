import { getDocument, getBlocks, updateScrollTop } from "@/lib/db/documents";
import { getAnalysis } from "@/lib/db/analyses";
import { listNotes } from "@/lib/db/notes";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const doc = getDocument(id);
  if (!doc) return Response.json({ error: "找不到文件" }, { status: 404 });

  const blocks = getBlocks(id);
  const analysisData = getAnalysis(id);
  const notes = listNotes(id);

  return Response.json({
    document: doc,
    blocks,
    analysis: analysisData?.analysis ?? null,
    highlights: analysisData?.highlights ?? [],
    notes,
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
  return Response.json({ ok: true });
}
