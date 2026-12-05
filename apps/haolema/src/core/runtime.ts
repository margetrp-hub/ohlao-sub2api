import type { AppTab, RankingPeriod, ThemeMode } from "../types";

const VALID_THEMES = new Set<ThemeMode>(["light", "dark", "pearl", "ocean"]);
const VALID_TABS = new Set<AppTab>(["office", "workstation", "lottery"]);
const VALID_PERIODS = new Set<RankingPeriod>(["today", "week", "month"]);

let runtimeToken = "";

export function normalizeTheme(raw: unknown): ThemeMode {
  const val = String(raw ?? "").trim().toLowerCase();
  if (VALID_THEMES.has(val as ThemeMode)) return val as ThemeMode;
  return "light";
}

export function normalizeTab(raw: unknown): AppTab {
  const val = String(raw ?? "").trim().toLowerCase();
  if (VALID_TABS.has(val as AppTab)) return val as AppTab;
  return "office";
}

export function normalizePeriod(raw: unknown): RankingPeriod {
  const val = String(raw ?? "").trim().toLowerCase();
  if (VALID_PERIODS.has(val as RankingPeriod)) return val as RankingPeriod;
  return "week";
}

export function assetPath(path: string): string {
  const base =
    typeof import.meta !== "undefined" && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : "/game/";
  return `${base}assets/${path.replace(/^\/+/, "")}`;
}

export function bootstrapRuntime(): {
  tab: AppTab;
  period: RankingPeriod;
  theme: ThemeMode;
  embedded: boolean;
} {
  if (typeof window === "undefined") {
    return { tab: "office", period: "week", theme: "light", embedded: false };
  }
  const url = new URL(window.location.href);
  const token = String(url.searchParams.get("token") ?? "").trim();
  if (token) {
    runtimeToken = token;
    url.searchParams.delete("token");
    window.history.replaceState(window.history.state, "", url);
  }
  const tab = normalizeTab(url.searchParams.get("tab"));
  const period = normalizePeriod(url.searchParams.get("period"));
  const theme = normalizeTheme(url.searchParams.get("theme"));
  const embedded = url.searchParams.get("embed") === "1" || window.self !== window.top;
  applyThemeToDocument(theme);
  return { tab, period, theme, embedded };
}

export function applyThemeToDocument(
  theme: ThemeMode,
  tokens?: Record<string, string>,
): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  if (tokens && typeof tokens === "object") {
    for (const [key, value] of Object.entries(tokens)) {
      if (key.startsWith("--hlm-") && typeof value === "string" && value.length <= 80) {
        document.documentElement.style.setProperty(key, value);
      }
    }
  }
}

export function notifyHostBalanceUpdated(): void {
  if (typeof window === "undefined" || window.parent === window) return;
  window.parent.postMessage({ type: "ohlao:balance-updated" }, window.location.origin);
}

export function navigateHost(path: "/studio" | "/purchase" | "/keys" | "/profile"): void {
  if (typeof window === "undefined") return;
  if (window.parent !== window) {
    window.parent.postMessage({ type: "ohlao:navigate", path }, window.location.origin);
    return;
  }
  window.location.assign(path);
}

export function getAuthHeader(): string {
  if (runtimeToken) {
    return /^Bearer\s+/i.test(runtimeToken) ? runtimeToken : `Bearer ${runtimeToken}`;
  }
  if (typeof window === "undefined") return "";
  try {
    const stored = String(window.localStorage.getItem("auth_token") ?? "").trim();
    if (!stored) return "";
    return /^Bearer\s+/i.test(stored) ? stored : `Bearer ${stored}`;
  } catch {
    return "";
  }
}

export function buildAuthHeaders(jsonBody = false): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (jsonBody) headers["Content-Type"] = "application/json";
  const auth = getAuthHeader();
  if (auth) headers.Authorization = auth;
  return headers;
}

export function listenHostTheme(onThemeChange: (theme: ThemeMode) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data as {
      type?: string;
      theme?: string;
      tokens?: Record<string, string>;
    } | null;
    if (!data || (data.type !== "ohlao:theme" && data.type !== "theme")) return;
    const next = normalizeTheme(data.theme);
    applyThemeToDocument(next, data.tokens);
    onThemeChange(next);
  };
  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}
