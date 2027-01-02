import type { BunkerLocale } from "./i18n";
import { drawEmptyKeelBay } from "./constructionOverlay";
import type { StationModuleId, StationModuleState, StationState } from "./types";

// World coordinate system anchored to verified 3A station-hull.webp (1280x705)
const WORLD_W = 1480;
const WORLD_H = 780;

const HULL_W = 1280;
const HULL_H = 705;
const HULL_X = 100;
const HULL_Y = 38;

export interface StationBayRect {
  id: StationModuleId;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Pixel-measured flush bay cutouts inside station-hull.webp (1280x705, 98.7%-99.8% fill ratio)
const BAY_LAYOUT: Record<StationModuleId, StationBayRect> = {
  docking_port: { id: "docking_port", x: HULL_X + 344, y: HULL_Y + 257, w: 178, h: 84 },
  solar_ring: { id: "solar_ring", x: HULL_X + 547, y: HULL_Y + 257, w: 180, h: 84 },
  quantum_relay: { id: "quantum_relay", x: HULL_X + 752, y: HULL_Y + 257, w: 178, h: 84 },
  wafer_foundry: { id: "wafer_foundry", x: HULL_X + 344, y: HULL_Y + 365, w: 178, h: 85 },
  trade_exchange: { id: "trade_exchange", x: HULL_X + 547, y: HULL_Y + 365, w: 180, h: 85 },
  command_ring: { id: "command_ring", x: HULL_X + 752, y: HULL_Y + 365, w: 178, h: 85 },
};

const MODULE_ART_FILE: Record<StationModuleId, string> = {
  docking_port: "station-o1.webp",
  solar_ring: "station-o2.webp",
  quantum_relay: "station-o3.webp",
  wafer_foundry: "station-o4.webp",
  trade_exchange: "station-o5.webp",
  command_ring: "station-o6.webp",
};

interface StarMote {
  x: number;
  y: number;
  depth: number;
  r: number;
  hue: string;
  phase: number;
}

interface StationFloater {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface StationCanvasCallbacks {
  assetBase?: string;
  onSelectModule?: (moduleId: StationModuleId) => void;
}

export interface StationCanvasDebugSnapshot {
  launched: boolean;
  hullArtLoaded: boolean;
  bgArtLoaded: boolean;
  freighterArtLoaded: boolean;
  modulesArtLoaded: number;
  unlockedModules: number;
  selectedModule: StationModuleId | null;
}

function resolveStationAssetUrl(rel: string, assetBase?: string): string {
  const cleanRel = rel.replace(/^\/+/, "");
  const suffix = cleanRel.includes("?") ? "" : "?v=3a1";
  if (assetBase) {
    return `${assetBase.replace(/\/?$/, "/")}${cleanRel}${suffix}`;
  }
  const base = (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");
  return `${base}assets/${cleanRel}${suffix}`;
}

function loadImage(rel: string, assetBase?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${rel}`));
    img.src = resolveStationAssetUrl(rel, assetBase);
  });
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export class StationCanvas {
  private host: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cb: StationCanvasCallbacks;
  private locale: BunkerLocale = "zh-CN";
  private state: StationState | null = null;
  private selectedModule: StationModuleId | null = "docking_port";
  private hoveredModule: StationModuleId | null = null;

  // Dedicated 3A Orbital Space Station raster textures
  private hullImg: HTMLImageElement | null = null;
  private spaceBgImg: HTMLImageElement | null = null;
  private freighterImg: HTMLImageElement | null = null;
  private moduleImgs = new Map<StationModuleId, HTMLImageElement>();

  private stars: StarMote[] = [];
  private floaters: StationFloater[] = [];

  private width = 1280;
  private height = 760;
  private dpr = 1;
  private camX = HULL_X + HULL_W * 0.5;
  private camY = WORLD_H * 0.5;
  private zoom = 1;
  private targetZoom = 1;

  private dragging = false;
  private dragMoved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private camStartX = 0;
  private camStartY = 0;

  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private paused = false;
  private destroyed = false;
  private resizeObs: ResizeObserver | null = null;

  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundWheel: (e: WheelEvent) => void;

  constructor(host: HTMLElement, cb: StationCanvasCallbacks = {}) {
    this.host = host;
    this.cb = cb;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "station-canvas";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.display = "block";
    this.canvas.style.touchAction = "none";
    this.host.appendChild(this.canvas);
    const ctx = this.canvas.getContext("2d", { alpha: false }) ?? this.canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;

    this.initStars();
    this.loadAssets();

    this.boundPointerDown = (e) => this.onPointerDown(e);
    this.boundPointerMove = (e) => this.onPointerMove(e);
    this.boundPointerUp = (e) => this.onPointerUp(e);
    this.boundWheel = (e) => this.onWheel(e);

    this.canvas.addEventListener("pointerdown", this.boundPointerDown);
    window.addEventListener("pointermove", this.boundPointerMove);
    window.addEventListener("pointerup", this.boundPointerUp);
    this.canvas.addEventListener("wheel", this.boundWheel, { passive: false });

    this.resize();
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObs = new ResizeObserver(() => this.resize());
      this.resizeObs.observe(this.host);
    }
    this.startLoop();
  }

  private initStars(): void {
    const palette = ["#fff4dd", "#9be7ff", "#7ee7c6", "#ffd79c", "#ffffff"];
    this.stars = [];
    for (let i = 0; i < 110; i += 1) {
      const depth = 0.25 + Math.random() * 0.75;
      this.stars.push({
        x: Math.random() * (WORLD_W + 300) - 150,
        y: Math.random() * (WORLD_H + 220) - 110,
        depth,
        r: 0.6 + depth * 1.15,
        hue: palette[i % palette.length],
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private loadAssets(): void {
    const base = this.cb.assetBase;
    void loadImage("bunker-aaa/station-hull.webp", base)
      .then((img) => { if (!this.destroyed) this.hullImg = img; })
      .catch(() => undefined);
    void loadImage("bunker-aaa/station-space-bg.webp", base)
      .then((img) => { if (!this.destroyed) this.spaceBgImg = img; })
      .catch(() => undefined);
    void loadImage("bunker-aaa/station-freighter.webp", base)
      .then((img) => { if (!this.destroyed) this.freighterImg = img; })
      .catch(() => undefined);

    for (const modId of Object.keys(MODULE_ART_FILE) as StationModuleId[]) {
      const file = MODULE_ART_FILE[modId];
      void loadImage(`bunker-aaa/${file}`, base)
        .then((img) => { if (!this.destroyed) this.moduleImgs.set(modId, img); })
        .catch(() => undefined);
    }
  }

  setLocale(locale: BunkerLocale): void {
    this.locale = locale;
  }

  setSelectedModule(moduleId: StationModuleId | null): void {
    this.selectedModule = moduleId;
  }

  setState(next: StationState | null): void {
    this.state = next;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused && !this.destroyed) {
      this.resize();
      if (!this.rafId) {
        this.lastTs = performance.now();
        this.startLoop();
      }
    }
  }

  adjustZoom(delta: number): void {
    this.targetZoom = Math.max(0.75, Math.min(2.1, this.targetZoom + delta));
  }

  resetCamera(): void {
    this.camX = HULL_X + HULL_W * 0.5;
    this.camY = WORLD_H * 0.5;
    this.targetZoom = 1;
  }

  celebrateModule(moduleId: StationModuleId, label: string, color = "#6ee7b7"): void {
    const bay = BAY_LAYOUT[moduleId];
    if (!bay) return;
    this.floaters.push({
      x: bay.x + bay.w * 0.5,
      y: bay.y + bay.h - 14,
      vy: -15,
      text: label,
      color,
      life: 1.55,
      maxLife: 1.55,
    });
  }

  getDebugSnapshot(): StationCanvasDebugSnapshot {
    return {
      launched: Boolean(this.state?.launched),
      hullArtLoaded: Boolean(this.hullImg),
      bgArtLoaded: Boolean(this.spaceBgImg),
      freighterArtLoaded: Boolean(this.freighterImg),
      modulesArtLoaded: this.moduleImgs.size,
      unlockedModules: this.state?.unlockedModuleCount ?? 0,
      selectedModule: this.selectedModule,
    };
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.resizeObs?.disconnect();
    this.canvas.removeEventListener("pointerdown", this.boundPointerDown);
    window.removeEventListener("pointermove", this.boundPointerMove);
    window.removeEventListener("pointerup", this.boundPointerUp);
    this.canvas.removeEventListener("wheel", this.boundWheel);
    this.canvas.remove();
  }

  private resize(): void {
    const rect = this.host.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    this.width = Math.max(320, Math.round(rect.width));
    this.height = Math.max(320, Math.round(rect.height));
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(this.width * this.dpr);
    const h = Math.round(this.height * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.clampCamera();
  }

  private getTransform(): { scale: number; ox: number; oy: number } {
    const isMobile = this.width < 760;
    const topSafe = isMobile ? 112 : 104;
    const botSafe = isMobile ? 96 : 80;
    const availH = Math.max(240, this.height - topSafe - botSafe);
    const stationWorldW = isMobile ? HULL_W * 0.78 : HULL_W * 0.94;
    const stationWorldH = HULL_H * 0.92;
    const fitW = (this.width - (isMobile ? 8 : 16)) / stationWorldW;
    const fitH = availH / stationWorldH;
    const baseScale = Math.max(0.32, Math.min(fitW, fitH));
    const scale = baseScale * this.zoom;
    const centerScreenY = topSafe + availH * 0.5;
    const hullCenterY = HULL_Y + HULL_H * 0.5;
    const ox = this.width * 0.5 - this.camX * scale;
    const oy = centerScreenY - (this.camY - WORLD_H * 0.5 + hullCenterY) * scale;
    return { scale, ox, oy };
  }

  private screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { scale, ox, oy } = this.getTransform();
    return { x: (sx - ox) / scale, y: (sy - oy) / scale };
  }

  private clampCamera(): void {
    this.camX = Math.max(WORLD_W * 0.24, Math.min(WORLD_W * 0.76, this.camX));
    this.camY = Math.max(WORLD_H * 0.26, Math.min(WORLD_H * 0.74, this.camY));
  }

  private hitTestBay(wx: number, wy: number): StationModuleId | null {
    const bob = Math.sin(this.elapsed * 0.85) * 3.0;
    for (const bay of Object.values(BAY_LAYOUT)) {
      if (wx >= bay.x && wx <= bay.x + bay.w && wy >= bay.y + bob && wy <= bay.y + bob + bay.h) {
        return bay.id;
      }
    }
    return null;
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.dragging = true;
    this.dragMoved = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.camStartX = this.camX;
    this.camStartY = this.camY;
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.dragging) {
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (Math.hypot(dx, dy) > 6) this.dragMoved = true;
      const { scale } = this.getTransform();
      this.camX = this.camStartX - dx / scale;
      this.camY = this.camStartY - dy / scale;
      this.clampCamera();
      return;
    }
    const w = this.screenToWorld(e.clientX, e.clientY);
    this.hoveredModule = this.hitTestBay(w.x, w.y);
    this.canvas.style.cursor = this.hoveredModule ? "pointer" : "grab";
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    if (!this.dragMoved) {
      const w = this.screenToWorld(e.clientX, e.clientY);
      const hit = this.hitTestBay(w.x, w.y);
      if (hit) {
        this.selectedModule = hit;
        this.cb.onSelectModule?.(hit);
      }
    }
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    this.adjustZoom(delta);
  }

  private lastRenderNow = 0;

  private startLoop(): void {
    if (this.destroyed || this.paused) {
      this.rafId = 0;
      return;
    }
    this.lastTs = performance.now();
    this.lastRenderNow = 0;
    const tick = (now: number) => {
      if (this.destroyed || this.paused) {
        this.rafId = 0;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      if (document.hidden) return;
      const highMotion =
        this.dragging ||
        Math.abs(this.targetZoom - this.zoom) > 0.002 ||
        this.floaters.length > 0;
      const minFrameMs = highMotion ? 16 : 33;
      if (this.lastRenderNow > 0 && now - this.lastRenderNow < minFrameMs) return;
      this.lastRenderNow = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(dt);
      this.render();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.elapsed += dt;
    this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 8);

    const speedBase = this.state?.launched ? 10 : 4;
    for (const s of this.stars) {
      s.x -= speedBase * s.depth * dt;
      if (s.x < -160) {
        s.x = WORLD_W + 160;
        s.y = Math.random() * (WORLD_H + 200) - 100;
      }
    }

    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const f = this.floaters[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.drawBackdrop(ctx);

    const { scale, ox, oy } = this.getTransform();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    this.drawStars(ctx);

    const bob = Math.sin(this.elapsed * 0.85) * 3.0;
    const launched = Boolean(this.state?.launched);

    this.drawStationHull(ctx, bob, launched);
    this.drawModuleBays(ctx, bob, launched);

    if (launched) {
      this.drawOrbitalFreighters(ctx, bob);
    }

    for (const f of this.floaters) {
      const alpha = Math.min(1, f.life / 0.42);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '600 12px "Inter", "PingFang SC", sans-serif';
      const tw = ctx.measureText(f.text).width + 18;
      ctx.fillStyle = "rgba(7, 15, 22, 0.90)";
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 1.1;
      roundedRectPath(ctx, f.x - tw * 0.5, f.y - 11, tw, 22, 11);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D): void {
    if (this.spaceBgImg) {
      const img = this.spaceBgImg;
      const ir = img.width / Math.max(1, img.height);
      const vr = this.width / Math.max(1, this.height);
      let dw = this.width;
      let dh = this.height;
      let dx = 0;
      let dy = 0;
      if (ir > vr) {
        dw = this.height * ir;
        dx = -(dw - this.width) * 0.5;
      } else {
        dh = this.width / ir;
        dy = -(dh - this.height) * 0.5;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      const vig = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.46,
        this.width * 0.22,
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.72,
      );
      vig.addColorStop(0, "rgba(4, 10, 16, 0)");
      vig.addColorStop(1, "rgba(4, 9, 16, 0.44)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = "#06101b";
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawStars(ctx: CanvasRenderingContext2D): void {
    for (const s of this.stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(this.elapsed * (1.4 + s.depth * 1.8) + s.phase);
      ctx.save();
      ctx.globalAlpha = Math.min(0.95, twinkle * (0.36 + s.depth * 0.45));
      ctx.fillStyle = s.hue;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawStationHull(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    const y0 = HULL_Y + bob;
    if (!this.hullImg) return;

    ctx.save();
    if (!launched) {
      ctx.globalAlpha = 0.78;
    }
    ctx.drawImage(this.hullImg, HULL_X, y0, HULL_W, HULL_H);
    ctx.restore();

    // Subtle status telemetry pill cleanly above upper bay deck
    const statusTag = !launched
      ? this.locale === "en" ? "OH-STATION 01 · ORBITAL SCAFFOLD" : "OH-STATION 01 · 轨道船台筹建中"
      : this.locale === "en" ? "OH-STATION 01 · ORBITAL HUB ONLINE" : "OH-STATION 01 · 轨道枢纽运行中";
    ctx.save();
    ctx.font = '600 10.5px "JetBrains Mono", "Inter", monospace';
    const tw = ctx.measureText(statusTag).width + 20;
    const tx = HULL_X + 344;
    const ty = y0 + 225;
    ctx.fillStyle = "rgba(6, 15, 22, 0.82)";
    ctx.strokeStyle = launched ? "rgba(110, 231, 183, 0.52)" : "rgba(243, 215, 155, 0.46)";
    ctx.lineWidth = 1;
    roundedRectPath(ctx, tx, ty, tw, 20, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = launched ? "#6ee7b7" : "#f3d79b";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(statusTag, tx + 10, ty + 10);
    ctx.restore();
  }

  private drawModuleBays(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    const modMap = new Map<StationModuleId, StationModuleState>(
      (this.state?.modules ?? []).map((m) => [m.id, m]),
    );

    for (const bay of Object.values(BAY_LAYOUT)) {
      const mod = modMap.get(bay.id);
      const bx = bay.x;
      const by = bay.y + bob;
      const bw = bay.w;
      const bh = bay.h;
      const isUnlocked = Boolean(launched && mod?.unlocked);
      const isSelected = this.selectedModule === bay.id;
      const isHovered = this.hoveredModule === bay.id;

      ctx.save();
      roundedRectPath(ctx, bx, by, bw, bh, 5);
      ctx.clip();

      const drawCover = (source: HTMLImageElement) => {
        const ir = source.width / Math.max(1, source.height);
        const br = bw / bh;
        let dw = bw;
        let dh = bh;
        let dx = bx;
        let dy = by;
        if (ir > br) {
          dw = bh * ir;
          dx = bx - (dw - bw) * 0.5;
        } else {
          dh = bw / ir;
          dy = by - (dh - bh) * 0.5;
        }
        ctx.drawImage(source, dx, dy, dw, dh);
      };
      const img = this.moduleImgs.get(bay.id);
      if (isUnlocked && img) {
        ctx.save();
        drawCover(img);
        ctx.restore();
      } else {
        drawEmptyKeelBay(ctx, bx, by, bw, bh, "110, 231, 183", this.elapsed);
        if (img) {
          ctx.save();
          ctx.globalAlpha = 0.12;
          drawCover(img);
          ctx.restore();
        }
      }

      // Inner metallic bevel shadow so each 3A chamber sits physically recessed in the ring
      const innerShadow = ctx.createLinearGradient(bx, by, bx, by + bh);
      innerShadow.addColorStop(0, "rgba(4, 9, 15, 0.50)");
      innerShadow.addColorStop(0.22, "rgba(4, 9, 15, 0.04)");
      innerShadow.addColorStop(0.82, "rgba(4, 9, 15, 0.10)");
      innerShadow.addColorStop(1, "rgba(4, 9, 15, 0.52)");
      ctx.fillStyle = innerShadow;
      ctx.fillRect(bx, by, bw, bh);

      // Subtle animated orbital energy pulse on unlocked modules
      if (isUnlocked) {
        const shimmer = 0.04 + 0.03 * Math.sin(this.elapsed * 2.1 + bay.x * 0.01);
        ctx.fillStyle = `rgba(110, 231, 183, ${shimmer.toFixed(3)})`;
        ctx.fillRect(bx, by, bw, 2);
      } else {
        ctx.fillStyle = "rgba(5, 11, 18, 0.36)";
        ctx.fillRect(bx, by, bw, bh);
        if (!launched) {
          const sweepX = HULL_X + 340 + ((this.elapsed * 0.22) % 1) * 594;
          if (sweepX >= bx - 28 && sweepX <= bx + bw + 8) {
            const grad = ctx.createLinearGradient(sweepX - 28, 0, sweepX + 8, 0);
            grad.addColorStop(0, "rgba(110, 231, 183, 0)");
            grad.addColorStop(0.85, "rgba(110, 231, 183, 0.14)");
            grad.addColorStop(1, "rgba(110, 231, 183, 0.30)");
            ctx.fillStyle = grad;
            ctx.fillRect(sweepX - 28, by, 36, bh);
          }
        }
        const lockText = !launched
          ? this.locale === "en" ? "Scaffold" : "建站后启用"
          : mod
            ? this.locale === "en" ? `Open ${mod.unlockCost} Alloy` : `启用 · ${mod.unlockCost} 晶圆`
            : "";
        if (lockText) {
          ctx.font = '600 9.5px "Inter", "PingFang SC", sans-serif';
          const tw = ctx.measureText(lockText).width + 14;
          ctx.fillStyle = "rgba(7, 15, 22, 0.88)";
          ctx.strokeStyle = "rgba(110, 231, 183, 0.50)";
          ctx.lineWidth = 1;
          roundedRectPath(ctx, bx + (bw - tw) * 0.5, by + bh * 0.58 - 9.5, tw, 19, 9.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#6ee7b7";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(lockText, bx + bw * 0.5, by + bh * 0.58);
        }
      }

      // Module title plaque (top-left) & OrbitAlloy yield pill (top-right)
      if (mod) {
        const title = `${mod.code} ${this.locale === "en" ? mod.nameEn : mod.name}`;
        const lvBadge = isUnlocked ? `Lv.${mod.level}` : "";
        ctx.font = '600 9px "Inter", "PingFang SC", sans-serif';
        const fullLbl = lvBadge ? `${title} ${lvBadge}` : title;
        const plaqueW = Math.min(bw - 56, ctx.measureText(fullLbl).width + 11);
        ctx.fillStyle = "rgba(6, 13, 21, 0.84)";
        ctx.strokeStyle = isSelected ? "rgba(110, 231, 183, 0.85)" : "rgba(218, 178, 108, 0.36)";
        ctx.lineWidth = 1;
        roundedRectPath(ctx, bx + 4, by + 4, plaqueW, 16, 5);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f7efe0";
        ctx.fillText(title, bx + 8.5, by + 12);
        if (lvBadge) {
          ctx.fillStyle = "#f3d79b";
          ctx.textAlign = "right";
          ctx.fillText(lvBadge, bx + 4 + plaqueW - 4.5, by + 12);
        }

        if (isUnlocked && mod.effectiveYield > 0) {
          const yText = `+${mod.effectiveYield}${this.locale === "en" ? "/h" : " 晶/时"}`;
          const yw = ctx.measureText(yText).width + 9;
          ctx.fillStyle = "rgba(6, 22, 24, 0.86)";
          ctx.strokeStyle = "rgba(110, 231, 183, 0.50)";
          roundedRectPath(ctx, bx + bw - yw - 4, by + 4, yw, 16, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#6ee7b7";
          ctx.textAlign = "center";
          ctx.fillText(yText, bx + bw - yw * 0.5 - 4, by + 12);
        }
      }

      ctx.restore();

      // Crisp metallic bay selection/hover rim (zero-blur double stroke)
      ctx.save();
      roundedRectPath(ctx, bx, by, bw, bh, 5);
      if (isSelected) {
        ctx.strokeStyle = "rgba(110, 231, 183, 0.26)";
        ctx.lineWidth = 6;
        ctx.stroke();
      }
      ctx.strokeStyle = isSelected
        ? "#6ee7b7"
        : isHovered
          ? "rgba(243, 215, 155, 0.84)"
          : "rgba(218, 178, 108, 0.28)";
      ctx.lineWidth = isSelected ? 2 : isHovered ? 1.5 : 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawOrbitalFreighters(ctx: CanvasRenderingContext2D, bob: number): void {
    if (!this.freighterImg) return;
    // Primary cargo freighter cruising smoothly along the upper orbital lane, well clear of the upper-left solar wing tip
    const cycle = (this.elapsed * 0.055) % 1;
    const fx = HULL_X - 60 + cycle * (HULL_W + 160);
    const fy = HULL_Y + 62 + bob + Math.sin(cycle * Math.PI * 2) * 14;
    const fw = 124;
    const fh = Math.round((fw * this.freighterImg.height) / Math.max(1, this.freighterImg.width));

    ctx.save();
    ctx.translate(fx, fy);
    // Subtle cyan ion engine wake trailing to the left
    const wake = ctx.createLinearGradient(-fw * 0.45 - 42, 0, -fw * 0.45, 0);
    wake.addColorStop(0, "rgba(110, 231, 183, 0)");
    wake.addColorStop(1, "rgba(103, 232, 249, 0.55)");
    ctx.fillStyle = wake;
    ctx.beginPath();
    ctx.ellipse(-fw * 0.45 - 18, 2, 22, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(this.freighterImg, -fw * 0.5, -fh * 0.5, fw, fh);
    ctx.restore();

    // Secondary trade shuttle cruising cleanly in open space below the ventral radiator struts once O5 is active
    const exchangeOpen = Boolean(this.state?.modules.find((m) => m.id === "trade_exchange")?.unlocked);
    if (exchangeOpen) {
      const cycle2 = (this.elapsed * 0.042 + 0.52) % 1;
      const sx = HULL_X + HULL_W + 40 - cycle2 * (HULL_W + 140);
      const sy = HULL_Y + HULL_H + 14 + bob + Math.cos(cycle2 * Math.PI * 2) * 8;
      const sw = 88;
      const sh = Math.round((sw * this.freighterImg.height) / Math.max(1, this.freighterImg.width));
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(-1, 1);
      ctx.globalAlpha = 0.88;
      ctx.drawImage(this.freighterImg, -sw * 0.5, -sh * 0.5, sw, sh);
      ctx.restore();
    }
  }
}
