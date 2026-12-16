import { getOrCreateJob, subscribe } from "@/lib/analyze/jobs";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();
      const job = getOrCreateJob(id);

      const send = (data: string) => {
        controller.enqueue(encoder.encode(`data: ${data}\n\n`));
      };

      for (const e of job.events) {
        send(JSON.stringify(e));
      }

      const unsubscribe = subscribe(id, (e) => {
        send(JSON.stringify(e));
      });

      const interval = setInterval(() => {
        controller.enqueue(encoder.encode(`: heartbeat\n\n`));
      }, 15000);

      const close = () => {
        clearInterval(interval);
        unsubscribe();
        controller.close();
      };

      return close;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
