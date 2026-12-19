import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import type {Locale} from '../types/madrasa.ts';
import {translations} from './translations.ts';

interface I18nContextValue {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  setLocale: (next: Locale) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{
  children: React.ReactNode;
  initialLocale?: Locale;
  onLocaleChange?: (locale: Locale) => void;
}> = ({children, initialLocale = 'bn', onLocaleChange}) => {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    setLocaleState(initialLocale);
  }, [initialLocale]);

  const dir: 'ltr' | 'rtl' = locale === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      onLocaleChange?.(next);
    },
    [onLocaleChange],
  );

  const t = useCallback(
    (key: string) => {
      return translations[locale]?.[key] ?? translations.bn[key] ?? translations.en[key] ?? key;
    },
    [locale],
  );

  const value = useMemo(() => ({locale, dir, setLocale, t}), [locale, dir, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
