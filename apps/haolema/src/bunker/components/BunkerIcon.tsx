import { createContext, useContext, type ReactNode } from "react";

/**
 * 3A 暖黄铜透明图标与单品素材组件（29 枚透明 RGBA 图标 + 50 枚芯片/科技/圣物/成就单品）。
 * 通过 BunkerAssetContext 统一解析资产路径，确保独立 /game/ 与 React 19 宿主 /activities/game 均零 404。
 */
export type BunkerIconName =
  | "coin" | "pickaxe" | "bolt" | "trophy" | "gacha" | "tasks" | "crate"
  | "soundOn" | "soundOff" | "zoomIn" | "zoomOut" | "reset" | "upgrade"
  | "coffee" | "check" | "close" | "spark" | "layers" | "crew" | "chip"
  | "codex" | "star" | "flask" | "gift" | "help" | "expand" | "flame"
  | "visit" | "poster" | "sun" | "moon" | "chevronUp" | "chevronDown";

function defaultResolveAssetUrl(rel: string): string {
  const cleanRel = rel.replace(/^\/+/, "");
  const base = (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");
  return `${base}assets/${cleanRel}`;
}

const BunkerAssetContext = createContext<(rel: string) => string>(defaultResolveAssetUrl);

export function BunkerAssetProvider({
  resolveAssetUrl,
  children,
}: {
  resolveAssetUrl: (rel: string) => string;
  children: ReactNode;
}) {
  return <BunkerAssetContext.Provider value={resolveAssetUrl}>{children}</BunkerAssetContext.Provider>;
}

export function useBunkerAssetUrl(): (rel: string) => string {
  return useContext(BunkerAssetContext);
}

/** Crisp hairline vector glyphs strictly for tiny 14–16px UI chrome controls (close, audio, zoom, theme, collapse). */
function renderChromeControlGlyph(name: BunkerIconName, size: number) {
  const common = {
    className: "ui-ico ui-ico-chrome",
    "data-icon": name,
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (name) {
    case "close":
      return (
        <svg {...common}>
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      );
    case "soundOn":
      return (
        <svg {...common}>
          <path d="M2.5 6.2h2.6l3.4-2.8v9.2L5.1 9.8H2.5z" />
          <path d="M11 5.6a3.4 3.4 0 0 1 0 4.8" />
          <path d="M13 3.9a5.8 5.8 0 0 1 0 8.2" />
        </svg>
      );
    case "soundOff":
      return (
        <svg {...common}>
          <path d="M2.5 6.2h2.6l3.4-2.8v9.2L5.1 9.8H2.5z" />
          <path d="M11 6l3.5 4M14.5 6L11 10" />
        </svg>
      );
    case "zoomOut":
      return (
        <svg {...common}>
          <path d="M3.5 8h9" />
        </svg>
      );
    case "zoomIn":
      return (
        <svg {...common}>
          <path d="M8 3.5v9M3.5 8h9" />
        </svg>
      );
    case "reset":
      return (
        <svg {...common}>
          <path d="M3.5 7.5a4.7 4.7 0 1 1 1.2 3.4" />
          <path d="M3.5 4v3.5H7" />
        </svg>
      );
    case "expand":
      return (
        <svg {...common}>
          <path d="M2.8 6V2.8H6M10 2.8h3.2V6M13.2 10v3.2H10M6 13.2H2.8V10" />
        </svg>
      );
    case "help":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5.8" />
          <path d="M6.3 6.3a1.8 1.8 0 1 1 2.5 1.6c-.5.3-.8.6-.8 1.2v.3" />
          <circle cx="8" cy="11.6" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "sun":
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="2.8" />
          <path d="M8 2v1.4M8 12.6V14M2 8h1.4M12.6 8H14M3.8 3.8l1 1M11.2 11.2l1 1M12.2 3.8l-1 1M4.8 11.2l-1 1" />
        </svg>
      );
    case "moon":
      return (
        <svg {...common}>
          <path d="M12.6 9.8A5 5 0 0 1 6.2 3.4a5.2 5.2 0 1 0 6.4 6.4z" />
        </svg>
      );
    case "chevronUp":
      return (
        <svg {...common}>
          <path d="M4 10l4-4 4 4" />
        </svg>
      );
    case "chevronDown":
      return (
        <svg {...common}>
          <path d="M4 6l4 4 4-4" />
        </svg>
      );
    default:
      return null;
  }
}

export function BunkerIcon({ name, size = 15 }: { name: BunkerIconName; size?: number }) {
  const chrome = renderChromeControlGlyph(name, size);
  if (chrome) return chrome;
  const resolveAssetUrl = useBunkerAssetUrl();
  return (
    <img
      className="ui-ico"
      data-icon={name}
      src={resolveAssetUrl(`bunker-aaa/icons/${name}.webp`)}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      style={{
        width: size,
        height: size,
      }}
    />
  );
}

export function CowBossMascot({ size = 40, src }: { size?: number; src?: string }) {
  const resolveAssetUrl = useBunkerAssetUrl();
  const imgSrc = src || resolveAssetUrl("bunker-aaa/troupe/cow-boss.webp");
  return (
    <img
      src={imgSrc}
      alt="Cow Boss"
      width={size}
      height={size}
      className="cow-boss-portrait"
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(8, Math.round(size * 0.2)),
        objectFit: "cover",
        display: "block",
      }}
    />
  );
}

/** 单品素材图（芯片/科技/圣物/成就）：嵌入曜石香槟边框槽位，适配深浅双模式。 */
export function ItemArt({ rel, size = 32, dim = false }: { rel: string; size?: number; dim?: boolean }) {
  const resolveAssetUrl = useBunkerAssetUrl();
  return (
    <span
      className={`item-art-slot${dim ? " is-dim" : ""}`}
      style={{ width: size, height: size, borderRadius: Math.max(7, Math.round(size * 0.24)) }}
      aria-hidden="true"
    >
      <img
        src={resolveAssetUrl(rel)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        draggable={false}
      />
    </span>
  );
}
