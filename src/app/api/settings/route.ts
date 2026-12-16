import { getSettings, updateSettings } from "@/lib/db/settings";
import type { NextRequest } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const settings = getSettings();
  return Response.json(settings);
}

export async function PUT(request: NextRequest) {
  const body = await request.json();
  const patch: Record<string, unknown> = {};
  if (typeof body.baseUrl === "string") patch.baseUrl = body.baseUrl;
  if (typeof body.apiKey === "string") patch.apiKey = body.apiKey;
  if (typeof body.model === "string") patch.model = body.model;
  if (body.summaryLanguage === "follow" || body.summaryLanguage === "zh-tw") patch.summaryLanguage = body.summaryLanguage;
  if (typeof body.contextTokens === "number" && Number.isFinite(body.contextTokens) && body.contextTokens > 0) patch.contextTokens = Math.floor(body.contextTokens);
  if (typeof body.fontSize === "number") patch.fontSize = body.fontSize;
  if (body.readerWidth === "narrow" || body.readerWidth === "medium" || body.readerWidth === "wide") patch.readerWidth = body.readerWidth;
  if (body.theme === "light" || body.theme === "dark") patch.theme = body.theme;

  const settings = updateSettings(patch);
  return Response.json(settings);
}
