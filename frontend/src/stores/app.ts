/**
 * Application State Store
 * Manages global UI state including sidebar, loading indicators, and toast notifications
 */

import { defineStore } from 'pinia'
import { ref, computed, onScopeDispose } from 'vue'
import type { Toast, ToastType, PublicSettings } from '@/types'
import { i18n } from '@/i18n'
import {
  checkUpdates as checkUpdatesAPI,
  type VersionInfo,
  type ReleaseInfo
} from '@/api/admin/system'
import { getPublicSettings as fetchPublicSettingsAPI } from '@/api/auth'
import { applySiteDefaultAppearanceIfUnset } from '@/ui/pearl/appearance'

export const useAppStore = defineStore('app', () => {
  // ==================== State ====================

  const sidebarCollapsed = ref<boolean>(false)
  const mobileOpen = ref<boolean>(false)
  const sidebarScrollTop = ref<number>(0)
  const loading = ref<boolean>(false)
  const toasts = ref<Toast[]>([])

  // Public settings cache state
  const publicSettingsLoaded = ref<boolean>(false)
  const publicSettingsLoading = ref<boolean>(false)
  const siteName = ref<string>('Sub2API')
  const siteLogo = ref<string>('')
  const siteVersion = ref<string>('')
  const contactInfo = ref<string>('')
  const apiBaseUrl = ref<string>('')
  const docUrl = ref<string>('')
  const cachedPublicSettings = ref<PublicSettings | null>(null)
  let publicSettingsRequest: Promise<PublicSettings | null> | null = null

  // Version cache state
  const versionLoaded = ref<boolean>(false)
  const versionLoading = ref<boolean>(false)
  const currentVersion = ref<string>('')
  const latestVersion = ref<string>('')
  const hasUpdate = ref<boolean>(false)
  const buildType = ref<string>('source')
  const releaseInfo = ref<ReleaseInfo | null>(null)
  // OHLAO_VERSION_WARNING_STATE
  const versionWarning = ref<string>('')
  // OHLAO_VERSION_WARNING_LOCALIZATION
  function localizeVersionWarning(warning?: string): string {
    if (!warning) return ''
    if (warning.includes('UPDATE_GITHUB_TOKEN')) return i18n.global.t('version.releaseTokenRequired')
    return i18n.global.t('version.updateCheckFailed')
  }

  // Auto-incrementing ID for toasts
  let toastIdCounter = 0
  const pausedToastIds = ref(new Set<string>())
  const toastTimers = new Map<string, {
    timeout?: ReturnType<typeof setTimeout>
    remaining: number
    startedAt: number
    reasons: Set<'hover' | 'focus'>
  }>()

  // ==================== Computed ====================

  const hasActiveToasts = computed(() => toasts.value.length > 0)
  const backendModeEnabled = computed(() => cachedPublicSettings.value?.backend_mode_enabled ?? false)
  const isSubsite = computed(() => cachedPublicSettings.value?.is_subsite ?? false)
  const subsiteId = computed(() => cachedPublicSettings.value?.subsite_id ?? 0)
  const subsiteDomain = computed(() => cachedPublicSettings.value?.subsite_domain ?? '')
  const subsiteFooterText = computed(() => cachedPublicSettings.value?.subsite_footer_text ?? '')
  const subsiteShowMainAnnouncements = computed(() => cachedPublicSettings.value?.subsite_show_main_announcements ?? false)
  const subsiteEnabled = computed(() => cachedPublicSettings.value?.subsite_enabled ?? false)
  const subsiteSelfApplyEnabled = computed(() => cachedPublicSettings.value?.subsite_self_apply_enabled ?? false)
  const subsiteHomeTheme = computed(() => cachedPublicSettings.value?.subsite_home_theme || 'flagship')
  const subsiteHomeCustomURL = computed(() => cachedPublicSettings.value?.subsite_home_custom_url || '')
  const subsiteDefaultThemePalette = computed(() => cachedPublicSettings.value?.subsite_default_theme_palette || '')
  const subsiteDefaultThemeMode = computed(() => cachedPublicSettings.value?.subsite_default_theme_mode || '')
  const subsiteLoginMediaUrl = computed(() => cachedPublicSettings.value?.subsite_login_media_url || '')
  const subsiteLoginMediaType = computed(() => cachedPublicSettings.value?.subsite_login_media_type || '')
  const subsitePaymentMode = computed(() => cachedPublicSettings.value?.subsite_payment_mode || 'platform')
  const ticketEnabled = computed(() => cachedPublicSettings.value?.ticket_enabled !== false)
  const ticketMinBalance = computed(() => Math.max(0, Number(cachedPublicSettings.value?.ticket_min_balance ?? 0) || 0))
  const teamEnabled = computed(() => cachedPublicSettings.value?.team_enabled !== false)
  const teamSelfApplyEnabled = computed(() => cachedPublicSettings.value?.team_self_apply_enabled ?? true)
  const frontendReactRoutes = computed<string[]>(() => {
    const routes = cachedPublicSettings.value?.frontend_react_routes
    return Array.isArray(routes) ? routes : []
  })

  const loadingCount = ref<number>(0)

  // ==================== Actions ====================

  /**
   * Toggle sidebar collapsed state
   */
  function toggleSidebar(): void {
    sidebarCollapsed.value = !sidebarCollapsed.value
  }

  /**
   * Set sidebar collapsed state explicitly
   * @param collapsed - Whether sidebar should be collapsed
   */
  function setSidebarCollapsed(collapsed: boolean): void {
    sidebarCollapsed.value = collapsed
  }

  /**
   * Toggle mobile sidebar open state
   */
  function toggleMobileSidebar(): void {
    mobileOpen.value = !mobileOpen.value
  }

  /**
   * Set mobile sidebar open state explicitly
   * @param open - Whether mobile sidebar should be open
   */
  function setMobileOpen(open: boolean): void {
    mobileOpen.value = open
  }

  /**
   * Set global loading state
   * @param isLoading - Whether app is in loading state
   */
  function setLoading(isLoading: boolean): void {
    if (isLoading) {
      loadingCount.value++
    } else {
      loadingCount.value = Math.max(0, loadingCount.value - 1)
    }
    loading.value = loadingCount.value > 0
  }

  /**
   * Show a toast notification
   * @param type - Type of toast (success, error, info, warning)
   * @param message - Toast message content
   * @param duration - Auto-dismiss duration in ms (undefined = no auto-dismiss)
   * @returns Toast ID for manual dismissal
   */
  function showToast(
    type: ToastType,
    message: string,
    duration?: number,
    optionsOrAction?: Toast['action'] | {
      title?: string
      action?: Toast['action']
      actions?: Toast['actions']
      onExpire?: Toast['onExpire']
      undoable?: boolean
    }
  ): string {
    const options =
      optionsOrAction && 'label' in optionsOrAction && 'onClick' in optionsOrAction
        ? { action: optionsOrAction }
        : optionsOrAction
    const id = `toast-${++toastIdCounter}`
    const hasActions = Boolean(options?.action || (options?.actions && options.actions.length > 0))
    const effectiveDuration = duration ?? (hasActions ? 5200 : undefined)
    const toast: Toast = {
      id,
      type,
      message,
      title: options?.title,
      duration: effectiveDuration,
      startTime: effectiveDuration !== undefined ? Date.now() : undefined,
      action: options?.action,
      actions: options?.actions,
      onExpire: options?.onExpire,
      undoable: options?.undoable
    }

    toasts.value.push(toast)

    // Auto-dismiss if duration is specified
    if (effectiveDuration !== undefined) {
      toastTimers.set(id, {
        timeout: setTimeout(() => hideToast(id, { expire: true }), effectiveDuration),
        remaining: effectiveDuration,
        startedAt: Date.now(),
        reasons: new Set()
      })
    }

    return id
  }

  function showActionToast(options: {
    type?: ToastType
    message: string
    title?: string
    duration?: number
    actionLabel?: string
    onAction?: () => void | Promise<void>
    actions?: Toast['actions']
    onExpire?: () => void | Promise<void>
    undoable?: boolean
  }): string {
    const primaryAction =
      options.actionLabel && options.onAction
        ? { label: options.actionLabel, onClick: options.onAction }
        : undefined
    return showToast(options.type ?? 'info', options.message, options.duration ?? 5000, {
      title: options.title,
      action: primaryAction,
      actions: options.actions,
      onExpire: options.onExpire,
      undoable: options.undoable
    })
  }

  function showUndoToast(options: {
    message: string
    title?: string
    undoLabel?: string
    duration?: number
    onUndo: () => void | Promise<void>
    onCommit?: () => void | Promise<void>
    type?: ToastType
  }): string {
    const isZh = String(i18n.global.locale.value || 'zh').startsWith('zh')
    return showActionToast({
      type: options.type ?? 'info',
      message: options.message,
      title: options.title,
      duration: options.duration ?? 5000,
      actionLabel: options.undoLabel ?? (isZh ? '撤销' : 'Undo'),
      onAction: options.onUndo,
      onExpire: options.onCommit,
      undoable: true
    })
  }

  function triggerToastAction(id: string, actionIndex = 0): void {
    const toast = toasts.value.find((t) => t.id === id)
    if (!toast) return
    const actionList = toast.actions?.length ? toast.actions : toast.action ? [toast.action] : []
    const action = actionList[actionIndex]
    if (!action) return
    hideToast(id, { expire: false })
    void Promise.resolve(action.onClick()).catch((err) => {
      console.error('Toast action failed:', err)
    })
  }

  function undoLatestToast(): boolean {
    for (let i = toasts.value.length - 1; i >= 0; i--) {
      const candidate = toasts.value[i]
      if (candidate.undoable && candidate.action) {
        triggerToastAction(candidate.id)
        return true
      }
    }
    return false
  }

  function pauseToast(id: string, reason: 'hover' | 'focus'): void {
    const timer = toastTimers.get(id)
    if (!timer || timer.reasons.has(reason)) return
    if (timer.reasons.size === 0) {
      clearTimeout(timer.timeout)
      timer.timeout = undefined
      timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt))
    }
    timer.reasons.add(reason)
    pausedToastIds.value.add(id)
  }

  function resumeToast(id: string, reason: 'hover' | 'focus'): void {
    const timer = toastTimers.get(id)
    if (!timer || !timer.reasons.delete(reason) || timer.reasons.size > 0) return
    pausedToastIds.value.delete(id)
    timer.startedAt = Date.now()
    timer.timeout = setTimeout(() => hideToast(id, { expire: true }), timer.remaining)
  }

  function isToastPaused(id: string): boolean {
    return pausedToastIds.value.has(id)
  }

  /**
   * Show a success toast
   * @param message - Success message
   * @param duration - Auto-dismiss duration in ms (default: 3000)
   */
  function showSuccess(message: string, duration: number = 3000, action?: Toast['action']): string {
    return showToast('success', message, action ? Math.max(duration, 5200) : duration, action)
  }

  /**
   * Show an error toast
   * @param message - Error message
   * @param duration - Auto-dismiss duration in ms (default: 5000)
   */
  function showError(message: string, duration: number = 5000, action?: Toast['action']): string {
    return showToast('error', message, duration, action)
  }

  /**
   * Show an info toast
   * @param message - Info message
   * @param duration - Auto-dismiss duration in ms (default: 3000)
   */
  function showInfo(message: string, duration: number = 3000, action?: Toast['action']): string {
    return showToast('info', message, action ? Math.max(duration, 5200) : duration, action)
  }

  /**
   * Show a warning toast
   * @param message - Warning message
   * @param duration - Auto-dismiss duration in ms (default: 4000)
   */
  function showWarning(message: string, duration: number = 4000, action?: Toast['action']): string {
    return showToast('warning', message, action ? Math.max(duration, 5200) : duration, action)
  }

  /**
   * Hide a specific toast by ID
   * @param id - Toast ID to hide
   */
  function hideToast(id: string, opts?: { expire?: boolean }): void {
    clearTimeout(toastTimers.get(id)?.timeout)
    toastTimers.delete(id)
    pausedToastIds.value.delete(id)
    const index = toasts.value.findIndex((t) => t.id === id)
    if (index !== -1) {
      const [removed] = toasts.value.splice(index, 1)
      const shouldExpire = opts?.expire !== false
      if (shouldExpire && removed?.onExpire) {
        void Promise.resolve(removed.onExpire()).catch((err) => {
          console.error('Toast onExpire failed:', err)
        })
      }
    }
  }

  /**
   * Clear all toasts
   */
  function clearAllToasts(): void {
    toastTimers.forEach((timer) => clearTimeout(timer.timeout))
    toastTimers.clear()
    pausedToastIds.value.clear()
    toasts.value = []
  }

  onScopeDispose(clearAllToasts)

  /**
   * Execute an async operation with loading state
   * Automatically manages loading indicator
   * @param operation - Async operation to execute
   * @returns Promise resolving to operation result
   */
  async function withLoading<T>(operation: () => Promise<T>): Promise<T> {
    setLoading(true)
    try {
      return await operation()
    } finally {
      setLoading(false)
    }
  }

  /**
   * Execute an async operation with loading and error handling
   * Shows error toast on failure
   * @param operation - Async operation to execute
   * @param errorMessage - Custom error message (optional)
   * @returns Promise resolving to operation result or null on error
   */
  async function withLoadingAndError<T>(
    operation: () => Promise<T>,
    errorMessage?: string
  ): Promise<T | null> {
    setLoading(true)
    try {
      return await operation()
    } catch (error) {
      const message =
        errorMessage ||
        (error as { message?: string }).message ||
        i18n.global.t('common.unknownError')
      showError(message)
      return null
    } finally {
      setLoading(false)
    }
  }

  /**
   * Reset app state to defaults
   * Useful for cleanup or testing
   */
  function reset(): void {
    sidebarCollapsed.value = false
    loading.value = false
    loadingCount.value = 0
    clearAllToasts()
  }

  // ==================== Version Management ====================

  /**
   * Fetch version info (uses cache unless force=true)
   * @param force - Force refresh from API
   */
  async function fetchVersion(force = false): Promise<VersionInfo | null> {
    // Return cached data if available and not forcing refresh
    if (versionLoaded.value && !force) {
      return {
        current_version: currentVersion.value,
        latest_version: latestVersion.value,
        has_update: hasUpdate.value,
        build_type: buildType.value,
        release_info: releaseInfo.value || undefined,
        warning: versionWarning.value || undefined,
        cached: true
      }
    }

    // Prevent duplicate requests
    if (versionLoading.value) {
      return null
    }

    versionLoading.value = true
    try {
      const data = await checkUpdatesAPI(force)
      currentVersion.value = data.current_version
      latestVersion.value = data.latest_version
      hasUpdate.value = data.has_update
      buildType.value = data.build_type || 'source'
      releaseInfo.value = data.release_info || null
      versionWarning.value = localizeVersionWarning(data.warning)
      versionLoaded.value = true
      return data
    } catch (error) {
      console.error('Failed to fetch version:', error)
      versionWarning.value = i18n.global.t('version.updateCheckFailed')
      hasUpdate.value = false
      latestVersion.value = ''
      releaseInfo.value = null
      return null
    } finally {
      versionLoading.value = false
    }
  }

  /**
   * Clear version cache (e.g., after update)
   */
  function clearVersionCache(): void {
    versionLoaded.value = false
    hasUpdate.value = false
    versionWarning.value = ''
  }

  // ==================== Public Settings Management ====================

  /**
   * Apply settings to store state (internal helper to avoid code duplication)
   */
  function applySettings(config: PublicSettings): void {
    if (typeof window !== 'undefined') {
      window.__APP_CONFIG__ = { ...config }
    }
    cachedPublicSettings.value = config
    siteName.value = config.site_name || 'Sub2API'
    siteLogo.value = config.site_logo || ''
    siteVersion.value = config.version || ''
    contactInfo.value = config.contact_info || ''
    apiBaseUrl.value = config.api_base_url || ''
    docUrl.value = config.doc_url || ''
    publicSettingsLoaded.value = true
    applySiteDefaultAppearanceIfUnset(
      Boolean(config.is_subsite),
      config.subsite_default_theme_palette,
      config.subsite_default_theme_mode,
    )
  }

  /**
   * Fetch public settings (uses cache unless force=true)
   * @param force - Force refresh from API
   */
  function fetchPublicSettings(force = false): Promise<PublicSettings | null> {
    // An active request always wins over cache/force semantics so every caller observes
    // the same refresh result and no older request can overwrite a newer one.
    if (publicSettingsRequest) {
      return publicSettingsRequest
    }

    // Check for injected config from server (eliminates flash)
    if (!publicSettingsLoaded.value && !force && window.__APP_CONFIG__) {
      applySettings(window.__APP_CONFIG__)
      return Promise.resolve(window.__APP_CONFIG__)
    }

    // Return cached data if available and not forcing refresh
    if (publicSettingsLoaded.value && !force) {
      if (cachedPublicSettings.value) {
        return Promise.resolve({ ...cachedPublicSettings.value })
      }
      return Promise.resolve({
        registration_enabled: false,
        email_verify_enabled: false,
        force_email_on_third_party_signup: false,
        registration_email_suffix_whitelist: [],
        promo_code_enabled: true,
        password_reset_enabled: false,
        invitation_code_enabled: false,
        turnstile_enabled: false,
        turnstile_site_key: '',
        aliyun_captcha_enabled: false,
        aliyun_captcha_scene_id: '',
        aliyun_captcha_prefix: '',
        aliyun_captcha_region: 'cn',
        site_name: siteName.value,
        site_logo: siteLogo.value,
        site_subtitle: '',
        api_base_url: apiBaseUrl.value,
        contact_info: contactInfo.value,
        doc_url: docUrl.value,
        home_content: '',
        compact_home_enabled: false,
        hide_ccs_import_button: false,
        payment_enabled: false,
        table_default_page_size: 20,
        table_page_size_options: [10, 20, 50, 100],
        custom_menu_items: [],
        custom_endpoints: [],
        linuxdo_oauth_enabled: false,
        wechat_oauth_enabled: false,
        wechat_oauth_open_enabled: false,
        wechat_oauth_mp_enabled: false,
        wechat_oauth_mobile_enabled: false,
        oidc_oauth_enabled: false,
        oidc_oauth_provider_name: 'OIDC',
        github_oauth_enabled: false,
        google_oauth_enabled: false,
        backend_mode_enabled: false,
        passkey_enabled: false,
        version: siteVersion.value,
        balance_low_notify_enabled: false,
        account_quota_notify_enabled: false,
        balance_low_notify_threshold: 0,
        channel_monitor_enabled: true,
        channel_monitor_default_interval_seconds: 60,
        available_channels_enabled: false,
        subscription_enabled: true,
        payment_balance_disabled: false,
        model_plaza_enabled: false,
        model_plaza_require_auth: false,
        plugin_management_enabled: false,
        risk_control_enabled: false,
        service_quota_enabled: false,
        affiliate_enabled: false,
        allow_user_view_error_requests: false,
        frontend_react_routes: [],
        is_subsite: false,
        subsite_id: 0,
        subsite_domain: '',
        subsite_footer_text: '',
        subsite_show_main_announcements: false,
        subsite_self_apply_enabled: false,
        subsite_login_media_url: '',
        subsite_login_media_type: '',
        subsite_payment_mode: 'platform',
      })
    }

    publicSettingsLoading.value = true
    let apiRequest: Promise<PublicSettings>
    try {
      apiRequest = fetchPublicSettingsAPI()
    } catch (error) {
      console.error('Failed to fetch public settings:', error)
      publicSettingsLoading.value = false
      return Promise.resolve(null)
    }

    const request = apiRequest
      .then((data) => {
        applySettings(data)
        return data
      })
      .catch((error) => {
        console.error('Failed to fetch public settings:', error)
        return null
      })
      .finally(() => {
        if (publicSettingsRequest === request) {
          publicSettingsRequest = null
          publicSettingsLoading.value = false
        }
      })

    publicSettingsRequest = request
    return request
  }

  /**
   * Clear public settings cache
   */
  function clearPublicSettingsCache(): void {
    publicSettingsLoaded.value = false
    cachedPublicSettings.value = null
  }

  /**
   * Initialize settings from injected config (window.__APP_CONFIG__)
   * This is called synchronously before Vue app mounts to prevent flash
   * @returns true if config was found and applied, false otherwise
   */
  function initFromInjectedConfig(): boolean {
    if (window.__APP_CONFIG__) {
      applySettings(window.__APP_CONFIG__)
      return true
    }
    return false
  }

  // ==================== Return Store API ====================

  return {
    // State
    sidebarCollapsed,
    mobileOpen,
    sidebarScrollTop,
    loading,
    toasts,

    // Public settings state
    publicSettingsLoaded,
    siteName,
    siteLogo,
    siteVersion,
    contactInfo,
    apiBaseUrl,
    docUrl,
    cachedPublicSettings,

    // Version state
    versionLoaded,
    versionLoading,
    currentVersion,
    latestVersion,
    hasUpdate,
    buildType,
    releaseInfo,
    versionWarning,

    // Computed
    hasActiveToasts,
    backendModeEnabled,
    isSubsite,
    subsiteId,
    subsiteDomain,
    subsiteFooterText,
    subsiteShowMainAnnouncements,
    subsiteEnabled,
    subsiteSelfApplyEnabled,
    subsiteHomeTheme,
    subsiteHomeCustomURL,
    subsiteDefaultThemePalette,
    subsiteDefaultThemeMode,
    subsiteLoginMediaUrl,
    subsiteLoginMediaType,
    subsitePaymentMode,
    ticketEnabled,
    ticketMinBalance,
    teamEnabled,
    teamSelfApplyEnabled,
    frontendReactRoutes,

    // Actions
    toggleSidebar,
    setSidebarCollapsed,
    toggleMobileSidebar,
    setMobileOpen,
    setLoading,
    showToast,
    showActionToast,
    showUndoToast,
    triggerToastAction,
    undoLatestToast,
    showSuccess,
    showError,
    showInfo,
    showWarning,
    hideToast,
    pauseToast,
    resumeToast,
    isToastPaused,
    clearAllToasts,
    withLoading,
    withLoadingAndError,
    reset,

    // Version actions
    fetchVersion,
    clearVersionCache,

    // Public settings actions
    fetchPublicSettings,
    clearPublicSettingsCache,
    initFromInjectedConfig
  }
})
