import { runAnalysis } from "@/lib/analyze/run";
import { getOrCreateJob, emit } from "@/lib/analyze/jobs";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const job = getOrCreateJob(id);

  if (job.running) {
    return Response.json({ error: "這篇文章正在分析中" }, { status: 409 });
  }

  job.running = true;
  job.done = false;
  job.error = null;
  job.events = [];

  runAnalysis(id, (e) => emit(id, e)).catch((err) => {
    emit(id, { type: "error", message: err instanceof Error ? err.message : "分析失敗" });
  });

  return Response.json({ started: true });
}
