import { upsertMark } from "@/lib/db/marks";
import { getBlocks } from "@/lib/db/documents";
import type { NextRequest } from "next/server";
import { serverT } from "@/lib/i18n-server";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();
  const blockId = body.blockId;
  const start = body.start;
  const end = body.end;
  if (typeof blockId !== "string" || typeof start !== "number" || typeof end !== "number" || end <= start) {
    return Response.json({ error: serverT("invalidRange") }, { status: 400 });
  }
  const block = getBlocks(id).find((b) => b.id === blockId);
  if (!block) return Response.json({ error: serverT("blockMissing") }, { status: 400 });
  const quote = block.text.slice(start, end);
  if (!quote) return Response.json({ error: serverT("invalidRange") }, { status: 400 });

  const mark = upsertMark({
    documentId: id,
    blockId,
    quote,
    start,
    end,
    color: body.color === undefined ? undefined : body.color,
    fontSize: body.fontSize === undefined ? undefined : body.fontSize,
    fontWeight: body.fontWeight === undefined ? undefined : body.fontWeight,
  });
  return Response.json(mark);
}
