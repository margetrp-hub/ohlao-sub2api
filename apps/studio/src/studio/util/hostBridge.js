import { STUDIO_GATEWAY_PROXY } from '../../aiGatewayClient.js';

export const ALLOWED_STUDIO_HOST_PATHS = new Set(['/keys', '/purchase', '/login', '/usage']);

let activeNativeHostBridge = null;

export function registerStudioHostBridge(bridge) {
  activeNativeHostBridge = bridge || null;
  return () => {
    if (activeNativeHostBridge === bridge) activeNativeHostBridge = null;
  };
}

export function resolveAllowedStudioHostPath(path) {
  if (typeof path !== 'string') return null;
  const trimmed = path.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://ohlao.local';
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base) return null;
    const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
    if (!ALLOWED_STUDIO_HOST_PATHS.has(cleanPath)) return null;
    return `${cleanPath}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export function navigateStudioHost(path) {
  const safePath = resolveAllowedStudioHostPath(path);
  if (!safePath || typeof window === 'undefined') return false;
  if (typeof activeNativeHostBridge?.navigate === 'function') {
    activeNativeHostBridge.navigate(safePath);
    return true;
  }
  if (window.self !== window.top) {
    try {
      window.parent.postMessage({ type: 'ohlao:navigate', path: safePath }, window.location.origin);
      return true;
    } catch {
      // Fall back to top-level navigation below.
    }
  }
  window.location.assign(safePath);
  return true;
}

export function notifyStudioBalanceUpdated() {
  if (typeof activeNativeHostBridge?.onBalanceUpdated === 'function') {
    activeNativeHostBridge.onBalanceUpdated();
    return true;
  }
  if (typeof window === 'undefined' || window.self === window.top) return false;
  try {
    window.parent.postMessage({ type: 'ohlao:balance-updated' }, window.location.origin);
    return true;
  } catch {
    return false;
  }
}

export async function requestStudioHostTokenRefresh() {
  if (typeof activeNativeHostBridge?.onRefreshAuthToken !== 'function') return '';
  try {
    const token = await activeNativeHostBridge.onRefreshAuthToken();
    return typeof token === 'string' ? token.trim() : '';
  } catch {
    return '';
  }
}

export function isSingleGatewayProxyMode(
  providerProfiles = [],
  providerSettings = null,
  gatewayProxy = STUDIO_GATEWAY_PROXY
) {
  if (!gatewayProxy) return false;
  const list = Array.isArray(providerProfiles) ? providerProfiles : [];
  if (list.length > 1) return false;
  if (list.length === 1) {
    const profile = list[0];
    return profile?.apiKeySource === 'gateway' && !String(profile?.manualGatewayBaseUrl || '').trim();
  }
  return !providerSettings || providerSettings.apiKeySource === 'gateway';
}

export function isInsufficientBalanceError(error, message = '') {
  const status = Number(
    error?.status
      || error?.payload?.status
      || error?.payload?.error?.status
      || 0
  );
  if (status === 402) return true;
  const combined = `${error?.code || ''} ${error?.message || ''} ${message || ''}`.toLowerCase();
  return (
    combined.includes('余额不足')
    || combined.includes('额度不足')
    || combined.includes('余额或额度不足')
    || combined.includes('insufficient')
    || combined.includes('insufficient_quota')
    || combined.includes('quota')
    || combined.includes('billing')
    || combined.includes('balance')
    || combined.includes('credit')
  );
}
