import { getDb } from "./index";
import { isUiLanguage, normalizeSummaryLanguage } from "@/lib/i18n";
import type { Settings, ThemeMode } from "@/lib/types";

function normalizeTheme(value: string): ThemeMode {
  return value === "dark" || value === "system" ? value : "light";
}

interface SettingsRow {
  base_url: string;
  api_key: string;
  model: string;
  summary_language: string;
  context_tokens: number;
  font_size: number;
  reader_width: string;
  theme: string;
  ui_language: string;
}

export function getSettings(): Settings {
  const db = getDb();
  const row = db.prepare("SELECT * FROM settings WHERE id = 1").get() as SettingsRow | undefined;
  if (!row) {
    return {
      baseUrl: "",
      hasApiKey: false,
      apiKeyLength: 0,
      model: "",
      summaryLanguage: "follow",
      uiLanguage: "zh-Hant",
      contextTokens: 32000,
      fontSize: 18,
      readerWidth: "medium",
      theme: "light",
    };
  }
  return {
    baseUrl: row.base_url,
    hasApiKey: row.api_key.length > 0,
    apiKeyLength: row.api_key.length,
    model: row.model,
    summaryLanguage: normalizeSummaryLanguage(row.summary_language),
    uiLanguage: isUiLanguage(row.ui_language) ? row.ui_language : "zh-Hant",
    contextTokens: row.context_tokens,
    fontSize: row.font_size,
    readerWidth: row.reader_width as Settings["readerWidth"],
    theme: normalizeTheme(row.theme),
  };
}

export function getApiKey(): string {
  const db = getDb();
  const row = db.prepare("SELECT api_key FROM settings WHERE id = 1").get() as { api_key: string } | undefined;
  return row?.api_key ?? "";
}

export interface SettingsPatch {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  summaryLanguage?: string;
  uiLanguage?: string;
  contextTokens?: number;
  fontSize?: number;
  readerWidth?: string;
  theme?: string;
}

export function updateSettings(patch: SettingsPatch): Settings {
  const db = getDb();
  const fields: string[] = [];
  const values: Record<string, string | number> = {};
  if (patch.baseUrl !== undefined) { fields.push("base_url = :base_url"); values.base_url = patch.baseUrl; }
  if (patch.apiKey !== undefined && patch.apiKey !== "") { fields.push("api_key = :api_key"); values.api_key = patch.apiKey; }
  if (patch.model !== undefined) { fields.push("model = :model"); values.model = patch.model; }
  if (patch.summaryLanguage !== undefined) { fields.push("summary_language = :summary_language"); values.summary_language = patch.summaryLanguage; }
  if (patch.uiLanguage !== undefined) { fields.push("ui_language = :ui_language"); values.ui_language = patch.uiLanguage; }
  if (patch.contextTokens !== undefined) { fields.push("context_tokens = :context_tokens"); values.context_tokens = patch.contextTokens; }
  if (patch.fontSize !== undefined) { fields.push("font_size = :font_size"); values.font_size = patch.fontSize; }
  if (patch.readerWidth !== undefined) { fields.push("reader_width = :reader_width"); values.reader_width = patch.readerWidth; }
  if (patch.theme !== undefined) { fields.push("theme = :theme"); values.theme = patch.theme; }

  if (fields.length > 0) {
    const sql = `UPDATE settings SET ${fields.join(", ")} WHERE id = 1`;
    const named = Object.fromEntries(Object.entries(values).map(([k, v]) => [`:${k}`, v]));
    db.prepare(sql).run(named);
  }
  return getSettings();
}
