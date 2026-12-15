import { useSyncExternalStore } from 'react'

import { currentLocale, currentLocalePreference, subscribeToLocale, translate } from './i18n'
import { supportedLocales, type Locale, type LocalePreference } from './locales'

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeToLocale, currentLocale, currentLocale)
}

export function useLocalePreference(): LocalePreference {
  return useSyncExternalStore(subscribeToLocale, currentLocalePreference, currentLocalePreference)
}

export type Translator = typeof translate & { readonly locale: Locale }

const translators = new Map<Locale, Translator>(supportedLocales.map((locale) => [locale, Object.assign(translate.bind(null), { locale })]))

/**
 * The translate function; the component re-renders when the language changes. Each language has a function of its own,
 * so that what React Compiler or memo keeps for one `t` is made again in the new language.
 */
export function useT(): Translator {
  return translators.get(useLocale())!
}
