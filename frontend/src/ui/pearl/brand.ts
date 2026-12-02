/** Public pages ship with the same application; allow optional env override for split apex hosts. */
export const PUBLIC_WEBSITE_URL = '/'

export function resolvePublicWebsiteUrl(_hostname?: string): string {
  const configured = (import.meta.env.VITE_PUBLIC_WEBSITE_URL as string | undefined)?.trim()
  return configured || PUBLIC_WEBSITE_URL
}
