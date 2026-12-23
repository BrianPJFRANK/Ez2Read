import type { ProgressEvent } from "./run";
import { serverT } from "@/lib/i18n-server";

export interface Job {
  events: ProgressEvent[];
  listeners: Set<(e: ProgressEvent) => void>;
  running: boolean;
  done: boolean;
  error: string | null;
}

const jobs = new Map<string, Job>();

export function getOrCreateJob(id: string): Job {
  if (!jobs.has(id)) {
    jobs.set(id, { events: [], listeners: new Set(), running: false, done: false, error: null });
  }
  return jobs.get(id)!;
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function removeJob(id: string) {
  jobs.delete(id);
}

export function emit(id: string, e: ProgressEvent) {
  const job = getOrCreateJob(id);
  job.events.push(e);
  if (e.type === "done") { job.done = true; job.running = false; }
  if (e.type === "error") { job.error = e.message ?? serverT("analysisFailed"); job.running = false; }
  for (const l of job.listeners) l(e);
}

export function subscribe(id: string, listener: (e: ProgressEvent) => void) {
  const job = getOrCreateJob(id);
  job.listeners.add(listener);
  return () => { job.listeners.delete(listener); };
}
