import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  LANGUAGE_STORAGE_KEY,
  translate,
  resolveLocale,
  type LanguagePreference,
  type Locale,
} from "./index";
export { t, plural } from "./index";

const LanguageContext = createContext<{
  locale: Locale;
  preference: LanguagePreference;
  setLanguage: (preference: LanguagePreference) => void;
} | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Match server markup during hydration; then resolve the saved/browser preference.
  const [locale, setLocale] = useState<Locale>("en");
  const [preference, setPreference] = useState<LanguagePreference>("system");
  // This render makes React finish hydrating the page below in English first.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    if (!hydrated) return;
    const apply = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      } catch {
        /* System default. */
      }
      const preference = saved === "en" || saved === "fr" ? saved : "system";
      const locale = resolveLocale(preference, navigator.languages);
      document.documentElement.lang = locale;
      setLocale(locale);
      setPreference(preference);
    };
    apply();
    const storage = (event: StorageEvent) => {
      if (event.key === LANGUAGE_STORAGE_KEY || event.key === null) apply();
    };
    window.addEventListener("languagechange", apply);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener("languagechange", apply);
      window.removeEventListener("storage", storage);
    };
  }, [hydrated]);
  useEffect(() => {
    document.title = translate(
      "Evora — A little more clarity for your company",
      {},
      locale,
    );
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        "content",
        translate(
          "Your finances, invoices, documents, and plans. One thoughtful, open source workspace for your company.",
          {},
          locale,
        ),
      );
  }, [locale]);
  const setLanguage = (preference: LanguagePreference) => {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, preference);
    } catch {
      /* Keep this tab's preference. */
    }
    const next = resolveLocale(preference, navigator.languages);
    document.documentElement.lang = next;
    setPreference(preference);
    setLocale(next);
  };
  return (
    <LanguageContext.Provider value={{ locale, preference, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}
export function useI18n() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("Language provider is missing.");
  return context;
}
