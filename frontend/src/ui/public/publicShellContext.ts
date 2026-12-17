import type { InjectionKey } from 'vue'

/**
 * Signals to nested PublicSiteLayout instances that an outer persistent
 * public shell (in PearlRouteOutlet) is already mounted, so switching
 * between /catalog, /image, /video and /docs swaps only the inner view
 * without tearing down the header, paper grid or footer.
 */
export const PUBLIC_SITE_SHELL_PROVIDED: InjectionKey<boolean> = Symbol('ohlao:public-site-shell')
