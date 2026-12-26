import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type AppLanguage = 'ne' | 'en';

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  toggleLang: () => void;
  t: (neText: string, enText: string) => string;
  isNepali: boolean;
}

const STORAGE_KEY = 'ledgersheet_lang_v1';

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readStoredLang(): AppLanguage {
  if (typeof window === 'undefined') return 'ne';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ne') return saved;
  } catch {
    // ignore storage errors
  }
  return 'ne';
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(readStoredLang);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ne' ? 'en' : 'ne');
  }, [lang, setLang]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = useCallback(
    (neText: string, enText: string) => (lang === 'ne' ? neText : enText),
    [lang],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang,
      toggleLang,
      t,
      isNepali: lang === 'ne',
    }),
    [lang, setLang, toggleLang, t],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: 'ne',
      setLang: () => undefined,
      toggleLang: () => undefined,
      t: (neText: string) => neText,
      isNepali: true,
    };
  }
  return ctx;
}
