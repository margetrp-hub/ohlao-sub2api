import type { CSSProperties } from 'vue'

const PLATFORMS: Record<string, { label: string; color: string }> = {
  anthropic: { label: 'Anthropic', color: '#b66b4c' },
  openai: { label: 'OpenAI', color: '#278572' },
  gemini: { label: 'Gemini', color: '#557bd5' },
  grok: { label: 'Grok', color: '#64748b' },
  antigravity: { label: 'Antigravity', color: '#7b70c2' },
  deepseek: { label: 'DeepSeek', color: '#4d71c7' },
  kimi: { label: 'Kimi', color: '#6d68ae' },
  zhipu: { label: 'GLM', color: '#4b8b9c' },
  minimax: { label: 'MiniMax', color: '#c16b88' },
  composite: { label: '多平台', color: '#5b8390' },
  opencode_go: { label: 'OpenCode Go', color: '#70836a' },
  typesafe: { label: 'Typesafe', color: '#5a7e9a' },
  command_code: { label: 'Command Code', color: '#8a759b' },
  cline: { label: 'Cline', color: '#678a86' },
  ollama_cloud: { label: 'Ollama Cloud', color: '#5c7c8a' },
  qwen: { label: 'Qwen', color: '#6e65b8' }
}

/** Preserve unknown configured platforms; never infer a provider from a group name. */
export function platformMeta(platform?: string | null) {
  const key = platform?.trim().toLowerCase() || 'unknown'
  const known = PLATFORMS[key]
  return { key, label: known?.label ?? (platform?.trim() || '未标注平台'), color: known?.color ?? '#74848b', iconPlatform: key }
}

/** Identity-based color stays stable across pagination, sorting and translated names. */
export function groupColorStyle(groupId?: number | string | null, groupName?: string | null): CSSProperties {
  const identity = groupId != null ? String(groupId) : (groupName?.trim() || 'unassigned')
  let hash = 2166136261
  for (const char of identity) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  const hue = (hash >>> 0) % 360
  return {
    '--group-color': `hsl(${hue} 42% 32%)`,
    '--group-tint': `hsl(${hue} 42% 95%)`,
    '--group-border': `hsl(${hue} 35% 86%)`,
    '--group-dark-color': `hsl(${hue} 54% 78%)`,
    '--group-dark-tint': `hsl(${hue} 52% 60% / 0.14)`,
    '--group-dark-border': `hsl(${hue} 58% 66% / 0.28)`
  }
}
