/**
 * 路由预加载组合式函数
 * 在浏览器空闲时预加载可能访问的下一个页面，提升导航体验
 *
 * 优化说明：
 * - 不使用静态 import() 映射表，避免增加入口文件大小
 * - 通过路由配置动态获取组件的 import 函数
 * - 只在实际需要预加载时才执行
 */
import { ref, readonly } from 'vue'
import type { RouteLocationNormalized, Router } from 'vue-router'

/**
 * 组件导入函数类型
 */
type ComponentImportFn = () => Promise<unknown>

/**
 * 预加载邻接表：定义每个路由应该预加载哪些相邻路由
 * 只存储路由路径，不存储 import 函数，避免打包问题
 */
const PREFETCH_ADJACENCY: Record<string, string[]> = {
  // Public routes - 文档、模型广场、AI 生图/视频、监控与登录互跳预热
  '/docs': ['/catalog', '/image', '/video', '/login'],
  '/catalog': ['/docs', '/image', '/video', '/login'],
  '/model-plaza': ['/docs', '/image', '/video', '/dashboard'],
  '/image': ['/video', '/catalog', '/docs'],
  '/video': ['/image', '/catalog', '/docs'],
  '/monitor': ['/catalog', '/docs'],
  '/login': ['/register', '/dashboard'],
  // Admin routes - 预加载最常访问的相邻页面（保持 /admin/dashboard 2 项契约兼容单测）
  '/admin/dashboard': ['/admin/accounts', '/admin/users'],
  '/admin/accounts': ['/admin/dashboard', '/admin/groups', '/admin/channels', '/admin/ops'],
  '/admin/users': ['/admin/groups', '/admin/dashboard', '/admin/tickets', '/admin/usage'],
  '/admin/groups': ['/admin/subscriptions', '/admin/users', '/admin/channels'],
  '/admin/subscriptions': ['/admin/groups', '/admin/redeem', '/admin/orders'],
  '/admin/ops': ['/admin/channels/monitor', '/admin/accounts', '/admin/usage', '/admin/tickets'],
  '/admin/channels/monitor': ['/admin/ops', '/admin/channels', '/admin/accounts'],
  '/admin/channels': ['/admin/groups', '/admin/accounts', '/admin/channels/monitor'],
  '/admin/usage': ['/admin/ops', '/admin/users', '/admin/tickets'],
  '/admin/tickets': ['/admin/users', '/admin/orders', '/admin/usage'],
  '/admin/orders': ['/admin/subscriptions', '/admin/redeem', '/admin/tickets'],
  '/admin/settings': ['/admin/dashboard', '/admin/announcements', '/admin/tickets'],
  // User routes（保持 /dashboard 2 项契约兼容单测）
  '/dashboard': ['/keys', '/usage'],
  '/keys': ['/dashboard', '/usage', '/docs', '/tickets'],
  '/usage': ['/keys', '/dashboard', '/purchase', '/tickets'],
  '/purchase': ['/orders', '/subscriptions', '/redeem'],
  '/subscriptions': ['/purchase', '/orders', '/usage'],
  '/orders': ['/purchase', '/subscriptions', '/tickets'],
  '/redeem': ['/usage', '/profile', '/purchase'],
  '/profile': ['/dashboard', '/keys', '/tickets'],
  '/activities/game': ['/activities/checkin', '/dashboard', '/usage'],
  '/announcements': ['/dashboard', '/tickets'],
  '/tickets': ['/dashboard', '/usage', '/orders', '/docs']
}

/**
 * requestIdleCallback 的返回类型
 */
type IdleCallbackHandle = number | ReturnType<typeof setTimeout>

/**
 * requestIdleCallback polyfill (Safari < 15)
 */
const scheduleIdleCallback = (
  callback: IdleRequestCallback,
  options?: IdleRequestOptions
): IdleCallbackHandle => {
  if (typeof window.requestIdleCallback === 'function') {
    return window.requestIdleCallback(callback, options)
  }
  return setTimeout(() => {
    callback({ didTimeout: false, timeRemaining: () => 50 })
  }, 260)
}

const cancelScheduledCallback = (handle: IdleCallbackHandle): void => {
  if (typeof window.cancelIdleCallback === 'function' && typeof handle === 'number') {
    window.cancelIdleCallback(handle)
  } else {
    clearTimeout(handle)
  }
}

/**
 * 路由预加载组合式函数
 *
 * @param router - Vue Router 实例，用于获取路由组件
 */
export function useRoutePrefetch(router?: Router) {
  // 当前挂起的预加载任务句柄
  const pendingPrefetchHandle = ref<IdleCallbackHandle | null>(null)

  // 已预加载的路由集合
  const prefetchedRoutes = ref<Set<string>>(new Set())

  /**
   * 从路由配置中获取组件的 import 函数
   */
  const getComponentImporter = (path: string): ComponentImportFn | null => {
    if (!router) return null

    const routes = router.getRoutes()
    const route = routes.find((r) => r.path === path)

    if (route && route.components?.default) {
      const component = route.components.default
      // 检查是否是懒加载组件（函数形式）
      if (typeof component === 'function') {
        return component as ComponentImportFn
      }
    }
    return null
  }

  /**
   * 获取当前路由应该预加载的路由路径列表
   */
  const getPrefetchPaths = (route: RouteLocationNormalized): string[] => {
    return PREFETCH_ADJACENCY[route.path] || []
  }

  /**
   * 执行单个组件的预加载
   */
  const prefetchComponent = async (importFn: ComponentImportFn): Promise<void> => {
    try {
      await importFn()
    } catch (error) {
      // 静默处理预加载错误
      if (import.meta.env.DEV) {
        console.debug('[Prefetch] Failed to prefetch component:', error)
      }
    }
  }

  /**
   * 取消挂起的预加载任务
   */
  const cancelPendingPrefetch = (): void => {
    if (pendingPrefetchHandle.value !== null) {
      cancelScheduledCallback(pendingPrefetchHandle.value)
      pendingPrefetchHandle.value = null
    }
  }

  /**
   * 触发路由预加载
   */
  const triggerPrefetch = (route: RouteLocationNormalized): void => {
    cancelPendingPrefetch()

    const prefetchPaths = getPrefetchPaths(route)
    if (prefetchPaths.length === 0) return

    pendingPrefetchHandle.value = scheduleIdleCallback(
      () => {
        pendingPrefetchHandle.value = null

        const routePath = route.path
        if (prefetchedRoutes.value.has(routePath)) return

        // 获取需要预加载的组件 import 函数
        const importFns: ComponentImportFn[] = []
        for (const path of prefetchPaths) {
          const importFn = getComponentImporter(path)
          if (importFn) {
            importFns.push(importFn)
          }
        }

        if (importFns.length > 0) {
          Promise.all(importFns.map(prefetchComponent)).then(() => {
            prefetchedRoutes.value.add(routePath)
          })
        }
      },
      { timeout: 500 }
    )
  }

  /**
   * 重置预加载状态
   */
  const resetPrefetchState = (): void => {
    cancelPendingPrefetch()
    prefetchedRoutes.value.clear()
  }

  /**
   * 判断是否为管理员路由
   */
  const isAdminRoute = (path: string): boolean => {
    return path.startsWith('/admin')
  }

  /**
   * 获取预加载配置（兼容旧 API）
   */
  const getPrefetchConfig = (route: RouteLocationNormalized): ComponentImportFn[] => {
    const paths = getPrefetchPaths(route)
    const importFns: ComponentImportFn[] = []
    for (const path of paths) {
      const importFn = getComponentImporter(path)
      if (importFn) importFns.push(importFn)
    }
    return importFns
  }

  return {
    prefetchedRoutes: readonly(prefetchedRoutes),
    triggerPrefetch,
    cancelPendingPrefetch,
    resetPrefetchState,
    _getPrefetchConfig: getPrefetchConfig,
    _isAdminRoute: isAdminRoute
  }
}

// 兼容旧测试的导出
export const _adminPrefetchMap = PREFETCH_ADJACENCY
export const _userPrefetchMap = PREFETCH_ADJACENCY

const NON_SPA_PREFIXES = ['/api/', '/v1/', '/v1beta/', '/media/', '/ohlao-', '/ohlaoo-', '/game/', '/studio/']
const STANDALONE_PATHS = new Set(['/', '/home', '/logout'])

function isSaveDataActive(): boolean {
  if (typeof navigator === 'undefined') return false
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  return Boolean(conn?.saveData || (conn?.effectiveType && /^(slow-)?2g$/i.test(conn.effectiveType)))
}

/**
 * 全局导航意图预加载：鼠标悬停 / 键盘聚焦 / 触控按下站内链接时，
 * 立即提前并行拉取目标路由的懒加载组件 chunk，消除点击后的网络等待。
 */
export function installLinkIntentPrefetch(router: Router): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {}
  const warmedPaths = new Set<string>()

  const warmHref = (rawHref: string | null) => {
    if (!rawHref || isSaveDataActive()) return
    let url: URL
    try {
      url = new URL(rawHref, window.location.origin)
    } catch {
      return
    }
    if (url.origin !== window.location.origin) return
    const cleanPath = url.pathname.replace(/\/+$/, '') || '/'
    if (STANDALONE_PATHS.has(cleanPath) || warmedPaths.has(cleanPath)) return
    if (NON_SPA_PREFIXES.some(prefix => cleanPath.startsWith(prefix))) return

    warmedPaths.add(cleanPath)
    try {
      const resolved = router.resolve(cleanPath + url.search)
      for (const record of resolved.matched) {
        const comp = record.components?.default
        if (typeof comp === 'function') {
          void (comp as ComponentImportFn)().catch(() => {
            warmedPaths.delete(cleanPath)
          })
        }
      }
    } catch {
      warmedPaths.delete(cleanPath)
    }
  }

  const onIntent = (event: Event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const anchor = target.closest('a[href]')
    if (!anchor) return
    if (anchor.getAttribute('target') === '_blank' || anchor.hasAttribute('download')) return
    warmHref(anchor.getAttribute('href'))
  }

  document.addEventListener('pointerover', onIntent, { passive: true })
  document.addEventListener('pointerdown', onIntent, { passive: true })
  document.addEventListener('focusin', onIntent, { passive: true })
  document.addEventListener('touchstart', onIntent, { passive: true })

  return () => {
    document.removeEventListener('pointerover', onIntent)
    document.removeEventListener('pointerdown', onIntent)
    document.removeEventListener('focusin', onIntent)
    document.removeEventListener('touchstart', onIntent)
  }
}
