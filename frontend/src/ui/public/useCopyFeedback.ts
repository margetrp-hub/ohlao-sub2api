import { onBeforeUnmount, ref, watch } from 'vue'

// Feedback belongs to the value on screen, even if a clipboard permission prompt is still open.
export function useCopyFeedback(value: () => string) {
  const state = ref<'idle' | 'pending' | 'done' | 'failed'>('idle')
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function reset() {
    revision++
    clearTimeout(timer)
    state.value = 'idle'
  }
  watch(value, reset, { flush: 'sync' })
  onBeforeUnmount(reset)

  async function copy() {
    if (state.value === 'pending') return
    reset()
    const request = revision
    state.value = 'pending'
    try {
      await navigator.clipboard.writeText(value())
      if (request === revision) state.value = 'done'
    } catch {
      if (request === revision) state.value = 'failed'
    }
    if (request === revision) timer = setTimeout(reset, state.value === 'failed' ? 4000 : 1700)
  }
  return { state, copy }
}
