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
  const synced = embedded ? syncHostThemeFromParent() : null;
  return { tab, period, theme: synced ?? theme, embedded };
}

export function applyThemeToDocument(
  theme: ThemeMode,
  tokens?: Record<string, string>,
): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  if (tokens && typeof tokens === "object") {
    for (const [key, value] of Object.entries(tokens)) {
      if (key.startsWith("--hlm-") && typeof value === "string" && value.length <= 160) {
        document.documentElement.style.setProperty(key, value);
      }
    }
  }
}

function pickCssVar(cs: CSSStyleDeclaration, ...names: string[]): string {
  for (const name of names) {
    const val = cs.getPropertyValue(name).trim();
    if (val) return val;
  }
  return "";
}

/**
 * 同源嵌入时直接从父窗口继承 OH LAO Pearl 完整色板与深浅色令牌，保证零闪烁、全色板一致。
 */
export function syncHostThemeFromParent(): ThemeMode | null {
  if (typeof window === "undefined" || window.parent === window) return null;
  try {
    const pDoc = window.parent.document.documentElement;
    const cs = window.parent.getComputedStyle(pDoc);
    const scheme = pDoc.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const uiTheme = pDoc.getAttribute("data-ui-theme") ?? "";
    const palette = pDoc.getAttribute("data-palette") ?? "";
    const mode: ThemeMode =
      scheme === "dark" ? "dark" : uiTheme === "pearl" ? "pearl" : "light";

    const tokens: Record<string, string> = {};
    const map: Array<[string, string[]]> = [
      ["--hlm-bg", ["--canvas", "--bg"]],
      ["--hlm-surface", ["--surface"]],
      ["--hlm-surface-muted", ["--surface-soft", "--material-soft"]],
      ["--hlm-field", ["--material-field", "--surface-soft"]],
      ["--hlm-border", ["--border", "--material-border"]],
      ["--hlm-text", ["--text", "--material-text"]],
      ["--hlm-text-muted", ["--muted", "--material-muted"]],
      ["--hlm-primary", ["--accent"]],
      ["--hlm-primary-fg", ["--on-accent"]],
      ["--hlm-primary-soft", ["--accent-soft"]],
      ["--hlm-accent", ["--warning", "--glow-primary"]],
      ["--hlm-success", ["--success"]],
      ["--hlm-danger", ["--danger"]],
      ["--hlm-shadow", ["--shadow"]],
      ["--hlm-overlay", ["--overlay"]],
    ];
    for (const [targetKey, candidates] of map) {
      const value = pickCssVar(cs, ...candidates);
      if (value) tokens[targetKey] = value;
    }

    document.documentElement.dataset.hostScheme = scheme;
    if (palette) {
      document.documentElement.dataset.palette = palette;
    } else {
      delete document.documentElement.dataset.palette;
    }
    applyThemeToDocument(mode, tokens);
    return mode;
  } catch {
    return null;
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
    const parentTheme = syncHostThemeFromParent();
    onThemeChange(parentTheme ?? next);
  };
  window.addEventListener("message", onMessage);

  let parentObserver: MutationObserver | undefined;
  if (window.parent !== window) {
    try {
      const pDoc = window.parent.document.documentElement;
      parentObserver = new MutationObserver(() => {
        const next = syncHostThemeFromParent();
        if (next) onThemeChange(next);
      });
      parentObserver.observe(pDoc, {
        attributes: true,
        attributeFilter: ["data-theme", "data-ui-theme", "data-palette", "class", "style"],
      });
    } catch {
      // Cross-origin frame relies on postMessage updates.
    }
  }

  return () => {
    window.removeEventListener("message", onMessage);
    parentObserver?.disconnect();
  };
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}
