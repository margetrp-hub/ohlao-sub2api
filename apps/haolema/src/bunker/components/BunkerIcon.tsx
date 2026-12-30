/**
 * 素材图标（替代原 SVG 图标）：29 枚暖黄铜手绘游戏图标，
 * 源图在 public/assets/bunker-aaa/icons/<name>.webp（96x96，深棕底）。
 * 显示时用 mix-blend-mode: screen 融入深色 UI，圆角裁切避免方块边。
 */
export type BunkerIconName =
  | "coin" | "pickaxe" | "bolt" | "trophy" | "gacha" | "tasks" | "crate"
  | "soundOn" | "soundOff" | "zoomIn" | "zoomOut" | "reset" | "upgrade"
  | "coffee" | "check" | "close" | "spark" | "layers" | "crew" | "chip"
  | "codex" | "star" | "flask" | "gift" | "help" | "expand" | "flame"
  | "visit" | "poster";

function assetBase(): string {
  return (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");
}

export function BunkerIcon({ name, size = 15 }: { name: BunkerIconName; size?: number }) {
  return (
    <img
      className="ui-ico"
      src={`${assetBase()}assets/bunker-aaa/icons/${name}.webp`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(3, Math.round(size * 0.22)),
        objectFit: "cover",
        mixBlendMode: "screen",
        flexShrink: 0,
        display: "inline-block",
        verticalAlign: "-2px",
      }}
    />
  );
}

export function CowBossMascot({ size = 40, src }: { size?: number; src?: string }) {
  const imgSrc = src || `${assetBase()}assets/bunker-aaa/troupe/cow-boss.webp`;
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

/** 单品素材图（芯片/科技/圣物/成就）：手绘黄铜单品，深棕底，圆角融入深色 UI。 */
export function ItemArt({ rel, size = 30, dim = false }: { rel: string; size?: number; dim?: boolean }) {
  return (
    <img
      src={`${assetBase()}assets/${rel}`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(6, Math.round(size * 0.24)),
        objectFit: "cover",
        flexShrink: 0,
        display: "inline-block",
        verticalAlign: "-8px",
        opacity: dim ? 0.45 : 1,
        filter: dim ? "grayscale(0.7)" : undefined,
      }}
    />
  );
}
