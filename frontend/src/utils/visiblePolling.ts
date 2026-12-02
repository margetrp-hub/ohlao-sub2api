/** Poll only a visible workspace. Returning restores one stale read, not missed ticks. */
export function createVisiblePolling(options: {
  intervalMs: number | (() => number)
  refresh: () => Promise<unknown>
  isStale: () => boolean
  resumeDelayMs?: number
}) {
  let enabled = false
  let busy = false
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const interval = () => typeof options.intervalMs === 'function' ? options.intervalMs() : options.intervalMs
  function cancel() { clearTimeout(timer); timer = undefined }
  function schedule(delay: number) {
    cancel()
    if (enabled && !document.hidden) timer = setTimeout(run, delay)
  }
  async function run() {
    timer = undefined
    if (!enabled || document.hidden) return
    const current = generation
    if (busy || !options.isStale()) { schedule(interval()); return }
    busy = true
    try { await options.refresh() }
    finally {
      busy = false
      if (current === generation) schedule(interval())
    }
  }
  function visibilityChanged() {
    if (document.hidden) cancel()
    else schedule(options.isStale() ? options.resumeDelayMs ?? 350 : interval())
  }
  return {
    start() {
      if (enabled) return
      enabled = true
      document.addEventListener('visibilitychange', visibilityChanged)
      schedule(interval())
    },
    stop() {
      enabled = false
      generation++
      cancel()
      document.removeEventListener('visibilitychange', visibilityChanged)
    },
  }
}
