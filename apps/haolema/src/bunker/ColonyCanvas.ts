import type { BunkerLocale } from "./i18n";
import { drawConstructionScaffolding } from "./constructionOverlay";
import type { ColonyOutpostId, ColonyOutpostState, ColonyState } from "./types";

// World coordinate system anchored to verified 3A colony-base.webp (1280x649)
const WORLD_W = 1480;
const WORLD_H = 780;

const BASE_W = 1280;
const BASE_H = 649;
const BASE_X = 100;
const BASE_Y = 76;

export interface ColonyBayRect {
  id: ColonyOutpostId;
  x: number;
  y: number;
  w: number;
  h: number;
}

// Pixel-measured flush bay cutouts inside colony-base.webp (1280x649, 97.0%-98.3% fill ratio)
const BAY_LAYOUT: Record<ColonyOutpostId, ColonyBayRect> = {
  helium_extractor: { id: "helium_extractor", x: BASE_X + 371, y: BASE_Y + 301, w: 167, h: 90 },
  bio_dome: { id: "bio_dome", x: BASE_X + 557, y: BASE_Y + 301, w: 166, h: 90 },
  geo_reactor: { id: "geo_reactor", x: BASE_X + 741, y: BASE_Y + 301, w: 168, h: 90 },
  atmo_tower: { id: "atmo_tower", x: BASE_X + 371, y: BASE_Y + 409, w: 167, h: 89 },
  xenolab: { id: "xenolab", x: BASE_X + 557, y: BASE_Y + 409, w: 166, h: 89 },
  space_elevator: { id: "space_elevator", x: BASE_X + 741, y: BASE_Y + 409, w: 168, h: 90 },
};

const OUTPOST_ART_FILE: Record<ColonyOutpostId, string> = {
  helium_extractor: "colony-c1.webp",
  bio_dome: "colony-c2.webp",
  geo_reactor: "colony-c3.webp",
  atmo_tower: "colony-c4.webp",
  xenolab: "colony-c5.webp",
  space_elevator: "colony-c6.webp",
};

const STAGE_BG_FILES = [
  "colony-planet-s0.webp",
  "colony-planet-s1.webp",
  "colony-planet-s2.webp",
  "colony-planet-s3.webp",
] as const;

interface EcoMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
}

interface ColonyFloater {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface ColonyCanvasCallbacks {
  assetBase?: string;
  onSelectOutpost?: (outpostId: ColonyOutpostId) => void;
}

export interface ColonyCanvasDebugSnapshot {
  launched: boolean;
  ecoStage: number;
  baseArtLoaded: boolean;
  stageBgsLoaded: number;
  dropshipArtLoaded: boolean;
  outpostsArtLoaded: number;
  unlockedOutposts: number;
  selectedOutpost: ColonyOutpostId | null;
}

function resolveColonyAssetUrl(rel: string, assetBase?: string): string {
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
    img.src = resolveColonyAssetUrl(rel, assetBase);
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

export class ColonyCanvas {
  private host: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cb: ColonyCanvasCallbacks;
  private locale: BunkerLocale = "zh-CN";
  private state: ColonyState | null = null;
  private selectedOutpost: ColonyOutpostId | null = "helium_extractor";
  private hoveredOutpost: ColonyOutpostId | null = null;

  // Dedicated 3A Planetary Colony raster textures
  private baseImg: HTMLImageElement | null = null;
  private stageBgs: Array<HTMLImageElement | null> = [null, null, null, null];
  private dropshipImg: HTMLImageElement | null = null;
  private outpostImgs = new Map<ColonyOutpostId, HTMLImageElement>();

  // Smooth crossfade state for 4-Stage Planetary Ecological Evolution (S0 -> S1 -> S2 -> S3)
  private prevStage = 0;
  private targetStage = 0;
  private stageFade = 1;

  private motes: EcoMote[] = [];
  private floaters: ColonyFloater[] = [];

  private width = 1280;
  private height = 760;
  private dpr = 1;
  private camX = BASE_X + BASE_W * 0.5;
  private camY = WORLD_H * 0.52;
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

  constructor(host: HTMLElement, cb: ColonyCanvasCallbacks = {}) {
    this.host = host;
    this.cb = cb;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "colony-canvas";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.display = "block";
    this.canvas.style.touchAction = "none";
    this.host.appendChild(this.canvas);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;

    this.initMotes();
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

  private initMotes(): void {
    this.motes = [];
    for (let i = 0; i < 65; i += 1) {
      this.motes.push({
        x: Math.random() * (WORLD_W + 240) - 120,
        y: Math.random() * (WORLD_H + 160) - 80,
        vx: 10 + Math.random() * 20,
        vy: -(3 + Math.random() * 8),
        r: 0.9 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private loadAssets(): void {
    const base = this.cb.assetBase;
    void loadImage("bunker-aaa/colony-base.webp", base)
      .then((img) => { if (!this.destroyed) this.baseImg = img; })
      .catch(() => undefined);
    void loadImage("bunker-aaa/colony-dropship.webp", base)
      .then((img) => { if (!this.destroyed) this.dropshipImg = img; })
      .catch(() => undefined);

    STAGE_BG_FILES.forEach((file, idx) => {
      void loadImage(`bunker-aaa/${file}`, base)
        .then((img) => { if (!this.destroyed) this.stageBgs[idx] = img; })
        .catch(() => undefined);
    });

    for (const outId of Object.keys(OUTPOST_ART_FILE) as ColonyOutpostId[]) {
      const file = OUTPOST_ART_FILE[outId];
      void loadImage(`bunker-aaa/${file}`, base)
        .then((img) => { if (!this.destroyed) this.outpostImgs.set(outId, img); })
        .catch(() => undefined);
    }
  }

  setLocale(locale: BunkerLocale): void {
    this.locale = locale;
  }

  setSelectedOutpost(outpostId: ColonyOutpostId | null): void {
    this.selectedOutpost = outpostId;
  }

  setState(next: ColonyState | null): void {
    this.state = next;
    const nextStage = Math.max(0, Math.min(3, next?.ecoStage ?? 0));
    if (nextStage !== this.targetStage) {
      this.prevStage = this.targetStage;
      this.targetStage = nextStage;
      this.stageFade = 0;
    }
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
    this.camX = BASE_X + BASE_W * 0.5;
    this.camY = WORLD_H * 0.52;
    this.targetZoom = 1;
  }

  celebrateOutpost(outpostId: ColonyOutpostId, label: string, color = "#ffb56b"): void {
    const bay = BAY_LAYOUT[outpostId];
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

  getDebugSnapshot(): ColonyCanvasDebugSnapshot {
    return {
      launched: Boolean(this.state?.launched),
      ecoStage: this.targetStage,
      baseArtLoaded: Boolean(this.baseImg),
      stageBgsLoaded: this.stageBgs.filter(Boolean).length,
      dropshipArtLoaded: Boolean(this.dropshipImg),
      outpostsArtLoaded: this.outpostImgs.size,
      unlockedOutposts: this.state?.unlockedOutpostCount ?? 0,
      selectedOutpost: this.selectedOutpost,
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
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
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
    const worldFitW = isMobile ? BASE_W * 0.78 : BASE_W * 0.94;
    const worldFitH = BASE_H * 0.92;
    const fitW = (this.width - (isMobile ? 8 : 16)) / worldFitW;
    const fitH = availH / worldFitH;
    const baseScale = Math.max(0.32, Math.min(fitW, fitH));
    const scale = baseScale * this.zoom;
    const centerScreenY = topSafe + availH * 0.5;
    const baseCenterY = BASE_Y + BASE_H * 0.52;
    const ox = this.width * 0.5 - this.camX * scale;
    const oy = centerScreenY - (this.camY - WORLD_H * 0.5 + baseCenterY) * scale;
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
    this.camY = Math.max(WORLD_H * 0.28, Math.min(WORLD_H * 0.74, this.camY));
  }

  private hitTestBay(wx: number, wy: number): ColonyOutpostId | null {
    for (const bay of Object.values(BAY_LAYOUT)) {
      if (wx >= bay.x && wx <= bay.x + bay.w && wy >= bay.y && wy <= bay.y + bay.h) {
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
    this.hoveredOutpost = this.hitTestBay(w.x, w.y);
    this.canvas.style.cursor = this.hoveredOutpost ? "pointer" : "grab";
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    if (!this.dragMoved) {
      const w = this.screenToWorld(e.clientX, e.clientY);
      const hit = this.hitTestBay(w.x, w.y);
      if (hit) {
        this.selectedOutpost = hit;
        this.cb.onSelectOutpost?.(hit);
      }
    }
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    this.adjustZoom(delta);
  }

  private startLoop(): void {
    if (this.destroyed || this.paused) {
      this.rafId = 0;
      return;
    }
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (this.destroyed || this.paused) {
        this.rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.elapsed += dt;
    this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 8);
    if (this.stageFade < 1) {
      this.stageFade = Math.min(1, this.stageFade + dt * 1.1);
    }

    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x > WORLD_W + 140) m.x = -120;
      if (m.y < -80) m.y = WORLD_H + 60;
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

    // 1. 4-Stage Planetary Ecological Evolution Backdrop (with smooth crossfade)
    this.drawEcoBackdrop(ctx);

    const { scale, ox, oy } = this.getTransform();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    const launched = Boolean(this.state?.launched);

    // 2. Stage-aware atmospheric particles + Space Elevator Sky-Beam (when C6 unlocked)
    this.drawEcoAtmosphere(ctx, launched);

    // 3. Draw 6 bespoke 3A outpost chamber interiors BEHIND the chroma-keyed citadel girders
    this.drawOutpostInteriors(ctx, launched);

    // 4. Draw central 3A Colony Citadel cutaway hull cleanly framing all 6 chambers
    this.drawColonyBaseHull(ctx, launched);

    // 5. Draw interactive bay plaques, yields, lock badges & selection rims over bays
    this.drawOutpostOverlays(ctx, launched);

    // 6. Animated planetary VTOL dropship cruising cleanly in upper sky corridor
    if (launched) {
      this.drawPlanetaryDropship(ctx);
    }

    // 7. Floating celebration pills
    for (const f of this.floaters) {
      const alpha = Math.min(1, f.life / 0.42);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '600 12px "Inter", "PingFang SC", sans-serif';
      const tw = ctx.measureText(f.text).width + 18;
      ctx.fillStyle = "rgba(18, 11, 8, 0.90)";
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

  private drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, alpha = 1): void {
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
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  private drawEcoBackdrop(ctx: CanvasRenderingContext2D): void {
    const curImg = this.stageBgs[this.targetStage] ?? this.stageBgs[0];
    const prevImg = this.stageBgs[this.prevStage];
    if (curImg) {
      if (this.stageFade < 1 && prevImg && prevImg !== curImg) {
        this.drawCoverImage(ctx, prevImg, 1);
        this.drawCoverImage(ctx, curImg, this.stageFade);
      } else {
        this.drawCoverImage(ctx, curImg, 1);
      }
      const vig = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.24,
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.75,
      );
      vig.addColorStop(0, "rgba(12, 7, 6, 0)");
      vig.addColorStop(1, "rgba(8, 6, 8, 0.42)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = "#190e0a";
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawEcoAtmosphere(ctx: CanvasRenderingContext2D, launched: boolean): void {
    const stage = this.targetStage;

    // Stage 1 Aurora shimmer ribbon in upper atmosphere
    if (stage === 1) {
      ctx.save();
      const wave = Math.sin(this.elapsed * 0.7) * 24;
      const g = ctx.createLinearGradient(0, 10, WORLD_W, 210);
      g.addColorStop(0, "rgba(56, 224, 184, 0)");
      g.addColorStop(0.35, "rgba(56, 224, 184, 0.14)");
      g.addColorStop(0.65, "rgba(148, 114, 255, 0.13)");
      g.addColorStop(1, "rgba(56, 224, 184, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 70 + wave * 0.5);
      ctx.bezierCurveTo(WORLD_W * 0.3, 18 - wave, WORLD_W * 0.7, 130 + wave, WORLD_W, 55);
      ctx.lineTo(WORLD_W, 185);
      ctx.bezierCurveTo(WORLD_W * 0.65, 215 + wave * 0.5, WORLD_W * 0.35, 110 - wave * 0.5, 0, 165);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Space Elevator Tether Sky-Beam when C6 Space Elevator is active (anchored cleanly on top-right antenna spire)
    const elevUnlocked = Boolean(launched && this.state?.outposts.find((o) => o.id === "space_elevator")?.unlocked);
    if (elevUnlocked) {
      const spireX = BASE_X + 895;
      const spireTopY = BASE_Y + 8;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const beamG = ctx.createLinearGradient(spireX - 14, 0, spireX + 14, 0);
      beamG.addColorStop(0, "rgba(103, 232, 249, 0)");
      beamG.addColorStop(0.5, "rgba(255, 216, 138, 0.55)");
      beamG.addColorStop(1, "rgba(103, 232, 249, 0)");
      ctx.fillStyle = beamG;
      ctx.fillRect(spireX - 14, -220, 28, spireTopY + 220);

      // Ascending elevator climber beacon pulse
      const pulseY = spireTopY - ((this.elapsed * 95) % (spireTopY + 210));
      const pGrad = ctx.createRadialGradient(spireX, pulseY, 1, spireX, pulseY, 18);
      pGrad.addColorStop(0, "rgba(255, 248, 220, 0.95)");
      pGrad.addColorStop(0.5, "rgba(103, 232, 249, 0.45)");
      pGrad.addColorStop(1, "rgba(103, 232, 249, 0)");
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(spireX, pulseY, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Stage-themed atmospheric motes (amber dust / cyan mist / emerald spores / golden pollen)
    const moteColors = ["#f6ad6d", "#8ce8ff", "#6ee7b7", "#ffe48f"];
    const color = moteColors[stage] ?? moteColors[0];
    for (const m of this.motes) {
      const alpha = 0.28 + 0.36 * Math.sin(this.elapsed * 2.1 + m.phase);
      ctx.save();
      ctx.globalAlpha = Math.max(0.08, alpha);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawOutpostInteriors(ctx: CanvasRenderingContext2D, launched: boolean): void {
    const outMap = new Map<ColonyOutpostId, ColonyOutpostState>(
      (this.state?.outposts ?? []).map((o) => [o.id, o]),
    );

    for (const bay of Object.values(BAY_LAYOUT)) {
      const op = outMap.get(bay.id);
      const isUnlocked = Boolean(launched && op?.unlocked);
      const bx = bay.x - 2;
      const by = bay.y - 2;
      const bw = bay.w + 4;
      const bh = bay.h + 4;

      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();

      const img = this.outpostImgs.get(bay.id);
      if (img) {
        if (!isUnlocked) {
          ctx.filter = "grayscale(0.78) brightness(0.32) contrast(1.06)";
        }
        const ir = img.width / Math.max(1, img.height);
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
        ctx.drawImage(img, dx, dy, dw, dh);
      } else {
        ctx.fillStyle = "#140d0a";
        ctx.fillRect(bx, by, bw, bh);
      }
      ctx.restore();
    }
  }

  private drawColonyBaseHull(ctx: CanvasRenderingContext2D, launched: boolean): void {
    if (!this.baseImg) return;
    ctx.save();
    if (!launched) {
      ctx.filter = "brightness(0.76) saturate(0.84)";
    }
    ctx.drawImage(this.baseImg, BASE_X, BASE_Y, BASE_W, BASE_H);
    ctx.restore();

    // Crisp status telemetry pill docked just above upper outpost deck
    const stageLbl = this.state
      ? this.locale === "en"
        ? `S${this.state.ecoStage} ${this.state.ecoStageNameEn} · ${this.state.terraformingPct}%`
        : `S${this.state.ecoStage} ${this.state.ecoStageName} · 生态 ${this.state.terraformingPct}%`
      : "";
    const statusTag = !launched
      ? this.locale === "en" ? "OH-COLONY 01 · LANDING ZONE" : "OH-COLONY 01 · 行星着陆区筹备中"
      : `OH-COLONY 01 · ${stageLbl}`;
    ctx.save();
    ctx.font = '600 10.5px "JetBrains Mono", "Inter", monospace';
    const tw = ctx.measureText(statusTag).width + 20;
    const tx = BASE_X + 371;
    const ty = BASE_Y + 273;
    ctx.fillStyle = "rgba(18, 11, 8, 0.84)";
    ctx.strokeStyle = launched ? "rgba(255, 181, 107, 0.58)" : "rgba(243, 215, 155, 0.45)";
    ctx.lineWidth = 1;
    roundedRectPath(ctx, tx, ty, tw, 20, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = launched ? "#ffc482" : "#f3d79b";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(statusTag, tx + 10, ty + 10);
    ctx.restore();
  }

  private drawOutpostOverlays(ctx: CanvasRenderingContext2D, launched: boolean): void {
    const outMap = new Map<ColonyOutpostId, ColonyOutpostState>(
      (this.state?.outposts ?? []).map((o) => [o.id, o]),
    );

    for (const bay of Object.values(BAY_LAYOUT)) {
      const op = outMap.get(bay.id);
      const bx = bay.x;
      const by = bay.y;
      const bw = bay.w;
      const bh = bay.h;
      const isUnlocked = Boolean(launched && op?.unlocked);
      const isSelected = this.selectedOutpost === bay.id;
      const isHovered = this.hoveredOutpost === bay.id;

      ctx.save();
      roundedRectPath(ctx, bx, by, bw, bh, 4);
      ctx.clip();

      // Subtle inner cavity depth bevel
      const innerShadow = ctx.createLinearGradient(bx, by, bx, by + bh);
      innerShadow.addColorStop(0, "rgba(10, 6, 4, 0.44)");
      innerShadow.addColorStop(0.24, "rgba(10, 6, 4, 0.03)");
      innerShadow.addColorStop(0.8, "rgba(10, 6, 4, 0.08)");
      innerShadow.addColorStop(1, "rgba(10, 6, 4, 0.48)");
      ctx.fillStyle = innerShadow;
      ctx.fillRect(bx, by, bw, bh);

      if (!isUnlocked) {
        ctx.fillStyle = "rgba(12, 8, 6, 0.34)";
        ctx.fillRect(bx, by, bw, bh);
        if (!launched) {
          const sweepX = BASE_X + 370 + ((this.elapsed * 0.22) % 1) * 540;
          if (sweepX >= bx - 26 && sweepX <= bx + bw + 8) {
            const grad = ctx.createLinearGradient(sweepX - 26, 0, sweepX + 8, 0);
            grad.addColorStop(0, "rgba(255, 181, 107, 0)");
            grad.addColorStop(0.85, "rgba(255, 181, 107, 0.14)");
            grad.addColorStop(1, "rgba(255, 181, 107, 0.30)");
            ctx.fillStyle = grad;
            ctx.fillRect(sweepX - 26, by, 34, bh);
          }
        }
        const lockText = !launched
          ? this.locale === "en" ? "Landing" : "着陆后启用"
          : op
            ? this.locale === "en" ? `Open ${op.unlockCost} He3` : `启用 · ${op.unlockCost} 氦-3`
            : "";
        if (lockText) {
          ctx.font = '600 9.5px "Inter", "PingFang SC", sans-serif';
          const tw = ctx.measureText(lockText).width + 14;
          ctx.fillStyle = "rgba(18, 11, 8, 0.88)";
          ctx.strokeStyle = "rgba(255, 181, 107, 0.54)";
          ctx.lineWidth = 1;
          roundedRectPath(ctx, bx + (bw - tw) * 0.5, by + bh * 0.58 - 9.5, tw, 19, 9.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ffc482";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(lockText, bx + bw * 0.5, by + bh * 0.58);
        }
      }

      if (op?.activeJob) {
        drawConstructionScaffolding(ctx, { x: bx, y: by, w: bw, h: bh }, op.activeJob, Date.now(), this.locale === "en");
      }

      if (op) {
        const title = `${op.code} ${this.locale === "en" ? op.nameEn : op.name}`;
        const lvBadge = isUnlocked ? `Lv.${op.level}` : "";
        ctx.font = '600 8.8px "Inter", "PingFang SC", sans-serif';
        const fullLbl = lvBadge ? `${title} ${lvBadge}` : title;
        const plaqueW = Math.min(bw - 52, ctx.measureText(fullLbl).width + 10);
        ctx.fillStyle = "rgba(16, 10, 7, 0.84)";
        ctx.strokeStyle = isSelected ? "rgba(255, 181, 107, 0.86)" : "rgba(218, 178, 108, 0.36)";
        ctx.lineWidth = 1;
        roundedRectPath(ctx, bx + 3.5, by + 3.5, plaqueW, 15.5, 4.5);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f9f1e4";
        ctx.fillText(title, bx + 7.5, by + 11.2);
        if (lvBadge) {
          ctx.fillStyle = "#ffc482";
          ctx.textAlign = "right";
          ctx.fillText(lvBadge, bx + 3.5 + plaqueW - 4, by + 11.2);
        }

        if (isUnlocked && op.effectiveYield > 0) {
          const yText = `+${op.effectiveYield}${this.locale === "en" ? "/h" : " 氦/时"}`;
          const yw = ctx.measureText(yText).width + 8.5;
          ctx.fillStyle = "rgba(26, 14, 8, 0.86)";
          ctx.strokeStyle = "rgba(255, 181, 107, 0.52)";
          roundedRectPath(ctx, bx + bw - yw - 3.5, by + 3.5, yw, 15.5, 4.5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ffc482";
          ctx.textAlign = "center";
          ctx.fillText(yText, bx + bw - yw * 0.5 - 3.5, by + 11.2);
        }
      }

      ctx.restore();

      ctx.save();
      roundedRectPath(ctx, bx, by, bw, bh, 4);
      if (isSelected) {
        ctx.strokeStyle = "rgba(255, 181, 107, 0.28)";
        ctx.lineWidth = 6;
        ctx.stroke();
      }
      ctx.strokeStyle = isSelected
        ? "#ffb56b"
        : isHovered
          ? "rgba(243, 215, 155, 0.84)"
          : "rgba(218, 178, 108, 0.25)";
      ctx.lineWidth = isSelected ? 2 : isHovered ? 1.5 : 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawPlanetaryDropship(ctx: CanvasRenderingContext2D): void {
    if (!this.dropshipImg) return;
    // Patrols gracefully across the wide-open left sky corridor below top HUD/switcher and clear of dome & spire
    const t = this.elapsed * 0.42;
    const fx = BASE_X + 205 + Math.cos(t) * 120;
    const fy = BASE_Y + 154 + Math.sin(t * 2) * 12;
    const facing = Math.sin(t) <= 0 ? 1 : -1;
    const fw = 102;
    const fh = Math.round((fw * this.dropshipImg.height) / Math.max(1, this.dropshipImg.width));

    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(facing, 1);
    const wake = ctx.createLinearGradient(-fw * 0.44 - 36, 0, -fw * 0.44, 0);
    wake.addColorStop(0, "rgba(255, 181, 107, 0)");
    wake.addColorStop(1, "rgba(255, 200, 124, 0.58)");
    ctx.fillStyle = wake;
    ctx.beginPath();
    ctx.ellipse(-fw * 0.44 - 16, 4, 18, 3.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(this.dropshipImg, -fw * 0.5, -fh * 0.5, fw, fh);
    ctx.restore();
  }
}
