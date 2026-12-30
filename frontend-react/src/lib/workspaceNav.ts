import type { CustomMenuItem, PublicSettings } from '@/api/contracts/publicSettings'
import { sanitizeUrl } from './url'

export interface BackupRechargeLink {
  id: string
  label: string
  url: string
}

export function customWorkspace(item: { url?: string; label: string }, admin: boolean): string {
  let pathname = ''
  try {
    pathname = new URL(item.url || '', 'https://workspace.invalid').pathname.toLowerCase()
  } catch {
    // Unknown destinations remain available under applications.
  }
  if (/^\/(game|games|lottery)(\/|$)/.test(pathname) || /游戏|抽奖|\b(game|lottery)\b/i.test(item.label)) {
    return admin ? 'operations' : 'activities'
  }
  if (/^\/(shop|store|purchase)(\/|$)/.test(pathname) || /商城|商店|\b(shop|store)\b/i.test(item.label)) {
    return admin ? 'billing' : 'purchase'
  }
  if (
    /^\/(recharge|top-up|topup|payment|checkout)(\/|$)/.test(pathname) ||
    /充值|\b(recharge|top[ -]?up)\b/i.test(item.label)
  ) {
    return admin ? 'billing' : 'purchase'
  }
  if (
    /^\/(studio|batch-image|video|videos)(\/|$)/.test(pathname) ||
    /图像|绘图|生图|视频|\b(studio|video)\b/i.test(item.label)
  ) {
    return admin ? 'applications' : 'creation'
  }
  return 'applications'
}

export function isBackupRechargeCustomItem(item: { url?: string; label: string }): boolean {
  const safeUrl = sanitizeUrl(item.url || '')
  if (!safeUrl || !/^https?:\/\//i.test(safeUrl)) return false
  if (customWorkspace(item, false) !== 'purchase') return false
  return /充值|备用|支付|套餐|\b(recharge|top[ -]?up|payment|checkout|billing|purchase)\b/i.test(item.label)
}

export function isEmbeddedGameMenu(item: { label: string; url?: string }): boolean {
  if (/活动游戏|activity\s*game/i.test(item.label)) return true
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://workspace.invalid'
    const url = new URL(item.url || '', base)
    return url.pathname === '/activities/game' || (url.origin === base && /^\/game\/?$/.test(url.pathname))
  } catch {
    return false
  }
}

export function resolveBackupRechargeLinks(
  settings: PublicSettings | null | undefined,
  isSubsite = false,
  fallbackLabel = '在线充值（备用）',
): BackupRechargeLink[] {
  const out: BackupRechargeLink[] = []
  const seenUrls = new Set<string>()
  const customItems = [...(settings?.custom_menu_items ?? [])]
    .filter((item) => item.visibility === 'user')
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  for (const item of customItems) {
    if (!isBackupRechargeCustomItem(item)) continue
    const safeUrl = sanitizeUrl(item.url || '')
    if (!safeUrl || seenUrls.has(safeUrl)) continue
    seenUrls.add(safeUrl)
    out.push({ id: `custom-${item.id}`, label: item.label, url: safeUrl })
  }
  if (isSubsite && settings?.purchase_subscription_enabled) {
    const safeExternal = sanitizeUrl(settings.purchase_subscription_url || '')
    if (safeExternal && /^https?:\/\//i.test(safeExternal) && !seenUrls.has(safeExternal)) {
      seenUrls.add(safeExternal)
      out.push({ id: 'subsite-backup-purchase', label: fallbackLabel, url: safeExternal })
    }
  }
  return out
}

/** User-visible custom menu items for the sidebar (excludes backup recharge links folded into /purchase and embedded game duplicates). */
export function resolveSidebarCustomMenuItems(
  settings: PublicSettings | null | undefined,
  hasUnifiedPurchase = true,
  hasGameCenter = true,
): CustomMenuItem[] {
  return [...(settings?.custom_menu_items ?? [])]
    .filter((item) => item.visibility === 'user')
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .filter((item) => {
      if (hasUnifiedPurchase && isBackupRechargeCustomItem(item)) return false
      if (hasGameCenter && isEmbeddedGameMenu(item)) return false
      return true
    })
}
