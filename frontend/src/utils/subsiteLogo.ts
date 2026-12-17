export const SUBSITE_LOGO_MAX_BYTES = 300 * 1024

export const SUBSITE_LOGO_ALLOWED_MIME = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const

export type SubsiteLogoValidationError = 'svg_forbidden' | 'unsupported_type' | 'too_large'

export type SubsiteLogoValidationResult =
  | { ok: true }
  | { ok: false; reason: SubsiteLogoValidationError }

const ALLOWED_MIME_SET = new Set<string>(SUBSITE_LOGO_ALLOWED_MIME)
const BITMAP_DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i
const MAX_DATA_URI_LENGTH = 420 * 1024

export function validateSubsiteLogoFile(file: {
  type?: string | null
  size?: number | null
  name?: string | null
}): SubsiteLogoValidationResult {
  const mime = String(file.type || '').trim().toLowerCase()
  const name = String(file.name || '').trim().toLowerCase()

  if (mime === 'image/svg+xml' || name.endsWith('.svg')) {
    return { ok: false, reason: 'svg_forbidden' }
  }
  if (!ALLOWED_MIME_SET.has(mime)) {
    return { ok: false, reason: 'unsupported_type' }
  }
  const size = Number(file.size ?? 0)
  if (!Number.isFinite(size) || size <= 0 || size > SUBSITE_LOGO_MAX_BYTES) {
    return { ok: false, reason: 'too_large' }
  }
  return { ok: true }
}

export function isValidSubsiteLogoURL(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false

  const lower = trimmed.toLowerCase()
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:image/svg+xml')) {
    return false
  }
  if (lower.startsWith('data:')) {
    return trimmed.length <= MAX_DATA_URI_LENGTH && BITMAP_DATA_URI_RE.test(trimmed)
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//')
  }
  return lower.startsWith('https://')
}

export function readFileAsDataURL(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Failed to read image data URL'))
      }
    }
    reader.onerror = () => {
      reject(reader.error || new Error('Failed to read image file'))
    }
    reader.readAsDataURL(file)
  })
}
