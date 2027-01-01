/**
 * Lightweight CSP-safe i18n runtime backed directly by the read-only synced
 * copy of ../frontend/src/i18n/locales/{zh,en} (scripts/sync-i18n.mjs).
 * Locale is persisted under the same storage keys as Vue (`sub2api_locale`).
 */
import enMessages from './locales-synced/en'
import zhMessages from './locales-synced/zh'

export type LocaleCode = 'en' | 'zh'
type MessageNode = string | { [key: string]: MessageNode }

export const LOCALE_KEY = 'sub2api_locale'
const DEFAULT_LOCALE: LocaleCode = 'en'
const MESSAGES: Record<LocaleCode, MessageNode> = {
  en: enMessages as unknown as MessageNode,
  zh: zhMessages as unknown as MessageNode,
}

function isLocaleCode(value: string | null): value is LocaleCode {
  return value === 'en' || value === 'zh'
}

function initialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem(LOCALE_KEY)
    if (isLocaleCode(saved)) return saved
  } catch {
    // storage unavailable — fall through to browser language
  }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')
    ? 'zh'
    : DEFAULT_LOCALE
}

let currentLocale: LocaleCode = initialLocale()
const listeners = new Set<() => void>()

export function getLocale(): LocaleCode {
  return currentLocale
}

export function setLocale(locale: LocaleCode): void {
  if (locale === currentLocale) return
  currentLocale = locale
  try {
    localStorage.setItem(LOCALE_KEY, locale)
    localStorage.setItem('ohlao-language', locale)
    localStorage.setItem('image-sub2api-studio-language', locale === 'en' ? 'en' : 'zh-CN')
  } catch {
    // ignore storage write restrictions
  }
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('lang', locale)
  }
  listeners.forEach((fn) => fn())
}

export function subscribeLocale(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== LOCALE_KEY && e.key !== null) return
    const next = initialLocale()
    if (next === currentLocale) return
    currentLocale = next
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('lang', next)
    }
    listeners.forEach((fn) => fn())
  })
}

function lookup(tree: MessageNode, key: string): string | undefined {
  let node: MessageNode | undefined = tree
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined
    node = node[part]
  }
  return typeof node === 'string' ? node : undefined
}

export type TranslateParams = Record<string, string | number>

/** t('keyUsage.daysLeft', { days: 3 }) — missing keys render as the key itself. */
export function t(key: string, params?: TranslateParams): string {
  const raw = lookup(MESSAGES[currentLocale], key) ?? lookup(MESSAGES[DEFAULT_LOCALE], key) ?? key
  if (!params) return raw
  return raw.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

export const availableLocales = [
  { code: 'en', name: 'English' },
  { code: 'zh', name: '中文' },
] as const
