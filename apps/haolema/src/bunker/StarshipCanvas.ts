import { AI_SQUAD_CATALOG } from "./catalog";
import { ANIMATED_SQUAD_IDS } from "./bunkerResidents";
import type { BunkerLocale } from "./i18n";
import type { StarshipDeckId, StarshipDeckState, StarshipState } from "./types";

const WORLD_W = 1480;
const WORLD_H = 760;

// Hull & 2x3 bay cutaway geometry inside world coordinates
const HULL_X = 216;
const HULL_Y = 128;
const HULL_W = 1044;
const HULL_H = 440;

const BAY_W = 318;
const BAY_H = 186;
const BAY_GAP_X = 16;
const BAY_START_X = HULL_X + 28;
const UPPER_BAY_Y = HULL_Y + 26;
const LOWER_BAY_Y = HULL_Y + 26 + BAY_H + 16;

// 4x2 animated AI squad atlas layout (matches bunkerResidents.ts)
const SQUAD_CELL_W = 128;
const SQUAD_CELL_H = 184;
const SQUAD_DRAW_W = 86;
const SQUAD_DRAW_H = 124;

// Fallback static 8-col ai-squad-3a sheet (for kmei)
const VIP_CELL_W = 180;
const VIP_CELL_H = 200;
const VIP_DRAW_W = 104;
const VIP_DRAW_H = 116;

export interface StarshipBayRect {
  id: StarshipDeckId;
  x: number;
  y: number;
  w: number;
  h: number;
}

const BAY_LAYOUT: Record<StarshipDeckId, StarshipBayRect> = {
  warp_core: { id: "warp_core", x: BAY_START_X, y: UPPER_BAY_Y, w: BAY_W, h: BAY_H },
  observatory: { id: "observatory", x: BAY_START_X + BAY_W + BAY_GAP_X, y: UPPER_BAY_Y, w: BAY_W, h: BAY_H },
  bridge: { id: "bridge", x: BAY_START_X + (BAY_W + BAY_GAP_X) * 2, y: UPPER_BAY_Y, w: BAY_W, h: BAY_H },
  cargo_bay: { id: "cargo_bay", x: BAY_START_X, y: LOWER_BAY_Y, w: BAY_W, h: BAY_H },
  hydroponics: { id: "hydroponics", x: BAY_START_X + BAY_W + BAY_GAP_X, y: LOWER_BAY_Y, w: BAY_W, h: BAY_H },
  hangar: { id: "hangar", x: BAY_START_X + (BAY_W + BAY_GAP_X) * 2, y: LOWER_BAY_Y, w: BAY_W, h: BAY_H },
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
  depth: number; // 0.25..1.0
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
  xRatio: number; // 0.18..0.82 inside bay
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
  decksArtLoaded: number;
  nearArtLoaded: number;
  squadAnimLoaded: number;
  seatedCount: number;
  warping: boolean;
  selectedDeck: StarshipDeckId | null;
}

function resolveShipAssetUrl(rel: string, assetBase?: string): string {
  const cleanRel = rel.replace(/^\/+/, "");
  const suffix = cleanRel.includes("?") ? "" : "?v=3a2";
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
  private camX = WORLD_W * 0.5;
  private camY = WORLD_H * 0.54;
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
    const ctx = this.canvas.getContext("2d");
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
    for (let i = 0; i < 190; i += 1) {
      const depth = 0.2 + Math.random() * 0.85;
      this.stars.push({
        x: Math.random() * (WORLD_W + 400) - 200,
        y: Math.random() * (WORLD_H + 300) - 150,
        depth,
        r: 0.7 + depth * 1.45,
        hue: palette[i % palette.length],
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private loadAssets(): void {
    const base = this.cb.assetBase;
    for (const deckId of Object.keys(DECK_ART_BASE) as StarshipDeckId[]) {
      const art = DECK_ART_BASE[deckId];
      this.loadRoomKey(`${art}`, `bunker-aaa/room-${art}.webp`);
      this.loadNearKey(deckId, `bunker-aaa/props/room-${art}-near.webp`);
    }
    void loadImage("bunker-aaa/ai-squad-3a.webp", base)
      .then((img) => {
        if (!this.destroyed) this.aiSquadFallback = img;
      })
      .catch(() => undefined);
    for (const sid of ANIMATED_SQUAD_IDS) {
      void loadImage(`bunker-aaa/squad-anim/${sid}.webp`, base)
        .then((img) => {
          if (!this.destroyed) this.squadAnimImgs.set(sid, img);
        })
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
    // Lazy-load upgraded -t2 / -t3 room tiers when unlocked decks reach Lv.4 / Lv.8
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
    this.officers = nextActors;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused && !this.destroyed && !this.rafId) {
      this.lastTs = performance.now();
      this.startLoop();
    }
  }

  adjustZoom(delta: number): void {
    this.targetZoom = Math.max(0.75, Math.min(1.65, this.targetZoom + delta));
  }

  resetCamera(): void {
    this.camX = WORLD_W * 0.5;
    this.camY = this.height < 660 ? WORLD_H * 0.58 : WORLD_H * 0.54;
    this.targetZoom = 1;
  }

  celebrateDeck(deckId: StarshipDeckId, label: string, color = "#ffd866"): void {
    const bay = BAY_LAYOUT[deckId];
    if (!bay) return;
    this.floaters.push({
      x: bay.x + bay.w * 0.5,
      y: bay.y + bay.h - 24,
      vy: -18,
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
    this.width = Math.max(320, Math.round(rect.width || window.innerWidth));
    this.height = Math.max(320, Math.round(rect.height || window.innerHeight));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.clampCamera();
  }

  private getTransform(): { scale: number; ox: number; oy: number } {
    const isMobile = this.width < 760;
    const topSafe = isMobile ? 122 : 114;
    const botSafe = isMobile ? Math.min(310, Math.round(this.height * 0.37)) : Math.min(300, Math.round(this.height * 0.34));
    const availH = Math.max(220, this.height - topSafe - botSafe);
    const shipWorldH = HULL_H + 108; // dorsal fin + hull + ventral keel
    const shipWorldW = isMobile ? HULL_W + 170 : WORLD_W - 36;
    const fitW = (this.width - (isMobile ? 14 : 36)) / shipWorldW;
    const fitH = availH / shipWorldH;
    const baseScale = Math.max(0.32, Math.min(fitW, fitH));
    const scale = baseScale * this.zoom;
    const centerScreenY = topSafe + availH * 0.5;
    const shipWorldCenterY = HULL_Y + HULL_H * 0.5 - 6;
    const ox = this.width * 0.5 - this.camX * scale;
    const oy = centerScreenY - (this.camY - WORLD_H * 0.54 + shipWorldCenterY) * scale;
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
    this.camX = Math.max(WORLD_W * 0.25, Math.min(WORLD_W * 0.75, this.camX));
    this.camY = Math.max(WORLD_H * 0.3, Math.min(WORLD_H * 0.74, this.camY));
  }

  private hitTestBay(wx: number, wy: number): StarshipDeckId | null {
    const bob = Math.sin(this.elapsed * 1.15) * 4.2;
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

    const launched = Boolean(this.state?.launched);
    const warping = Boolean(launched && this.state?.activeVoyage && !this.state.activeVoyage.ready);
    const targetWarp = warping ? 1 : 0;
    this.warpBlend += (targetWarp - this.warpBlend) * Math.min(1, dt * 2.4);

    // Drift starfield leftwards (hyperspace speeds up cleanly)
    const speedBase = launched ? 26 + this.warpBlend * 390 : 8;
    for (const s of this.stars) {
      s.x -= speedBase * s.depth * dt;
      if (s.x < -220) {
        s.x = WORLD_W + 220;
        s.y = Math.random() * (WORLD_H + 260) - 130;
      }
    }

    // Plasma thruster exhaust particles
    if (launched) {
      const warpDeck = this.state?.decks.find((d) => d.id === "warp_core");
      const warpLv = warpDeck?.unlocked ? Math.max(1, warpDeck.level) : 1;
      const emitCount = warping ? 4 : 2;
      const bob = Math.sin(this.elapsed * 1.15) * 4.2;
      for (let i = 0; i < emitCount; i += 1) {
        if (this.exhaust.length > 95) break;
        const nozzleY = i % 2 === 0 ? HULL_Y + 128 + bob : HULL_Y + 312 + bob;
        this.exhaust.push({
          x: HULL_X - 58,
          y: nozzleY + (Math.random() - 0.5) * 26,
          vx: -(140 + warpLv * 14 + this.warpBlend * 220 + Math.random() * 80),
          vy: (Math.random() - 0.5) * 18,
          life: 0.45 + Math.random() * 0.35,
          maxLife: 0.8,
          r: 2.2 + Math.random() * (3.2 + this.warpBlend * 2.4),
          color: Math.random() < 0.35 ? "#ffd88a" : "#67e8f9",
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

    // Update live 4-Seat AI Squad Bridge Officers patrolling/operating inside bays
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

    // 1. Deep-space obsidian-nebula backdrop
    this.drawSpaceBackdrop(ctx);

    // Apply world camera transform
    const { scale, ox, oy } = this.getTransform();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 2. Parallax stars & warp speed lines
    this.drawStars(ctx);

    // 3. Distant ringed planet for deep-space scale
    this.drawDistantPlanet(ctx);

    const bob = Math.sin(this.elapsed * 1.15) * 4.2;
    const launched = Boolean(this.state?.launched);

    // 4. Drydock mooring gantry behind ship when pre-launch
    if (!launched) {
      this.drawDrydockGantry(ctx, bob);
    }

    // 5. Twin stern plasma thrusters & exhaust plume
    this.drawThrusters(ctx, bob, launched);

    // 6. Starship armored titanium-brass silhouette & nose cone
    this.drawShipHull(ctx, bob, launched);

    // 7. 6 independent 3A cross-section bays + seated 4 AI Bridge Officers
    this.drawDeckBays(ctx, bob, launched);

    // 8. Orbital shuttle gliding outside Hangar (when S6 unlocked)
    const hangar = this.state?.decks.find((d) => d.id === "hangar");
    if (launched && hangar?.unlocked) {
      this.drawOrbitalShuttle(ctx, bob);
    }

    // 9. Hyperspace bow-shock shimmer
    if (launched && this.warpBlend > 0.05) {
      this.drawWarpBowShock(ctx, bob);
    }

    // 10. Floating celebratory labels (dark-glass pill anchored cleanly near lower bay)
    for (const f of this.floaters) {
      const alpha = Math.min(1, f.life / 0.42);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '600 13px "Inter", "PingFang SC", sans-serif';
      const tw = ctx.measureText(f.text).width + 20;
      ctx.fillStyle = "rgba(8, 12, 22, 0.88)";
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 1.2;
      roundedRectPath(ctx, f.x - tw * 0.5, f.y - 12, tw, 24, 12);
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
    const bg = ctx.createLinearGradient(0, 0, this.width, this.height);
    bg.addColorStop(0, "#060914");
    bg.addColorStop(0.45, "#0b1224");
    bg.addColorStop(1, "#080c17");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Soft nebula clouds (warm champagne + deep cyan)
    const neb1 = ctx.createRadialGradient(
      this.width * 0.22,
      this.height * 0.28,
      20,
      this.width * 0.22,
      this.height * 0.28,
      this.width * 0.46,
    );
    neb1.addColorStop(0, "rgba(62, 168, 214, 0.14)");
    neb1.addColorStop(0.5, "rgba(44, 92, 168, 0.06)");
    neb1.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, this.width, this.height);

    const neb2 = ctx.createRadialGradient(
      this.width * 0.78,
      this.height * 0.22,
      10,
      this.width * 0.78,
      this.height * 0.22,
      this.width * 0.38,
    );
    neb2.addColorStop(0, "rgba(218, 168, 86, 0.11)");
    neb2.addColorStop(0.55, "rgba(145, 92, 46, 0.04)");
    neb2.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, this.width, this.height);
  }

  private drawStars(ctx: CanvasRenderingContext2D): void {
    const streak = this.warpBlend * 68;
    for (const s of this.stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(this.elapsed * (1.8 + s.depth * 2) + s.phase);
      ctx.save();
      ctx.globalAlpha = Math.min(1, twinkle * (0.45 + s.depth * 0.55));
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

  private drawDistantPlanet(ctx: CanvasRenderingContext2D): void {
    const px = 1320;
    const py = 104;
    const pr = 56;
    ctx.save();
    // Subtle atmosphere halo
    const halo = ctx.createRadialGradient(px, py, pr * 0.85, px, py, pr * 1.55);
    halo.addColorStop(0, "rgba(243, 215, 155, 0.16)");
    halo.addColorStop(1, "rgba(243, 215, 155, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(px, py, pr * 1.55, 0, Math.PI * 2);
    ctx.fill();

    // Planet body
    const pg = ctx.createRadialGradient(px - 22, py - 18, 6, px, py, pr);
    pg.addColorStop(0, "#d9b574");
    pg.addColorStop(0.55, "#6b5444");
    pg.addColorStop(1, "#181d30");
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();

    // Tilted ring
    ctx.translate(px, py);
    ctx.rotate(-0.28);
    ctx.strokeStyle = "rgba(243, 215, 155, 0.36)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 1.85, pr * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawDrydockGantry(ctx: CanvasRenderingContext2D, bob: number): void {
    ctx.save();
    ctx.strokeStyle = "rgba(218, 178, 108, 0.28)";
    ctx.lineWidth = 2;
    // Upper and lower scaffolding trusses
    const topY = HULL_Y - 32 + bob * 0.3;
    const botY = HULL_Y + HULL_H + 34 + bob * 0.3;
    ctx.strokeRect(HULL_X - 40, topY, HULL_W + 130, 14);
    ctx.strokeRect(HULL_X - 40, botY, HULL_W + 130, 14);
    for (let x = HULL_X - 20; x < HULL_X + HULL_W + 80; x += 72) {
      ctx.beginPath();
      ctx.moveTo(x, topY + 14);
      ctx.lineTo(x + 28, HULL_Y + bob);
      ctx.moveTo(x, botY);
      ctx.lineTo(x + 28, HULL_Y + HULL_H + bob);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawThrusters(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    const warpDeck = this.state?.decks.find((d) => d.id === "warp_core");
    const warpLv = warpDeck?.unlocked ? Math.max(1, warpDeck.level) : 1;
    const nozzles = [HULL_Y + 128 + bob, HULL_Y + 312 + bob];

    for (const ny of nozzles) {
      // Exhaust flame cone with shock-diamond plasma core when launched
      if (launched) {
        const pulse = 0.9 + 0.12 * Math.sin(this.elapsed * 18 + ny);
        const flameLen = (105 + warpLv * 12 + this.warpBlend * 120) * pulse;
        const outerGrad = ctx.createLinearGradient(HULL_X - 58, ny, HULL_X - 58 - flameLen, ny);
        outerGrad.addColorStop(0, "rgba(255, 250, 224, 0.96)");
        outerGrad.addColorStop(0.22, "rgba(103, 232, 249, 0.88)");
        outerGrad.addColorStop(0.62, "rgba(38, 128, 224, 0.36)");
        outerGrad.addColorStop(1, "rgba(38, 128, 224, 0)");

        ctx.save();
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(HULL_X - 58, ny - 34);
        ctx.quadraticCurveTo(HULL_X - 58 - flameLen * 0.44, ny - 22, HULL_X - 58 - flameLen, ny);
        ctx.quadraticCurveTo(HULL_X - 58 - flameLen * 0.44, ny + 22, HULL_X - 58, ny + 34);
        ctx.closePath();
        ctx.fill();

        // Inner white-gold core + mach shock diamonds
        const coreLen = flameLen * 0.56;
        const coreGrad = ctx.createLinearGradient(HULL_X - 58, ny, HULL_X - 58 - coreLen, ny);
        coreGrad.addColorStop(0, "rgba(255, 253, 240, 0.98)");
        coreGrad.addColorStop(0.55, "rgba(243, 215, 155, 0.65)");
        coreGrad.addColorStop(1, "rgba(103, 232, 249, 0)");
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.moveTo(HULL_X - 58, ny - 16);
        ctx.lineTo(HULL_X - 58 - coreLen, ny);
        ctx.lineTo(HULL_X - 58, ny + 16);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Multi-layered armored thruster cowling & turbine cooling ribs
      ctx.save();
      const bell = ctx.createLinearGradient(HULL_X - 66, ny - 50, HULL_X - 66, ny + 50);
      bell.addColorStop(0, "#475569");
      bell.addColorStop(0.22, "#1f293d");
      bell.addColorStop(0.5, "#334155");
      bell.addColorStop(0.78, "#151c2c");
      bell.addColorStop(1, "#0d121d");
      ctx.fillStyle = bell;
      ctx.strokeStyle = "#c89441";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(HULL_X + 8, ny - 50);
      ctx.lineTo(HULL_X - 24, ny - 46);
      ctx.lineTo(HULL_X - 56, ny - 39);
      ctx.lineTo(HULL_X - 66, ny - 28);
      ctx.lineTo(HULL_X - 66, ny + 28);
      ctx.lineTo(HULL_X - 56, ny + 39);
      ctx.lineTo(HULL_X - 24, ny + 46);
      ctx.lineTo(HULL_X + 8, ny + 50);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Recessed brass cooling collar bands
      ctx.strokeStyle = "rgba(243, 215, 155, 0.45)";
      ctx.lineWidth = 1.4;
      for (const rx of [HULL_X - 18, HULL_X - 36, HULL_X - 52]) {
        ctx.beginPath();
        ctx.moveTo(rx, ny - 37);
        ctx.lineTo(rx, ny + 37);
        ctx.stroke();
      }

      // Glowing radiator louver vents on nacelle side
      ctx.fillStyle = launched ? "rgba(103, 232, 249, 0.65)" : "rgba(103, 232, 249, 0.16)";
      for (let ly = ny - 16; ly <= ny + 16; ly += 8) {
        ctx.fillRect(HULL_X - 46, ly - 1.5, 22, 3);
      }

      // Inner glowing nozzle rim
      ctx.fillStyle = launched ? "#7eeeff" : "rgba(103, 232, 249, 0.22)";
      ctx.fillRect(HULL_X - 66, ny - 24, 6, 48);
      ctx.restore();
    }

    // Exhaust particles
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

  private drawShipHull(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    const y0 = HULL_Y + bob;
    ctx.save();

    // Soft ambient hull drop glow against space
    ctx.shadowColor = launched ? "rgba(62, 168, 214, 0.22)" : "rgba(218, 178, 108, 0.14)";
    ctx.shadowBlur = 28;

    // 1. Armored dorsal superstructure & swept sensor bridge mast
    const dorsalGrad = ctx.createLinearGradient(HULL_X + 160, y0 - 44, HULL_X + 160, y0);
    dorsalGrad.addColorStop(0, "#334155");
    dorsalGrad.addColorStop(0.45, "#1b2436");
    dorsalGrad.addColorStop(1, "#111724");
    ctx.fillStyle = dorsalGrad;
    ctx.strokeStyle = "#c89441";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(HULL_X + 130, y0 + 2);
    ctx.lineTo(HULL_X + 188, y0 - 38);
    ctx.lineTo(HULL_X + 540, y0 - 38);
    ctx.lineTo(HULL_X + 610, y0 - 16);
    ctx.lineTo(HULL_X + 760, y0 - 16);
    ctx.lineTo(HULL_X + 812, y0 + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dorsal comms mast & sensor dish
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(243, 215, 155, 0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(HULL_X + 650, y0 - 16);
    ctx.lineTo(HULL_X + 662, y0 - 42);
    ctx.lineTo(HULL_X + 710, y0 - 42);
    ctx.stroke();
    ctx.fillStyle = launched ? "#67e8f9" : "rgba(103, 232, 249, 0.35)";
    ctx.fillRect(HULL_X + 616, y0 - 10, 128, 3);

    // 2. Ventral armored keel & docking bay pod
    const keelGrad = ctx.createLinearGradient(HULL_X + 180, y0 + HULL_H, HULL_X + 180, y0 + HULL_H + 34);
    keelGrad.addColorStop(0, "#1d2638");
    keelGrad.addColorStop(1, "#0d121d");
    ctx.fillStyle = keelGrad;
    ctx.strokeStyle = "rgba(200, 148, 65, 0.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(HULL_X + 145, y0 + HULL_H - 2);
    ctx.lineTo(HULL_X + 210, y0 + HULL_H + 30);
    ctx.lineTo(HULL_X + 690, y0 + HULL_H + 30);
    ctx.lineTo(HULL_X + 770, y0 + HULL_H - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Keel radiator grille strips
    ctx.fillStyle = launched ? "rgba(243, 215, 155, 0.42)" : "rgba(148, 163, 184, 0.2)";
    for (let kx = HULL_X + 240; kx <= HULL_X + 640; kx += 48) {
      ctx.fillRect(kx, y0 + HULL_H + 10, 26, 4);
    }

    // 3. Sculpted multi-plate armored prow (right nose cone)
    const prowGrad = ctx.createLinearGradient(HULL_X + HULL_W - 10, y0, HULL_X + HULL_W + 178, y0 + HULL_H);
    prowGrad.addColorStop(0, "#334155");
    prowGrad.addColorStop(0.28, "#1b2436");
    prowGrad.addColorStop(0.7, "#111827");
    prowGrad.addColorStop(1, "#0a0f1a");
    ctx.fillStyle = prowGrad;
    ctx.strokeStyle = "#c89441";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(HULL_X + HULL_W - 8, y0 + 6);
    ctx.lineTo(HULL_X + HULL_W + 70, y0 + 26);
    ctx.quadraticCurveTo(HULL_X + HULL_W + 148, y0 + 78, HULL_X + HULL_W + 174, y0 + HULL_H * 0.47);
    ctx.quadraticCurveTo(HULL_X + HULL_W + 182, y0 + HULL_H * 0.51, HULL_X + HULL_W + 170, y0 + HULL_H * 0.56);
    ctx.quadraticCurveTo(HULL_X + HULL_W + 142, y0 + HULL_H - 68, HULL_X + HULL_W + 64, y0 + HULL_H - 22);
    ctx.lineTo(HULL_X + HULL_W - 8, y0 + HULL_H - 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Prow armor seam lines & brass trim chevrons
    ctx.strokeStyle = "rgba(243, 215, 155, 0.32)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(HULL_X + HULL_W + 2, y0 + 92);
    ctx.lineTo(HULL_X + HULL_W + 126, y0 + 132);
    ctx.moveTo(HULL_X + HULL_W + 2, y0 + HULL_H - 92);
    ctx.lineTo(HULL_X + HULL_W + 126, y0 + HULL_H - 132);
    ctx.moveTo(HULL_X + HULL_W + 2, y0 + HULL_H * 0.5);
    ctx.lineTo(HULL_X + HULL_W + 168, y0 + HULL_H * 0.5);
    ctx.stroke();

    // Glowing recessed cockpit bridge visor + quantum deflector emitter on prow
    const visorGrad = ctx.createLinearGradient(HULL_X + HULL_W + 22, y0 + 116, HULL_X + HULL_W + 122, y0 + 166);
    visorGrad.addColorStop(0, launched ? "rgba(103, 232, 249, 0.92)" : "rgba(103, 232, 249, 0.24)");
    visorGrad.addColorStop(1, launched ? "rgba(243, 215, 155, 0.72)" : "rgba(243, 215, 155, 0.14)");
    ctx.fillStyle = visorGrad;
    ctx.beginPath();
    ctx.moveTo(HULL_X + HULL_W + 22, y0 + 122);
    ctx.lineTo(HULL_X + HULL_W + 118, y0 + 162);
    ctx.lineTo(HULL_X + HULL_W + 108, y0 + 184);
    ctx.lineTo(HULL_X + HULL_W + 22, y0 + 150);
    ctx.closePath();
    ctx.fill();

    // Lower deflector dish aperture
    ctx.fillStyle = launched ? "rgba(243, 215, 155, 0.78)" : "rgba(243, 215, 155, 0.22)";
    ctx.beginPath();
    ctx.moveTo(HULL_X + HULL_W + 26, y0 + HULL_H - 134);
    ctx.lineTo(HULL_X + HULL_W + 96, y0 + HULL_H - 156);
    ctx.lineTo(HULL_X + HULL_W + 88, y0 + HULL_H - 140);
    ctx.lineTo(HULL_X + HULL_W + 26, y0 + HULL_H - 118);
    ctx.closePath();
    ctx.fill();

    // 4. Main beveled cutaway hull chassis (chamfered aerospace corners instead of plain box)
    const hullGrad = ctx.createLinearGradient(HULL_X, y0, HULL_X, y0 + HULL_H);
    hullGrad.addColorStop(0, "#313e54");
    hullGrad.addColorStop(0.08, "#182032");
    hullGrad.addColorStop(0.5, "#111725");
    hullGrad.addColorStop(0.92, "#141b2b");
    hullGrad.addColorStop(1, "#2a3548");
    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = "#c89441";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(HULL_X + 26, y0);
    ctx.lineTo(HULL_X + HULL_W - 22, y0);
    ctx.lineTo(HULL_X + HULL_W, y0 + 22);
    ctx.lineTo(HULL_X + HULL_W, y0 + HULL_H - 22);
    ctx.lineTo(HULL_X + HULL_W - 22, y0 + HULL_H);
    ctx.lineTo(HULL_X + 26, y0 + HULL_H);
    ctx.lineTo(HULL_X, y0 + HULL_H - 26);
    ctx.lineTo(HULL_X, y0 + 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner champagne metallic bezel + vertical armored bulkhead columns between bays
    ctx.strokeStyle = "rgba(243, 215, 155, 0.36)";
    ctx.lineWidth = 1.2;
    roundedRectPath(ctx, HULL_X + 6, y0 + 6, HULL_W - 12, HULL_H - 12, 16);
    ctx.stroke();

    for (const colIdx of [1, 2]) {
      const gx = BAY_START_X + colIdx * BAY_W + (colIdx - 1) * BAY_GAP_X + 4;
      const colGrad = ctx.createLinearGradient(gx, y0, gx + 8, y0);
      colGrad.addColorStop(0, "#1c2434");
      colGrad.addColorStop(0.5, "#8a6830");
      colGrad.addColorStop(1, "#1c2434");
      ctx.fillStyle = colGrad;
      ctx.fillRect(gx, y0 + 20, 8, HULL_H - 40);
    }

    // 5. Horizontal mid-deck armored brass girder + live glowing quantum power conduit
    const girderY = y0 + 26 + BAY_H + 3;
    const girderGrad = ctx.createLinearGradient(HULL_X, girderY, HULL_X, girderY + 11);
    girderGrad.addColorStop(0, "#deb062");
    girderGrad.addColorStop(0.5, "#6b4f24");
    girderGrad.addColorStop(1, "#241b0f");
    ctx.fillStyle = girderGrad;
    ctx.fillRect(HULL_X + 14, girderY, HULL_W - 28, 11);

    // Animated cyan energy pulse flowing along mid-deck conduit
    if (launched) {
      ctx.fillStyle = "rgba(103, 232, 249, 0.55)";
      ctx.fillRect(HULL_X + 26, girderY + 4.5, HULL_W - 52, 2);
      const pulseX = HULL_X + 28 + ((this.elapsed * 220) % (HULL_W - 96));
      const pg = ctx.createLinearGradient(pulseX, 0, pulseX + 64, 0);
      pg.addColorStop(0, "rgba(103, 232, 249, 0)");
      pg.addColorStop(0.5, "rgba(220, 252, 255, 0.95)");
      pg.addColorStop(1, "rgba(103, 232, 249, 0)");
      ctx.fillStyle = pg;
      ctx.fillRect(pulseX, girderY + 3.5, 64, 4);
    }

    // Brass hull rivets along top & bottom armor rails
    ctx.fillStyle = "rgba(243, 215, 155, 0.58)";
    for (let rx = HULL_X + 44; rx < HULL_X + HULL_W - 36; rx += 54) {
      ctx.beginPath();
      ctx.arc(rx, y0 + 13, 2.1, 0, Math.PI * 2);
      ctx.arc(rx, y0 + HULL_H - 13, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ship hull stencil nameplate on dorsal shoulder (left-aligned well clear of top center switcher)
    ctx.font = '700 12.5px "JetBrains Mono", "Inter", monospace';
    ctx.fillStyle = "#f3d79b";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const statusTag = !launched
      ? this.locale === "en" ? "DRYDOCK" : "船坞建造中"
      : this.warpBlend > 0.3
        ? this.locale === "en" ? "WARP CRUISE" : "曲率巡航中"
        : this.locale === "en" ? "ORBITAL ONLINE" : "轨道运行中";
    ctx.fillText(`OH-STARSHIP // 01  ·  ${statusTag}`, HULL_X + 206, y0 - 18);

    // Blinking aviation strobe beacons on dorsal mast, stern fin & prow tip
    const strobe = Math.sin(this.elapsed * 4.5) > 0.3;
    const beaconPts: Array<[number, number, string]> = [
      [HULL_X + HULL_W + 172, y0 + HULL_H * 0.5, "#67e8f9"],
      [HULL_X + 190, y0 - 38, "#f59e0b"],
      [HULL_X + 710, y0 - 42, "#67e8f9"],
    ];
    for (const [bx, by, col] of beaconPts) {
      ctx.fillStyle = strobe ? col : "rgba(103, 232, 249, 0.25)";
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
      if (strobe) {
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(bx, by, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    ctx.restore();
  }

  private drawDeckBays(ctx: CanvasRenderingContext2D, bob: number, launched: boolean): void {
    const deckMap = new Map<StarshipDeckId, StarshipDeckState>(
      (this.state?.decks ?? []).map((d) => [d.id, d]),
    );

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
      roundedRectPath(ctx, bx, by, bw, bh, 12);
      ctx.clip();

      // 1. Background 3A room illustration (with -t2/-t3 tier evolution!)
      const artBase = deck?.artBase ?? DECK_ART_BASE[bay.id];
      const suf = isUnlocked && deck ? deckTierSuffix(deck.level) : "";
      const img = this.roomImgs.get(`${artBase}${suf}`) ?? this.roomImgs.get(artBase);
      if (img) {
        ctx.save();
        if (!isUnlocked) {
          ctx.filter = "grayscale(0.75) brightness(0.36) contrast(1.08)";
        }
        // Cover-fit preserving aspect ratio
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
        ctx.restore();
      } else {
        ctx.fillStyle = "#0e1523";
        ctx.fillRect(bx, by, bw, bh);
      }

      // Subtle warm-tech vignette & floor grounding shadow
      const vig = ctx.createLinearGradient(bx, by, bx, by + bh);
      vig.addColorStop(0, "rgba(7, 11, 20, 0.56)");
      vig.addColorStop(0.28, "rgba(7, 11, 20, 0.08)");
      vig.addColorStop(0.8, "rgba(7, 11, 20, 0.14)");
      vig.addColorStop(1, "rgba(7, 11, 20, 0.62)");
      ctx.fillStyle = vig;
      ctx.fillRect(bx, by, bw, bh);

      // 2. Live animated AI Squad Bridge Officers assigned to this bay
      if (isUnlocked) {
        const bayOfficers = this.officers.filter((o) => o.deckId === bay.id);
        for (const officer of bayOfficers) {
          this.drawOfficer(ctx, officer, bx, by, bw, bh);
        }
      }

      // 3. 2.5D Foreground Depth Overlay (props/room-*-near.webp) in front of walking officers
      const near = this.nearImgs.get(bay.id);
      if (near && isUnlocked) {
        ctx.save();
        ctx.globalAlpha = 0.82;
        ctx.drawImage(near, bx, by, bw, bh);
        ctx.restore();
      }

      // 4. Subtle drydock scanline sweep behind locked badges (never washes out text)
      if (!launched) {
        const sweepX = HULL_X + ((this.elapsed * 0.24) % 1) * HULL_W;
        if (sweepX >= bx - 44 && sweepX <= bx + bw + 12) {
          const grad = ctx.createLinearGradient(sweepX - 44, 0, sweepX + 10, 0);
          grad.addColorStop(0, "rgba(103, 232, 249, 0)");
          grad.addColorStop(0.85, "rgba(103, 232, 249, 0.14)");
          grad.addColorStop(1, "rgba(103, 232, 249, 0.32)");
          ctx.fillStyle = grad;
          ctx.fillRect(sweepX - 44, by, 54, bh);
        }
      }

      // 5. Locked Cryo-Bulkhead overlay if not yet enabled
      if (!isUnlocked) {
        ctx.fillStyle = "rgba(8, 12, 22, 0.45)";
        ctx.fillRect(bx, by, bw, bh);
        // Subtle hazard diagonal bars at bottom
        ctx.strokeStyle = "rgba(218, 178, 108, 0.22)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx + 18, by + bh * 0.5);
        ctx.lineTo(bx + bw - 18, by + bh * 0.5);
        ctx.stroke();

        const lockText = !launched
          ? this.locale === "en"
            ? "Awaiting Launch"
            : "待星舰启航启用"
          : deck
            ? this.locale === "en"
              ? `Unlock · ${deck.unlockCost} pts`
              : `点击启用 · ${deck.unlockCost} 积分`
            : "";
        if (lockText) {
          ctx.font = '600 12px "Inter", "PingFang SC", sans-serif';
          const tw = ctx.measureText(lockText).width + 24;
          ctx.fillStyle = "rgba(12, 16, 26, 0.88)";
          ctx.strokeStyle = "rgba(218, 178, 108, 0.5)";
          ctx.lineWidth = 1;
          roundedRectPath(ctx, bx + (bw - tw) * 0.5, by + bh * 0.5 - 14, tw, 28, 14);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#f3d79b";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(lockText, bx + bw * 0.5, by + bh * 0.5);
        }
      }

      // 5. Crisp bay plaque (top-left) & hourly yield pill (top-right)
      if (deck) {
        const title = `${deck.code} ${this.locale === "en" ? deck.nameEn : deck.name}`;
        const lvBadge = isUnlocked ? `Lv.${deck.level}` : this.locale === "en" ? "LOCKED" : "待启";
        ctx.font = '600 11.5px "Inter", "PingFang SC", sans-serif';
        const plaqueW = Math.min(bw - 86, ctx.measureText(`${title}  ${lvBadge}`).width + 18);
        ctx.fillStyle = "rgba(10, 14, 24, 0.82)";
        ctx.strokeStyle = isSelected ? "rgba(243, 215, 155, 0.8)" : "rgba(218, 178, 108, 0.34)";
        ctx.lineWidth = 1;
        roundedRectPath(ctx, bx + 8, by + 8, plaqueW, 22, 7);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#f7efe0";
        ctx.fillText(title, bx + 15, by + 19);
        ctx.fillStyle = isUnlocked ? "#f3d79b" : "#9aa6be";
        ctx.textAlign = "right";
        ctx.fillText(lvBadge, bx + 8 + plaqueW - 7, by + 19);

        if (isUnlocked && deck.effectiveYield > 0) {
          const yText = `+${deck.effectiveYield}/${this.locale === "en" ? "h" : "时"}`;
          const yw = ctx.measureText(yText).width + 14;
          ctx.fillStyle = "rgba(10, 22, 32, 0.84)";
          ctx.strokeStyle = "rgba(103, 232, 249, 0.45)";
          roundedRectPath(ctx, bx + bw - yw - 8, by + 8, yw, 22, 7);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#67e8f9";
          ctx.textAlign = "center";
          ctx.fillText(yText, bx + bw - yw * 0.5 - 8, by + 19);
        }
      }

      ctx.restore();

      // 6. Bay frame border & selection / hover specular highlight
      ctx.save();
      roundedRectPath(ctx, bx, by, bw, bh, 12);
      ctx.strokeStyle = isSelected
        ? "#f3d79b"
        : isHovered
          ? "rgba(103, 232, 249, 0.78)"
          : isUnlocked
            ? "rgba(218, 178, 108, 0.42)"
            : "rgba(148, 163, 184, 0.24)";
      ctx.lineWidth = isSelected ? 2.4 : isHovered ? 1.8 : 1.2;
      if (isSelected) {
        ctx.shadowColor = "rgba(243, 215, 155, 0.55)";
        ctx.shadowBlur = 12;
      }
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
    const footY = by + bh - 12;

    // Grounded ambient shadow
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    ctx.beginPath();
    ctx.ellipse(cx, footY - 1, 24, 6.5, 0, 0, Math.PI * 2);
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
        hopY = col % 2 === 1 ? -2 : 0;
      } else if (o.action === "coding") {
        row = 1;
        col = Math.floor(this.elapsed * 3.8 + o.seed) % 2 === 0 ? 1 : 2;
      } else if (o.action === "wave") {
        row = 1;
        col = 3;
        flipX = 1;
        hopY = -Math.abs(Math.sin(this.elapsed * 4 + o.seed)) * 4;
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

    // Crisp officer seat nameplate right above head
    const tag = `${o.roleLabel} · ${o.vipName}`;
    ctx.save();
    ctx.font = '600 10.5px "Inter", "PingFang SC", sans-serif';
    const tw = ctx.measureText(tag).width + 18;
    const ty = Math.max(by + 34, headTopY - 8);
    ctx.fillStyle = "rgba(10, 14, 24, 0.86)";
    ctx.strokeStyle = o.accentColor;
    ctx.lineWidth = 1;
    roundedRectPath(ctx, cx - tw * 0.5, ty - 9, tw, 18, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = o.accentColor;
    ctx.beginPath();
    ctx.arc(cx - tw * 0.5 + 7, ty, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f7efe0";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(tag, cx - tw * 0.5 + 13, ty + 0.5);
    ctx.restore();
  }

  private drawOrbitalShuttle(ctx: CanvasRenderingContext2D, bob: number): void {
    const t = this.elapsed * 0.65;
    const sx = HULL_X + HULL_W + 76 + Math.cos(t) * 38;
    const sy = HULL_Y + HULL_H + 14 + bob + Math.sin(t * 1.4) * 14;
    ctx.save();
    ctx.translate(sx, sy);

    // Thruster tail glow
    const tg = ctx.createLinearGradient(-16, 0, -44, 0);
    tg.addColorStop(0, "rgba(103, 232, 249, 0.85)");
    tg.addColorStop(1, "rgba(103, 232, 249, 0)");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(-14, -4);
    ctx.lineTo(-42, 0);
    ctx.lineTo(-14, 4);
    ctx.closePath();
    ctx.fill();

    // Miniature shuttle fuselage
    ctx.fillStyle = "#222e44";
    ctx.strokeStyle = "#f3d79b";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(4, -8);
    ctx.lineTo(-15, -7);
    ctx.lineTo(-15, 7);
    ctx.lineTo(4, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#67e8f9";
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(4, -3.5);
    ctx.lineTo(4, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawWarpBowShock(ctx: CanvasRenderingContext2D, bob: number): void {
    const cx = HULL_X + HULL_W + 178;
    const cy = HULL_Y + HULL_H * 0.5 + bob;
    ctx.save();
    ctx.globalAlpha = this.warpBlend * 0.6;
    ctx.strokeStyle = "#67e8f9";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#67e8f9";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(cx - 190, cy, 235, -0.58, 0.58);
    ctx.stroke();
    ctx.restore();
  }
}
