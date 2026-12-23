import type { Metadata } from "next";
import { LanguageProvider } from "@/components/LanguageProvider";
import { getSettings } from "@/lib/db/settings";
import { htmlLang, isUiLanguage, type UiLanguage } from "@/lib/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ez2Read",
  description: "本地優先的閱讀工作台",
  icons: { icon: "/icon.ico" },
};

function initialUiLanguage(): UiLanguage {
  try {
    const language = getSettings().uiLanguage;
    return isUiLanguage(language) ? language : "zh-Hant";
  } catch {
    return "zh-Hant";
  }
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const language = initialUiLanguage();
  return (
    <html lang={htmlLang(language)}>
      <body>
        <LanguageProvider initialLanguage={language}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
