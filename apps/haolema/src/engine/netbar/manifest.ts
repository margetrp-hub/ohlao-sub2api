import { BaseTexture, Rectangle, SCALE_MODES, Texture, Text, TextStyle } from "pixi.js";
import { assetPath } from "../../core/runtime";
import type { HorseMode } from "../../types";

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

export const AMBIENT_ASSETS = {
  signGlint: assetPath("frame-animation/environment/sign-glint-sheet-12.webp"),
  fanMotion: assetPath("frame-animation/environment/fan-motion-sheet-12.webp"),
  roomDust: assetPath("frame-animation/environment/room-dust-sheet-12.webp"),
};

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
