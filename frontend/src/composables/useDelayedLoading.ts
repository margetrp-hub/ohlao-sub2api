import { onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'

/**
 * Delays showing a skeleton/loader indicator until `delayMs` has elapsed so fast
 * responses (< 220ms) settle directly without visual flicker.
 */
export function useDelayedLoading(
  loading: MaybeRefOrGetter<boolean>,
  delayMs = 220
): Ref<boolean> {
  const visible = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  watch(
    () => Boolean(toValue(loading)),
    isLoading => {
      clear()
      if (!isLoading) {
        visible.value = false
        return
      }
      if (delayMs <= 0) {
        visible.value = true
        return
      }
      timer = setTimeout(() => {
        timer = null
        visible.value = true
      }, delayMs)
    },
    { immediate: true }
  )

  onScopeDispose(clear)

  return visible
}
