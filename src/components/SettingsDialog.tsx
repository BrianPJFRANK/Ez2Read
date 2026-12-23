"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useI18n } from "@/components/LanguageProvider";
import { UI_LANGUAGES, type MessageKey } from "@/lib/i18n";
import type { Settings, ThemeMode, UiLanguage } from "@/lib/types";

function maskApiKey(length: number) {
  return "*".repeat(Math.max(0, length));
}

function LanguageMenu({
  value,
  onChange,
}: {
  value: UiLanguage;
  onChange: (value: UiLanguage) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = UI_LANGUAGES.find((item) => item.id === value) ?? UI_LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={t("uiLanguage")}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((currentOpen) => !currentOpen)}
        className="flex h-8 items-center gap-2 rounded-full bg-neutral-100 py-1.5 pr-3.5 pl-3.5 text-sm text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
      >
        <span>{current.label}</span>
        <svg className="h-3.5 w-3.5 shrink-0 text-neutral-500" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 4.5L6 8l3.5-3.5" />
        </svg>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={t("uiLanguage")}
          className="absolute top-full right-0 z-30 mt-2 min-w-40 rounded-2xl bg-white py-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] dark:bg-neutral-900 dark:shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
        >
          {UI_LANGUAGES.map((item) => {
            const selected = item.id === value;
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(item.id);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-8 px-4 py-2.5 text-left text-sm text-neutral-800 hover:bg-neutral-50 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                <span>{item.label}</span>
                {selected && (
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 8.5l3 3 6-6.5" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const SETTINGS_SECTIONS: { id: "general" | "model"; labelKey: MessageKey; icon: ReactNode }[] = [
  {
    id: "general",
    labelKey: "settingsGeneral",
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9c.3.6.9 1 1.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
      </svg>
    ),
  },
  {
    id: "model",
    labelKey: "settingsModel",
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
      </svg>
    ),
  },
];

const THEMES: { id: ThemeMode; labelKey: MessageKey; icon: ReactNode }[] = [
  {
    id: "light",
    labelKey: "light",
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364-6.364-1.414 1.414M7.05 16.95l-1.414 1.414m0-11.314L7.05 7.05m9.9 9.9 1.414 1.414M12 8a4 4 0 100 8 4 4 0 000-8z" />
      </svg>
    ),
  },
  {
    id: "dark",
    labelKey: "dark",
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M21 14.5A8.5 8.5 0 1110.5 3 7 7 0 0021 14.5z" />
      </svg>
    ),
  },
  {
    id: "system",
    labelKey: "system",
    icon: (
      <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <rect x="3.5" y="5" width="17" height="12" rx="1.5" strokeWidth={1.75} />
        <path strokeLinecap="round" strokeWidth={1.75} d="M8 19h8" />
      </svg>
    ),
  },
];

export function SettingsDialog({
  open,
  settings,
  theme,
  onClose,
  onThemeChange,
  onSaved,
}: {
  open: boolean;
  settings: Settings | null;
  theme: ThemeMode;
  onClose: () => void;
  onThemeChange: (theme: ThemeMode) => void;
  onSaved: (settings: Settings) => void;
}) {
  const { t, language, setLanguage } = useI18n();
  const [section, setSection] = useState<(typeof SETTINGS_SECTIONS)[number]["id"]>("general");
  const [saveHintId, setSaveHintId] = useState(0);
  const [apiKeyMasked, setApiKeyMasked] = useState(false);
  const [form, setForm] = useState({
    baseUrl: "",
    apiKey: "",
    model: "",
    contextTokens: 32000,
  });

  useEffect(() => {
    if (!open) return;
    setSection("general");
    setSaveHintId(0);
  }, [open]);

  useEffect(() => {
    if (!open || !settings) return;
    const masked = settings.hasApiKey;
    setApiKeyMasked(masked);
    setForm({
      baseUrl: settings.baseUrl,
      apiKey: masked ? maskApiKey(settings.apiKeyLength) : "",
      model: settings.model,
      contextTokens: settings.contextTokens,
    });
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const fieldClass = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100";

  async function saveModel(event: FormEvent) {
    event.preventDefault();
    const apiKey = apiKeyMasked || form.apiKey === maskApiKey(settings?.apiKeyLength ?? 0) ? "" : form.apiKey;
    const response = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        baseUrl: form.baseUrl,
        apiKey,
        model: form.model,
        contextTokens: form.contextTokens,
      }),
    });
    const next = (await response.json()) as Settings;
    onSaved(next);
    setApiKeyMasked(next.hasApiKey);
    setForm((current) => ({ ...current, apiKey: next.hasApiKey ? maskApiKey(next.apiKeyLength) : "" }));
    setSaveHintId((current) => current + 1);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-6" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="flex h-[min(34rem,calc(100vh-3rem))] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-neutral-900"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <h2 id="settings-title" className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">{t("settings")}</h2>
          <button type="button" onClick={onClose} aria-label={t("closeSettings")} className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav className="flex w-56 shrink-0 flex-col gap-1.5 px-3 pb-4">
            {SETTINGS_SECTIONS.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 rounded-xl px-4 py-3 text-left text-base ${
                    active
                      ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-white"
                      : "text-neutral-600 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  }`}
                >
                  {item.icon}
                  {t(item.labelKey)}
                </button>
              );
            })}
          </nav>
          <div className="min-w-0 flex-1 overflow-visible px-6 pb-6">
            {section === "general" && (
              <div>
                <p className="mb-3 text-sm text-neutral-700 dark:text-neutral-300">{t("appearance")}</p>
                <div className="grid grid-cols-3 gap-3">
                  {THEMES.map((item) => {
                    const active = theme === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onThemeChange(item.id)}
                        className={`flex flex-col items-center gap-2 rounded-xl border px-4 py-5 text-sm ${
                          active
                            ? "border-neutral-200 bg-neutral-100 text-neutral-900 dark:border-neutral-600 dark:bg-neutral-800 dark:text-white"
                            : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
                        }`}
                      >
                        {item.icon}
                        {t(item.labelKey)}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-5 flex items-center justify-between gap-6 border-t border-neutral-200 py-4 dark:border-neutral-800">
                  <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">{t("uiLanguage")}</span>
                  <LanguageMenu value={language} onChange={setLanguage} />
                </div>
              </div>
            )}
            {section === "model" && (
              <form onSubmit={saveModel} className="flex h-full flex-col">
                <label className="flex items-center justify-between gap-6 border-b border-neutral-200 py-4 dark:border-neutral-800">
                  <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">Base URL</span>
                  <input
                    type="text"
                    value={form.baseUrl}
                    onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className={`${fieldClass} max-w-xs`}
                  />
                </label>
                <label className="flex items-center justify-between gap-6 border-b border-neutral-200 py-4 dark:border-neutral-800">
                  <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">API Key</span>
                  <input
                    type={apiKeyMasked ? "text" : "password"}
                    value={form.apiKey}
                    onFocus={() => {
                      if (!apiKeyMasked) return;
                      setApiKeyMasked(false);
                      setForm((current) => ({ ...current, apiKey: "" }));
                    }}
                    onBlur={(event) => {
                      if (event.target.value || !settings?.hasApiKey) return;
                      setApiKeyMasked(true);
                      setForm((current) => ({ ...current, apiKey: maskApiKey(settings.apiKeyLength) }));
                    }}
                    onChange={(event) => {
                      setApiKeyMasked(false);
                      setSaveHintId(0);
                      setForm({ ...form, apiKey: event.target.value });
                    }}
                    placeholder="sk-..."
                    className={`${fieldClass} max-w-xs`}
                    autoComplete="off"
                  />
                </label>
                <label className="flex items-center justify-between gap-6 border-b border-neutral-200 py-4 dark:border-neutral-800">
                  <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">{t("modelName")}</span>
                  <input
                    type="text"
                    value={form.model}
                    onChange={(event) => setForm({ ...form, model: event.target.value })}
                    placeholder="gpt-4o-mini"
                    className={`${fieldClass} max-w-xs`}
                  />
                </label>
                <label className="flex items-center justify-between gap-6 py-4">
                  <span className="shrink-0 text-sm text-neutral-800 dark:text-neutral-200">{t("contextLength")}</span>
                  <input
                    type="number"
                    min={1}
                    value={form.contextTokens}
                    onChange={(event) => setForm({ ...form, contextTokens: parseInt(event.target.value, 10) || 32000 })}
                    className={`${fieldClass} max-w-xs`}
                  />
                </label>
                <div className="mt-auto flex items-center justify-end pt-4">
                  <div className="relative">
                    {saveHintId > 0 && (
                      <span
                        key={saveHintId}
                        className="settings-saved-hint pointer-events-none absolute top-1/2 right-full mr-3 flex items-center gap-1 whitespace-nowrap text-sm font-medium text-green-600"
                        onAnimationEnd={() => setSaveHintId(0)}
                      >
                        <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 8.5l3 3 6-6.5" />
                        </svg>
                        {t("saved")}
                      </span>
                    )}
                    <button type="submit" className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">
                      {t("save")}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
