import { Assets, BaseTexture, Rectangle, SCALE_MODES, Texture, Text, TextStyle } from "pixi.js";
import { assetPath } from "../../core/runtime";
import type { HorseMode, ScreenTheme } from "../../types";

export const WORLD = { width: 1280, height: 960 };

export type Point = [number, number];

export interface CharacterAsset {
  image: string;
  frameSize: [number, number];
  frames: number;
  fps: number;
}

export interface StationManifest {
  background: string;
  workstation: {
    image: string;
    size: [number, number];
    bounds: [number, number, number, number];
    screenQuad: [Point, Point, Point, Point];
  };
  horse: CharacterAsset;
  horses: Partial<Record<HorseMode, CharacterAsset>>;
  boss?: CharacterAsset;
}

export const SCREEN_ART: Record<ScreenTheme, string> = Object.fromEntries(
  ["dashboard", "api", "moba", "shooter", "video", "download", "rank", "card", "afk", "fishing"].map(
    (theme) => [theme, assetPath(`screen-real-v4/${theme}.webp`)],
  ),
) as Record<ScreenTheme, string>;

export const AMBIENT_ASSETS = {
  signGlint: assetPath("frame-animation/environment/sign-glint-sheet-12.webp"),
  fanMotion: assetPath("frame-animation/environment/fan-motion-sheet-12.webp"),
  roomDust: assetPath("frame-animation/environment/room-dust-sheet-12.webp"),
};

export interface NetbarSlotLayout {
  x: number;
  y: number;
  scale: number;
  row: "back" | "front";
}

export interface NetbarViewportLayout {
  hostW: number;
  hostH: number;
  viewW: number;
  viewH: number;
  offsetX: number;
  scaleX: number;
  scaleY: number;
  compactT: number;
  slots: NetbarSlotLayout[];
}

/**
 * 计算像素网吧在任意容器宽高下的零黑边自适应排版。
 * - aspect <= 2.05（4:3 ~ 19:10 宽屏）：保持 1280 逻辑宽，平滑收缩底部冗余空地砖并将两排工位均匀居中；
 * - aspect > 2.05（超宽带鱼屏）：锁定紧凑视口高度 636，横向扩展逻辑宽度并用原图像素墙地砖补齐两侧，杜绝任何黑边或人物拉伸。
 */
export function computeNetbarLayout(rawHostW: number, rawHostH: number): NetbarViewportLayout {
  const hostW = Math.max(320, Math.round(rawHostW));
  const hostH = Math.max(240, Math.round(rawHostH));
  const aspect = hostW / hostH;

  let viewW = WORLD.width;
  let viewH = WORLD.height;

  if (aspect > 2.05) {
    viewH = 636;
    viewW = Math.max(WORLD.width, Math.round(viewH * aspect));
  } else {
    viewW = WORLD.width;
    viewH = Math.max(636, Math.min(WORLD.height, Math.round(WORLD.width / aspect)));
  }

  const offsetX = Math.round((viewW - WORLD.width) / 2);
  const compactT = Math.max(0, Math.min(1, (WORLD.height - viewH) / (WORLD.height - 636)));

  const backY = Math.round(370 - compactT * 120);
  const backScale = Number((0.2 - compactT * 0.032).toFixed(4));
  const frontY = Math.round(625 - compactT * 211);
  const frontScale = Number((0.23 - compactT * 0.044).toFixed(4));

  const backStartX = Math.round(5 + compactT * 35);
  const backStepX = Math.round(250 - compactT * 14);
  const frontStartX = Math.round(0 + compactT * 28);
  const frontStepX = Math.round(248 - compactT * 12);

  const slots: NetbarSlotLayout[] = [];
  for (let i = 0; i < 5; i += 1) {
    slots.push({
      x: backStartX + i * backStepX,
      y: backY,
      scale: backScale,
      row: "back",
    });
  }
  for (let i = 0; i < 5; i += 1) {
    slots.push({
      x: frontStartX + i * frontStepX,
      y: frontY,
      scale: frontScale,
      row: "front",
    });
  }

  return {
    hostW,
    hostH,
    viewW,
    viewH,
    offsetX,
    scaleX: hostW / viewW,
    scaleY: hostH / viewH,
    compactT,
    slots,
  };
}

export function collectManifestAssetUrls(manifest: StationManifest): string[] {
  const urls = new Set<string>([
    manifest.background,
    manifest.workstation.image,
    manifest.horse.image,
    ...Object.values(AMBIENT_ASSETS),
    ...Object.values(SCREEN_ART),
  ]);
  Object.values(manifest.horses).forEach((horse) => {
    if (horse?.image) urls.add(horse.image);
  });
  if (manifest.boss?.image) urls.add(manifest.boss.image);
  return [...urls];
}

export async function preloadManifestAssets(manifest: StationManifest): Promise<void> {
  // 禁用 PixiJS 默认的 blob: Worker 解码器，确保在严格 Nonce CSP（无 worker-src blob:）环境下稳定加载贴图
  Assets.setPreferences({ preferWorkers: false });
  await Assets.load(collectManifestAssetUrls(manifest));
}

function rebaseAsset(path: string): string {
  return path.startsWith("/assets/") ? assetPath(path.slice("/assets/".length)) : path;
}

export async function loadStationManifest(): Promise<StationManifest> {
  const response = await fetch(assetPath("station-master-v3/manifest.json"));
  if (!response.ok) throw new Error("分层工位资源加载失败");
  const manifest = (await response.json()) as StationManifest;
  manifest.background = rebaseAsset(manifest.background);
  manifest.workstation.image = rebaseAsset(manifest.workstation.image);
  manifest.horse.image = rebaseAsset(manifest.horse.image);
  Object.values(manifest.horses).forEach((horse) => {
    if (horse) horse.image = rebaseAsset(horse.image);
  });
  if (manifest.boss) manifest.boss.image = rebaseAsset(manifest.boss.image);
  return manifest;
}

export function texturesFromHorizontalSheet(
  src: string,
  frameWidth: number,
  frameHeight: number,
  frames: number,
): Texture[] {
  const base = BaseTexture.from(src);
  base.scaleMode = SCALE_MODES.NEAREST;
  return Array.from({ length: frames }, (_, index) => {
    return new Texture(base, new Rectangle(index * frameWidth, 0, frameWidth, frameHeight));
  });
}

export function pixelText(value: string, size: number, fill: string | number): Text {
  const text = new Text(
    value,
    new TextStyle({
      fontFamily: '"Cascadia Mono", "Cascadia Code", "Microsoft YaHei UI", monospace',
      fontSize: size,
      fontWeight: "700",
      fill,
      lineJoin: "round",
    }),
  );
  text.resolution = 1.5;
  return text;
}
