import { useSyncExternalStore } from 'react'
import { getLocale, subscribeLocale, t, type LocaleCode } from '@/i18n'

/** Reactive locale + translator; re-renders subscribers on setLocale(). */
export function useLocale(): { locale: LocaleCode; t: typeof t } {
  const locale = useSyncExternalStore(subscribeLocale, getLocale, getLocale)
  return { locale, t }
}
