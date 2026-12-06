import { assetPath } from "../../core/runtime";
import type { ScreenTheme } from "../../types";

export const WORLD = { width: 1280, height: 960 };

export type Point = [number, number];

export const STATION_V3_ASSETS = {
  background: assetPath("station-master-v3/netbar-background-empty.webp"),
  workstationFrame: assetPath("station-master-v3/workstation-frame.webp"),
  cowBossStrip: assetPath("station-master-v3/cow-boss-strip.webp"),
  horseWorkingStrip: assetPath("station-master-v3/horse-working-strip.webp"),
  horseGamingStrip: assetPath("station-master-v3/horse-gaming-strip.webp"),
  horseSleepingStrip: assetPath("station-master-v3/horse-sleeping-strip.webp"),
  closeupWorkstationBg: assetPath("station-master-v3/closeup-workstation-bg.webp"),
};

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

// workstation-frame.webp (1254×1254) 内屏幕精确四角坐标
export const WORKSTATION_SCREEN_QUAD: [Point, Point, Point, Point] = [
  [503, 229],
  [797, 299],
  [801, 558],
  [500, 481],
];

// closeup-workstation-bg.webp (1376×768) 等比满幅铺设参数
export const CLOSEUP_METRICS = {
  width: 1376,
  height: 902,
  scale: 902 / 768,
  drawWidth: Math.round(1376 * (902 / 768)),
  drawX: -58,
  crtRect: {
    x: Math.round(-58 + 544.5 * (902 / 768)),
    y: Math.round(340.5 * (902 / 768)),
    w: Math.round(300.5 * (902 / 768)) + 3,
    h: Math.round(212.5 * (902 / 768)),
  },
} as const;

export interface StationStylePreset {
  shirtTint: [number, number, number];
  glowColor: string;
  defaultScreen: ScreenTheme;
}

export const STATION_STYLE_PRESETS: StationStylePreset[] = [
  { shirtTint: [46, 118, 224], glowColor: "#56e3ff", defaultScreen: "dashboard" },
  { shirtTint: [224, 68, 68], glowColor: "#86b69d", defaultScreen: "api" },
  { shirtTint: [54, 176, 108], glowColor: "#dcc080", defaultScreen: "moba" },
  { shirtTint: [56, 62, 78], glowColor: "#dcc080", defaultScreen: "shooter" },
  { shirtTint: [228, 120, 176], glowColor: "#eaa38c", defaultScreen: "video" },
  { shirtTint: [232, 178, 52], glowColor: "#86b69d", defaultScreen: "download" },
  { shirtTint: [122, 168, 214], glowColor: "#56e3ff", defaultScreen: "rank" },
  { shirtTint: [34, 158, 196], glowColor: "#dcc080", defaultScreen: "shooter" },
  { shirtTint: [158, 96, 214], glowColor: "#86b69d", defaultScreen: "card" },
  { shirtTint: [168, 108, 68], glowColor: "#72d7e1", defaultScreen: "fishing" },
];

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
 * 计算像素网吧在任意容器宽高下的零黑边自适应排版（兼容既有 layout 单测边界条件）。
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

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`资源加载失败: ${url}`));
    img.src = url;
  });
}

/**
 * 在原版白色T恤马仔序列帧上做局部高保真染色，保留手绘明暗层次与像素边缘。
 */
export function tintHorseStrip(
  srcImg: HTMLImageElement,
  tintRgb: [number, number, number],
): HTMLCanvasElement {
  const w = srcImg.width;
  const h = srcImg.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(srcImg, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const [tr, tg, tb] = tintRgb;

  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < 25) continue;
    const pIdx = (i / 4) | 0;
    const py = (pIdx / w) | 0;
    const px = pIdx % 576;
    if (py < 224 || py > 395 || px < 175 || px > 365) continue;

    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const maxc = Math.max(r, g, b);
    const minc = Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    if (maxc - minc < 42 && lum > 112) {
      const shade = Math.min(1.12, (lum / 225) * 0.92 + 0.14);
      const blend = Math.min(1, (lum - 112) / 38);
      const nr = Math.min(255, tr * shade);
      const ng = Math.min(255, tg * shade);
      const nb = Math.min(255, tb * shade);
      d[i] = Math.round(r * (1 - blend) + nr * blend);
      d[i + 1] = Math.round(g * (1 - blend) + ng * blend);
      d[i + 2] = Math.round(b * (1 - blend) + nb * blend);
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 1.5,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

export function drawDynamicScreenContent(
  ctx: CanvasRenderingContext2D,
  screens: Partial<Record<ScreenTheme, HTMLImageElement>>,
  theme: ScreenTheme,
  t: number,
  seed: number,
  isCloseup: boolean,
): void {
  const img = screens[theme] ?? screens.dashboard;
  if (!img) {
    ctx.fillStyle = "#10161e";
    ctx.fillRect(0, 0, 320, 240);
    return;
  }

  const phase = ((t * 8) | 0) + seed * 7;
  const cycle = (t % 2.0) / 2.0;

  if (theme === "shooter") {
    const panX = Math.sin(t * 2.3 + seed) * 14;
    const panY = Math.cos(t * 4.6 + seed) * 5;
    ctx.drawImage(img, -16 + panX, -12 + panY, 352, 264);

    const spread = 4 + Math.abs(Math.sin(t * 6.5)) * 7;
    ctx.strokeStyle = "rgba(136, 255, 112, 0.98)";
    ctx.lineWidth = isCloseup ? 2.4 : 3.2;
    ctx.beginPath();
    ctx.moveTo(160 - spread - 7, 119);
    ctx.lineTo(160 - spread, 119);
    ctx.moveTo(160 + spread, 119);
    ctx.lineTo(160 + spread + 7, 119);
    ctx.moveTo(160, 119 - spread - 7);
    ctx.lineTo(160, 119 - spread);
    ctx.moveTo(160, 119 + spread);
    ctx.lineTo(160, 119 + spread + 7);
    ctx.stroke();

    if (phase % 7 < 2) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 224, 92, 0.96)";
      ctx.beginPath();
      ctx.arc(196, 154, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff9d6";
      ctx.fillRect(172, 151, 48, 6);
      ctx.fillRect(193, 130, 6, 48);
      ctx.fillStyle = "#ffd452";
      ctx.fillRect(216 + (phase % 4) * 9, 134 - (phase % 3) * 8, 6, 3);
      ctx.restore();
    }
    const killY = 14 + (((t * 1.4) | 0) % 2) * 15;
    ctx.fillStyle = "rgba(18, 22, 28, 0.84)";
    ctx.fillRect(214, killY, 96, 12);
    ctx.fillStyle = "#ff6b54";
    ctx.fillRect(218, killY + 3, 28, 6);
    ctx.fillStyle = "#ffd94a";
    ctx.fillRect(252, killY + 3, 14, 6);
    ctx.fillStyle = "#7cd7ff";
    ctx.fillRect(272, killY + 3, 32, 6);
  } else if (theme === "api") {
    ctx.drawImage(img, 0, 0, 320, 240);
    ctx.fillStyle = "rgba(8, 20, 18, 0.78)";
    ctx.fillRect(92, 32, 140, 126);
    const scroll = (t * 28) % 14;
    for (let row = 0; row < 9; row += 1) {
      const ry = 36 + row * 14 - scroll * 0.5;
      if (ry < 34 || ry > 148) continue;
      const lineSeed = (row + ((t * 2) | 0)) % 5;
      ctx.fillStyle = lineSeed === 0 ? "#78f5ff" : lineSeed === 2 ? "#ffd94a" : "#5ce6a0";
      const indent = (lineSeed % 3) * 10;
      ctx.fillRect(98 + indent, ry, 42 + ((row * 19) % 62), 6);
    }
    ctx.fillStyle = phase % 4 < 2 ? "#ffffff" : "rgba(255,255,255,0.2)";
    ctx.fillRect(102, 142, 7, 9);
    for (let b = 0; b < 5; b += 1) {
      const bh = 10 + Math.abs(Math.sin(t * 5.2 + b)) * 26;
      ctx.fillStyle = "#63e990";
      ctx.fillRect(246 + b * 10, 146 - bh, 6, bh);
    }
  } else if (theme === "dashboard") {
    ctx.drawImage(img, 0, 0, 320, 240);
    const sx = 18 + ((t * 95) % 280);
    ctx.fillStyle = "rgba(86, 245, 255, 0.55)";
    ctx.fillRect(sx, 56, 3, 66);
    ctx.fillStyle = "#ffd94a";
    ctx.fillRect(sx - 3, 82 + Math.sin(t * 4) * 14, 9, 9);
    for (let c = 0; c < 8; c += 1) {
      const ch = 12 + Math.abs(Math.sin(t * 4.8 + c * 0.9)) * 42;
      ctx.fillStyle = c % 2 === 0 ? "#56e3ff" : "#ffd94a";
      ctx.fillRect(24 + c * 34, 214 - ch, 20, ch);
    }
  } else if (theme === "moba") {
    const mx0 = Math.sin(t * 2.1 + seed) * 6;
    ctx.drawImage(img, -8 + mx0, -6, 336, 252);
    const h1x = 124 + Math.sin(t * 2.8) * 36;
    const h1y = 114 + Math.cos(t * 3.4) * 20;
    const h2x = 198 + Math.cos(t * 2.5) * 32;
    const h2y = 106 + Math.sin(t * 3.1) * 18;
    ctx.strokeStyle = "rgba(120, 245, 255, 0.85)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(h1x, h1y);
    ctx.lineTo(h2x, h2y);
    ctx.stroke();

    ctx.fillStyle = "#63f5ff";
    ctx.beginPath();
    ctx.arc(h1x, h1y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ff6d5e";
    ctx.beginPath();
    ctx.arc(h2x, h2y, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 224, 90, ${1 - cycle})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(h2x, h2y, 8 + cycle * 48, 0, Math.PI * 2);
    ctx.stroke();
  } else if (theme === "video") {
    ctx.drawImage(img, 0, 0, 320, 240);
    const danmuCols = ["#ffffff", "#ffd94a", "#7cf5ff"];
    for (let d = 0; d < 3; d += 1) {
      const dx = 330 - ((t * (110 + d * 35) + d * 120) % 410);
      const dy = 28 + d * 22;
      ctx.fillStyle = "rgba(12, 14, 22, 0.72)";
      ctx.fillRect(dx - 3, dy - 3, 74, 14);
      ctx.fillStyle = danmuCols[d];
      ctx.fillRect(dx, dy, 66, 8);
    }
    for (let h = 0; h < 3; h += 1) {
      const hp = (t * 0.9 + h * 0.33) % 1;
      const hx = 278 + Math.sin(t * 5 + h) * 12;
      const hy = 176 - hp * 72;
      ctx.fillStyle = `rgba(255, 118, 186, ${1 - hp})`;
      ctx.fillRect(hx - 4, hy, 4, 4);
      ctx.fillRect(hx + 2, hy, 4, 4);
      ctx.fillRect(hx - 2, hy + 4, 6, 5);
    }
    for (let i = 0; i < 12; i += 1) {
      const bh = 6 + (Math.sin(t * 6.2 + i * 1.6) + 1) * 12;
      ctx.fillStyle = i > 8 ? "#f3b43f" : "#63e990";
      ctx.fillRect(242 + i * 6, 214 - bh, 4, bh);
    }
  } else if (theme === "download") {
    ctx.drawImage(img, 0, 0, 320, 240);
    const prog = (t % 5) / 5;
    for (let i = 0; i < 24; i += 1) {
      ctx.fillStyle = i / 24 < prog ? "#8fdf3e" : "#1d363b";
      ctx.fillRect(108 + i * 6.8, 172, 5, 10);
    }
    ctx.fillStyle = "#e8ff9c";
    ctx.fillRect(108 + prog * 155, 171, 8, 12);
    for (let r = 0; r < 6; r += 1) {
      ctx.fillStyle = (phase + r * 3) % 5 < 2 ? "#ffd94a" : "#56e3ff";
      ctx.fillRect(110 + r * 26, 144, 18, 12);
    }
  } else if (theme === "rank") {
    ctx.drawImage(img, 0, 0, 320, 240);
    const rowIdx = ((t * 2.5) | 0) % 6;
    const ry = 54 + rowIdx * 24;
    ctx.fillStyle = "rgba(255, 217, 74, 0.34)";
    ctx.fillRect(28, ry, 264, 16);
    ctx.fillStyle = "#ffd94a";
    ctx.fillRect(28, ry, 6, 16);
    for (let b = 0; b < 5; b += 1) {
      const bw = 36 + Math.abs(Math.sin(t * 3 + b)) * 68;
      ctx.fillStyle = b === rowIdx ? "#63e990" : "#56e3ff";
      ctx.fillRect(160, 58 + b * 24, bw, 7);
    }
  } else if (theme === "card") {
    ctx.drawImage(img, 0, 0, 320, 240);
    const cp = (t * 0.85) % 1;
    const cx = 66 + cp * 168;
    const cy = 128 - Math.sin(cp * Math.PI) * 58;
    ctx.fillStyle = "#fff9ee";
    ctx.fillRect(cx, cy, 24, 34);
    ctx.strokeStyle = "#1b1d26";
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, cy, 24, 34);
    ctx.fillStyle = "#e8453c";
    ctx.fillRect(cx + 8, cy + 12, 8, 9);
  } else if (theme === "fishing") {
    ctx.drawImage(img, 0, 0, 320, 240);
    for (let w = 0; w < 5; w += 1) {
      const wx = (30 + w * 64 + t * 28) % 300;
      const wy = 118 + (w % 3) * 24;
      ctx.fillStyle = "rgba(220, 248, 255, 0.65)";
      ctx.fillRect(wx, wy, 22, 3);
    }
    const bobDip = Math.sin(t * 7.5) > 0.65 ? 9 : Math.sin(t * 3.5) * 3;
    ctx.strokeStyle = `rgba(220, 250, 255, ${1 - cycle})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(158, 138, 10 + cycle * 26, 4 + cycle * 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ff4b3e";
    ctx.fillRect(154, 128 + bobDip, 8, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(154, 136 + bobDip, 8, 5);
  } else {
    ctx.drawImage(img, 0, 0, 320, 240);
    const bx = 48 + Math.sin(t * 1.4 + seed) * 36;
    const by = 48 + Math.cos(t * 1.9 + seed) * 24;
    ctx.strokeStyle = "rgba(134, 182, 157, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, 72, 46);
  }

  const scanY = (t * 90 + seed * 31) % 240;
  const grad = ctx.createLinearGradient(0, scanY - 14, 0, scanY + 14);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.5, "rgba(220,255,248,0.14)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, scanY - 14, 320, 28);
}

/**
 * 垂直扫描条带把矩形源图精准贴进微斜透视四边形内（匹配 workstation-frame.webp）。
 */
export function drawQuadImage(
  ctx: CanvasRenderingContext2D,
  srcCanvas: HTMLCanvasElement,
  quad: [Point, Point, Point, Point],
): void {
  const [tl, tr, br, bl] = quad;
  const steps = 28;
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;

  for (let i = 0; i < steps; i += 1) {
    const u0 = i / steps;
    const u1 = (i + 1) / steps;
    const sx = u0 * sw;
    const sliceW = Math.max(1, (u1 - u0) * sw);

    const x0 = tl[0] + (tr[0] - tl[0]) * u0;
    const y0 = tl[1] + (tr[1] - tl[1]) * u0;
    const bx0 = bl[0] + (br[0] - bl[0]) * u0;
    const by0 = bl[1] + (br[1] - bl[1]) * u0;

    const x1 = tl[0] + (tr[0] - tl[0]) * u1;
    const y1 = tl[1] + (tr[1] - tl[1]) * u1;

    const dx = x1 - x0;
    const dy = y1 - y0;
    const vx = bx0 - x0;
    const vy = by0 - y0;

    ctx.save();
    ctx.transform(dx / sliceW, dy / sliceW, vx / sh, vy / sh, x0, y0);
    ctx.drawImage(srcCanvas, sx, 0, sliceW + 0.5, sh, 0, 0, sliceW + 0.6, sh);
    ctx.restore();
  }
}
