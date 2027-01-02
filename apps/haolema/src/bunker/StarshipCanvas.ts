import { AI_SQUAD_CATALOG } from "./catalog";
import { drawEmptyKeelBay } from "./constructionOverlay";
import { ANIMATED_SQUAD_IDS } from "./bunkerResidents";
import type { BunkerLocale } from "./i18n";
import type { StarshipDeckId, StarshipDeckState, StarshipState } from "./types";

// World coordinate system anchored to native 3A starship-hull.webp (1256x560)
const WORLD_W = 1540;
const WORLD_H = 740;

const HULL_W = 1256;
const HULL_H = 560;
const HULL_X = 214; // Leaves generous left space (0..214) for volumetric 3A plasma thruster plumes
const HULL_Y = 82;

// Measured pixel-exact interior cutaway bay slots inside starship-hull.webp (1256x560)
// Expanded cleanly to fill the dark charcoal recess right up to the riveted warm-brass girder
const SLOT_X0 = HULL_X + 344;
const SLOT_W = 592; // x = 344..936 inside hull
const BAY_DIVIDER = 5;
const BAY_W = (SLOT_W - BAY_DIVIDER * 2) / 3; // ~194px per bay

const UPPER_Y = HULL_Y + 216;
const UPPER_H = 97; // y = 216..313 inside hull
const LOWER_Y = HULL_Y + 338;
const LOWER_H = 95; // y = 338..433 inside hull

// Exact thruster nozzle openings on the left side of starship-hull.webp
const UPPER_NOZZLE_X = HULL_X + 14;
const UPPER_NOZZLE_Y = HULL_Y + 233;
const LOWER_NOZZLE_X = HULL_X + 14;
const LOWER_NOZZLE_Y = HULL_Y + 420;
const AUX_NOZZLE_X = HULL_X + 124;
const AUX_NOZZLE_Y = HULL_Y + 324;

// 4x2 animated AI squad atlas layout (matches bunkerResidents.ts), proportioned cleanly for cutaway bays
const SQUAD_CELL_W = 128;
const SQUAD_CELL_H = 184;
const SQUAD_DRAW_W = 49;
const SQUAD_DRAW_H = 70;

// Fallback static 8-col ai-squad-3a sheet (for kmei)
const VIP_CELL_W = 180;
const VIP_CELL_H = 200;
const VIP_DRAW_W = 58;
const VIP_DRAW_H = 65;

export interface StarshipBayRect {
  id: StarshipDeckId;
  x: number;
  y: number;
  w: number;
  h: number;
}

const BAY_LAYOUT: Record<StarshipDeckId, StarshipBayRect> = {
  warp_core: { id: "warp_core", x: SLOT_X0, y: UPPER_Y, w: BAY_W, h: UPPER_H },
  observatory: { id: "observatory", x: SLOT_X0 + BAY_W + BAY_DIVIDER, y: UPPER_Y, w: BAY_W, h: UPPER_H },
  bridge: { id: "bridge", x: SLOT_X0 + (BAY_W + BAY_DIVIDER) * 2, y: UPPER_Y, w: BAY_W, h: UPPER_H },
  cargo_bay: { id: "cargo_bay", x: SLOT_X0, y: LOWER_Y, w: BAY_W, h: LOWER_H },
  hydroponics: { id: "hydroponics", x: SLOT_X0 + BAY_W + BAY_DIVIDER, y: LOWER_Y, w: BAY_W, h: LOWER_H },
  hangar: { id: "hangar", x: SLOT_X0 + (BAY_W + BAY_DIVIDER) * 2, y: LOWER_Y, w: BAY_W, h: LOWER_H },
};

const DECK_ART_BASE: Record<StarshipDeckId, string> = {
  warp_core: "b12",
  observatory: "b13",
  bridge: "b10",
  cargo_bay: "b11",
  hydroponics: "b14",
  hangar: "b15",
};

interface StarPoint {
  x: number;
  y: number;
  depth: number;
  r: number;
  hue: string;
  phase: number;
}

interface ExhaustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  color: string;
}

interface ShipFloater {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface OfficerActor {
  seatIndex: number;
  vipId: string;
  vipName: string;
  roleLabel: string;
  accentColor: string;
  spriteIndex: number;
  deckId: StarshipDeckId;
  xRatio: number;
  targetRatio: number;
  facing: 1 | -1;
  action: "walk" | "coding" | "idle" | "wave";
  actionTimer: number;
  walkCycle: number;
  seed: number;
}

export interface StarshipCanvasCallbacks {
  assetBase?: string;
  onSelectDeck?: (deckId: StarshipDeckId) => void;
}

export interface StarshipCanvasDebugSnapshot {
  launched: boolean;
  hullArtLoaded: boolean;
  bgArtLoaded: boolean;
  plumeArtLoaded: boolean;
  shuttleArtLoaded: boolean;
  decksArtLoaded: number;
  nearArtLoaded: number;
  squadAnimLoaded: number;
  seatedCount: number;
  warping: boolean;
  selectedDeck: StarshipDeckId | null;
}

function resolveShipAssetUrl(rel: string, assetBase?: string): string {
  const cleanRel = rel.replace(/^\/+/, "");
  const suffix = cleanRel.includes("?") ? "" : "?v=3a3";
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
    img.src = resolveShipAssetUrl(rel, assetBase);
  });
}

function deckTierSuffix(level: number): "" | "-t2" | "-t3" {
  if (level >= 8) return "-t3";
  if (level >= 4) return "-t2";
  return "";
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

export class StarshipCanvas {
  private host: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cb: StarshipCanvasCallbacks;
  private locale: BunkerLocale = "zh-CN";
  private state: StarshipState | null = null;
  private selectedDeck: StarshipDeckId | null = "bridge";
  private hoveredDeck: StarshipDeckId | null = null;

  // 4 dedicated AAA 3A painted raster textures (zero SVG/vector ship drawing!)
  private hullImg: HTMLImageElement | null = null;
  private spaceBgImg: HTMLImageElement | null = null;
  private plumeImg: HTMLImageElement | null = null;
  private shuttleImg: HTMLImageElement | null = null;

  private roomImgs = new Map<string, HTMLImageElement>();
  private nearImgs = new Map<string, HTMLImageElement>();
  private loadingKeys = new Set<string>();
  private squadAnimImgs = new Map<string, HTMLImageElement>();
  private aiSquadFallback: HTMLImageElement | null = null;

  private stars: StarPoint[] = [];
  private exhaust: ExhaustParticle[] = [];
  private floaters: ShipFloater[] = [];
  private officers: OfficerActor[] = [];

  private width = 1280;
  private height = 760;
  private dpr = 1;
  private camX = HULL_X + HULL_W * 0.49;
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
  private warpBlend = 0;
  private paused = false;
  private destroyed = false;
  private resizeObs: ResizeObserver | null = null;

  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundWheel: (e: WheelEvent) => void;

  constructor(host: HTMLElement, cb: StarshipCanvasCallbacks = {}) {
    this.host = host;
    this.cb = cb;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "starship-canvas";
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
    const palette = ["#f7efe0", "#9be7ff", "#ffd88a", "#c8d7ff", "#ffffff"];
    this.stars = [];
    for (let i = 0; i < 150; i += 1) {
      const depth = 0.25 + Math.random() * 0.8;
      this.stars.push({
        x: Math.random() * (WORLD_W + 400) - 200,
        y: Math.random() * (WORLD_H + 300) - 150,
        depth,
        r: 0.65 + depth * 1.25,
        hue: palette[i % palette.length],
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private loadAssets(): void {
    const base = this.cb.assetBase;

    // Hero 3A painted Starship textures
    void loadImage("bunker-aaa/starship-hull.webp", base)
      .then((img) => { if (!this.destroyed) this.hullImg = img; })
      .catch(() => undefined);
    void loadImage("bunker-aaa/starship-space-bg.webp", base)
      .then((img) => { if (!this.destroyed) this.spaceBgImg = img; })
      .catch(() => undefined);
    void loadImage("bunker-aaa/starship-thruster-plume.webp", base)
      .then((img) => { if (!this.destroyed) this.plumeImg = img; })
      .catch(() => undefined);
    void loadImage("bunker-aaa/starship-shuttle.webp", base)
      .then((img) => { if (!this.destroyed) this.shuttleImg = img; })
      .catch(() => undefined);

    // 6 interior 3A room illustrations + 2.5D foreground near overlays
    for (const deckId of Object.keys(DECK_ART_BASE) as StarshipDeckId[]) {
      const art = DECK_ART_BASE[deckId];
      this.loadRoomKey(`${art}`, `bunker-aaa/room-${art}.webp`);
      this.loadNearKey(deckId, `bunker-aaa/props/room-${art}-near.webp`);
    }

    // 4x2 animated AI Squad Bridge Officer atlases + fallback sheet
    void loadImage("bunker-aaa/ai-squad-3a.webp", base)
      .then((img) => { if (!this.destroyed) this.aiSquadFallback = img; })
      .catch(() => undefined);
    for (const sid of ANIMATED_SQUAD_IDS) {
      void loadImage(`bunker-aaa/squad-anim/${sid}.webp`, base)
        .then((img) => { if (!this.destroyed) this.squadAnimImgs.set(sid, img); })
        .catch(() => undefined);
    }
  }

  private loadRoomKey(key: string, rel: string): void {
    if (this.roomImgs.has(key) || this.loadingKeys.has(key)) return;
    this.loadingKeys.add(key);
    void loadImage(rel, this.cb.assetBase)
      .then((img) => {
        if (!this.destroyed) this.roomImgs.set(key, img);
      })
      .catch(() => undefined)
      .finally(() => this.loadingKeys.delete(key));
  }

  private loadNearKey(deckId: StarshipDeckId, rel: string): void {
    if (this.nearImgs.has(deckId)) return;
    void loadImage(rel, this.cb.assetBase)
      .then((img) => {
        if (!this.destroyed) this.nearImgs.set(deckId, img);
      })
      .catch(() => undefined);
  }

  setLocale(locale: BunkerLocale): void {
    this.locale = locale;
  }

  setSelectedDeck(deckId: StarshipDeckId | null): void {
    this.selectedDeck = deckId;
  }

  setState(next: StarshipState | null): void {
    this.state = next;
    if (!next) return;
    for (const d of next.decks) {
      const suf = deckTierSuffix(d.level);
      if (suf) {
        const key = `${d.artBase}${suf}`;
        this.loadRoomKey(key, `bunker-aaa/room-${d.artBase}${suf}.webp`);
      }
    }
    this.syncOfficers(next);
  }

  private syncOfficers(st: StarshipState): void {
    const prevBySeat = new Map(this.officers.map((o) => [o.seatIndex, o]));
    const unlockedDecks = new Set(st.decks.filter((d) => d.unlocked).map((d) => d.id));
    const nextActors: OfficerActor[] = [];

    for (const seat of st.seats) {
      if (!seat.vipId) continue;
      const vdef = AI_SQUAD_CATALOG.find((v) => v.id === seat.vipId);
      const targetDeck: StarshipDeckId = unlockedDecks.has(seat.deckId) ? seat.deckId : "bridge";
      const existing = prevBySeat.get(seat.index);
      const roleLabel = this.locale === "en" ? seat.roleEn : seat.role.replace("席", "");
      if (existing && existing.vipId === seat.vipId) {
        existing.deckId = targetDeck;
        existing.roleLabel = roleLabel;
        existing.vipName = seat.vipName || vdef?.name || seat.vipId;
        nextActors.push(existing);
      } else {
        const seed = seat.index * 1.73 + 0.5;
        const startRatio = 0.28 + ((seat.index * 0.19) % 0.48);
        nextActors.push({
          seatIndex: seat.index,
          vipId: seat.vipId,
          vipName: seat.vipName || vdef?.name || seat.vipId,
          roleLabel,
          accentColor: seat.accentColor || vdef?.accentColor || "#ffd866",
          spriteIndex: vdef?.spriteIndex ?? 0,
          deckId: targetDeck,
          xRatio: startRatio,
          targetRatio: startRatio,
          facing: seat.index % 2 === 0 ? 1 : -1,
          action: "coding",
          actionTimer: 2.0 + seat.index * 0.7,
          walkCycle: 0,
          seed,
        });
      }
    }
    // Distribute officers evenly whenever multiple fallback seats share the same unlocked bay (e.g. Bridge)
    const byDeck = new Map<StarshipDeckId, OfficerActor[]>();
    for (const o of nextActors) {
      const list = byDeck.get(o.deckId) ?? [];
      list.push(o);
      byDeck.set(o.deckId, list);
    }
    for (const list of byDeck.values()) {
      if (list.length <= 1) continue;
      list.forEach((o, i) => {
        const slotRatio = 0.2 + (0.6 * i) / Math.max(1, list.length - 1);
        if (!prevBySeat.has(o.seatIndex)) {
          o.xRatio = slotRatio;
          o.targetRatio = slotRatio;
        }
      });
    }
    this.officers = nextActors;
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
    this.camX = HULL_X + HULL_W * 0.49;
    this.camY = WORLD_H * 0.5;
    this.targetZoom = 1;
  }

  celebrateDeck(deckId: StarshipDeckId, label: string, color = "#ffd866"): void {
    const bay = BAY_LAYOUT[deckId];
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

  getDebugSnapshot(): StarshipCanvasDebugSnapshot {
    const warping = Boolean(this.state?.launched && this.state.activeVoyage && !this.state.activeVoyage.ready);
    return {
      launched: Boolean(this.state?.launched),
      hullArtLoaded: Boolean(this.hullImg),
      bgArtLoaded: Boolean(this.spaceBgImg),
      plumeArtLoaded: Boolean(this.plumeImg),
      shuttleArtLoaded: Boolean(this.shuttleImg),
      decksArtLoaded: this.roomImgs.size,
      nearArtLoaded: this.nearImgs.size,
      squadAnimLoaded: this.squadAnimImgs.size,
      seatedCount: this.officers.length,
      warping,
      selectedDeck: this.selectedDeck,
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
    const topSafe = isMobile ? 108 : 96;
    const botSafe = isMobile ? 120 : 84;
    const availH = Math.max(220, this.height - topSafe - botSafe);
    const shipWorldH = HULL_H * 0.96;
    const shipWorldW = isMobile ? HULL_W * 0.96 : HULL_W * 0.96;
    const fitW = (this.width - (isMobile ? 12 : 16)) / shipWorldW;
    const fitH = availH / shipWorldH;
    const baseScale = Math.max(0.26, Math.min(fitW, fitH));
    const scale = baseScale * this.zoom;
    const centerScreenY = topSafe + availH * 0.5;
    const shipWorldCenterY = HULL_Y + HULL_H * 0.5;
    const ox = this.width * 0.5 - this.camX * scale;
    const oy = centerScreenY - (this.camY - WORLD_H * 0.5 + shipWorldCenterY) * scale;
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
    this.camX = Math.max(WORLD_W * 0.22, Math.min(WORLD_W * 0.78, this.camX));
    this.camY = Math.max(WORLD_H * 0.26, Math.min(WORLD_H * 0.74, this.camY));
  }

  private hitTestBay(wx: number, wy: number): StarshipDeckId | null {
    const bob = Math.sin(this.elapsed * 1.1) * 3.8;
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
    this.hoveredDeck = this.hitTestBay(w.x, w.y);
    this.canvas.style.cursor = this.hoveredDeck ? "pointer" : "grab";
  }

  private onPointerUp(e: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    if (!this.dragMoved) {
      const w = this.screenToWorld(e.clientX, e.clientY);
      const hit = this.hitTestBay(w.x, w.y);
      if (hit) {
        this.selectedDeck = hit;
        this.cb.onSelectDeck?.(hit);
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
        this.warpBlend > 0.05 ||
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

    const launched = Boolean(this.state?.launched);
    const warping = Boolean(launched && this.state?.activeVoyage && !this.state.activeVoyage.ready);
    const targetWarp = warping ? 1 : 0;
    this.warpBlend += (targetWarp - this.warpBlend) * Math.min(1, dt * 2.4);

    // Parallax starfield drifting smoothly across painted 3A cosmos
    const speedBase = launched ? 24 + this.warpBlend * 420 : 7;
    for (const s of this.stars) {
      s.x -= speedBase * s.depth * dt;
      if (s.x < -220) {
        s.x = WORLD_W + 220;
        s.y = Math.random() * (WORLD_H + 260) - 130;
      }
    }

    // Subtle trailing golden-cyan plasma sparks behind the 3A raster plume
    if (launched) {
      const warpDeck = this.state?.decks.find((d) => d.id === "warp_core");
      const warpLv = warpDeck?.unlocked ? Math.max(1, warpDeck.level) : 1;
      const emitCount = warping ? 3 : 1;
      const bob = Math.sin(this.elapsed * 1.1) * 3.8;
      for (let i = 0; i < emitCount; i += 1) {
        if (this.exhaust.length > 70) break;
        const nozzleY = i % 2 === 0 ? UPPER_NOZZLE_Y + bob : LOWER_NOZZLE_Y + bob;
        this.exhaust.push({
          x: UPPER_NOZZLE_X - 30,
          y: nozzleY + (Math.random() - 0.5) * 30,
          vx: -(160 + warpLv * 14 + this.warpBlend * 240 + Math.random() * 90),
          vy: (Math.random() - 0.5) * 16,
          life: 0.45 + Math.random() * 0.4,
          maxLife: 0.85,
          r: 1.4 + Math.random() * (2.2 + this.warpBlend * 1.6),
          color: Math.random() < 0.42 ? "#ffd88a" : "#7eeeff",
        });
      }
    }
    for (let i = this.exhaust.length - 1; i >= 0; i -= 1) {
      const p = this.exhaust[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.exhaust.splice(i, 1);
    }

    // Animate 4-Seat AI Squad Bridge Officers inside cutaway bays
    for (const o of this.officers) {
      o.actionTimer -= dt;
      if (o.action === "walk") {
        const diff = o.targetRatio - o.xRatio;
        const speed = 0.16;
        if (Math.abs(diff) <= speed * dt) {
          o.xRatio = o.targetRatio;
          o.action = Math.random() < 0.68 ? "coding" : Math.random() < 0.5 ? "wave" : "idle";
          o.actionTimer = 2.6 + Math.random() * 3.0;
        } else {
          o.facing = diff >= 0 ? 1 : -1;
          o.xRatio += Math.sign(diff) * speed * dt;
          o.walkCycle += dt * 7.5;
        }
      } else if (o.actionTimer <= 0) {
        if (Math.random() < 0.58) {
          o.targetRatio = 0.22 + Math.random() * 0.56;
          o.action = "walk";
          o.actionTimer = 5;
        } else {
          o.action = Math.random() < 0.65 ? "coding" : "wave";
          o.actionTimer = 2.4 + Math.random() * 2.8;
        }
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

    // 1. Real 3A painted deep-space backdrop (starship-space-bg.webp)
    this.drawSpaceBackdrop(ctx);

    // Enter world camera transform
    const { scale, ox, oy } = this.getTransform();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 2. Parallax stars & warp hyperspace streaks
    this.drawStars(ctx);

    const bob = Math.sin(this.elapsed * 1.1) * 3.8;
    const launched = Boolean(this.state?.launched);

    // 3. Volumetric 3A raster plasma thruster plumes behind nozzles
    this.drawThrusterPlumes(ctx, bob, launched);

    // 4. Real 3A painted Starship cutaway hull (starship-hull.webp RGBA)
    this.drawStarshipHullArt(ctx, bob, launched);

    // 5. 6 independent 3A cutaway bays + live animated AI Squad Bridge Officers
    this.drawDeckBays(ctx, bob, launched);

    // 6. Real 3A painted orbital shuttle (starship-shuttle.webp RGBA) when S6 unlocked
    const hangar = this.state?.decks.find((d) => d.id === "hangar");
    if (launched && hangar?.unlocked) {
      this.drawOrbitalShuttle(ctx, bob);
    }

    // 7. Floating celebratory status pills anchored cleanly in lower bay
    for (const f of this.floaters) {
      const alpha = Math.min(1, f.life / 0.42);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '600 12px "Inter", "PingFang SC", sans-serif';
      const tw = ctx.measureText(f.text).width + 18;
      ctx.fillStyle = "rgba(8, 12, 22, 0.90)";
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

  private drawSpaceBackdrop(ctx: CanvasRenderingContext2D): void {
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
      // Subtle atmospheric dark vignette so foreground Starship and HUD pop cleanly
      const vig = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.46,
        this.width * 0.2,
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.72,
      );
      vig.addColorStop(0, "rgba(4, 7, 15, 0)");
      vig.addColorStop(1, "rgba(4, 7, 15, 0.42)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = "#060914";
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawStars(ctx: CanvasRenderingContext2D): void {
    const streak = this.warpBlend * 74;
    for (const s of this.stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(this.elapsed * (1.8 + s.depth * 2) + s.phase);
      ctx.save();
      ctx.globalAlpha = Math.min(1, twinkle * (0.4 + s.depth * 0.52));
      if (streak > 2) {
        const len = streak * s.depth;
        const g = ctx.createLinearGradient(s.x, s.y, s.x + len, s.y);
        g.addColorStop(0, s.hue);
        g.addColorStop(1, "rgba(103, 232, 249, 0)");
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1, s.r * 0.85);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + len, s.y);
        ctx.stroke();
      } else {
        ctx.fillStyle = s.hue;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawThrusterPlumes(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    if (!launched) return;
    const warpDeck = this.state?.decks.find((d) => d.id === "warp_core");
    const warpLv = warpDeck?.unlocked ? Math.max(1, warpDeck.level) : 1;

    if (this.plumeImg) {
      const img = this.plumeImg;
      const aspect = img.height / Math.max(1, img.width);
      const nozzles: Array<{ x: number; y: number; scale: number; phase: number }> = [
        { x: UPPER_NOZZLE_X, y: UPPER_NOZZLE_Y + bob, scale: 1.0, phase: 0 },
        { x: LOWER_NOZZLE_X, y: LOWER_NOZZLE_Y + bob, scale: 1.0, phase: 2.1 },
      ];
      if (this.warpBlend > 0.15) {
        nozzles.push({
          x: AUX_NOZZLE_X,
          y: AUX_NOZZLE_Y + bob,
          scale: 0.56 * this.warpBlend,
          phase: 4.0,
        });
      }

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const n of nozzles) {
        const flicker = 0.93 + 0.09 * Math.sin(this.elapsed * 22 + n.phase);
        const w = (268 + warpLv * 13 + this.warpBlend * 115) * n.scale * flicker;
        const h = w * aspect * (0.96 + 0.06 * Math.cos(this.elapsed * 17 + n.phase));
        // Core ignition point inside starship-thruster-plume.webp sits near x ≈ 88%
        const drawX = n.x - w * 0.86;
        const drawY = n.y - h * 0.5;
        ctx.globalAlpha = Math.min(1, 0.86 + this.warpBlend * 0.14);
        ctx.drawImage(img, drawX, drawY, w, h);
      }
      ctx.restore();
    }

    // Subtle trailing plasma sparks
    for (const p of this.exhaust) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, (p.life / p.maxLife) * 0.85);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawStarshipHullArt(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    const y0 = HULL_Y + bob;
    if (!this.hullImg) return;

    ctx.save();
    if (!launched) {
      // Drydock state: zero-filter subtle dimmed opacity (avoids per-frame ctx.filter GPU stall!)
      ctx.globalAlpha = 0.78;
    }
    ctx.drawImage(this.hullImg, HULL_X, y0, HULL_W, HULL_H);
    ctx.restore();

    // Subtle animated status badge pill docked neatly onto the lower-left hull armor flank (never overlaps top switcher!)
    const statusTag = !launched
      ? this.locale === "en" ? "OH-STARSHIP 01 · DRYDOCK" : "OH-STARSHIP 01 · 船坞建造中"
      : this.warpBlend > 0.3
        ? this.locale === "en" ? "OH-STARSHIP 01 · WARP CRUISE" : "OH-STARSHIP 01 · 曲率巡航中"
        : this.locale === "en" ? "OH-STARSHIP 01 · ORBITAL ONLINE" : "OH-STARSHIP 01 · 轨道运行中";
    ctx.save();
    ctx.font = '600 11px "JetBrains Mono", "Inter", monospace';
    const tw = ctx.measureText(statusTag).width + 20;
    const tx = SLOT_X0 + (SLOT_W - tw) * 0.5;
    const ty = y0 + 186;
    ctx.fillStyle = "rgba(8, 12, 22, 0.78)";
    ctx.strokeStyle = launched ? "rgba(103, 232, 249, 0.45)" : "rgba(243, 215, 155, 0.45)";
    ctx.lineWidth = 1;
    roundedRectPath(ctx, tx, ty, tw, 21, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = launched ? "#7eeeff" : "#f3d79b";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(statusTag, tx + 10, ty + 10.5);
    ctx.restore();
  }

  private drawDeckBays(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    const deckMap = new Map<StarshipDeckId, StarshipDeckState>(
      (this.state?.decks ?? []).map((d) => [d.id, d]),
    );

    // Draw subtle vertical riveted metallic bulkhead columns between bay 0|1 and bay 1|2
    ctx.save();
    for (const colIdx of [1, 2]) {
      const gx = SLOT_X0 + colIdx * BAY_W + (colIdx - 1) * BAY_DIVIDER;
      const gGrad = ctx.createLinearGradient(gx, 0, gx + BAY_DIVIDER, 0);
      gGrad.addColorStop(0, "#141923");
      gGrad.addColorStop(0.5, "#8f6c32");
      gGrad.addColorStop(1, "#141923");
      ctx.fillStyle = gGrad;
      ctx.fillRect(gx, UPPER_Y + bob, BAY_DIVIDER, UPPER_H);
      ctx.fillRect(gx, LOWER_Y + bob, BAY_DIVIDER, LOWER_H);
    }
    ctx.restore();

    for (const bay of Object.values(BAY_LAYOUT)) {
      const deck = deckMap.get(bay.id);
      const bx = bay.x;
      const by = bay.y + bob;
      const bw = bay.w;
      const bh = bay.h;
      const isUnlocked = Boolean(launched && deck?.unlocked);
      const isSelected = this.selectedDeck === bay.id;
      const isHovered = this.hoveredDeck === bay.id;

      ctx.save();
      roundedRectPath(ctx, bx, by, bw, bh, 5);
      ctx.clip();

      // 1. Background 3A room illustration (with -t2/-t3 tier evolution) or empty steel-keel cavity when locked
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
      const artBase = deck?.artBase ?? DECK_ART_BASE[bay.id];
      const suf = isUnlocked && deck ? deckTierSuffix(deck.level) : "";
      const img = this.roomImgs.get(`${artBase}${suf}`) ?? this.roomImgs.get(artBase);
      if (isUnlocked && img) {
        ctx.save();
        drawCover(img);
        ctx.restore();
      } else {
        drawEmptyKeelBay(ctx, bx, by, bw, bh, "103, 232, 249", this.elapsed);
        if (img) {
          ctx.save();
          ctx.globalAlpha = 0.12;
          drawCover(img);
          ctx.restore();
        }
      }

      // Recessed inner-cavity metallic drop shadow so the 3A room sits physically inside the armored hull
      const innerShadow = ctx.createLinearGradient(bx, by, bx, by + bh);
      innerShadow.addColorStop(0, "rgba(4, 7, 14, 0.52)");
      innerShadow.addColorStop(0.22, "rgba(4, 7, 14, 0.05)");
      innerShadow.addColorStop(0.82, "rgba(4, 7, 14, 0.12)");
      innerShadow.addColorStop(1, "rgba(4, 7, 14, 0.54)");
      ctx.fillStyle = innerShadow;
      ctx.fillRect(bx, by, bw, bh);

      // 2. Live animated AI Squad Bridge Officers patrolling/operating inside this bay
      if (isUnlocked) {
        const bayOfficers = this.officers.filter((o) => o.deckId === bay.id);
        for (const officer of bayOfficers) {
          this.drawOfficer(ctx, officer, bx, by, bw, bh);
        }
      }

      // 3. 2.5D Foreground Depth Overlay (props/room-*-near.webp — matched cover crop, zero aspect squish!)
      const near = this.nearImgs.get(bay.id);
      if (near && isUnlocked) {
        ctx.save();
        ctx.globalAlpha = 0.78;
        drawCover(near);
        ctx.restore();
      }

      // 4. Drydock subtle cyan scan beam behind locked badges
      if (!launched) {
        const sweepX = SLOT_X0 + ((this.elapsed * 0.24) % 1) * SLOT_W;
        if (sweepX >= bx - 32 && sweepX <= bx + bw + 8) {
          const grad = ctx.createLinearGradient(sweepX - 32, 0, sweepX + 8, 0);
          grad.addColorStop(0, "rgba(103, 232, 249, 0)");
          grad.addColorStop(0.85, "rgba(103, 232, 249, 0.14)");
          grad.addColorStop(1, "rgba(103, 232, 249, 0.30)");
          ctx.fillStyle = grad;
          ctx.fillRect(sweepX - 32, by, 40, bh);
        }
      }

      // 5. Locked bulkhead pill
      if (!isUnlocked) {
        ctx.fillStyle = "rgba(6, 10, 18, 0.38)";
        ctx.fillRect(bx, by, bw, bh);
        const lockText = !launched
          ? this.locale === "en" ? "Drydock" : "待启航启用"
          : deck
            ? this.locale === "en" ? `Unlock ${deck.unlockCost} Dust` : `启用 · ${deck.unlockCost} 星尘`
            : "";
        if (lockText) {
          ctx.font = '600 10px "Inter", "PingFang SC", sans-serif';
          const tw = ctx.measureText(lockText).width + 16;
          ctx.fillStyle = "rgba(10, 14, 24, 0.88)";
          ctx.strokeStyle = "rgba(218, 178, 108, 0.52)";
          ctx.lineWidth = 1;
          roundedRectPath(ctx, bx + (bw - tw) * 0.5, by + bh * 0.56 - 10, tw, 20, 10);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#f3d79b";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(lockText, bx + bw * 0.5, by + bh * 0.56);
        }
      }

      // 6. Compact bay plaque (top-left) & yield pill (top-right)
      if (deck) {
        const title = `${deck.code} ${this.locale === "en" ? deck.nameEn : deck.name}`;
        const lvBadge = isUnlocked ? `Lv.${deck.level}` : "";
        ctx.font = '600 9.5px "Inter", "PingFang SC", sans-serif';
        const fullLbl = lvBadge ? `${title} ${lvBadge}` : title;
        const plaqueW = Math.min(bw - 56, ctx.measureText(fullLbl).width + 12);
        ctx.fillStyle = "rgba(8, 12, 22, 0.82)";
        ctx.strokeStyle = isSelected ? "rgba(243, 215, 155, 0.82)" : "rgba(218, 178, 108, 0.36)";
        ctx.lineWidth = 1;
        roundedRectPath(ctx, bx + 4, by + 4, plaqueW, 17, 5);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f7efe0";
        ctx.fillText(title, bx + 9, by + 12.5);
        if (lvBadge) {
          ctx.fillStyle = "#f3d79b";
          ctx.textAlign = "right";
          ctx.fillText(lvBadge, bx + 4 + plaqueW - 5, by + 12.5);
        }

        if (isUnlocked && deck.effectiveYield > 0) {
          const yText = `+${deck.effectiveYield}${this.locale === "en" ? " Dust/h" : " 尘/时"}`;
          const yw = ctx.measureText(yText).width + 10;
          ctx.fillStyle = "rgba(8, 20, 30, 0.84)";
          ctx.strokeStyle = "rgba(103, 232, 249, 0.45)";
          roundedRectPath(ctx, bx + bw - yw - 4, by + 4, yw, 17, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#7eeeff";
          ctx.textAlign = "center";
          ctx.fillText(yText, bx + bw - yw * 0.5 - 4, by + 12.5);
        }
      }

      ctx.restore();

      // 7. Crisp metallic bay selection/hover rim (zero-blur GPU-friendly double stroke)
      ctx.save();
      roundedRectPath(ctx, bx, by, bw, bh, 5);
      if (isSelected) {
        ctx.strokeStyle = "rgba(243, 215, 155, 0.26)";
        ctx.lineWidth = 6;
        ctx.stroke();
      }
      ctx.strokeStyle = isSelected
        ? "#f3d79b"
        : isHovered
          ? "rgba(103, 232, 249, 0.82)"
          : "rgba(218, 178, 108, 0.28)";
      ctx.lineWidth = isSelected ? 2 : isHovered ? 1.5 : 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawOfficer(
    ctx: CanvasRenderingContext2D,
    o: OfficerActor,
    bx: number,
    by: number,
    bw: number,
    bh: number,
  ): void {
    const cx = bx + bw * o.xRatio;
    const footY = by + bh - 5;

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(cx, footY - 1, 14, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const sheet = this.squadAnimImgs.get(o.vipId);
    let headTopY = footY - SQUAD_DRAW_H;

    if (sheet) {
      let row = 1;
      let col = 0;
      let hopY = 0;
      let flipX: 1 | -1 = o.facing;
      if (o.action === "walk") {
        row = 0;
        col = Math.floor(o.walkCycle) % 4;
        hopY = col % 2 === 1 ? -1.4 : 0;
      } else if (o.action === "coding") {
        row = 1;
        col = Math.floor(this.elapsed * 3.8 + o.seed) % 2 === 0 ? 1 : 2;
      } else if (o.action === "wave") {
        row = 1;
        col = 3;
        flipX = 1;
        hopY = -Math.abs(Math.sin(this.elapsed * 4 + o.seed)) * 2.5;
      } else {
        row = 1;
        col = 0;
      }
      const breathe = 1 + Math.sin(this.elapsed * 3.0 + o.seed) * 0.015;
      const dw = SQUAD_DRAW_W;
      const dh = SQUAD_DRAW_H * breathe;
      headTopY = footY - dh + hopY;

      ctx.save();
      ctx.translate(cx, footY + hopY);
      ctx.scale(flipX, 1);
      ctx.drawImage(
        sheet,
        col * SQUAD_CELL_W,
        row * SQUAD_CELL_H,
        SQUAD_CELL_W,
        SQUAD_CELL_H,
        -dw * 0.5,
        -dh,
        dw,
        dh,
      );
      ctx.restore();
    } else if (this.aiSquadFallback) {
      const breathe = 1 + Math.sin(this.elapsed * 3.0 + o.seed) * 0.016;
      const dw = VIP_DRAW_W;
      const dh = VIP_DRAW_H * breathe;
      headTopY = footY - dh;
      ctx.save();
      ctx.translate(cx, footY);
      ctx.scale(o.facing, 1);
      ctx.drawImage(
        this.aiSquadFallback,
        o.spriteIndex * VIP_CELL_W,
        0,
        VIP_CELL_W,
        VIP_CELL_H,
        -dw * 0.5,
        -dh,
        dw,
        dh,
      );
      ctx.restore();
    }

    // Compact officer seat badge anchored cleanly at lower-left/above head without clipping top bar
    const tag = `${o.roleLabel}·${o.vipName}`;
    ctx.save();
    ctx.font = '600 8.8px "Inter", "PingFang SC", sans-serif';
    const tw = ctx.measureText(tag).width + 12;
    const clampedCx = Math.max(bx + tw * 0.5 + 4, Math.min(bx + bw - tw * 0.5 - 4, cx));
    const ty = Math.max(by + 28, headTopY - 4);
    ctx.fillStyle = "rgba(8, 12, 22, 0.88)";
    ctx.strokeStyle = o.accentColor;
    ctx.lineWidth = 0.9;
    roundedRectPath(ctx, clampedCx - tw * 0.5, ty - 7, tw, 14, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = o.accentColor;
    ctx.beginPath();
    ctx.arc(clampedCx - tw * 0.5 + 5, ty, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f7efe0";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(tag, clampedCx - tw * 0.5 + 9, ty + 0.4);
    ctx.restore();
  }

  private drawOrbitalShuttle(ctx: CanvasRenderingContext2D, bob: number): void {
    if (!this.shuttleImg) return;
    const t = this.elapsed * 0.62;
    const sx = HULL_X + HULL_W - 115 + Math.cos(t) * 44;
    const sy = HULL_Y + HULL_H - 18 + bob + Math.sin(t * 1.35) * 14;
    const sw = 104;
    const sh = Math.round((sw * this.shuttleImg.height) / Math.max(1, this.shuttleImg.width));

    ctx.save();
    ctx.translate(sx, sy);
    // Miniature volumetric plasma tail using real 3A plume sprite
    if (this.plumeImg) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.78;
      const pw = 56;
      const ph = Math.round((pw * this.plumeImg.height) / Math.max(1, this.plumeImg.width));
      ctx.drawImage(this.plumeImg, -sw * 0.48 - pw * 0.82, -ph * 0.5 + 2, pw, ph);
      ctx.restore();
    }
    ctx.drawImage(this.shuttleImg, -sw * 0.5, -sh * 0.5, sw, sh);
    ctx.restore();
  }
}
