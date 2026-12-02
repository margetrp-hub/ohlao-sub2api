import { readonly, ref } from 'vue'

const open = ref(false)
export function useCompanion() {
  return { open: readonly(open), show: () => { open.value = true }, close: () => { open.value = false } }
}

export type CompanionIntent = 'usage' | 'balance' | 'keys' | 'help'

// These are explicit station queries, not a simulated language model.
export function resolveCompanionIntent(message: string): CompanionIntent {
  if (/\b(key|keys|credential|credentials)\b|密钥|金鑰/i.test(message)) return 'keys'
  if (/\b(balance|credit|credits)\b|余额|餘額/i.test(message)) return 'balance'
  if (/\b(usage|token|tokens|cost|requests?|today)\b|用量|消耗|消费|请求|今日|今天/i.test(message)) return 'usage'
  return 'help'
}
