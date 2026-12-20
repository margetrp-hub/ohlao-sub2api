import { createI18n } from 'vue-i18n'

type LocaleCode = 'en' | 'zh'
type LocaleScope = 'auth' | 'user' | 'full'

type LocaleMessages = Record<string, any>

const LOCALE_KEY = 'sub2api_locale'
const DEFAULT_LOCALE: LocaleCode = 'en'

const localeLoaders: Record<LocaleCode, () => Promise<{ default: LocaleMessages }>> = {
  en: () => import('./locales/en'),
  zh: () => import('./locales/zh')
}
const userLocaleLoaders: Record<LocaleCode, () => Promise<{ default: LocaleMessages }>> = {
  en: () => import('./locales/en/user'),
  zh: () => import('./locales/zh/user')
}
const adminExtraLocaleLoaders: Record<LocaleCode, () => Promise<{ default: LocaleMessages }>> = {
  en: () => import('./locales/en/admin-extra'),
  zh: () => import('./locales/zh/admin-extra')
}
const authLocaleLoaders: typeof localeLoaders = {
  en: () => import('./locales/en/common'),
  zh: () => import('./locales/zh/common')
}

function isLocaleCode(value: string): value is LocaleCode {
  return value === 'en' || value === 'zh'
}

function getDefaultLocale(): LocaleCode {
  const saved = localStorage.getItem(LOCALE_KEY)
  if (saved && isLocaleCode(saved)) {
    return saved
  }

  const browserLang = navigator.language.toLowerCase()
  if (browserLang.startsWith('zh')) {
    return 'zh'
  }

  return DEFAULT_LOCALE
}

export const i18n = createI18n({
  legacy: false,
  locale: getDefaultLocale(),
  fallbackLocale: DEFAULT_LOCALE,
  messages: {},
  // 禁用 HTML 消息警告 - 引导步骤使用富文本内容（driver.js 支持 HTML）
  // 这些内容是内部定义的，不存在 XSS 风险
  warnHtmlMessage: false
})

const loadedLocales = new Set<string>()
const pendingLocales = new Map<string, Promise<void>>()

export async function loadLocaleMessages(locale: LocaleCode, scope: LocaleScope = 'full'): Promise<void> {
  const key = `${locale}:${scope}`
  if (loadedLocales.has(key) || loadedLocales.has(`${locale}:full`)) {
    return
  }
  if (scope === 'auth' && loadedLocales.has(`${locale}:user`)) {
    return
  }

  let pending = pendingLocales.get(key)
  if (!pending) {
    const loader = (() => {
      if (scope === 'auth') return authLocaleLoaders[locale]
      if (scope === 'user') return userLocaleLoaders[locale]
      // Avoid re-downloading user dictionaries if the user tier is already resident.
      if (loadedLocales.has(`${locale}:user`)) {
        return adminExtraLocaleLoaders[locale]
      }
      return localeLoaders[locale]
    })()
    pending = loader().then(module => {
      // Auth, user, and admin downloads can overlap during navigation. Merging
      // preserves already-loaded keys without clobbering sibling tiers.
      i18n.global.mergeLocaleMessage(locale, module.default)
      loadedLocales.add(key)
      if (scope === 'full') {
        loadedLocales.add(`${locale}:user`)
        loadedLocales.add(`${locale}:auth`)
      } else if (scope === 'user') {
        loadedLocales.add(`${locale}:auth`)
      }
    }).finally(() => pendingLocales.delete(key))
    pendingLocales.set(key, pending)
  }
  await pending
}

export async function initI18n(scope: LocaleScope = 'auth'): Promise<void> {
  const current = getLocale()
  await loadLocaleMessages(current, scope)
  document.documentElement.setAttribute('lang', current)
}

export async function setLocale(locale: string, scope: LocaleScope = 'full'): Promise<void> {
  if (!isLocaleCode(locale)) {
    return
  }

  await loadLocaleMessages(locale, scope)
  i18n.global.locale.value = locale
  try {
    localStorage.setItem(LOCALE_KEY, locale)
    localStorage.setItem('ohlao-language', locale)
    localStorage.setItem('image-sub2api-studio-language', locale === 'en' ? 'en' : 'zh-CN')
  } catch {
    // Ignore storage write restrictions.
  }
  document.documentElement.setAttribute('lang', locale)
}

export function getLocale(): LocaleCode {
  const current = i18n.global.locale.value
  return isLocaleCode(current) ? current : DEFAULT_LOCALE
}

export const availableLocales = [
  { code: 'en', name: 'English', flag: '🇺🇸' },
  { code: 'zh', name: '中文', flag: '🇨🇳' }
] as const

export default i18n
