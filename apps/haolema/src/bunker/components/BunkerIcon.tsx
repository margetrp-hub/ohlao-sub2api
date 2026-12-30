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
  | "visit" | "poster";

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

export function BunkerIcon({ name, size = 15 }: { name: BunkerIconName; size?: number }) {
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
