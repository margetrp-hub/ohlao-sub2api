import type { GroupOpenAIUltrafastConfig } from '@/types'

export function createUltrafastForm(config?: Partial<GroupOpenAIUltrafastConfig>): GroupOpenAIUltrafastConfig {
  return {
    enabled: config?.enabled ?? false,
    models: [...(config?.models ?? ['gpt-6-astra', 'gpt-6.1-sol'])],
    multiplier: config?.multiplier ?? 6,
    no_long_context: config?.no_long_context ?? true,
  }
}
