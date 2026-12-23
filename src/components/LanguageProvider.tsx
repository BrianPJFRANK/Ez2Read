"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { htmlLang, isUiLanguage, translate, type MessageKey, type UiLanguage } from "@/lib/i18n";
import type { Settings } from "@/lib/types";

type LanguageContextValue = {
  language: UiLanguage;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  setLanguage: (language: UiLanguage) => void;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({
  children,
  initialLanguage = "zh-Hant",
}: {
  children: ReactNode;
  initialLanguage?: UiLanguage;
}) {
  const [language, setLanguageState] = useState<UiLanguage>(initialLanguage);

  useEffect(() => {
    fetch("/api/settings")
      .then((response) => response.json())
      .then((settings: Settings) => {
        if (isUiLanguage(settings.uiLanguage)) setLanguageState(settings.uiLanguage);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    document.documentElement.lang = htmlLang(language);
  }, [language]);

  const value = useMemo<LanguageContextValue>(() => ({
    language,
    t: (key, vars) => translate(language, key, vars),
    setLanguage: (next) => {
      setLanguageState(next);
      void fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uiLanguage: next }),
      });
    },
  }), [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error("LanguageProvider is missing");
  return value;
}
