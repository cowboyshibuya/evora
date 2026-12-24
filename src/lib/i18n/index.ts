import fr from "./fr.json" with { type: "json" };
import { enGB, fr as french } from "date-fns/locale";

export type Locale = "en" | "fr";
export type LanguagePreference = "system" | Locale;
export type MessageKey = keyof typeof fr;
export type MessageValues = Record<string, unknown>;
export const LANGUAGE_STORAGE_KEY = "evora:language";
export const languageOptions = [
  { value: "system", label: "System" },
  { value: "en", label: "English" },
  { value: "fr", label: "Français" },
] as const;

export function resolveLocale(
  preference: string | null | undefined,
  languages: readonly string[] = [],
): Locale {
  if (preference === "en" || preference === "fr") return preference;
  for (const language of languages) {
    const base = language.toLowerCase().split(/[-_]/)[0];
    if (base === "fr" || base === "en") return base;
  }
  return "en";
}
export function clientLocale(): Locale {
  return typeof document !== "undefined" &&
    document.documentElement.lang === "fr"
    ? "fr"
    : "en";
}
export const intlLocale = (locale: Locale) =>
  locale === "fr" ? "fr-BE" : "en-IE";
export const dateLocale = (locale: Locale) => (locale === "fr" ? french : enGB);

/** English source messages are stable keys. Unknown server messages stay readable. */
export function translate(
  message: string,
  values: MessageValues = {},
  locale: Locale = "en",
): string {
  const template =
    locale === "fr" ? (fr[message as MessageKey] ?? message) : message;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.hasOwn(values, key) ? String(values[key]) : match,
  );
}
export function t(message: string, values: MessageValues = {}) {
  return translate(message, values, clientLocale());
}
export function plural(
  count: number,
  one: string,
  other: string,
  values: MessageValues = {},
  locale = clientLocale(),
) {
  return translate(
    new Intl.PluralRules(intlLocale(locale)).select(count) === "one"
      ? one
      : other,
    { ...values, count },
    locale,
  );
}

/** Request-scoped locale resolution; never mutates process-wide state. */
export function requestLocale(header: string | null): Locale {
  const languages = (header || "")
    .split(",")
    .map((part, order) => {
      const [language, ...parameters] = part.trim().split(";");
      const q = parameters.find((parameter) =>
        parameter.trim().startsWith("q="),
      );
      const quality = q ? Number(q.trim().slice(2)) : 1;
      return { language, quality, order };
    })
    .filter((entry) => entry.quality > 0 && entry.quality <= 1)
    .sort((a, b) => b.quality - a.quality || a.order - b.order);
  return resolveLocale(
    "system",
    languages.map((entry) => entry.language),
  );
}
export function errorMessage(message: string, locale: Locale = clientLocale()) {
  if (
    locale === "fr" &&
    !Object.hasOwn(fr, message) &&
    /^(Invalid |Too |Required)/.test(message)
  )
    return translate("Check the information you entered.", {}, locale);
  return translate(message, {}, locale);
}
