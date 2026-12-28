/**
 * Minimal i18n runtime (batch 0-1): key lookup + {param} interpolation,
 * locale persisted under the same key as Vue (`sub2api_locale`), fallback en.
 *
 * Messages come from messages.generated.ts — a verbatim snapshot of the
 * batch-1 subtrees of the Vue locale source. The full locale tree is synced
 * read-only by scripts/sync-i18n.mjs (plan §3.3); when the synced tree is
 * wired in, only this module changes. Never edit wording here.
 */
import { enMessages, zhMessages, type MessageTree } from './messages.generated'

export type LocaleCode = 'en' | 'zh'

export const LOCALE_KEY = 'sub2api_locale'
const DEFAULT_LOCALE: LocaleCode = 'en'
const MESSAGES: Record<LocaleCode, MessageTree> = { en: enMessages, zh: zhMessages }

function isLocaleCode(value: string | null): value is LocaleCode {
  return value === 'en' || value === 'zh'
}

function initialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem(LOCALE_KEY)
    if (isLocaleCode(saved)) return saved
  } catch {
    // storage unavailable (privacy mode) — fall through to browser language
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
    // Same side keys Vue writes, so embedded apps stay in sync across SPAs.
    localStorage.setItem(LOCALE_KEY, locale)
    localStorage.setItem('ohlao-language', locale)
    localStorage.setItem('image-sub2api-studio-language', locale === 'en' ? 'en' : 'zh-CN')
  } catch {
    // ignore storage write restrictions
  }
  document.documentElement.setAttribute('lang', locale)
  listeners.forEach((fn) => fn())
}

export function subscribeLocale(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function lookup(tree: MessageTree, key: string): string | undefined {
  let node: string | MessageTree | undefined = tree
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
