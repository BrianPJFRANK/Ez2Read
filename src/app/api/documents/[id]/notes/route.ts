import { createNote, listNotes } from "@/lib/db/notes";
import { getBlocks } from "@/lib/db/documents";
import type { NextRequest } from "next/server";
import { serverT } from "@/lib/i18n-server";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return Response.json(listNotes(id));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();

  const { blockId, quote, start, end, content } = body;
  if (typeof blockId !== "string" || typeof quote !== "string" || typeof content !== "string") {
    return Response.json({ error: serverT("missingFields") }, { status: 400 });
  }

  const blocks = getBlocks(id);
  const block = blocks.find((b) => b.id === blockId);
  if (!block) return Response.json({ error: serverT("blockMissing") }, { status: 400 });

  const found = block.text.indexOf(quote);
  if (found === -1) {
    return Response.json({ error: serverT("quoteMissing") }, { status: 400 });
  }

  const note = createNote({
    documentId: id,
    blockId,
    quote,
    start: found,
    end: found + quote.length,
    content,
  });
  return Response.json(note);
}
