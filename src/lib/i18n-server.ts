import { getSettings } from "@/lib/db/settings";
import { isUiLanguage, translate, type MessageKey, type UiLanguage } from "@/lib/i18n";

export function currentUiLanguage(): UiLanguage {
  const language = getSettings().uiLanguage;
  return isUiLanguage(language) ? language : "zh-Hant";
}

export function serverT(key: MessageKey, vars?: Record<string, string | number>) {
  return translate(currentUiLanguage(), key, vars);
}
