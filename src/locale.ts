import { getLocales } from 'expo-localization';

/** Current device language and region for currency formatting. */
export function deviceLocale(): string {
  return getLocales()[0]?.languageTag ?? 'en-US';
}
