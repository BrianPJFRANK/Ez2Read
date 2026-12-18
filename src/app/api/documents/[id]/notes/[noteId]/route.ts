import { deleteNote, updateNote } from "@/lib/db/notes";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; noteId: string }> }
) {
  const { noteId } = await params;
  const body = await request.json();
  const patch: { content?: string; pinned?: boolean } = {};
  if (typeof body.content === "string") patch.content = body.content;
  if (typeof body.pinned === "boolean") patch.pinned = body.pinned;
  const note = updateNote(noteId, patch);
  if (!note) return Response.json({ error: "找不到筆記" }, { status: 404 });
  return Response.json(note);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; noteId: string }> }
) {
  const { noteId } = await params;
  deleteNote(noteId);
  return Response.json({ ok: true });
}
