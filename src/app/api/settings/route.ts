import { getSettings, updateSettings } from "@/lib/db/settings";
import { isSummaryLanguage, isUiLanguage, normalizeSummaryLanguage } from "@/lib/i18n";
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
  if (isSummaryLanguage(body.summaryLanguage)) patch.summaryLanguage = normalizeSummaryLanguage(body.summaryLanguage);
  if (isUiLanguage(body.uiLanguage)) patch.uiLanguage = body.uiLanguage;
  if (typeof body.contextTokens === "number" && Number.isFinite(body.contextTokens) && body.contextTokens > 0) patch.contextTokens = Math.floor(body.contextTokens);
  if (typeof body.fontSize === "number") patch.fontSize = body.fontSize;
  if (body.readerWidth === "narrow" || body.readerWidth === "medium" || body.readerWidth === "wide") patch.readerWidth = body.readerWidth;
  if (body.theme === "light" || body.theme === "dark" || body.theme === "system") patch.theme = body.theme;

  const settings = updateSettings(patch);
  return Response.json(settings);
}
