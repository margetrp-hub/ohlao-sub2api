import { withThemeTransition } from "@ai-design-system/effects";
import type { AppTab, PaletteId, RankingPeriod, ThemeMode } from "../types";

const VALID_THEMES = new Set<ThemeMode>(["light", "dark", "pearl", "ocean"]);
const VALID_PALETTES = new Set<PaletteId>([
  "ios",
  "google",
  "glacier",
  "liquid-glass",
  "cobalt",
  "bento",
  "obsidian",
  "black-gold",
  "wasteland-industrial",
  "neutral-black",
  "nexus",
  "pop",
  "vermilion",
  "mineral",
  "jade",
  "iris",
  "dream-pink",
  "powder-blue",
]);
const VALID_DESIGNS = new Set<string>([
  "base",
  "ios",
  "material",
  "glass",
  "geist",
  "carbon",
  "atelier",
  "astryx",
  "brutal",
  "nexus",
  "bento",
  "obsidian",
]);
const PALETTE_DESIGN_MAP: Record<PaletteId, string> = {
  ios: "ios",
  google: "material",
  glacier: "glass",
  "liquid-glass": "glass",
  cobalt: "base",
  bento: "bento",
  obsidian: "obsidian",
  "black-gold": "glass",
  "wasteland-industrial": "carbon",
  "neutral-black": "geist",
  nexus: "nexus",
  pop: "brutal",
  vermilion: "astryx",
  mineral: "atelier",
  jade: "atelier",
  iris: "geist",
  "dream-pink": "atelier",
  "powder-blue": "glass",
};
const VALID_TABS = new Set<AppTab>(["office", "workstation", "lottery"]);
const VALID_PERIODS = new Set<RankingPeriod>(["today", "week", "month"]);

const INLINE_THEME_KEYS = [
  "--hlm-bg",
  "--hlm-surface",
  "--hlm-surface-muted",
  "--hlm-field",
  "--hlm-border",
  "--hlm-text",
  "--hlm-text-muted",
  "--hlm-primary",
  "--hlm-primary-fg",
  "--hlm-primary-soft",
  "--hlm-accent",
  "--hlm-success",
  "--hlm-danger",
  "--hlm-shadow",
  "--hlm-overlay",
  "--hlm-radius-panel",
  "--hlm-radius-ctrl",
  "--hlm-panel-bg",
  "--hlm-header-bg",
  "--hlm-panel-border",
  "--hlm-panel-shadow",
  "--hlm-font-sans",
] as const;

let runtimeToken = "";

export function normalizeTheme(raw: unknown): ThemeMode {
  const val = String(raw ?? "").trim().toLowerCase();
  if (VALID_THEMES.has(val as ThemeMode)) return val as ThemeMode;
  return "light";
}

export function normalizePalette(raw: unknown): PaletteId {
  const val = String(raw ?? "").trim().toLowerCase();
  if (VALID_PALETTES.has(val as PaletteId)) return val as PaletteId;
  return "black-gold";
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

export function readDocumentPalette(): PaletteId {
  if (typeof document === "undefined") return "black-gold";
  return normalizePalette(document.documentElement.dataset.palette);
}

function readStandaloneDefaults(): { theme: ThemeMode; palette: PaletteId } {
  let theme: ThemeMode = "dark";
  let palette: PaletteId = "black-gold";
  try {
    const savedTheme = window.localStorage.getItem("theme");
    if (savedTheme) theme = normalizeTheme(savedTheme);
    const savedPalette = window.localStorage.getItem("ohlao:pearl:palette");
    if (savedPalette) palette = normalizePalette(savedPalette);
  } catch {
    // 忽略本地存储不可访问场景
  }
  return { theme, palette };
}

export function bootstrapRuntime(): {
  tab: AppTab;
  period: RankingPeriod;
  theme: ThemeMode;
  palette: PaletteId;
  embedded: boolean;
} {
  if (typeof window === "undefined") {
    return {
      tab: "office",
      period: "week",
      theme: "light",
      palette: "black-gold",
      embedded: false,
    };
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
  const embedded = url.searchParams.get("embed") === "1" || window.self !== window.top;
  const standalone = readStandaloneDefaults();
  const hasExplicitTheme = url.searchParams.has("theme");
  const hasExplicitPalette = url.searchParams.has("palette");
  const theme = hasExplicitTheme ? normalizeTheme(url.searchParams.get("theme")) : standalone.theme;
  const palette = hasExplicitPalette
    ? normalizePalette(url.searchParams.get("palette"))
    : standalone.palette;

  document.documentElement.dataset.uiTheme = "pearl";
  document.documentElement.dataset.palette = palette;
  if (embedded) {
    document.documentElement.dataset.embedded = "1";
  } else {
    delete document.documentElement.dataset.embedded;
  }
  applyThemeToDocument(theme);
  const synced = embedded ? syncHostThemeFromParent() : null;
  return {
    tab,
    period,
    theme: synced ?? theme,
    palette: readDocumentPalette(),
    embedded,
  };
}

export function applyThemeToDocument(
  theme: ThemeMode,
  tokens?: Record<string, string>,
  palette?: PaletteId,
  schemeOverride?: "light" | "dark",
  designOverride?: string,
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolvedPalette = palette ?? readDocumentPalette();
  const isDark =
    schemeOverride === "dark" ||
    (!schemeOverride && (theme === "dark" || theme === "ocean"));
  const resolvedDesign =
    designOverride && VALID_DESIGNS.has(designOverride)
      ? designOverride
      : (PALETTE_DESIGN_MAP[resolvedPalette] ?? "glass");

  root.classList.add("ui-theme");
  root.dataset.uiTheme = "pearl";
  root.dataset.theme = theme;
  root.dataset.uiMode = isDark ? "dark" : "light";
  root.dataset.uiDesign = resolvedDesign;
  if (isDark) {
    root.dataset.hostScheme = "dark";
  } else {
    delete root.dataset.hostScheme;
  }
  root.dataset.palette = resolvedPalette;
  root.dataset.uiPalette = resolvedPalette;

  for (const key of INLINE_THEME_KEYS) {
    root.style.removeProperty(key);
  }
  if (tokens && typeof tokens === "object") {
    for (const [key, value] of Object.entries(tokens)) {
      if (key.startsWith("--hlm-") && typeof value === "string" && value.length <= 160) {
        root.style.setProperty(key, value);
      }
    }
  }
}

function readParentComputedTokens(pDoc: HTMLElement): Record<string, string> {
  const tokens: Record<string, string> = {};
  try {
    const cs = window.parent.getComputedStyle(pDoc);
    const pick = (name: string) => cs.getPropertyValue(name).trim();
    const map: Array<[string, string]> = [
      ["--hlm-bg", "--canvas"],
      ["--hlm-surface", "--surface"],
      ["--hlm-surface-muted", "--surface-soft"],
      ["--hlm-field", "--surface-soft"],
      ["--hlm-border", "--border"],
      ["--hlm-text", "--text"],
      ["--hlm-text-muted", "--muted"],
      ["--hlm-primary", "--accent"],
      ["--hlm-primary-fg", "--on-accent"],
      ["--hlm-primary-soft", "--accent-soft"],
      ["--hlm-accent", "--accent"],
      ["--hlm-radius-panel", "--radius-panel"],
      ["--hlm-radius-ctrl", "--radius-control"],
      ["--hlm-panel-shadow", "--panel-shadow"],
      ["--hlm-font-sans", "--font-sans"],
    ];
    for (const [targetKey, sourceKey] of map) {
      const val = pick(sourceKey);
      if (val) tokens[targetKey] = val;
    }
  } catch {
    // Cross-origin parent relies on postMessage tokens.
  }
  return tokens;
}

/**
 * 同源嵌入时直接从父窗口继承 OH LAO Pearl 完整色板、计算变量与深浅色标识，实现 4 套结构主题实时同步。
 */
export function syncHostThemeFromParent(): ThemeMode | null {
  if (typeof window === "undefined" || window.parent === window) return null;
  try {
    const pDoc = window.parent.document.documentElement;
    const scheme: "light" | "dark" = pDoc.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const uiTheme = pDoc.getAttribute("data-ui-theme") ?? "";
    const paletteAttr = pDoc.getAttribute("data-palette") ?? "";
    const designAttr = pDoc.getAttribute("data-ui-design") ?? "";
    const packAttr = pDoc.getAttribute("data-ui-pack") ?? "";
    const palette = paletteAttr ? normalizePalette(paletteAttr) : readDocumentPalette();
    const mode: ThemeMode =
      scheme === "dark" ? "dark" : uiTheme === "pearl" ? "pearl" : "light";
    const tokens = readParentComputedTokens(pDoc);
    if (packAttr) document.documentElement.dataset.uiPack = packAttr;
    else delete document.documentElement.dataset.uiPack;

    applyThemeToDocument(mode, tokens, palette, scheme, designAttr || undefined);
    return mode;
  } catch {
    return null;
  }
}

export interface CanvasThemePalette {
  isDark: boolean;
  palette: PaletteId;
  bg: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryFg: string;
  primarySoft: string;
  accent: string;
  success: string;
}

export function resolveCanvasThemePalette(): CanvasThemePalette {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return {
      isDark: true,
      palette: "black-gold",
      bg: "#080705",
      surface: "#13100c",
      surfaceMuted: "#1d1913",
      border: "#3c3324",
      text: "#f4edde",
      textMuted: "#c2b49a",
      primary: "#dcc080",
      primaryFg: "#141008",
      primarySoft: "#3a2f1c",
      accent: "#e5c783",
      success: "#86b69d",
    };
  }
  const root = document.documentElement;
  const cs = window.getComputedStyle(root);
  const scheme = root.dataset.hostScheme ?? root.dataset.theme ?? "dark";
  const isDark = scheme === "dark" || scheme === "ocean";
  const palette = readDocumentPalette();
  const read = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    isDark,
    palette,
    bg: read("--hlm-bg", isDark ? "#080705" : "#f6f2e9"),
    surface: read("--hlm-surface", isDark ? "#13100c" : "#fffdf9"),
    surfaceMuted: read("--hlm-surface-muted", isDark ? "#1d1913" : "#eee7d8"),
    border: read("--hlm-border", isDark ? "#3c3324" : "#ddd3bf"),
    text: read("--hlm-text", isDark ? "#f4edde" : "#272017"),
    textMuted: read("--hlm-text-muted", isDark ? "#c2b49a" : "#706350"),
    primary: read("--hlm-primary", isDark ? "#dcc080" : "#8b651c"),
    primaryFg: read("--hlm-primary-fg", isDark ? "#141008" : "#fffdf8"),
    primarySoft: read("--hlm-primary-soft", isDark ? "#3a2f1c" : "#f3e8cf"),
    accent: read("--hlm-accent", isDark ? "#e5c783" : "#8f6416"),
    success: read("--hlm-success", isDark ? "#76d9b2" : "#28785f"),
  };
}

export function notifyHostBalanceUpdated(): void {
  if (typeof window === "undefined" || window.parent === window) return;
  window.parent.postMessage({ type: "ohlao:balance-updated" }, window.location.origin);
}

export type AllowedGameRoute = "/studio" | "/purchase" | "/keys" | "/profile" | "/activities" | "/login";

export const ALLOWED_GAME_ROUTES: ReadonlySet<string> = new Set<AllowedGameRoute>([
  "/studio",
  "/purchase",
  "/keys",
  "/profile",
  "/activities",
  "/login",
]);

export function navigateHost(path: AllowedGameRoute): void {
  if (typeof window === "undefined") return;
  if (!ALLOWED_GAME_ROUTES.has(path)) return;
  if (window.parent !== window) {
    window.parent.postMessage({ type: "ohlao:navigate", path }, window.location.origin);
    return;
  }
  window.location.assign(path);
}

export function navigateHostTab(tab: "checkin" | "game" | "affiliate" | "rebates"): void {
  if (typeof window === "undefined") return;
  if (window.parent !== window) {
    window.parent.postMessage({ type: "ohlao:navigate-tab", tab }, window.location.origin);
    return;
  }
  window.location.assign(`/activities?tab=${encodeURIComponent(tab)}`);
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

export function listenHostTheme(
  onThemeChange: (theme: ThemeMode, palette?: PaletteId) => void,
  onAuthSync?: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  // In an iframe the parent owns the visual transition. Its message and DOM
  // observer can both fire for a single change, cancelling nested transitions.
  const applyHostTheme = window.parent === window ? withThemeTransition : (update: () => void) => update();
  const triggerSync = (
    next: ThemeMode,
    nextPalette?: PaletteId,
    tokens?: Record<string, string>,
    scheme?: "light" | "dark",
    design?: string,
  ) => {
    applyHostTheme(() => {
      if (tokens && Object.keys(tokens).length > 0) {
        applyThemeToDocument(next, tokens, nextPalette, scheme, design);
        onThemeChange(next, readDocumentPalette());
      } else {
        applyThemeToDocument(next, undefined, nextPalette, scheme, design);
        const parentTheme = syncHostThemeFromParent();
        onThemeChange(parentTheme ?? next, readDocumentPalette());
      }
    });
  };
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data as {
      type?: string;
      token?: string;
      theme?: string;
      scheme?: string;
      palette?: string;
      design?: string;
      pack?: string;
      decoration?: string;
      font?: string;
      fontSize?: string;
      tokens?: Record<string, string>;
    } | null;
    if (!data) return;
    if (data.type === "ohlao:auth-sync" && typeof data.token === "string") {
      const prev = runtimeToken;
      runtimeToken = data.token.trim();
      if (runtimeToken !== prev) onAuthSync?.();
      return;
    }
    if (data.type !== "ohlao:theme-sync" && data.type !== "ohlao:theme" && data.type !== "theme") return;
    const next = normalizeTheme(data.theme);
    const nextPalette = data.palette ? normalizePalette(data.palette) : undefined;
    const scheme = data.scheme === "dark" ? "dark" : data.scheme === "light" ? "light" : undefined;
    if (data.pack) document.documentElement.dataset.uiPack = data.pack;
    else delete document.documentElement.dataset.uiPack;
    if (data.decoration) document.documentElement.dataset.decoration = data.decoration;
    if (data.font) document.documentElement.dataset.font = data.font;
    if (data.fontSize) document.documentElement.style.fontSize = data.fontSize;
    triggerSync(next, nextPalette, data.tokens, scheme, data.design);
  };
  window.addEventListener("message", onMessage);

  const onStorage = (event: StorageEvent) => {
    if (event.key !== "ohlao:pearl:palette" && event.key !== "theme") return;
    const { theme, palette } = readStandaloneDefaults();
    applyHostTheme(() => {
      applyThemeToDocument(theme, undefined, palette);
      onThemeChange(theme, palette);
    });
  };
  window.addEventListener("storage", onStorage);

  let parentObserver: MutationObserver | undefined;
  if (window.parent !== window) {
    try {
      const pDoc = window.parent.document.documentElement;
      parentObserver = new MutationObserver(() => {
        applyHostTheme(() => {
          const next = syncHostThemeFromParent();
          if (next) onThemeChange(next, readDocumentPalette());
        });
      });
      parentObserver.observe(pDoc, {
        attributes: true,
        attributeFilter: ["data-theme", "data-ui-theme", "data-ui-design", "data-palette", "class", "style"],
      });
    } catch {
      // Cross-origin frame relies on postMessage updates.
    }
  }

  return () => {
    window.removeEventListener("message", onMessage);
    window.removeEventListener("storage", onStorage);
    parentObserver?.disconnect();
  };
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}
