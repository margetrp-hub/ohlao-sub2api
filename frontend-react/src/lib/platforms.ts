/**
 * Platform metadata & accent color helpers — 1:1 mirror of Vue
 * frontend/src/ui/pearl/lib/platforms.ts + frontend/src/utils/platformColors.ts.
 */
import { getLocale } from '@/i18n'

const PLATFORMS: Record<string, { label: string; color: string; accent: string }> = {
  anthropic: { label: 'Anthropic', color: '#b66b4c', accent: '#f97316' },
  openai: { label: 'OpenAI', color: '#278572', accent: '#22c55e' },
  gemini: { label: 'Gemini', color: '#557bd5', accent: '#3b82f6' },
  grok: { label: 'Grok', color: '#64748b', accent: '#71717a' },
  antigravity: { label: 'Antigravity', color: '#7b70c2', accent: 'var(--ui-accent, #0d9488)' },
  deepseek: { label: 'DeepSeek', color: '#4d71c7', accent: '#14b8a6' },
  kimi: { label: 'Kimi', color: '#6d68ae', accent: '#ec4899' },
  zhipu: { label: 'GLM', color: '#4b8b9c', accent: '#2563eb' },
  minimax: { label: 'MiniMax', color: '#c16b88', accent: '#f43f5e' },
  composite: { label: '多平台', color: '#5b8390', accent: '#06b6d4' },
  opencode_go: { label: 'OpenCode Go', color: '#70836a', accent: '#f59e0b' },
  typesafe: { label: 'Typesafe', color: '#5a7e9a', accent: '#0ea5e9' },
  command_code: { label: 'Command Code', color: '#8a759b', accent: '#737373' },
  cline: { label: 'Cline', color: '#678a86', accent: '#475569' },
  ollama_cloud: { label: 'Ollama Cloud', color: '#5c7c8a', accent: '#78716c' },
  qwen: { label: 'Qwen', color: '#6e65b8', accent: '#6e65b8' },
}

export function platformMeta(platform?: string | null) {
  const key = platform?.trim().toLowerCase() || 'unknown'
  const known = PLATFORMS[key]
  const isZh = getLocale() === 'zh'
  const label =
    key === 'composite'
      ? isZh
        ? '多平台'
        : 'Multi-Platform'
      : known?.label ?? (platform?.trim() || (isZh ? '未标注平台' : 'Other'))
  return {
    key,
    label,
    color: known?.color ?? '#74848b',
    iconPlatform: key,
  }
}

export function platformLabel(platform?: string | null): string {
  const key = platform?.trim().toLowerCase() || ''
  if (key === 'composite') return 'Composite'
  return PLATFORMS[key]?.label ?? (platform?.trim() || 'API')
}

export function platformAccentColor(platform?: string | null): string {
  const key = platform?.trim().toLowerCase() || ''
  return PLATFORMS[key]?.accent ?? '#14b8a6'
}
