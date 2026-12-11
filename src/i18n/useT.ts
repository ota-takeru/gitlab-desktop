import { useSyncExternalStore } from 'react'

import { currentLocale, currentLocalePreference, subscribeToLocale, translatorFor, type translate } from './i18n'
import type { Locale, LocalePreference } from './locales'

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeToLocale, currentLocale, currentLocale)
}

export function useLocalePreference(): LocalePreference {
  return useSyncExternalStore(subscribeToLocale, currentLocalePreference, currentLocalePreference)
}

/** The translate function of the language shown; a new language gives a new function, and renders the component again. */
export function useT(): typeof translate {
  return translatorFor(useLocale())
}
