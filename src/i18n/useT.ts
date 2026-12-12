import { useSyncExternalStore } from 'react'

import { currentLocale, currentLocalePreference, subscribeToLocale, translate } from './i18n'
import type { Locale, LocalePreference } from './locales'

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeToLocale, currentLocale, currentLocale)
}

export function useLocalePreference(): LocalePreference {
  return useSyncExternalStore(subscribeToLocale, currentLocalePreference, currentLocalePreference)
}

const translators = new Map<Locale, typeof translate>()

/**
 * The translate function; the component re-renders when the language changes. Each language has a function of its own,
 * so that what React Compiler or memo keeps for one `t` is made again in the new language.
 */
export function useT(): typeof translate {
  const locale = useLocale()
  let t = translators.get(locale)
  if (!t) {
    t = ((...args: Parameters<typeof translate>) => translate(...args)) as typeof translate
    translators.set(locale, t)
  }
  return t
}
