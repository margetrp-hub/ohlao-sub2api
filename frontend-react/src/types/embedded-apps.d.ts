declare module '@embedded-studio/StudioApp.jsx' {
  import type { ComponentType } from 'react'

  export interface StudioNativeHostProps {
    embedded?: boolean
    theme?: 'light' | 'dark'
    locale?: 'zh-CN' | 'en'
    mode?: 'image' | 'video' | ''
    onNavigate?: (path: string) => void
    onBalanceUpdated?: () => void
    onThemeToggle?: () => void
    onRefreshAuthToken?: () => Promise<string | null>
  }

  export const StudioApp: ComponentType<{ nativeHost?: StudioNativeHostProps }>
  export default StudioApp
}

declare module '@embedded-studio/studio/components/StudioErrorBoundary.jsx' {
  import type { ComponentType, ReactNode } from 'react'

  export const StudioErrorBoundary: ComponentType<{
    scope?: string
    onClearCache?: () => void
    children?: ReactNode
  }>
}

declare module '@embedded-studio/studio/runtime/studioShared.js' {
  export function clearCurrentSessionCache(): void
}

declare module '@embedded-studio/aiGatewayClient' {
  export const STUDIO_GATEWAY_PROXY: boolean
  export function resetStudioEmbeddedBootstrap(): void
  export function hasSameOriginGatewaySession(): boolean
  export function syncGatewayProxySessionFromHost(options?: {
    staleToken?: string
    forceRefresh?: boolean
  }): Promise<{ accessToken?: string } | null>
  export class AiGatewayClient {
    session: { accessToken?: string; gatewayType?: string }
    constructor(options?: { session?: { accessToken?: string; gatewayType?: string } })
    listKeys(): Promise<Array<{ id: string | number; name?: string; status?: string; key?: string }>>
  }
}

declare module '@embedded-studio/studio/util/hostBridge.js' {
  export function registerStudioHostBridge(bridge: {
    navigate?: (path: string) => void
    onBalanceUpdated?: () => void
    onRefreshAuthToken?: () => Promise<string | null>
  }): () => void
}

declare module '@embedded-haolema/bunker/BunkerApp' {
  import type { ComponentType, ReactNode } from 'react'

  export interface BunkerNativeHostProps {
    nativeEmbedded?: boolean
    assetBase?: string
    skipDocumentTitle?: boolean
    theme?: 'light' | 'dark'
    locale?: 'zh-CN' | 'en'
    onBalanceUpdated?: () => void
    onNavigate?: (path: string) => void
  }

  export const BunkerApp: ComponentType<{ nativeHost?: BunkerNativeHostProps }>
  export const BunkerErrorBoundary: ComponentType<{
    locale?: 'zh-CN' | 'en'
    onReset?: () => void
    children?: ReactNode
  }>
  export default BunkerApp
}

declare module '@embedded-haolema/bunker/components/BunkerErrorBoundary' {
  import type { ComponentType, ReactNode } from 'react'

  export const BunkerErrorBoundary: ComponentType<{
    locale?: 'zh-CN' | 'en'
    onReset?: () => void
    children?: ReactNode
  }>
}
