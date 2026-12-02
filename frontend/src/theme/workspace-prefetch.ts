import type { Router } from 'vue-router'

// Share imports across focus, pointer and successful-login intent. Only download
// route code: guards, page setup and business requests still run on navigation.
const imports = new WeakMap<Router, Map<Function, Promise<void>>>()

export async function prefetchWorkspaceRoute(router: Router, path: string): Promise<void> {
  const connection = (navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }).connection
  if (document.hidden || connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || '')) return
  if (!path.startsWith('/') || path.startsWith('//')) return
  let cache = imports.get(router)
  if (!cache) { cache = new Map(); imports.set(router, cache) }
  let components
  try {
    components = router.resolve(path).matched.flatMap(record => Object.values(record.components || {}))
  } catch { return } // Speculative work must never interrupt the actual navigation.
  await Promise.all(components.map(async component => {
    if (typeof component !== 'function' || 'displayName' in component || 'props' in component) return
    let pending = cache.get(component)
    if (!pending) {
      pending = Promise.resolve().then(() => (component as () => Promise<unknown>)()).then(() => undefined).catch(() => {
        // A failed warmup must not poison a later click or produce an error toast.
        cache!.delete(component)
      })
      cache.set(component, pending)
    }
    await pending
  }))
}
