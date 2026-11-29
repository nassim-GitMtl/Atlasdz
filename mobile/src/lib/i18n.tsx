import { reloadAppAsync } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getLocales } from 'expo-localization';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { I18nManager, Platform } from 'react-native';

import { readValue, removeValue, writeValue } from './storage';
import { strings, type Strings } from './strings';
import type { Locale } from './types';

const KEY = 'atlas.locale';
/** The language a direction restart was last tried for (see matchDirection). */
const DIRECTION_RETRY_KEY = 'atlas.direction-retry';

/**
 * Native layout follows the app's language: Arabic right to left, French and English left to
 * right. The phone's own language decides it at first (an Arabic phone starts right to left), so
 * a different saved choice is applied with one restart. Never twice in a row for the same
 * language, and not in Expo Go, which resets the direction on every start.
 */
async function matchDirection(locale: Locale) {
  if (Platform.OS === 'web') return;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return;
  const rtl = locale === 'ar';
  const retried = await readValue(DIRECTION_RETRY_KEY);
  if (I18nManager.isRTL === rtl) {
    if (retried !== null) await removeValue(DIRECTION_RETRY_KEY);
    return;
  }
  if (retried === locale) return;
  await writeValue(DIRECTION_RETRY_KEY, locale);
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  await reloadAppAsync('layout direction');
}

interface I18n {
  readonly locale: Locale;
  readonly t: Strings;
  readonly rtl: boolean;
  readonly setLocale: (next: Locale) => Promise<void>;
}

const I18nContext = createContext<I18n | null>(null);

const deviceLocale = (): Locale => {
  const code = getLocales()[0]?.languageCode;
  return code === 'ar' || code === 'en' ? code : 'fr';
};

/** French, Arabic or English: the saved choice, else the phone's language. */
export function I18nProvider({ children }: { readonly children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(deviceLocale);

  useEffect(() => {
    void readValue(KEY).then(async (saved) => {
      const chosen = saved === 'fr' || saved === 'ar' || saved === 'en' ? saved : deviceLocale();
      setLocaleState(chosen);
      await matchDirection(chosen);
    });
  }, []);

  const setLocale = useCallback(async (next: Locale) => {
    await writeValue(KEY, next);
    setLocaleState(next);
    const rtl = next === 'ar';
    // React Native flips the layout direction only after a restart.
    if (Platform.OS !== 'web' && I18nManager.isRTL !== rtl) {
      I18nManager.allowRTL(rtl);
      I18nManager.forceRTL(rtl);
      await reloadAppAsync('language changed');
    }
  }, []);

  const value = useMemo(
    () => ({ locale, t: strings[locale], rtl: locale === 'ar', setLocale }),
    [locale, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (value === null) throw new Error('useI18n outside I18nProvider');
  return value;
}
