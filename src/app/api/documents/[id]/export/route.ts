import { getDocument } from "@/lib/db/documents";
import { getAnalysis } from "@/lib/db/analyses";
import { listNotes } from "@/lib/db/notes";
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

  const analysisData = getAnalysis(id);
  const notes = listNotes(id);

  const lines: string[] = [`# ${doc.title}`, ""];

  if (analysisData) {
    const { analysis, highlights } = analysisData;
    lines.push(`## ${serverT("exportSummary")}`, "", analysis.summary, "", `## ${serverT("exportKeyPoints")}`, "");
    for (const kp of analysis.keyPoints) lines.push(`- ${kp.text}`);
    lines.push("", `## ${serverT("exportHighlights")}`, "");
    for (const h of highlights) {
      lines.push(`> ${h.quote}`, `> — ${h.reason}`, "");
    }
  }

  if (notes.length > 0) {
    lines.push(`## ${serverT("exportNotes")}`, "");
    for (const n of notes) {
      lines.push(`> ${n.quote}`, "", n.content, "");
    }
  }

  const markdown = lines.join("\n");
  const fileName = encodeURIComponent(`${doc.title}.md`);

  return new Response(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${fileName}`,
    },
  });
}
