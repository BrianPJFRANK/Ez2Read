import { runAnalysis } from "@/lib/analyze/run";
import { getOrCreateJob, emit } from "@/lib/analyze/jobs";
import type { NextRequest } from "next/server";
import { serverT } from "@/lib/i18n-server";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const job = getOrCreateJob(id);

  if (job.running) {
    return Response.json({ error: serverT("analysisRunning") }, { status: 409 });
  }

  job.running = true;
  job.done = false;
  job.error = null;
  job.events = [];

  runAnalysis(id, (e) => emit(id, e)).catch((err) => {
    emit(id, { type: "error", message: err instanceof Error ? err.message : serverT("analysisFailed") });
  });

  return Response.json({ started: true });
}
