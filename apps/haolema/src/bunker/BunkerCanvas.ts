import { createBunkerI18n, localizeVisualTierText, type BunkerLocale } from "./i18n";
import {
  ANIMATED_SQUAD_IDS,
  BunkerResidentManager,
  CREW_VARIANT_IDS,
  deduplicateActiveModelsByVip,
} from "./bunkerResidents";
import { BOSS_POKE_HITS_THRESHOLD, getCivilizationStage } from "./catalog";
import type {
  ActiveModelCoder,
  AiVipState,
  BunkerEventKind,
  BunkerFloorState,
  CrewMemberState,
  CrewSynergyState,
  FloorId,
  RoomThemeKey,
  UndergroundFloorId,
} from "./types";

/** Unified UE5 Modular Bunker Architectural Spec (Zero-Stretch 2.45:1 Native Aspect) */
export const WORLD_W = 1440;
export const SURFACE_H = 186;
export const SHAFT_X = 88;
export const SHAFT_W = 152;
export const ROOM_X = 252;
export const ROOM_W = 1096;
export const ROOM_H = 446; // 1096 / 446 = 2.457:1 matching 1440x592 (2.432:1) — ZERO distortion!
export const GIRDER_H = 18;
export const FLOOR_STRIDE = ROOM_H + GIRDER_H; // 464px per floor

export const UNDERGROUND_FLOORS: UndergroundFloorId[] = [
  "m1",
  "b1",
  "b2",
  "b3",
  "b4",
  "b5",
  "b6",
  "b7",
  "b8",
  "b9",
  "b10",
  "b11",
  "b12",
  "b13",
  "b14",
  "b15",
];
export const ALL_FLOORS: FloorId[] = ["surface", ...UNDERGROUND_FLOORS];
export const WORLD_H = SURFACE_H + UNDERGROUND_FLOORS.length * FLOOR_STRIDE + 80;

export interface FloorRect {
  id: FloorId;
  x: number;
  y: number;
  w: number;
  h: number;
  baselineY: number;
  elevatorY: number;
}

export const FLOOR_RECTS: Record<FloorId, FloorRect> = (() => {
  const map = {} as Record<FloorId, FloorRect>;
  map.surface = {
    id: "surface",
    x: ROOM_X,
    y: 8,
    w: ROOM_W,
    h: SURFACE_H - 14,
    baselineY: SURFACE_H - 20,
    elevatorY: 150,
  };
  UNDERGROUND_FLOORS.forEach((id, i) => {
    const top = SURFACE_H + i * FLOOR_STRIDE;
    map[id] = {
      id,
      x: ROOM_X,
      y: top,
      w: ROOM_W,
      h: ROOM_H,
      baselineY: top + ROOM_H - 22,
      elevatorY: top + ROOM_H * 0.56,
    };
  });
  return map;
})();

const FLOOR_BASELINES = UNDERGROUND_FLOORS.reduce(
  (acc, id) => {
    acc[id] = FLOOR_RECTS[id].baselineY;
    return acc;
  },
  {} as Record<UndergroundFloorId, number>,
);

const FLOOR_ELEVATOR_YS = UNDERGROUND_FLOORS.reduce(
  (acc, id) => {
    acc[id] = FLOOR_RECTS[id].elevatorY;
    return acc;
  },
  {} as Record<UndergroundFloorId, number>,
);

interface ActiveEventBubble {
  id: number;
  floorId: UndergroundFloorId;
  kind: BunkerEventKind;
  x: number;
  y: number;
  label: string;
  rewardText: string;
  spawnedAt: number;
  expiresAt: number;
}

type DrillTargetKind = "overload_429" | "steam_vent" | "crawler_mole" | "golden_surge";
type SmashableSpriteKind = DrillTargetKind;

const SMASHABLE_SPRITE_KINDS: readonly SmashableSpriteKind[] = [
  "overload_429",
  "steam_vent",
  "crawler_mole",
  "golden_surge",
];
const FLOOR_NEAR_IDS: readonly UndergroundFloorId[] = ["m1", "b1", "b2", "b3", "b4", "b6", "b10"];
const HIGH_ERA_NEAR_IDS: readonly UndergroundFloorId[] = ["b11", "b12", "b13", "b14", "b15"];
const ALL_NEAR_IDS: readonly UndergroundFloorId[] = [...FLOOR_NEAR_IDS, ...HIGH_ERA_NEAR_IDS];
const DRILL_SPRITE_CELL = 144;

interface DrillShatterFx {
  kind: SmashableSpriteKind;
  x: number;
  y: number;
  age: number;
  hitStopDur: number;
  shatterDur: number;
  color: string;
  size: number;
}

interface DrillTarget {
  id: number;
  floorId: UndergroundFloorId;
  kind: DrillTargetKind;
  x: number;
  y: number;
  label: string;
  baseScore: number;
  color: string;
  spawnedAt: number;
  duration: number;
}

export interface StressDrillSnapshot {
  active: boolean;
  remainingSec: number;
  score: number;
  combo: number;
  maxCombo: number;
  hits: number;
  misses: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: "spark" | "diamond" | "steam" | "dust" | "bubble" | "sleep";
}

interface FloorMorphWave {
  floorId: UndergroundFloorId;
  progress: number;
  color: string;
}

interface ShockRing {
  x: number;
  y: number;
  maxR: number;
  progress: number;
  color: string;
  lineWidth: number;
}

interface LightBeam {
  floorId: FloorId;
  x: number;
  w: number;
  progress: number;
  color: string;
}

export type CelebrateIntensity = "normal" | "dig" | "milestone" | "evolution";

interface Floater {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  subtle?: boolean;
}

export interface BunkerCanvasCallbacks {
  onSelectFloor: (floorId: FloorId) => void;
  onTriggerEvent: (kind: BunkerEventKind, x: number, y: number) => void;
  onClickBoss: (hits: number) => void;
  onClickGacha: () => void;
  onClickWonder?: () => void;
  onGreetVip: (vipId: string, fromInvite: boolean, x: number, y: number) => void;
  onPokeAdvisor?: (vipId: string) => void;
  onElevatorArrive?: () => void;
  onDrillTick?: (snap: StressDrillSnapshot) => void;
  onDrillHit?: (snap: StressDrillSnapshot) => void;
  onDrillComplete?: (snap: StressDrillSnapshot) => void;
  assetBase?: string;
}

export type VisualTier = 1 | 2 | 3;

export function getFloorVisualTier(_floorId: FloorId, level: number): VisualTier {
  // 全层统一等级档：Lv.5 进 T2、Lv.10 进 T3，每层都有专属档图（room-<id>-t2/t3）
  return level >= 10 ? 3 : level >= 5 ? 2 : 1;
}

export function getNextVisualTierInfo(
  floorId: FloorId,
  level: number,
): { nextTier: 2 | 3; targetLevel: number; label: string } | null {
  const cur = getFloorVisualTier(floorId, level);
  if (cur === 3) return null;
  if (cur === 1) return { nextTier: 2, targetLevel: 5, label: "T2 进阶外观" };
  return { nextTier: 3, targetLevel: 10, label: "T3 殿堂外观" };
}

export function getVisualTierLabel(tier: VisualTier): string {
  return tier === 3 ? "T3 殿堂" : tier === 2 ? "T2 进阶" : "T1 初创";
}

type RoomKey =
  | "surface"
  | "surface_e2"
  | "surface_e3"
  | "surface_e4"
  | "surface_e5"
  | "surface_e6"
  | "shaft"
  | "m1"
  | "b1"
  | "b1_t2"
  | "b1_t3"
  | "b2"
  | "b2_t2"
  | "b2_t3"
  | "b3"
  | "b3_t2"
  | "b3_t3"
  | "deep"
  | "deep_t2"
  | "deep_t3"
  | "b4"
  | "b5"
  | "b6"
  | "b7"
  | "b8"
  | "b9"
  | "b10"
  | "b11"
  | "b12"
  | "b13"
  | "b14"
  | "b15"
  | "m1_t2" | "m1_t3"
  | "b4_t2" | "b4_t3" | "b5_t2" | "b5_t3" | "b6_t2" | "b6_t3"
  | "b7_t2" | "b7_t3" | "b8_t2" | "b8_t3" | "b9_t2" | "b9_t3"
  | "b10_t2" | "b10_t3" | "b11_t2" | "b11_t3" | "b12_t2" | "b12_t3"
  | "b13_t2" | "b13_t3" | "b14_t2" | "b14_t3" | "b15_t2" | "b15_t3";

const MAX_CANVAS_DPR = 1.5;

function assetUrl(rel: string, assetBaseOverride?: string): string {
  const cleanRel = rel.replace(/^\/+/, "");
  const suffix = cleanRel.includes("?") ? "" : "?v=3a2";
  if (assetBaseOverride) {
    const cleanBase = assetBaseOverride.replace(/\/?$/, "/");
    return `${cleanBase}${cleanRel}${suffix}`;
  }
  const base = (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");
  return `${base}assets/${cleanRel}${suffix}`;
}

function loadImg(rel: string, assetBaseOverride?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load ${rel}`));
    img.src = assetUrl(rel, assetBaseOverride);
  });
}

function bakeWarmElevatorCage(img: HTMLImageElement): HTMLCanvasElement {
  const off = document.createElement("canvas");
  off.width = img.width;
  off.height = img.height;
  const octx = off.getContext("2d");
  if (!octx) return off;
  octx.drawImage(img, 0, 0);
  octx.globalCompositeOperation = "multiply";
  octx.fillStyle = "#d8b890";
  octx.fillRect(0, 0, off.width, off.height);
  octx.globalCompositeOperation = "destination-in";
  octx.drawImage(img, 0, 0);
  octx.globalCompositeOperation = "source-over";
  return off;
}

export class BunkerCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly residents = new BunkerResidentManager();

  private rooms: Partial<Record<RoomKey, HTMLImageElement>> = {};
  private requestedRooms = new Set<RoomKey>();
  private coreAssetsDone = false;
  private elevatorCageImg: HTMLCanvasElement | HTMLImageElement | null = null;
  private wonderSprites: Partial<Record<1 | 2 | 3 | 4, HTMLImageElement>> = {};
  private drillSprites: Partial<Record<SmashableSpriteKind, HTMLImageElement>> = {};
  private drillShatters: DrillShatterFx[] = [];
  private roomNearImgs: Partial<Record<UndergroundFloorId, HTMLImageElement>> = {};
  private requestedNearIds = new Set<UndergroundFloorId>();
  private locale: BunkerLocale = "zh-CN";
  private ready = false;
  private destroyed = false;
  private paused = false;
  private isVisible = true;
  private raf = 0;
  private lastNow = 0;
  private lastRenderNow = 0;
  private tick = 0;
  private lastVisibleFloorsDrawn = 0;

  private floors: BunkerFloorState[] = [];
  private vipsCatalog: AiVipState[] = [];
  private selectedFloor: FloorId | null = null;
  private hoveredFloor: FloorId | null = null;
  private totalTokens = 1_000_000;
  private overclockMult = 1.0;
  private advisorVipId = "";
  private favoriteVipId = "";
  private wonderProgress = 0;
  private era = 1;
  private coreOverdriveRank = 0;
  private feverActive = false;
  private isVisiting = false;
  private nightOwlActive = false;
  private activeModels: ActiveModelCoder[] = [];
  private synergies: CrewSynergyState[] = [];
  private supplyPulses: Array<{ floorId: UndergroundFloorId; x: number; life: number }> = [];

  // Smooth vertical Fallout Shelter camera (edge-to-edge active bunker framing: SHAFT_X..ROOM_X+ROOM_W)
  private zoom = 1.0;
  private targetZoom = 1.0;
  private camX = 718;
  private camY = 435;
  private targetCamX = 718;
  private targetCamY = 435;

  private activePointers = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartZoom = 1.0;
  private dragging = false;
  private dragMoved = false;
  private dragPointerType = "mouse";
  private dragStartX = 0;
  private dragStartY = 0;
  private dragCamStartX = 0;
  private dragCamStartY = 0;

  private elevatorY = FLOOR_RECTS.b1.elevatorY;
  private elevatorTargetY = FLOOR_RECTS.b1.elevatorY;
  private elevatorVel = 0;
  private elevatorBounce = 0;
  private elevatorBounceVel = 0;
  private elevatorWasMoving = false;
  private elevatorWait = 1.6;

  private shakeMag = 0;
  private zoomPunch = 0;
  private zoomPunchVel = 0;
  private morphWaves: FloorMorphWave[] = [];
  private shockRings: ShockRing[] = [];
  private lightBeams: LightBeam[] = [];
  private seenVisualTiers = new Map<FloorId, VisualTier>();
  private passiveTickAt = 3.2;

  private bossHits = 0;
  private bossFlashUntil = 0;
  private events: ActiveEventBubble[] = [];
  private nextEventId = 1;
  private nextEventAt = 2.4;
  private nextVipAt = 22.0;

  // 30-second interactive Stress Test Drill mini-game state
  private drillActive = false;
  private drillRemaining = 0;
  private drillScore = 0;
  private drillCombo = 0;
  private drillMaxCombo = 0;
  private drillHits = 0;
  private drillMisses = 0;
  private drillSpawnCooldown = 0;
  private drillTickEmitAccum = 0;
  private drillTargets: DrillTarget[] = [];
  private nextDrillTargetId = 1;

  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private resizeObserver?: ResizeObserver;
  private intersectionObserver?: IntersectionObserver;

  constructor(
    private readonly host: HTMLElement,
    private readonly callbacks: BunkerCanvasCallbacks,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "bunker-canvas";
    this.canvas.setAttribute("aria-label", "OH! 薅乐马 3A 多层地下算力地堡");
    this.host.append(this.canvas);
    this.ctx = (this.canvas.getContext("2d", { alpha: false }) ?? this.canvas.getContext("2d"))!;

    this.initAmbientDust();
    this.bindEvents();
    this.resize();
    void this.loadModularAssets();
    this.startLoop();
  }

  private roomRel(key: RoomKey): string {
    if (key === "shaft") return "bunker-aaa/shaft-tile.webp";
    if (key.startsWith("surface_e")) return `bunker-aaa/room-surface-e${key.slice(-1)}.webp`;
    return `bunker-aaa/room-${key.replace("_", "-")}.webp`;
  }

  private loadRoomOnce(key: RoomKey): Promise<void> {
    if (this.rooms[key] || this.requestedRooms.has(key)) return Promise.resolve();
    this.requestedRooms.add(key);
    return loadImg(this.roomRel(key), this.callbacks.assetBase)
      .then((img) => { this.rooms[key] = img; })
      .catch(() => { this.requestedRooms.delete(key); });
  }

  private loadNearOnce(fid: UndergroundFloorId): void {
    if (this.roomNearImgs[fid] || this.requestedNearIds.has(fid)) return;
    this.requestedNearIds.add(fid);
    void loadImg(`bunker-aaa/props/room-${fid}-near.webp`, this.callbacks.assetBase)
      .then((img) => { this.roomNearImgs[fid] = img; })
      .catch(() => { this.requestedNearIds.delete(fid); });
  }

  /** 按当前状态按需加载：已解锁层当前档 + 下一层预览 + 当前纪元地表 + 高纪元前景遮挡，未解锁深层不下载。 */
  private ensureAssetsForState(): void {
    if (!this.coreAssetsDone) return;
    const wanted = new Set<RoomKey>([this.currentSurfaceKey(), "b2", "b3", "deep"]);
    let previewTaken = false;
    for (const fl of this.floors) {
      if (fl.id === "surface") continue;
      if (!fl.unlocked) {
        if (!previewTaken && fl.id !== "m1") { wanted.add(fl.id as RoomKey); previewTaken = true; }
        continue;
      }
      wanted.add(fl.id as RoomKey);
      if (HIGH_ERA_NEAR_IDS.includes(fl.id as UndergroundFloorId)) {
        this.loadNearOnce(fl.id as UndergroundFloorId);
      }
      const tier = getFloorVisualTier(fl.id, fl.level);
      // 专属等级档图按需加载：只下当前档，未解锁/未达档的深层档图不下载
      if (tier >= 2) wanted.add(`${fl.id}_t${tier}` as RoomKey);
      const theme = fl.roomTheme === "b1" || fl.roomTheme === "b2" || fl.roomTheme === "b3" ? fl.roomTheme : "deep";
      if (tier >= 2) wanted.add(`${theme}_t2` as RoomKey);
      if (tier >= 3) wanted.add(`${theme}_t3` as RoomKey);
    }
    for (const k of wanted) void this.loadRoomOnce(k);
  }

  private async loadModularAssets(): Promise<void> {
    const assetBase = this.callbacks.assetBase;
    // 首屏只等 surface/shaft/m1/b1 + 电梯 + 双图集即可开画，其余按状态渐进补
    await Promise.all([
      this.loadRoomOnce("surface"),
      this.loadRoomOnce("shaft"),
      this.loadRoomOnce("m1"),
      this.loadRoomOnce("b1"),
      loadImg("bunker-aaa/props/elevator-cage.webp", assetBase)
        .then((img) => { this.elevatorCageImg = bakeWarmElevatorCage(img); })
        .catch(() => undefined),
      loadImg("bunker-aaa/residents-3a.webp", assetBase)
        .then((img) => this.residents.setCrewAtlas(img))
        .catch(() => undefined),
      loadImg("bunker-aaa/ai-squad-3a.webp", assetBase)
        .then((img) => this.residents.setVipAtlas(img))
        .catch(() => undefined),
    ]);
    if (!this.destroyed) this.ready = Boolean(this.rooms.b1);
    this.coreAssetsDone = true;
    // 非首屏素材空闲时补：M1 前景、奇观、当前状态所需房间图
    const idle = (cb: () => void) => {
      const ric = (
        window as unknown as {
          requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => void;
        }
      ).requestIdleCallback;
      if (ric) ric(cb, { timeout: 600 }); else window.setTimeout(cb, 200);
    };
    idle(() => {
      if (this.destroyed) return;
      for (const fid of FLOOR_NEAR_IDS) {
        this.loadNearOnce(fid);
      }
      for (const stage of [1, 2, 3, 4] as const) {
        void loadImg(`bunker-aaa/props/wonder-s${stage}.webp`, assetBase)
          .then((img) => { this.wonderSprites[stage] = img; }).catch(() => undefined);
      }
      for (const sid of ANIMATED_SQUAD_IDS) {
        void loadImg(`bunker-aaa/squad-anim/${sid}.webp`, assetBase)
          .then((img) => { this.residents.setSquadAnimAtlas(sid, img); }).catch(() => undefined);
      }
      for (const cid of CREW_VARIANT_IDS) {
        void loadImg(`bunker-aaa/crew-anim/${cid}.webp`, assetBase)
          .then((img) => { this.residents.setCrewVariantAtlas(cid, img); }).catch(() => undefined);
      }
      for (const kind of SMASHABLE_SPRITE_KINDS) {
        void loadImg(`bunker-aaa/props/drill-${kind}.webp`, assetBase)
          .then((img) => { this.drillSprites[kind] = img; }).catch(() => undefined);
      }
      this.ensureAssetsForState();
    });
  }

  private initAmbientDust(): void {
    for (let i = 0; i < 46; i += 1) {
      this.particles.push({
        x: ROOM_X + Math.random() * ROOM_W,
        y: SURFACE_H + Math.random() * 1650,
        vx: (Math.random() - 0.5) * 7,
        vy: -3 - Math.random() * 5,
        r: 1.2 + Math.random() * 1.8,
        color: "#ffe3a3",
        alpha: 0.18 + Math.random() * 0.28,
        life: 999,
        maxLife: 999,
        kind: "dust",
      });
    }
  }

  private bindEvents(): void {
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerCancel);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
    document.addEventListener("visibilitychange", this.onVisibility);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.host);
    }
    if (typeof IntersectionObserver !== "undefined") {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          this.isVisible = entry ? entry.isIntersecting : true;
          this.syncLoopState();
        },
        { threshold: 0.01 },
      );
      this.intersectionObserver.observe(this.host);
    }
  }

  private shouldRun(): boolean {
    return !this.destroyed && !this.paused && this.isVisible && !document.hidden;
  }

  private syncLoopState(): void {
    if (this.shouldRun()) {
      this.lastNow = performance.now();
      this.lastRenderNow = 0;
      if (!this.raf) this.startLoop();
    } else if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.resize();
    }
    this.syncLoopState();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerCancel);
    this.canvas.removeEventListener("wheel", this.onWheel);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    this.canvas.remove();
  }

  private onVisibility = (): void => {
    // Never overwrite external this.paused (set when in Starship/Station/Colony/Modal)!
    this.syncLoopState();
  };

  setState(
    floors: BunkerFloorState[],
    crew: CrewMemberState[],
    vips: AiVipState[],
    totalTokens: number,
    overclockMult: number,
    extra?: {
      advisorVipId?: string;
      favoriteVipId?: string;
      wonderProgress?: number;
      era?: number;
      coreOverdriveRank?: number;
      feverActive?: boolean;
      synergies?: CrewSynergyState[];
      activeModels?: ActiveModelCoder[];
      isVisiting?: boolean;
      nightOwlActive?: boolean;
    },
  ): void {
    const hadPrev = this.floors.length > 0 && !this.isVisiting && !extra?.isVisiting;
    const prevEra = this.era;
    this.floors = floors;
    this.vipsCatalog = vips;
    this.totalTokens = totalTokens;
    this.overclockMult = overclockMult;
    this.advisorVipId = extra?.advisorVipId ?? "";
    this.favoriteVipId = extra?.favoriteVipId ?? "";
    this.wonderProgress = Math.max(0, Number(extra?.wonderProgress ?? 0));
    this.era = Math.max(1, Math.trunc(Number(extra?.era ?? 1)));
    this.coreOverdriveRank = Math.max(0, Math.trunc(Number(extra?.coreOverdriveRank ?? 0)));
    this.feverActive = Boolean(extra?.feverActive);
    this.synergies = extra?.synergies ?? [];
    this.activeModels = deduplicateActiveModelsByVip(extra?.activeModels ?? [], 5);
    this.isVisiting = Boolean(extra?.isVisiting);
    this.nightOwlActive = Boolean(extra?.nightOwlActive);
    if (this.isVisiting) {
      this.events = [];
    }
    if (hadPrev && this.era > prevEra) {
      // Dramatic surface architectural transformation celebration on Era ascension!
      this.celebrateFloor(
        "surface",
        this.locale === "en" ? `Surface Evolved · Era ${this.era}` : `地面建筑进化 · 纪元 ${this.era}`,
        "#ffd866",
        "evolution",
      );
    }

    for (const f of floors) {
      if (!f.unlocked) continue;
      const vt = getFloorVisualTier(f.id, f.level);
      const prev = this.seenVisualTiers.get(f.id);
      if (hadPrev && prev !== undefined && vt > prev && f.id !== "surface") {
        this.triggerFloorMorph(f.id, vt === 3 ? "#ffd966" : "#5ce6ff");
      }
      this.seenVisualTiers.set(f.id, vt);
    }

    const unlocked = UNDERGROUND_FLOORS.filter((id) => this.isFloorUnlocked(id));
    const crewPatrolFloors = unlocked.filter((id) => id !== "m1");
    this.residents.syncCrew(crew, crewPatrolFloors.length > 0 ? crewPatrolFloors : unlocked, FLOOR_BASELINES);
    this.residents.syncModelCoders(this.activeModels, FLOOR_RECTS.m1);
    const adv = this.advisorVipId ? vips.find((v) => v.id === this.advisorVipId) ?? null : null;
    this.residents.syncAdvisor(adv, crewPatrolFloors.length > 0 ? crewPatrolFloors : unlocked, FLOOR_BASELINES);
    this.ensureAssetsForState();
  }

  setLocale(locale: BunkerLocale): void {
    this.locale = locale;
    this.residents.setLocale(locale);
    this.canvas.setAttribute(
      "aria-label",
      locale === "en" ? "OH! Haolema 3A Underground Compute Bunker" : "OH! 薅乐马 3A 多层地下算力地堡",
    );
  }

  getCanvasElement(): HTMLCanvasElement {
    return this.canvas;
  }

  triggerCrisisSurge(): void {
    this.shakeMag = Math.max(this.shakeMag, 5.2);
    const unlocked = UNDERGROUND_FLOORS.filter((id) => this.isFloorUnlocked(id));
    for (const fid of unlocked.slice(0, 4)) {
      this.triggerFloorMorph(fid, "#ffd866");
    }
    for (let k = 0; k < 4; k += 1) {
      this.spawnRandomEvent(true);
    }
  }

  isStressDrillActive(): boolean {
    return this.drillActive;
  }

  startStressDrill(durationSec = 30): void {
    if (this.isVisiting) return;
    this.drillActive = true;
    this.drillRemaining = durationSec;
    this.drillScore = 0;
    this.drillCombo = 0;
    this.drillMaxCombo = 0;
    this.drillHits = 0;
    this.drillMisses = 0;
    this.drillTargets = [];
    this.drillSpawnCooldown = 0.25;
    this.drillTickEmitAccum = 0;
    this.shakeMag = Math.max(this.shakeMag, 5.5);
    // Frame B1~B2 comfortably inside viewport so all drill targets stay immediately reachable
    this.targetZoom = Math.min(1.08, Math.max(0.88, this.targetZoom));
    this.targetCamX = 718;
    this.targetCamY = FLOOR_RECTS.b1.y + FLOOR_RECTS.b1.h * 0.95;
    this.clampCamera();
    const unlocked = UNDERGROUND_FLOORS.filter((id) => this.isFloorUnlocked(id));
    for (const fid of unlocked.slice(0, 3)) {
      this.triggerFloorMorph(fid, "#ff7a6b");
    }
    this.spawnDrillTarget();
    this.callbacks.onDrillTick?.(this.getDrillSnapshot());
  }

  stopStressDrill(emitComplete = true): void {
    if (!this.drillActive) return;
    const snap = this.getDrillSnapshot();
    this.drillActive = false;
    this.drillRemaining = 0;
    this.drillTargets = [];
    if (emitComplete) {
      this.callbacks.onDrillComplete?.({ ...snap, active: false, remainingSec: 0 });
    }
  }

  private getDrillSnapshot(): StressDrillSnapshot {
    return {
      active: this.drillActive,
      remainingSec: Math.max(0, this.drillRemaining),
      score: this.drillScore,
      combo: this.drillCombo,
      maxCombo: this.drillMaxCombo,
      hits: this.drillHits,
      misses: this.drillMisses,
    };
  }

  private spawnDrillTarget(): void {
    if (this.drillTargets.length >= 6) return;
    const { viewTopY, viewBottomY } = this.getViewportWorldY();
    const unlocked = UNDERGROUND_FLOORS.filter((id) => this.isFloorUnlocked(id));
    const visible = unlocked.filter((id) => {
      const r = FLOOR_RECTS[id];
      return r.y + r.h * 0.56 >= viewTopY + 150 && r.y + r.h * 0.78 <= viewBottomY - 96;
    });
    const pool = visible.length > 0 ? visible : unlocked.slice(0, Math.min(3, unlocked.length));
    if (pool.length === 0) return;

    const floorId = pool[Math.floor(Math.random() * pool.length)];
    const r = FLOOR_RECTS[floorId];
    const safeMinY = Math.max(r.y + r.h * 0.36, viewTopY + 178);
    const safeMaxY = Math.min(r.y + r.h * 0.76, viewBottomY - 122);
    const pickSafeY = () =>
      safeMaxY > safeMinY
        ? safeMinY + Math.random() * (safeMaxY - safeMinY)
        : Math.max(viewTopY + 178, r.y + r.h * 0.62);
    let x = ROOM_X + ROOM_W * (0.18 + Math.random() * 0.64);
    let y = pickSafeY();
    // Avoid overlapping an existing drill target too closely
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const tooClose = this.drillTargets.some((t) => Math.hypot(t.x - x, t.y - y) < 105);
      if (!tooClose) break;
      x = ROOM_X + ROOM_W * (0.16 + Math.random() * 0.68);
      y = pickSafeY();
    }

    const roll = Math.random();
    let kind: DrillTargetKind = "overload_429";
    let label = "429 洪峰";
    let baseScore = 45;
    let color = "#ff6b6b";
    let duration = 2.8;
    if (roll < 0.18) {
      kind = "golden_surge";
      label = "满血金包";
      baseScore = 110;
      color = "#ffd866";
      duration = 2.05;
    } else if (roll < 0.46) {
      kind = "crawler_mole";
      label = "爬虫地鼠";
      baseScore = 55;
      color = "#c792ff";
      duration = 2.45;
    } else if (roll < 0.72) {
      kind = "steam_vent";
      label = "液冷泄压";
      baseScore = 35;
      color = "#5ce6ff";
      duration = 3.0;
    }
    this.drillTargets.push({
      id: this.nextDrillTargetId++,
      floorId,
      kind,
      x,
      y,
      label,
      baseScore,
      color,
      spawnedAt: this.tick,
      duration,
    });
  }

  setSelectedFloor(floorId: FloorId | null): void {
    this.selectedFloor = floorId;
    if (floorId && this.isFloorUnlocked(floorId)) {
      this.elevatorTargetY = FLOOR_RECTS[floorId].elevatorY;
      this.elevatorWait = 3.5;
    }
  }

  focusFloor(floorId: FloorId): void {
    const r = FLOOR_RECTS[floorId];
    this.selectedFloor = floorId;
    if (this.isFloorUnlocked(floorId)) {
      this.elevatorTargetY = r.elevatorY;
      this.elevatorWait = 4.0;
    }
    this.targetCamX = 718;
    this.targetCamY = r.y + r.h * 0.5;
    this.clampCamera();
  }

  adjustZoom(delta: number): void {
    this.targetZoom = Math.max(0.68, Math.min(2.0, Number((this.targetZoom + delta).toFixed(2))));
    this.clampCamera();
  }

  resetCamera(): void {
    this.targetZoom = 1.0;
    this.targetCamX = 718;
    this.targetCamY = 435;
    this.clampCamera();
  }

  getFloorScreenCenter(floorId: FloorId): { x: number; y: number } | null {
    const r = FLOOR_RECTS[floorId];
    if (!r) return null;
    const t = this.getTransform();
    return {
      x: t.offsetX + (r.x + r.w * 0.5) * t.scale,
      y: t.offsetY + (r.y + r.h * 0.48) * t.scale,
    };
  }

  celebrateFloor(floorId: FloorId, text: string, color = "#ffd966", intensity: CelebrateIntensity = "normal"): void {
    const r = FLOOR_RECTS[floorId];
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.5;
    const isMajor = intensity !== "normal";
    this.spawnBurst(cx, cy, color, isMajor ? 46 : 26);
    this.spawnDiamondGlints(r.x + r.w * 0.14, r.x + r.w * 0.86, r.y + r.h * 0.72, color, isMajor ? 22 : 11);
    this.floaters.push({ x: cx, y: cy - 18, vy: -36, text, color, life: isMajor ? 2.25 : 1.95, maxLife: isMajor ? 2.25 : 1.95 });
    this.elevatorTargetY = r.elevatorY;
    this.elevatorWait = 3.2;
    this.shakeMag = Math.max(this.shakeMag, isMajor ? 5.0 : 2.8);
    this.zoomPunchVel = Math.max(this.zoomPunchVel, isMajor ? 0.34 : 0.16);

    // Expanding shockwave ring(s)
    this.shockRings.push({ x: cx, y: cy, maxR: isMajor ? 340 : 210, progress: 0, color, lineWidth: isMajor ? 4.5 : 3 });
    if (isMajor) {
      this.shockRings.push({ x: cx, y: cy, maxR: 255, progress: -0.14, color: "#fff2c6", lineWidth: 2.5 });
    }

    // Rising architectural light pillars across the floor bays
    const beamCount = isMajor ? 5 : 3;
    for (let i = 0; i < beamCount; i += 1) {
      const ratio = (i + 0.5) / beamCount;
      this.lightBeams.push({
        floorId,
        x: r.x + r.w * (0.1 + ratio * 0.8),
        w: isMajor ? 74 : 52,
        progress: -i * 0.055,
        color: i % 2 === 1 && intensity === "evolution" ? "#7eeeff" : color,
      });
    }

    if (floorId !== "surface") {
      this.triggerFloorMorph(floorId, color);
    }
  }

  private spawnDiamondGlints(minX: number, maxX: number, baseY: number, color: string, count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.particles.push({
        x: minX + Math.random() * (maxX - minX),
        y: baseY + (Math.random() - 0.5) * 68,
        vx: (Math.random() - 0.5) * 32,
        vy: -55 - Math.random() * 85,
        r: 4 + Math.random() * 4.5,
        color: i % 3 === 0 ? "#fff6d6" : color,
        alpha: 0.96,
        life: 0.85 + Math.random() * 0.55,
        maxLife: 1.4,
        kind: "diamond",
      });
    }
  }

  private triggerFloorMorph(floorId: UndergroundFloorId, color: string): void {
    this.morphWaves.push({ floorId, progress: 0, color });
    this.shakeMag = Math.max(this.shakeMag, 4.2);
    const r = FLOOR_RECTS[floorId];
    this.spawnBurst(r.x + r.w * 0.35, r.y + r.h * 0.52, color, 20);
    this.spawnBurst(r.x + r.w * 0.68, r.y + r.h * 0.48, "#ffe7a3", 20);
  }

  spawnFloater(x: number, y: number, text: string, color = "#ffe07d"): void {
    this.spawnBurst(x, y, color, 16);
    this.floaters.push({ x, y: y - 14, vy: -34, text, color, life: 1.6, maxLife: 1.6 });
  }

  summonAiVip(vipId?: string, fromInvite = false, forcedFloor?: UndergroundFloorId): AiVipState | null {
    if (this.vipsCatalog.length === 0) return null;
    const pick =
      (vipId ? this.vipsCatalog.find((v) => v.id === vipId) : null) ??
      this.vipsCatalog[Math.floor(Math.random() * this.vipsCatalog.length)];
    const unlocked = UNDERGROUND_FLOORS.filter((id) => this.isFloorUnlocked(id));
    const targetFloor =
      forcedFloor && unlocked.includes(forcedFloor)
        ? forcedFloor
        : unlocked[Math.floor(Math.random() * unlocked.length)] ?? "b1";
    this.residents.spawnAiVip(pick, targetFloor, FLOOR_BASELINES, fromInvite);
    this.elevatorTargetY = FLOOR_RECTS[targetFloor].elevatorY;
    this.elevatorWait = 3.5;
    if (fromInvite) {
      this.focusFloor(targetFloor);
    }
    return pick;
  }

  forceSpawnEvent(): void {
    this.spawnRandomEvent();
  }

  getDebugSnapshot(): {
    ready: boolean;
    modularReady: boolean;
    evolutionReady: boolean;
    bespokeDeepReady: boolean;
    phase4AssetsReady: boolean;
    wonderSpritesReady: boolean;
    animatedSquadLoaded: number;
    crewVariantsLoaded: number;
    drillSpritesLoaded: number;
    m1NearReady: boolean;
    roomNearLoaded: number;
    surfaceImgKey: string;
    activeModelCoders: number;
    residentCount: number;
    hasActiveVip: boolean;
    activeVipName: string;
    elevatorY: number;
    activeEvents: number;
    era: number;
    coreOverdriveRank: number;
    zoom: number;
    camY: number;
    visibleFloorsDrawn: number;
    dpr: number;
  } {
    const evolutionReady = Boolean(
      this.rooms.b1_t2 &&
        this.rooms.b1_t3 &&
        this.rooms.b2_t2 &&
        this.rooms.b2_t3 &&
        this.rooms.b3_t2 &&
        this.rooms.b3_t3 &&
        this.rooms.deep_t2 &&
        this.rooms.deep_t3,
    );
    const bespokeDeepReady = Boolean(
      this.rooms.b5 &&
        this.rooms.b6 &&
        this.rooms.b7 &&
        this.rooms.b8 &&
        this.rooms.b9 &&
        this.rooms.b10,
    );
    const phase4AssetsReady = Boolean(
      this.rooms.m1 &&
        this.rooms.surface_e2 &&
        this.rooms.surface_e3 &&
        this.rooms.surface_e4 &&
        this.rooms.surface_e5 &&
        this.rooms.surface_e6 &&
        this.rooms.b11 &&
        this.rooms.b12 &&
        this.rooms.b13 &&
        this.rooms.b14 &&
        this.rooms.b15,
    );
    const wonderSpritesReady = Boolean(
      this.wonderSprites[1] && this.wonderSprites[2] && this.wonderSprites[3] && this.wonderSprites[4],
    );
    const surfaceImgKey = this.currentSurfaceKey();
    return {
      ready: this.ready,
      modularReady: this.ready && this.residents.hasAtlases() && Boolean(this.elevatorCageImg),
      evolutionReady,
      bespokeDeepReady,
      phase4AssetsReady,
      wonderSpritesReady,
      animatedSquadLoaded: this.residents.getAnimatedSquadCount(),
      crewVariantsLoaded: this.residents.getCrewVariantCount(),
      drillSpritesLoaded: SMASHABLE_SPRITE_KINDS.filter((k) => Boolean(this.drillSprites[k])).length,
      m1NearReady: Boolean(this.roomNearImgs.m1),
      roomNearLoaded: ALL_NEAR_IDS.filter((f) => Boolean(this.roomNearImgs[f])).length,
      surfaceImgKey,
      activeModelCoders: Math.min(5, this.activeModels.length),
      residentCount: this.residents.list.length,
      hasActiveVip: Boolean(this.residents.activeVip),
      activeVipName: this.residents.activeVip?.vip.name ?? "",
      elevatorY: Math.round(this.elevatorY),
      activeEvents: this.events.length,
      era: this.era,
      coreOverdriveRank: this.coreOverdriveRank,
      zoom: Number(this.zoom.toFixed(2)),
      camY: Math.round(this.camY),
      visibleFloorsDrawn: this.lastVisibleFloorsDrawn,
      dpr: Number(this.effectiveDpr().toFixed(2)),
    };
  }

  /** Set exact camera coordinates (used for focused inspection / QA) */
  setCameraInstant(camX: number, camY: number, zoom = 1.0): void {
    this.zoom = zoom;
    this.targetZoom = zoom;
    this.camX = camX;
    this.targetCamX = camX;
    this.camY = camY;
    this.targetCamY = camY;
    this.clampCamera();
    this.camX = this.targetCamX;
    this.camY = this.targetCamY;
  }

  private isFloorUnlocked(id: FloorId): boolean {
    const f = this.floors.find((x) => x.id === id);
    return f ? f.unlocked : id === "surface" || id === "m1" || id === "b1" || id === "b2";
  }

  private currentSurfaceKey(): RoomKey {
    if (this.era >= 6) return "surface_e6";
    if (this.era === 5) return "surface_e5";
    if (this.era === 4) return "surface_e4";
    if (this.era === 3) return "surface_e3";
    if (this.era === 2) return "surface_e2";
    return "surface";
  }

  private getFloor(id: FloorId): BunkerFloorState | undefined {
    return this.floors.find((x) => x.id === id);
  }

  /** How far down the user can scroll: deepest unlocked floor + 2 preview locked strata below! */
  private maxVisibleWorldY(): number {
    let deepestIdx = 1; // b2
    UNDERGROUND_FLOORS.forEach((id, idx) => {
      if (this.isFloorUnlocked(id)) deepestIdx = idx;
    });
    const showIdx = Math.min(UNDERGROUND_FLOORS.length - 1, deepestIdx + 2);
    return SURFACE_H + (showIdx + 1) * FLOOR_STRIDE + 90;
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const spd = 50 + Math.random() * 125;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 28,
        r: 2.2 + Math.random() * 2.8,
        color,
        alpha: 1,
        life: 0.7 + Math.random() * 0.45,
        maxLife: 1.15,
        kind: "spark",
      });
    }
  }

  private effectiveDpr(): number {
    return Math.min(window.devicePixelRatio || 1, MAX_CANVAS_DPR);
  }

  private resize(): void {
    const rect = this.host.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = this.effectiveDpr();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.clampCamera();
  }

  private getTransform(): { scale: number; offsetX: number; offsetY: number; cssW: number; cssH: number } {
    const dpr = this.effectiveDpr();
    const cssW = this.canvas.width / dpr;
    const cssH = this.canvas.height / dpr;
    // Frame active bunker cleanly edge-to-edge on desktop and preserve full room proportions on 390px mobile
    const baseScale = cssW < 760 ? Math.max(cssW / 1160, 0.34) : cssW / 1284;
    const scale = baseScale * (this.zoom + this.zoomPunch);
    const offsetX = cssW / 2 - this.camX * scale;
    const offsetY = cssH / 2 - this.camY * scale;
    return { scale, offsetX, offsetY, cssW, cssH };
  }

  private getViewportWorldY(t = this.getTransform()): { viewTopY: number; viewBottomY: number } {
    const viewTopY = -t.offsetY / t.scale;
    const viewBottomY = (t.cssH - t.offsetY) / t.scale;
    return { viewTopY, viewBottomY };
  }

  private screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const t = this.getTransform();
    return { x: (sx - t.offsetX) / t.scale, y: (sy - t.offsetY) / t.scale };
  }

  private clampCamera(): void {
    const t = this.getTransform();
    const halfW = t.cssW / (2 * t.scale);
    const halfH = t.cssH / (2 * t.scale);
    const maxY = this.maxVisibleWorldY();
    const minWorldX = SHAFT_X - 18;
    const maxWorldX = ROOM_X + ROOM_W + 18;
    const activeW = maxWorldX - minWorldX;

    if (halfW * 2 >= activeW) {
      this.targetCamX = (minWorldX + maxWorldX) / 2;
    } else {
      this.targetCamX = Math.max(minWorldX + halfW, Math.min(maxWorldX - halfW, this.targetCamX));
    }

    const topHudPad = t.cssW < 760 ? Math.round(64 / Math.max(0.4, t.scale)) : 0;
    const minCamY = halfH - topHudPad;
    if (halfH * 2 >= maxY + topHudPad) {
      this.targetCamY = (maxY - topHudPad) / 2;
    } else {
      this.targetCamY = Math.max(minCamY, Math.min(maxY - halfH, this.targetCamY));
    }
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 2) {
      const pts = [...this.activePointers.values()];
      this.pinchStartDist = Math.max(20, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      this.pinchStartZoom = this.targetZoom;
      this.dragMoved = true;
      this.dragging = false;
      return;
    }
    this.dragging = true;
    this.dragMoved = false;
    this.dragPointerType = e.pointerType || "mouse";
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragCamStartX = this.targetCamX;
    this.dragCamStartY = this.targetCamY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.activePointers.size === 2 && this.pinchStartDist > 0) {
      const pts = [...this.activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = this.pinchStartZoom * (dist / this.pinchStartDist);
      this.targetZoom = Math.max(0.68, Math.min(2.0, Number(nextZoom.toFixed(2))));
      this.clampCamera();
      return;
    }
    const world = this.screenToWorld(e.clientX, e.clientY);
    if (this.dragging) {
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      const tapThreshold = this.dragPointerType === "touch" ? 11 : 5;
      if (Math.hypot(dx, dy) > tapThreshold) this.dragMoved = true;
      const t = this.getTransform();
      this.targetCamX = this.dragCamStartX - dx / t.scale;
      this.targetCamY = this.dragCamStartY - dy / t.scale;
      this.clampCamera();
      this.canvas.style.cursor = "grabbing";
      return;
    }

    if (this.residents.hitTestVip(world.x, world.y) || this.residents.hitTestAdvisor(world.x, world.y)) {
      this.canvas.style.cursor = "pointer";
      return;
    }
    if (!this.isVisiting && world.x >= 700 && world.x <= 825 && world.y >= 10 && world.y <= SURFACE_H - 18) {
      this.canvas.style.cursor = "pointer";
      return;
    }
    for (const ev of this.events) {
      if (Math.hypot(world.x - ev.x, world.y - ev.y) <= 42) {
        this.canvas.style.cursor = "pointer";
        return;
      }
    }

    let hit: FloorId | null = null;
    for (const id of ALL_FLOORS) {
      const r = FLOOR_RECTS[id];
      if (world.x >= r.x && world.x <= r.x + r.w && world.y >= r.y && world.y <= r.y + r.h) {
        hit = id;
        break;
      }
    }
    this.hoveredFloor = hit;
    this.canvas.style.cursor = hit ? "pointer" : "grab";
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) this.pinchStartDist = 0;
    if (this.activePointers.size === 0) this.dragging = false;
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) this.pinchStartDist = 0;
    if (!this.dragging) return;
    this.dragging = false;
    this.canvas.style.cursor = "grab";
    if (this.dragMoved) return;

    const world = this.screenToWorld(e.clientX, e.clientY);

    // 0. Active 30s Stress Test Drill target click (highest priority during drill!)
    if (this.drillActive) {
      for (let i = this.drillTargets.length - 1; i >= 0; i -= 1) {
        const dtgt = this.drillTargets[i];
        if (Math.hypot(world.x - dtgt.x, world.y - dtgt.y) <= 52) {
          this.drillTargets.splice(i, 1);
          this.drillCombo += 1;
          if (this.drillCombo > this.drillMaxCombo) this.drillMaxCombo = this.drillCombo;
          this.drillHits += 1;
          const comboMult = 1 + Math.min(3, Math.floor(this.drillCombo / 3)) * 0.5;
          const gained = Math.round(dtgt.baseScore * comboMult);
          this.drillScore += gained;
          this.shakeMag = Math.max(this.shakeMag, dtgt.kind === "golden_surge" ? 4.8 : 3.2);
          this.spawnDrillShatter(dtgt.kind, dtgt.x, dtgt.y, dtgt.color, 96);
          this.spawnBurst(dtgt.x, dtgt.y, dtgt.color, dtgt.kind === "golden_surge" ? 26 : 18);
          this.shockRings.push({
            x: dtgt.x,
            y: dtgt.y,
            maxR: dtgt.kind === "golden_surge" ? 84 : 58,
            progress: 0,
            color: dtgt.color,
            lineWidth: 2.6,
          });
          this.spawnFloater(
            dtgt.x,
            dtgt.y - 14,
            comboMult > 1 ? `+${gained}  x${comboMult.toFixed(1)}` : `+${gained}`,
            dtgt.color,
          );
          this.callbacks.onDrillHit?.(this.getDrillSnapshot());
          return;
        }
      }
      // During active drill, tapping empty space shouldn't open floor inspector
      return;
    }

    // 1. Active AI Squad VIP click!
    const vipHit = this.residents.hitTestVip(world.x, world.y);
    if (vipHit) {
      const { vip, fromInvite, x, y } = vipHit;
      this.residents.dismissVip();
      this.callbacks.onGreetVip(vip.id, fromInvite, x, y - 64);
      return;
    }

    // 1b. Chief Resident AI Advisor poke interaction!
    const advHit = this.residents.hitTestAdvisor(world.x, world.y);
    if (advHit) {
      this.residents.pokeAdvisor();
      this.spawnBurst(advHit.x, advHit.y - 84, advHit.vip.accentColor, 14);
      this.callbacks.onPokeAdvisor?.(advHit.vip.id);
      return;
    }

    // 2. Survival event bubble click
    for (let i = this.events.length - 1; i >= 0; i -= 1) {
      const ev = this.events[i];
      if (Math.hypot(world.x - ev.x, world.y - ev.y) <= 48) {
        this.events.splice(i, 1);
        const evColor = ev.kind === "steam_vent" ? "#5ce6ff" : ev.kind === "crawler_mole" ? "#f59e0b" : "#ff6b6b";
        this.spawnDrillShatter(ev.kind, ev.x, ev.y, evColor, 82);
        this.callbacks.onTriggerEvent(ev.kind, ev.x, ev.y);
        return;
      }
    }

    // 3. B1 Cow Boss executive desk click (aligned to Bay 1 in native UE5 room-b1.webp)
    if (this.isFloorUnlocked("b1")) {
      const b1 = FLOOR_RECTS.b1;
      if (world.x >= 425 && world.x <= 665 && world.y >= b1.y + 150 && world.y <= b1.y + 390) {
        this.bossHits += 1;
        this.bossFlashUntil = this.tick + 0.5;
        this.spawnFloater(
          548,
          b1.y + 185,
          this.bossHits >= BOSS_POKE_HITS_THRESHOLD
            ? "牛老板巡检满分"
            : `${["嗯，算力很稳。", "冰红茶续上。", "B2 液冷别停。", "这周 KPI 稳了。", "小马们辛苦了。", "429 来了别慌。", "图鉴还差几件？", "奇观投料了吗？"][this.bossHits % 8]} ${this.bossHits}/${BOSS_POKE_HITS_THRESHOLD}`,
          "#ffe06b",
        );
        this.callbacks.onClickBoss(this.bossHits);
        return;
      }
    }

    // 4. B3 Capsule Gacha Machine click (aligned to left bay in native UE5 room-b3.webp)
    if (this.isFloorUnlocked("b3")) {
      const b3 = FLOOR_RECTS.b3;
      if (world.x >= 460 && world.x <= 590 && world.y >= b3.y + 165 && world.y <= b3.y + 395) {
        this.callbacks.onClickGacha();
        return;
      }
    }

    // 4b. Surface Server-Wide Wonder Beacon Tower click!
    if (!this.isVisiting && world.x >= 700 && world.x <= 825 && world.y >= 10 && world.y <= SURFACE_H - 18) {
      this.callbacks.onClickWonder?.();
      return;
    }

    // 5. Floor selection
    for (const id of ALL_FLOORS) {
      const r = FLOOR_RECTS[id];
      if (world.x >= r.x && world.x <= r.x + r.w && world.y >= r.y && world.y <= r.y + r.h) {
        this.selectedFloor = id;
        if (this.isFloorUnlocked(id)) {
          this.elevatorTargetY = r.elevatorY;
          this.elevatorWait = 3.5;
        }
        this.callbacks.onSelectFloor(id);
        return;
      }
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (e.ctrlKey) {
      this.adjustZoom(e.deltaY > 0 ? -0.12 : 0.12);
    } else {
      this.targetCamY += e.deltaY * 0.85;
      this.clampCamera();
    }
  };

  private startLoop(): void {
    if (!this.shouldRun()) {
      this.raf = 0;
      return;
    }
    this.lastNow = performance.now();
    this.lastRenderNow = 0;
    const step = (now: number) => {
      if (!this.shouldRun()) {
        this.raf = 0;
        return;
      }
      this.raf = requestAnimationFrame(step);
      // Adaptive frame pacing: full 60fps during active camera/VFX/elevator motion,
      // steady 30fps while idling — eliminates 120Hz/144Hz GPU burn with zero stutter.
      const highMotion =
        this.drillActive ||
        this.dragging ||
        this.activePointers.size > 0 ||
        Math.abs(this.targetCamY - this.camY) > 0.6 ||
        Math.abs(this.targetCamX - this.camX) > 0.6 ||
        Math.abs(this.targetZoom - this.zoom) > 0.002 ||
        this.shakeMag > 0.05 ||
        Math.abs(this.zoomPunch) > 0.001 ||
        this.morphWaves.length > 0 ||
        this.shockRings.length > 0 ||
        this.lightBeams.length > 0 ||
        this.elevatorWasMoving ||
        Math.abs(this.elevatorBounce) > 0.1;
      const minFrameMs = highMotion ? 16 : 33;
      if (this.lastRenderNow > 0 && now - this.lastRenderNow < minFrameMs) return;
      this.lastRenderNow = now;
      const dt = Math.min(0.06, Math.max(0.001, (now - this.lastNow) / 1000));
      this.lastNow = now;
      this.update(dt);
      this.render();
    };
    this.raf = requestAnimationFrame(step);
  }

  private update(dt: number): void {
    this.tick += dt;
    this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 10);
    this.camX += (this.targetCamX - this.camX) * Math.min(1, dt * 11);
    this.camY += (this.targetCamY - this.camY) * Math.min(1, dt * 11);

    const unlocked = UNDERGROUND_FLOORS.filter((id) => this.isFloorUnlocked(id));
    const crewPatrolFloors = unlocked.filter((id) => id !== "m1");
    const { requestedFloor } = this.residents.update(
      dt,
      crewPatrolFloors.length > 0 ? crewPatrolFloors : unlocked,
      this.elevatorY,
      FLOOR_ELEVATOR_YS,
      FLOOR_BASELINES,
    );

    if (requestedFloor) {
      this.elevatorTargetY = FLOOR_RECTS[requestedFloor].elevatorY;
      this.elevatorWait = 0.8;
    }

    const eDiff = this.elevatorTargetY - this.elevatorY;
    if (Math.abs(eDiff) > 2) {
      const speed = Math.min(210, 88 + Math.abs(eDiff) * 0.9);
      const stepY = Math.sign(eDiff) * Math.min(Math.abs(eDiff), speed * dt);
      this.elevatorY += stepY;
      this.elevatorVel = stepY / Math.max(0.001, dt);
      this.elevatorWasMoving = true;
    } else {
      if (this.elevatorWasMoving) {
        // Subtle spring-damped arrival settle when brass cage locks into floor landing
        this.elevatorBounceVel = Math.sign(this.elevatorVel || 1) * 32;
        this.elevatorWasMoving = false;
        this.callbacks.onElevatorArrive?.();
        const arrivedFloor = UNDERGROUND_FLOORS.find(
          (fid) => this.isFloorUnlocked(fid) && Math.abs(FLOOR_RECTS[fid].elevatorY - this.elevatorY) < 28,
        );
        if (arrivedFloor && this.supplyPulses.length < 4) {
          this.supplyPulses.push({ floorId: arrivedFloor, x: ROOM_X + 12, life: 1.0 });
        }
      }
      this.elevatorVel *= Math.max(0, 1 - dt * 10);
      this.elevatorWait -= dt;
      if (this.elevatorWait <= 0 && !requestedFloor && unlocked.length > 0) {
        const pick = unlocked[Math.floor(Math.random() * unlocked.length)];
        this.elevatorTargetY = FLOOR_RECTS[pick].elevatorY;
        this.elevatorWait = 2.8 + Math.random() * 2.5;
      }
    }

    // Harmonic spring damping on elevator arrival
    const springK = 140;
    const damp = 14;
    this.elevatorBounceVel += (-springK * this.elevatorBounce - damp * this.elevatorBounceVel) * dt;
    this.elevatorBounce += this.elevatorBounceVel * dt;
    if (Math.abs(this.elevatorBounce) < 0.04 && Math.abs(this.elevatorBounceVel) < 0.1) {
      this.elevatorBounce = 0;
      this.elevatorBounceVel = 0;
    }

    for (let i = this.supplyPulses.length - 1; i >= 0; i -= 1) {
      const sp = this.supplyPulses[i];
      sp.x += dt * 118;
      sp.life -= dt * 0.85;
      if (sp.life <= 0) this.supplyPulses.splice(i, 1);
    }

    // Micro camera shake decay & damped spring zoom punch
    if (this.shakeMag > 0.04) {
      this.shakeMag *= Math.exp(-9.5 * dt);
    } else {
      this.shakeMag = 0;
    }
    if (Math.abs(this.zoomPunch) > 0.0004 || Math.abs(this.zoomPunchVel) > 0.0008) {
      const springAcc = -this.zoomPunch * 115 - this.zoomPunchVel * 14;
      this.zoomPunchVel += springAcc * dt;
      this.zoomPunch += this.zoomPunchVel * dt;
      if (Math.abs(this.zoomPunch) > 0.045) this.zoomPunch = Math.sign(this.zoomPunch) * 0.045;
    } else {
      this.zoomPunch = 0;
      this.zoomPunchVel = 0;
    }

    // Floor evolution / celebration golden shockwaves, shock rings & light beams
    for (let i = this.morphWaves.length - 1; i >= 0; i -= 1) {
      this.morphWaves[i].progress += dt * 1.15;
      if (this.morphWaves[i].progress >= 1.1) {
        this.morphWaves.splice(i, 1);
      }
    }
    for (let i = this.shockRings.length - 1; i >= 0; i -= 1) {
      this.shockRings[i].progress += dt * 1.45;
      if (this.shockRings[i].progress >= 1.05) {
        this.shockRings.splice(i, 1);
      }
    }
    for (let i = this.lightBeams.length - 1; i >= 0; i -= 1) {
      this.lightBeams[i].progress += dt * 1.25;
      if (this.lightBeams[i].progress >= 1.05) {
        this.lightBeams.splice(i, 1);
      }
    }

    // Spawn floor-native subtle steam wisps, cryo coolant bubbles, cat sleep Z motes & drill sparks
    // Only spawn ambient particles for floors inside the active viewport (avoids 10-floor offscreen churn).
    const { viewTopY: updTopY, viewBottomY: updBotY } = this.getViewportWorldY();
    const isFloorNearViewport = (fid: UndergroundFloorId): boolean => {
      const fr = FLOOR_RECTS[fid];
      return fr.y + fr.h >= updTopY - 120 && fr.y <= updBotY + 120;
    };
    if (this.particles.length < 120 && Math.random() < dt * 4.2) {
      for (const id of ["b2", "b5", "b8"] as UndergroundFloorId[]) {
        if (!this.isFloorUnlocked(id) || !isFloorNearViewport(id)) continue;
        const r = FLOOR_RECTS[id];
        const fl = this.getFloor(id);
        const vt = getFloorVisualTier(id, fl?.level ?? 1);
        if (vt <= 2) {
          // Rising cyan cryo bubbles inside right-hand coolant cylinders
          const tankX = ROOM_X + ROOM_W * (Math.random() < 0.5 ? 0.818 : 0.892) + (Math.random() - 0.5) * 26;
          this.particles.push({
            x: tankX,
            y: r.y + r.h * 0.78,
            vx: (Math.random() - 0.5) * 5,
            vy: -32 - Math.random() * 24,
            r: 1.8 + Math.random() * 2.4,
            color: id === "b8" ? "#88ffea" : "#7eeeff",
            alpha: 0.65,
            life: 1.35,
            maxLife: 1.35,
            kind: "bubble",
          });
        } else {
          // Quantum Tensor Core orbital plasma sparks (T3)
          const ang = Math.random() * Math.PI * 2;
          const cx = ROOM_X + ROOM_W * 0.52;
          const cy = r.y + r.h * 0.52;
          this.particles.push({
            x: cx + Math.cos(ang) * 76,
            y: cy + Math.sin(ang) * 62,
            vx: -Math.sin(ang) * 32,
            vy: Math.cos(ang) * 26 - 8,
            r: 1.8 + Math.random() * 1.4,
            color: Math.random() < 0.5 ? "#7eeeff" : "#ffe08a",
            alpha: 0.85,
            life: 0.75,
            maxLife: 0.75,
            kind: "spark",
          });
        }
        if (Math.random() < 0.45) {
          this.particles.push({
            x: ROOM_X + ROOM_W * (0.68 + Math.random() * 0.14),
            y: r.y + 185,
            vx: (Math.random() - 0.5) * 10,
            vy: -18 - Math.random() * 14,
            r: 5 + Math.random() * 7,
            color: id === "b5" ? "#a6f0ff" : "#d6eff5",
            alpha: 0.13,
            life: 1.4,
            maxLife: 1.4,
            kind: "steam",
          });
        }
      }
      for (const lId of ["b3", "b6", "b10"] as UndergroundFloorId[]) {
        if (!this.isFloorUnlocked(lId) || !isFloorNearViewport(lId)) continue;
        const r = FLOOR_RECTS[lId];
        // Coffee/tea bar warm curling steam
        this.particles.push({
          x: ROOM_X + ROOM_W * 0.525 + (Math.random() - 0.5) * 18,
          y: r.y + 236,
          vx: (Math.random() - 0.5) * 6,
          vy: -14 - Math.random() * 10,
          r: 3.5 + Math.random() * 4,
          color: "#fff1d8",
          alpha: 0.14,
          life: 1.25,
          maxLife: 1.25,
          kind: "steam",
        });
        // Sleeping ginger cat floating gentle Z mote on right sofa
        if (Math.random() < 0.28) {
          this.particles.push({
            x: ROOM_X + ROOM_W * 0.875 + (Math.random() - 0.5) * 14,
            y: r.y + r.h * 0.68,
            vx: 6 + Math.random() * 5,
            vy: -15 - Math.random() * 6,
            r: 9,
            color: "#ffe4b5",
            alpha: 0.62,
            life: 1.85,
            maxLife: 1.85,
            kind: "sleep",
          });
        }
      }
      for (const deepId of ["b4", "b7", "b9"] as UndergroundFloorId[]) {
        if (!this.isFloorUnlocked(deepId) || !isFloorNearViewport(deepId)) continue;
        const r = FLOOR_RECTS[deepId];
        const fl = this.getFloor(deepId);
        const vt = getFloorVisualTier(deepId, fl?.level ?? 1);
        const sparkX = vt === 2 ? ROOM_X + ROOM_W * 0.72 : vt === 3 ? ROOM_X + ROOM_W * 0.44 : ROOM_X + ROOM_W * 0.53;
        this.particles.push({
          x: sparkX,
          y: r.y + (vt === 3 ? 210 : 258),
          vx: (vt === 3 ? (Math.random() - 0.5) * 70 : 35 + Math.random() * 55),
          vy: -45 - Math.random() * 35,
          r: 1.8 + Math.random() * 1.4,
          color: deepId === "b7" ? "#d996ff" : "#ffd36e",
          alpha: 0.9,
          life: 0.58,
          maxLife: 0.58,
          kind: "spark",
        });
      }
    }

    // Update living roaming AI Squad actors inside M1 studio room
    this.residents.updateModelCoders(dt, FLOOR_RECTS.m1);

    // Periodic living idle production tick from active unlocked rooms
    if (this.tick >= this.passiveTickAt && unlocked.length > 0) {
      const pick = unlocked[Math.floor(Math.random() * unlocked.length)];
      const fl = this.getFloor(pick);
      const r = FLOOR_RECTS[pick];
      if (fl && fl.effectiveYield > 0) {
        const tickAmt = Math.max(1, Math.round((fl.effectiveYield * this.overclockMult) / 12));
        this.floaters.push({
          x: r.x + r.w * (0.34 + Math.random() * 0.48),
          y: r.y + r.h * 0.42,
          vy: -22,
          text: `+${tickAmt}`,
          color: this.overclockMult >= 1.5 ? "#7eeeff" : "#f7d484",
          life: 1.45,
          maxLife: 1.45,
          subtle: true,
        });
      }
      this.passiveTickAt = this.tick + 3.2 + Math.random() * 2.2;
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === "dust") {
        if (p.y < SURFACE_H) p.y = SURFACE_H + 1650;
        if (p.x < ROOM_X) p.x = ROOM_X + ROOM_W;
        if (p.x > ROOM_X + ROOM_W) p.x = ROOM_X;
      } else {
        if (p.kind === "spark") {
          p.vx *= Math.exp(-1.6 * dt);
          p.vy += 175 * dt;
        }
        if (p.kind === "diamond") {
          p.vx *= Math.exp(-1.2 * dt);
          p.vy *= Math.exp(-0.9 * dt);
        }
        if (p.kind === "steam") p.r += 4.5 * dt;
        if (p.kind === "bubble") p.x += Math.sin(this.tick * 6 + i) * 7 * dt;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
    }

    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const f = this.floaters[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    for (let i = this.drillShatters.length - 1; i >= 0; i -= 1) {
      const sh = this.drillShatters[i];
      sh.age += dt;
      if (sh.age >= sh.hitStopDur + sh.shatterDur) {
        this.drillShatters.splice(i, 1);
      }
    }

    this.events = this.events.filter((ev) => ev.expiresAt > this.tick);
    if (!this.isVisiting && this.advisorVipId === "luna-lab" && this.events.length > 0) {
      const autoEv = this.events.find((ev) => this.tick - ev.spawnedAt >= 1.6);
      if (autoEv) {
        this.events = this.events.filter((e) => e.id !== autoEv.id);
        this.spawnDrillShatter(autoEv.kind, autoEv.x, autoEv.y, "#ff5c7c", 80);
        this.spawnBurst(autoEv.x, autoEv.y, "#ff5c7c", 18);
        this.callbacks.onTriggerEvent(autoEv.kind, autoEv.x, autoEv.y);
      }
    }
    if (!this.isVisiting && this.tick >= this.nextEventAt && this.events.length < (this.feverActive ? 4 : 2)) {
      this.spawnRandomEvent(this.feverActive);
      this.nextEventAt = this.tick + (this.feverActive ? 5.5 : 11 + Math.random() * 8);
    }

    if (!this.isVisiting && !this.residents.activeVip && this.vipsCatalog.length > 0 && this.tick >= this.nextVipAt) {
      this.summonAiVip(undefined, false);
      this.nextVipAt = this.tick + 46 + Math.random() * 20;
    }

    // 30s Stress Test Drill loop
    if (this.drillActive) {
      this.drillRemaining -= dt;
      this.drillSpawnCooldown -= dt;
      const frantic = this.drillRemaining <= 10;
      if (this.drillSpawnCooldown <= 0) {
        this.spawnDrillTarget();
        if (frantic && Math.random() < 0.45) this.spawnDrillTarget();
        this.drillSpawnCooldown = frantic ? 0.52 + Math.random() * 0.25 : 0.72 + Math.random() * 0.34;
      }
      for (let i = this.drillTargets.length - 1; i >= 0; i -= 1) {
        const t = this.drillTargets[i];
        if (this.tick - t.spawnedAt >= t.duration) {
          this.drillTargets.splice(i, 1);
          this.drillCombo = 0;
          this.drillMisses += 1;
          this.spawnFloater(t.x, t.y, "漏防!", "#ff8e8e");
        }
      }
      this.drillTickEmitAccum += dt;
      if (this.drillRemaining <= 0) {
        this.stopStressDrill(true);
      } else if (this.drillTickEmitAccum >= 0.12) {
        this.drillTickEmitAccum = 0;
        this.callbacks.onDrillTick?.(this.getDrillSnapshot());
      }
    }
  }

  private spawnRandomEvent(preferCrisis = false): void {
    const isEn = this.locale === "en";
    const candidates: Array<{ floorId: UndergroundFloorId; kind: BunkerEventKind; x: number; y: number; label: string; rewardText: string }> = [];
    if (this.isFloorUnlocked("b1")) {
      candidates.push({ floorId: "b1", kind: "feed_coffee", x: ROOM_X + ROOM_W * 0.60, y: FLOOR_RECTS.b1.y + 66, label: isEn ? "Iced Tea Boost" : "冰红茶提神", rewardText: "+2" });
    }
    for (const coolId of ["b2", "b5", "b8"] as UndergroundFloorId[]) {
      if (this.isFloorUnlocked(coolId)) {
        candidates.push(
          preferCrisis || Math.random() < 0.35
            ? { floorId: coolId, kind: "overload_429", x: ROOM_X + ROOM_W * 0.56, y: FLOOR_RECTS[coolId].y + 172, label: isEn ? "429 Surge" : "429 洪峰过载", rewardText: "+8" }
            : { floorId: coolId, kind: "steam_vent", x: ROOM_X + ROOM_W * 0.72, y: FLOOR_RECTS[coolId].y + 165, label: isEn ? "Vent Cooling" : "液冷泄压", rewardText: "+3" },
        );
      }
    }
    if (this.isFloorUnlocked("b3")) {
      candidates.push({ floorId: "b3", kind: "pet_cat", x: ROOM_X + ROOM_W * 0.88, y: FLOOR_RECTS.b3.y + 210, label: isEn ? "Pet Orange Cat" : "安抚橘猫", rewardText: "+2" });
    }
    for (const deepId of ["b4", "b7", "b9"] as UndergroundFloorId[]) {
      if (this.isFloorUnlocked(deepId)) {
        candidates.push(
          preferCrisis || Math.random() < 0.35
            ? { floorId: deepId, kind: "crawler_mole", x: ROOM_X + ROOM_W * 0.62, y: FLOOR_RECTS[deepId].y + 218, label: isEn ? "Expel Mole" : "驱逐爬虫地鼠", rewardText: "+7" }
            : { floorId: deepId, kind: "mine_crystal", x: ROOM_X + ROOM_W * 0.76, y: FLOOR_RECTS[deepId].y + 185, label: isEn ? "Mine Crystal" : "采集晶石", rewardText: "+5" },
        );
      }
    }
    const available = candidates.filter((c) => !this.events.some((e) => e.floorId === c.floorId));
    if (available.length === 0) return;
    const pick = available[Math.floor(Math.random() * available.length)];
    this.events.push({ id: this.nextEventId++, ...pick, spawnedAt: this.tick, expiresAt: this.tick + 22 });
  }

  private render(): void {
    const ctx = this.ctx;
    const dpr = this.effectiveDpr();
    const t = this.getTransform();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#140e0a";
    ctx.fillRect(0, 0, t.cssW, t.cssH);

    if (!this.ready) {
      ctx.fillStyle = "#e8c484";
      ctx.font = "500 15px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("正在载入 3A 模块化算力地堡...", t.cssW / 2, t.cssH / 2);
      ctx.restore();
      return;
    }

    const shakeX = this.shakeMag > 0.05 ? Math.sin(this.tick * 58) * this.shakeMag : 0;
    const shakeY = this.shakeMag > 0.05 ? Math.cos(this.tick * 47) * this.shakeMag * 0.85 : 0;
    ctx.translate(t.offsetX + shakeX, t.offsetY + shakeY);
    ctx.scale(t.scale, t.scale);

    const maxWorldY = this.maxVisibleWorldY();
    const { viewTopY, viewBottomY } = this.getViewportWorldY(t);
    this.drawBedrockAndShaft(ctx, maxWorldY, viewTopY, viewBottomY);
    if (viewTopY <= SURFACE_H + 80) {
      this.drawSurfaceCanopy(ctx);
    }

    let floorsDrawn = 0;
    for (const id of UNDERGROUND_FLOORS) {
      const r = FLOOR_RECTS[id];
      if (r.y > maxWorldY) break;
      if (r.y + r.h < viewTopY - 80 || r.y - GIRDER_H > viewBottomY + 80) continue;
      this.drawModularFloor(ctx, id, r);
      floorsDrawn += 1;
    }
    this.lastVisibleFloorsDrawn = floorsDrawn;

    // Draw elevator cables behind landing medallions & hoist pulleys, then hoist + medallions, then brass cage on top
    this.drawElevatorHoistCables(ctx, viewTopY, viewBottomY);
    this.drawShaftLandingsAndHoist(ctx, maxWorldY, viewTopY, viewBottomY);
    this.drawIndependentBrassElevator(ctx, viewTopY, viewBottomY);
    this.drawFloorMorphWaves(ctx);
    this.drawParticles(ctx, viewTopY, viewBottomY);
    if (!this.drillActive) {
      this.drawEventBubbles(ctx, viewTopY, viewBottomY);
    }
    if (this.drillActive && this.drillTargets.length > 0) {
      this.drawDrillTargets(ctx, viewTopY, viewBottomY);
    }
    if (this.drillShatters.length > 0) {
      this.drawDrillShatters(ctx, viewTopY, viewBottomY);
    }
    this.drawFloaters(ctx, viewTopY, viewBottomY);

    ctx.restore();
  }

  private drawBedrockAndShaft(ctx: CanvasRenderingContext2D, maxWorldY: number, viewTopY: number, viewBottomY: number): void {
    const visTop = Math.max(SURFACE_H, Math.floor(viewTopY - 120));
    const visBot = Math.min(maxWorldY + 140, Math.ceil(viewBottomY + 120));
    const visH = Math.max(0, visBot - visTop);
    if (visH <= 0) return;
    // 1. Rich subterranean geological bedrock base gradient (culled to visible vertical slice)
    const bg = ctx.createLinearGradient(0, SURFACE_H, 0, maxWorldY);
    bg.addColorStop(0, "#211610");
    bg.addColorStop(0.45, "#17100c");
    bg.addColorStop(1, "#0d0907");
    ctx.fillStyle = bg;
    ctx.fillRect(0, visTop, WORLD_W, visH);

    // 2. Layered rock strata & subtle fractured mineral veins on outer side bedrock (viewport-culled!)
    const drawRockMargin = (mx: number, mw: number, seedOffset: number) => {
      if (mw <= 2) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(mx, visTop, mw, visH);
      ctx.clip();

      const startSy = SURFACE_H + Math.floor(Math.max(0, visTop - SURFACE_H) / 38) * 38;
      const endSy = Math.min(maxWorldY + 80, visBot + 42);
      for (let sy = startSy; sy < endSy; sy += 38) {
        const idx = Math.floor((sy - SURFACE_H) / 38) + seedOffset;
        const shade = (idx * 37) % 5;
        ctx.fillStyle =
          shade === 0
            ? "rgba(56, 39, 28, 0.34)"
            : shade === 1
              ? "rgba(38, 26, 18, 0.42)"
              : shade === 2
                ? "rgba(74, 51, 34, 0.24)"
                : "rgba(22, 15, 11, 0.45)";
        const jag1 = ((idx * 17) % 11) - 5;
        const jag2 = ((idx * 29) % 13) - 6;
        ctx.beginPath();
        ctx.moveTo(mx, sy);
        ctx.lineTo(mx + mw * 0.48, sy + jag1);
        ctx.lineTo(mx + mw, sy + jag2);
        ctx.lineTo(mx + mw, sy + 42 + jag1);
        ctx.lineTo(mx + mw * 0.52, sy + 39 + jag2);
        ctx.lineTo(mx, sy + 40);
        ctx.closePath();
        ctx.fill();

        // Crisp subtle sedimentary highlight line
        ctx.strokeStyle = "rgba(148, 108, 72, 0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mx, sy + 1);
        ctx.lineTo(mx + mw * 0.48, sy + jag1 + 1);
        ctx.lineTo(mx + mw, sy + jag2 + 1);
        ctx.stroke();
      }

      // Vertical weathered copper/iron subterranean utility conduit with periodic flange collars
      const pipeX = mx === 0 ? mx + mw - 28 : mx + 26;
      const pipeGrad = ctx.createLinearGradient(pipeX - 5, 0, pipeX + 5, 0);
      pipeGrad.addColorStop(0, "#1c120c");
      pipeGrad.addColorStop(0.35, "#5c3b24");
      pipeGrad.addColorStop(0.65, "#3a2417");
      pipeGrad.addColorStop(1, "#140d09");
      ctx.fillStyle = pipeGrad;
      ctx.fillRect(pipeX - 5, visTop, 10, visH);

      const startFy = SURFACE_H + 54 + Math.floor(Math.max(0, visTop - (SURFACE_H + 54)) / 116) * 116;
      const endFy = Math.min(maxWorldY, visBot);
      for (let fy = startFy; fy < endFy; fy += 116) {
        if (fy < visTop - 10) continue;
        ctx.fillStyle = "#2b1d14";
        ctx.fillRect(pipeX - 8, fy, 16, 8);
        ctx.fillStyle = "rgba(218, 168, 92, 0.35)";
        ctx.fillRect(pipeX - 7, fy + 1, 14, 1.5);
      }

      // Soft depth shadow leaning away from steel foundation piers
      const edgeGrad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
      if (mx === 0) {
        edgeGrad.addColorStop(0, "rgba(0,0,0,0.45)");
        edgeGrad.addColorStop(0.65, "rgba(0,0,0,0)");
        edgeGrad.addColorStop(1, "rgba(0,0,0,0.68)");
      } else {
        edgeGrad.addColorStop(0, "rgba(0,0,0,0.68)");
        edgeGrad.addColorStop(0.35, "rgba(0,0,0,0)");
        edgeGrad.addColorStop(1, "rgba(0,0,0,0.45)");
      }
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(mx, visTop, mw, visH);
      ctx.restore();
    };
    drawRockMargin(0, SHAFT_X - 10, 0);
    drawRockMargin(ROOM_X + ROOM_W + 12, WORLD_W - (ROOM_X + ROOM_W + 12), 19);

    // 3. Seamless dark riveted gunmetal elevator shaft (strict zero-seam viewport-culled tiling!)
    const shaftImg = this.rooms.shaft;
    const shaftBot = Math.min(maxWorldY, visBot);
    const shaftVisH = Math.max(0, shaftBot - visTop);
    if (shaftImg && shaftVisH > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(SHAFT_X, visTop, SHAFT_W, shaftVisH);
      ctx.clip();
      const tileH = Math.round(SHAFT_W * (shaftImg.height / Math.max(1, shaftImg.width))); // ~380px native aspect!
      const startTy = SURFACE_H + Math.floor(Math.max(0, visTop - SURFACE_H) / tileH) * tileH;
      for (let ty = startTy; ty < shaftBot + tileH; ty += tileH) {
        ctx.drawImage(shaftImg, SHAFT_X, ty, SHAFT_W, tileH);
      }

      // Deep recessed shaft edge AO vignette so brass elevator floats in genuine architectural depth
      const edgeSh = ctx.createLinearGradient(SHAFT_X, 0, SHAFT_X + SHAFT_W, 0);
      edgeSh.addColorStop(0, "rgba(5, 3, 2, 0.72)");
      edgeSh.addColorStop(0.14, "rgba(5, 3, 2, 0.16)");
      edgeSh.addColorStop(0.5, "rgba(0, 0, 0, 0)");
      edgeSh.addColorStop(0.86, "rgba(5, 3, 2, 0.16)");
      edgeSh.addColorStop(1, "rgba(5, 3, 2, 0.72)");
      ctx.fillStyle = edgeSh;
      ctx.fillRect(SHAFT_X, visTop, SHAFT_W, shaftVisH);

      // Twin vertical brushed-steel elevator guide rails with bolted wall clamps
      const startBy = SURFACE_H + 36 + Math.floor(Math.max(0, visTop - (SURFACE_H + 36)) / 76) * 76;
      for (const railX of [SHAFT_X + 10, SHAFT_X + SHAFT_W - 14]) {
        const rg = ctx.createLinearGradient(railX, 0, railX + 4, 0);
        rg.addColorStop(0, "#1c1c1e");
        rg.addColorStop(0.45, "#6b6e75");
        rg.addColorStop(0.8, "#35373c");
        rg.addColorStop(1, "#121214");
        ctx.fillStyle = rg;
        ctx.fillRect(railX, visTop, 4, shaftVisH);

        // Periodic rail-clamp anchor shoes (culled to viewport)
        for (let by = startBy; by < shaftBot; by += 76) {
          if (by < visTop - 12) continue;
          ctx.fillStyle = "#2b2826";
          ctx.fillRect(railX - 2, by, 8, 10);
          ctx.fillStyle = "rgba(214, 174, 106, 0.55)";
          ctx.fillRect(railX, by + 3, 4, 2);
        }
      }

      // Live Station API Traffic Token Data Rain inside elevator shaft (viewport-culled)
      const rainCount = Math.max(8, Math.min(20, Math.round(8 + Math.log10(Math.max(10_000, this.totalTokens)) * 1.15)));
      const shaftSpan = Math.max(400, maxWorldY - SURFACE_H);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < rainCount; k += 1) {
        const laneX = SHAFT_X + 20 + ((k * 19) % (SHAFT_W - 40));
        const speed = 82 + (k % 4) * 34 + (this.feverActive ? 55 : 0);
        const dir = k % 3 === 0 ? -1 : 1;
        const rawY = ((this.tick * speed * dir + k * 131) % shaftSpan + shaftSpan) % shaftSpan;
        const py = SURFACE_H + rawY;
        const len = 24 + (k % 3) * 14;
        const minY = Math.min(py, py - len * dir);
        const maxY = Math.max(py, py - len * dir);
        if (maxY < visTop - 10 || minY > shaftBot + 10) continue;
        const isCyan = k % 2 === 0;
        const rg = ctx.createLinearGradient(laneX, py - len * dir, laneX, py);
        rg.addColorStop(0, "rgba(0, 0, 0, 0)");
        rg.addColorStop(1, isCyan ? "rgba(104, 238, 255, 0.72)" : "rgba(255, 214, 120, 0.68)");
        ctx.strokeStyle = rg;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(laneX, py - len * dir);
        ctx.lineTo(laneX, py);
        ctx.stroke();
        ctx.fillStyle = isCyan ? "rgba(184, 250, 255, 0.88)" : "rgba(255, 240, 192, 0.86)";
        ctx.beginPath();
        ctx.arc(laneX, py, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
    } else if (shaftVisH > 0) {
      ctx.fillStyle = "#161412";
      ctx.fillRect(SHAFT_X, visTop, SHAFT_W, shaftVisH);
    }

    // 4. Heavy riveted steel structural bulkhead piers (viewport-culled!)
    const startPy = SURFACE_H + 28 + Math.floor(Math.max(0, visTop - (SURFACE_H + 28)) / 58) * 58;
    const drawSteelPier = (px: number, pw: number) => {
      if (shaftVisH <= 0) return;
      const pg = ctx.createLinearGradient(px, 0, px + pw, 0);
      pg.addColorStop(0, "#110d0b");
      pg.addColorStop(0.25, "#332a24");
      pg.addColorStop(0.55, "#42372f");
      pg.addColorStop(0.85, "#231c18");
      pg.addColorStop(1, "#0d0a08");
      ctx.fillStyle = pg;
      ctx.fillRect(px, visTop, pw, shaftVisH);

      // Subtle steel plate joints & brass bolts
      for (let py = startPy; py < shaftBot; py += 58) {
        if (py < visTop - 16) continue;
        ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
        ctx.fillRect(px + 1, py, pw - 2, 1.5);
        ctx.fillStyle = "rgba(218, 175, 104, 0.36)";
        ctx.beginPath();
        ctx.arc(px + pw / 2, py + 12, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawSteelPier(SHAFT_X - 10, 10);
    drawSteelPier(SHAFT_X + SHAFT_W, ROOM_X - (SHAFT_X + SHAFT_W));
    drawSteelPier(ROOM_X + ROOM_W, 12);
  }

  /**
   * 3D beveled shaft-landing lintels, recessed bronze floor medallions & top hoist pulley assembly.
   * Drawn AFTER hoist cables and BEFORE the brass elevator cage so cables cleanly pass behind
   * floor signage (M1/B1..B15) and pulley wheels instead of slicing through text!
   */
  private drawShaftLandingsAndHoist(
    ctx: CanvasRenderingContext2D,
    maxWorldY: number,
    viewTopY: number,
    viewBottomY: number,
  ): void {
    const visTop = Math.max(SURFACE_H, viewTopY - 40);
    const shaftBot = Math.min(maxWorldY, viewBottomY + 40);

    // 5. 3D beveled iron shaft-landing lintels + recessed bronze floor medallions (viewport-culled!)
    for (let i = 0; i < UNDERGROUND_FLOORS.length; i += 1) {
      const id = UNDERGROUND_FLOORS[i];
      const y = SURFACE_H + i * FLOOR_STRIDE;
      if (y > maxWorldY) break;
      if (y + 38 < visTop || y - GIRDER_H - 12 > shaftBot) continue;
      const isArrived = Math.abs(this.elevatorY - FLOOR_RECTS[id].elevatorY) < 28;

      // Cast drop shadow below shaft lintel
      const lintelSh = ctx.createLinearGradient(0, y, 0, y + 14);
      lintelSh.addColorStop(0, "rgba(0, 0, 0, 0.65)");
      lintelSh.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = lintelSh;
      ctx.fillRect(SHAFT_X, y, SHAFT_W, 14);

      // 3D beveled cast-iron landing beam (continuous with room girder!)
      const lg = ctx.createLinearGradient(0, y - GIRDER_H, 0, y);
      lg.addColorStop(0, "#4c4138");
      lg.addColorStop(0.18, "#2d2520");
      lg.addColorStop(0.82, "#1c1613");
      lg.addColorStop(1, "#0d0a08");
      ctx.fillStyle = lg;
      ctx.fillRect(SHAFT_X, y - GIRDER_H, SHAFT_W, GIRDER_H);

      // Crisp metallic top specular bevel
      ctx.fillStyle = "rgba(232, 198, 138, 0.28)";
      ctx.fillRect(SHAFT_X, y - GIRDER_H, SHAFT_W, 1.5);

      // Recessed die-cast bronze floor medallion plate centered on landing beam (clear gap below M1 hoist pulley)
      const mw = 56;
      const mh = 15;
      const mx = SHAFT_X + (SHAFT_W - mw) / 2;
      const my = i === 0 ? SURFACE_H + 30 : y - GIRDER_H + 1.5;
      const mg = ctx.createLinearGradient(0, my, 0, my + mh);
      mg.addColorStop(0, "#3a2a1c");
      mg.addColorStop(1, "#1e150e");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.roundRect(mx, my, mw, mh, 3);
      ctx.fill();
      ctx.strokeStyle = isArrived ? "rgba(247, 212, 128, 0.85)" : "rgba(198, 152, 82, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Active elevator arrival indicator LED on medallion left
      ctx.fillStyle = isArrived ? "#5ef2a0" : "rgba(214, 168, 92, 0.28)";
      ctx.beginPath();
      ctx.arc(mx + 9, my + mh / 2, isArrived ? 2.6 : 2.0, 0, Math.PI * 2);
      ctx.fill();
      if (isArrived) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const ledGlow = ctx.createRadialGradient(mx + 9, my + mh / 2, 1, mx + 9, my + mh / 2, 10);
        ledGlow.addColorStop(0, "rgba(94, 242, 160, 0.65)");
        ledGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = ledGlow;
        ctx.beginPath();
        ctx.arc(mx + 9, my + mh / 2, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = isArrived ? "#fff0c4" : "#d9b472";
      ctx.font = "600 10px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(id.toUpperCase(), mx + mw / 2 + 4, my + mh / 2 + 0.5);
    }

    // 6. Top hoist pulley assembly housing at shaft head (SURFACE_H) — skip when scrolled past
    if (viewTopY > SURFACE_H + 44) return;
    const pulleyY = SURFACE_H + 13;
    const cx = SHAFT_X + SHAFT_W / 2;
    const angle = (this.elevatorY - SURFACE_H) * 0.045;
    ctx.save();
    ctx.fillStyle = "#1c1714";
    ctx.fillRect(cx - 34, SURFACE_H, 68, 22);
    ctx.strokeStyle = "rgba(217, 164, 78, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx - 34, SURFACE_H, 68, 22);
    for (const sx of [cx - 14, cx + 14]) {
      ctx.save();
      ctx.translate(sx, pulleyY);
      ctx.rotate(angle);
      ctx.fillStyle = "#3a2a1b";
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#d9a955";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(236, 198, 128, 0.7)";
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 4; k += 1) {
        const a = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -7.5, Math.sin(a) * -7.5);
        ctx.lineTo(Math.cos(a) * 7.5, Math.sin(a) * 7.5);
        ctx.stroke();
      }
      ctx.fillStyle = "#f2cf84";
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawSurfaceCanopy(ctx: CanvasRenderingContext2D): void {
    const surfKey = this.currentSurfaceKey();
    const surfImg = this.rooms[surfKey] ?? this.rooms.surface;
    const hasDedicatedEraArt = this.era >= 2 && Boolean(this.rooms[surfKey]);
    if (surfImg) {
      // Subtle 2.5D vertical parallax shift on z-scene surface skyline while keeping bottom ground seam anchored
      const parallaxY = Math.min(12, Math.max(0, (this.camY - 435) * 0.025));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, WORLD_W, SURFACE_H);
      ctx.clip();
      ctx.drawImage(surfImg, 0, -parallaxY, WORLD_W, SURFACE_H + parallaxY);
      ctx.restore();
    }

    // Real-time 4-Phase Day-Night Atmospheric Sky (toned lightly when dedicated Era dusk/starport art is active)
    const hour = new Date().getHours();
    const isNightSky = this.nightOwlActive || hour >= 20 || hour < 6;
    const isDawn = !isNightSky && hour >= 6 && hour < 9;
    const isDusk = !isNightSky && hour >= 17 && hour < 20;

    if (!hasDedicatedEraArt && isDawn) {
      ctx.save();
      const dawnGrad = ctx.createLinearGradient(0, 0, 0, SURFACE_H);
      dawnGrad.addColorStop(0, "rgba(255, 168, 118, 0.24)");
      dawnGrad.addColorStop(0.6, "rgba(245, 206, 140, 0.12)");
      dawnGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = dawnGrad;
      ctx.fillRect(0, 0, WORLD_W, SURFACE_H);
      ctx.restore();
    } else if (!hasDedicatedEraArt && isDusk) {
      ctx.save();
      const duskGrad = ctx.createLinearGradient(0, 0, 0, SURFACE_H);
      duskGrad.addColorStop(0, "rgba(88, 42, 74, 0.34)");
      duskGrad.addColorStop(0.55, "rgba(228, 126, 62, 0.20)");
      duskGrad.addColorStop(1, "rgba(24, 14, 10, 0.08)");
      ctx.fillStyle = duskGrad;
      ctx.fillRect(0, 0, WORLD_W, SURFACE_H);
      ctx.restore();
    } else if (isNightSky) {
      ctx.save();
      const nightGrad = ctx.createLinearGradient(0, 0, 0, SURFACE_H);
      nightGrad.addColorStop(0, hasDedicatedEraArt ? "rgba(8, 12, 28, 0.26)" : "rgba(10, 16, 36, 0.56)");
      nightGrad.addColorStop(0.75, hasDedicatedEraArt ? "rgba(14, 18, 34, 0.12)" : "rgba(18, 20, 38, 0.28)");
      nightGrad.addColorStop(1, "rgba(18, 12, 10, 0.05)");
      ctx.fillStyle = nightGrad;
      ctx.fillRect(0, 0, WORLD_W, SURFACE_H);

      // Subtle twinkling stars & warm streetlamp halos
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 16; i += 1) {
        const sx = 80 + ((i * 97) % 940);
        const sy = 14 + ((i * 37) % 68);
        const tw = 0.25 + 0.45 * Math.abs(Math.sin(this.tick * 1.8 + i));
        ctx.fillStyle = `rgba(220, 240, 255, ${tw})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!hasDedicatedEraArt) {
        for (const lx of [390, 760, 1134]) {
          const g = ctx.createRadialGradient(lx, 74, 8, lx, 74, 92);
          g.addColorStop(0, "rgba(255, 204, 112, 0.24)");
          g.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(lx, 74, 92, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Physical Server-Wide Weekly Wonder Beacon Tower on Surface Left Skyline (x: 762, clickable!)
    this.drawSurfaceWonderTower(ctx);

    // Per-Era Surface Architectural Animated Accents & Monument Plaque (Era 1 -> Era 6+)
    this.drawSurfaceEraArchitecture(ctx, hasDedicatedEraArt);

    // Preserve native UE5 glowing roof sign and layer subtle live overclock light halo only
    const surfLv = this.getFloor("surface")?.level ?? 1;
    if (this.overclockMult >= 1.25 || surfLv >= 3 || this.feverActive) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const pulse = 0.16 + 0.09 * Math.sin(this.tick * (this.feverActive ? 6.0 : 3.0));
      const sx = 1134;
      const sy = 52;
      const g = ctx.createRadialGradient(sx, sy, 12, sx, sy, 104);
      g.addColorStop(
        0,
        this.feverActive
          ? `rgba(255, 212, 92, ${pulse * 1.35})`
          : this.overclockMult >= 1.75
            ? `rgba(92, 230, 255, ${pulse})`
            : `rgba(255, 214, 128, ${pulse})`,
      );
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, 104, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawSurfaceEraArchitecture(ctx: CanvasRenderingContext2D, _hasDedicatedEraArt = false): void {
    const era = this.era;
    const odRank = this.coreOverdriveRank;
    if (era <= 1 && odRank <= 0) return;

    const civ = getCivilizationStage(era);
    const pulse = 0.65 + 0.35 * Math.sin(this.tick * 2.6);
    const eraColor =
      era >= 6 ? "#ffdf78" : era === 5 ? "#b58dff" : era === 4 ? "#ff9e58" : era === 3 ? "#5ce6ff" : "#66d4ff";

    ctx.save();

    // Pure atmospheric volumetric accents ONLY (ZERO flat vector buildings/pillars/boxes!).
    // All architectural evolution comes from genuine 3A UE5 room-surface-e2..e6.webp artwork.
    if (era >= 2) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const [rx, ry, phase] of [[1264, 22, 0], [1340, 22, 0.5]] as const) {
        const ping = (this.tick * 0.65 + phase) % 1;
        ctx.strokeStyle = eraColor;
        ctx.globalAlpha = (1 - ping) * 0.52;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(rx, ry, 8 + ping * 30, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Phase 3: Era 3-4 Starship Harbor docking shuttle light-trails & Wonder-to-Orbit relay uplink
    if (era >= 3) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const shuttleCount = era >= 5 ? 3 : 2;
      for (let i = 0; i < shuttleCount; i += 1) {
        const dir = i % 2 === 0 ? 1 : -1;
        const speed = 0.048 + i * 0.016;
        const raw = ((this.tick * speed + i * 0.37) % 1 + 1) % 1;
        const u = dir === 1 ? raw : 1 - raw;
        const sx = 120 + (WORLD_W - 240) * u;
        const sy = 22 + i * 16 - Math.sin(u * Math.PI) * 14;
        const tailLen = 36 + i * 12;
        const trail = ctx.createLinearGradient(sx, sy, sx - dir * tailLen, sy + 2);
        trail.addColorStop(0, i === 1 ? "rgba(255, 224, 134, 0.78)" : "rgba(126, 238, 255, 0.76)");
        trail.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.strokeStyle = trail;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - dir * tailLen, sy + 2);
        ctx.stroke();

        const core = ctx.createRadialGradient(sx, sy, 0.8, sx, sy, 7);
        core.addColorStop(0, "#ffffff");
        core.addColorStop(0.45, i === 1 ? "rgba(255, 214, 118, 0.75)" : "rgba(116, 238, 255, 0.75)");
        core.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(sx, sy, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Phase 3: Era 5+ Orbital Station horizon telemetry arc
    if (era >= 5) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = era >= 6 ? `rgba(255, 223, 128, ${0.24 * pulse})` : `rgba(181, 141, 255, ${0.26 * pulse})`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([12, 16]);
      ctx.lineDashOffset = -(this.tick * 24) % 28;
      ctx.beginPath();
      ctx.ellipse(WORLD_W * 0.52, SURFACE_H + 185, 620, 214, 0, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    if (era >= 6 || odRank >= 5) {
      // Soft horizontally-feathered skyward golden-cyan Dyson aurora veils (ZERO hard edges)
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const ax of [360, 762, 1080]) {
        const w = 34;
        const hGrad = ctx.createLinearGradient(ax - w, 0, ax + w, 0);
        hGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
        hGrad.addColorStop(0.5, `rgba(255, 223, 128, ${0.18 * pulse})`);
        hGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = hGrad;
        ctx.fillRect(ax - w, 8, w * 2, SURFACE_H - 48);
      }
      ctx.restore();
    }

    // Crisp Craft-UI Civilization Era Monument Plaque perched cleanly on the elevator headhouse (below top HUD)
    const roman = ["I", "II", "III", "IV", "V", "VI"][era - 1] ?? String(era);
    const stageLbl = this.locale === "en" ? civ.shortEn : civ.nameZh;
    const badge =
      this.locale === "en"
        ? odRank > 0
          ? `Era ${roman} · ${stageLbl} · OC +${odRank}`
          : `Era ${roman} · ${stageLbl}`
        : odRank > 0
          ? `纪元 ${roman} · ${stageLbl} · 炉心 +${odRank}`
          : `纪元 ${roman} · ${stageLbl}`;
    ctx.font = "600 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    const bw = ctx.measureText(badge).width + 20;
    const bx = ROOM_X + 18;
    const by = 78;
    ctx.fillStyle = "rgba(18, 14, 11, 0.88)";
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 22, 6);
    ctx.fill();
    ctx.strokeStyle = eraColor;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = eraColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badge, bx + bw / 2, by + 11.5);

    ctx.restore();
  }

  private drawSurfaceWonderTower(ctx: CanvasRenderingContext2D): void {
    const p = this.wonderProgress;
    const stage: 0 | 1 | 2 | 3 | 4 = p >= 40000 ? 4 : p >= 18000 ? 3 : p >= 7500 ? 2 : p >= 2500 ? 1 : 0;
    const cx = 762;
    const baseY = SURFACE_H - 22;
    const pulse = 0.65 + 0.35 * Math.sin(this.tick * 2.8);

    const spriteKey: 1 | 2 | 3 | 4 = stage === 0 ? 1 : stage;
    const sprite = this.wonderSprites[spriteKey];

    ctx.save();

    // 1. Soft grounded contact shadow matching the UE5 surface pavement (zero hard outline)
    const shW = stage >= 3 ? 46 : stage >= 1 ? 56 : 50;
    const contact = ctx.createRadialGradient(cx, baseY + 2, 6, cx, baseY + 2, shW);
    contact.addColorStop(0, "rgba(0, 0, 0, 0.62)");
    contact.addColorStop(0.6, "rgba(0, 0, 0, 0.24)");
    contact.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = contact;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 2, shW, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Genuine 3A UE5 Textured RGBA Wonder Beacon Sprite (zero flat vector rectangles!)
    if (sprite && sprite.naturalWidth > 0) {
      const targetH = stage === 0 ? 64 : stage === 1 ? 74 : stage === 2 ? 106 : stage === 3 ? 136 : 158;
      const drawW = Math.round((sprite.naturalWidth / Math.max(1, sprite.naturalHeight)) * targetH);
      const drawX = Math.round(cx - drawW / 2);
      const drawY = Math.round(baseY - targetH + 4);

      // Subtle atmospheric skyward bloom for high-stage active beacons
      if (stage >= 3) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const apexY = drawY + 18;
        const glow = ctx.createRadialGradient(cx, apexY, 4, cx, apexY, stage === 4 ? 54 : 38);
        glow.addColorStop(0, `rgba(126, 238, 255, ${(stage === 4 ? 0.44 : 0.30) * pulse})`);
        glow.addColorStop(0.5, `rgba(255, 214, 122, ${(stage === 4 ? 0.22 : 0.14) * pulse})`);
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, apexY, stage === 4 ? 54 : 38, 0, Math.PI * 2);
        ctx.fill();

        if (stage === 4) {
          const beam = ctx.createLinearGradient(0, apexY, 0, 0);
          beam.addColorStop(0, `rgba(126, 238, 255, ${0.42 * pulse})`);
          beam.addColorStop(0.6, `rgba(255, 224, 130, ${0.18 * pulse})`);
          beam.addColorStop(1, "rgba(92, 230, 255, 0)");
          ctx.fillStyle = beam;
          ctx.fillRect(cx - 8, 0, 16, apexY);
        }
        ctx.restore();
      }

      ctx.save();
      if (stage === 0) ctx.globalAlpha = 0.84;
      ctx.drawImage(sprite, drawX, drawY, drawW, targetH);
      ctx.restore();
    }

    // 3. Crisp compact Craft-UI architectural plaque cleanly docked at base
    const label =
      this.locale === "en"
        ? stage === 0
          ? "Wonder Site"
          : `Star Wonder S${stage}/4`
        : stage === 0
          ? "奇观工地"
          : `星际奇观 S${stage}/4`;
    ctx.font = "600 10px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    const lw = ctx.measureText(label).width + 14;
    const pillY = baseY - 12;
    ctx.fillStyle = "rgba(18, 14, 11, 0.88)";
    ctx.beginPath();
    ctx.roundRect(cx - lw / 2, pillY, lw, 16, 5);
    ctx.fill();
    ctx.strokeStyle = stage >= 3 ? "rgba(126, 238, 255, 0.72)" : "rgba(232, 181, 92, 0.62)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = stage >= 3 ? "#c9f8ff" : "#ffe4a0";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, pillY + 8.5);
    ctx.restore();
  }

  private resolveRoomImage(
    id: UndergroundFloorId,
    baseTheme: RoomThemeKey,
    level: number,
  ): { img?: HTMLImageElement; dedicated: boolean } {
    const dedicatedKeys: UndergroundFloorId[] = [
      "m1",
      "b4",
      "b5",
      "b6",
      "b7",
      "b8",
      "b9",
      "b10",
      "b11",
      "b12",
      "b13",
      "b14",
      "b15",
    ];
    const ownTier = getFloorVisualTier(id, level);
    if (ownTier >= 2) {
      const tierImg = this.rooms[`${id}_t${ownTier}` as RoomKey];
      if (tierImg) return { img: tierImg, dedicated: true };
    }
    if (dedicatedKeys.includes(id)) {
      const dedicatedImg = this.rooms[id as RoomKey];
      if (dedicatedImg) return { img: dedicatedImg, dedicated: true };
    }
    const safeTheme: "b1" | "b2" | "b3" | "deep" =
      baseTheme === "b1" || baseTheme === "b2" || baseTheme === "b3" || baseTheme === "deep"
        ? baseTheme
        : "deep";
    const tier = getFloorVisualTier(id, level);
    if (tier === 3) {
      const k3 = `${safeTheme}_t3` as RoomKey;
      if (this.rooms[k3]) return { img: this.rooms[k3], dedicated: false };
    }
    if (tier >= 2) {
      const k2 = `${safeTheme}_t2` as RoomKey;
      if (this.rooms[k2]) return { img: this.rooms[k2], dedicated: false };
    }
    return { img: this.rooms[safeTheme] ?? this.rooms.b1, dedicated: false };
  }

  private drawModularFloor(ctx: CanvasRenderingContext2D, id: UndergroundFloorId, r: FloorRect): void {
    const floor = this.getFloor(id);
    const unlocked = floor ? floor.unlocked : id === "m1" || id === "b1" || id === "b2";
    const level = floor?.level ?? 1;
    const baseTheme: RoomThemeKey =
      floor?.roomTheme ?? (id === "m1" ? "m1" : id === "b1" ? "b1" : id === "b2" ? "b2" : id === "b3" ? "b3" : "deep");
    const visualTier = getFloorVisualTier(id, level);

    // 1. 3D beveled riveted structural steel I-beam girder separating each stratum
    const girder = ctx.createLinearGradient(0, r.y - GIRDER_H, 0, r.y);
    girder.addColorStop(0, "#504237");
    girder.addColorStop(0.16, "#32271f");
    girder.addColorStop(0.55, "#231b15");
    girder.addColorStop(0.88, "#16100c");
    girder.addColorStop(1, "#0b0806");
    ctx.fillStyle = girder;
    ctx.fillRect(ROOM_X - 12, r.y - GIRDER_H, ROOM_W + 24, GIRDER_H);

    // Top flange brushed-brass/steel specular lip + recessed center web groove
    ctx.fillStyle = visualTier === 3 ? "rgba(247, 212, 128, 0.36)" : "rgba(224, 186, 128, 0.24)";
    ctx.fillRect(ROOM_X - 12, r.y - GIRDER_H, ROOM_W + 24, 1.5);
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    ctx.fillRect(ROOM_X, r.y - GIRDER_H + 5, ROOM_W, 1.5);
    ctx.fillRect(ROOM_X, r.y - 4.5, ROOM_W, 1.5);

    // 3D shaded brass rivets with tiny underside cast shadow & top highlight dot
    for (let rx = ROOM_X + 20; rx < ROOM_X + ROOM_W - 8; rx += 54) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
      ctx.beginPath();
      ctx.arc(rx, r.y - GIRDER_H / 2 + 1.2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = visualTier === 3 ? "#cfa04d" : "#8e704a";
      ctx.beginPath();
      ctx.arc(rx, r.y - GIRDER_H / 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 236, 192, 0.65)";
      ctx.beginPath();
      ctx.arc(rx - 0.6, r.y - GIRDER_H / 2 - 0.7, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Native UE5 Lumen Multi-Tier Furnished Room Bay (B1-B4 T1/T2/T3 + B5-B10 Bespoke Rooms!)
    const resolved = this.resolveRoomImage(id, baseTheme, level);
    if (resolved.img) {
      ctx.drawImage(resolved.img, r.x, r.y, r.w, r.h);
    }

    // Apply fallback color tint ONLY when a B5-B10 floor is using shared theme fallback
    if (floor?.tint && !resolved.dedicated) {
      ctx.fillStyle = floor.tint;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }

    // 2b. Physical architectural 4-sided Ambient Occlusion inset shadow so room sits recessed inside bunker walls!
    const topAo = ctx.createLinearGradient(0, r.y, 0, r.y + 18);
    topAo.addColorStop(0, "rgba(0, 0, 0, 0.56)");
    topAo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = topAo;
    ctx.fillRect(r.x, r.y, r.w, 18);

    const sideAoL = ctx.createLinearGradient(r.x, 0, r.x + 22, 0);
    sideAoL.addColorStop(0, "rgba(0, 0, 0, 0.48)");
    sideAoL.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = sideAoL;
    ctx.fillRect(r.x, r.y, 22, r.h);

    const sideAoR = ctx.createLinearGradient(r.x + r.w - 22, 0, r.x + r.w, 0);
    sideAoR.addColorStop(0, "rgba(0, 0, 0, 0)");
    sideAoR.addColorStop(1, "rgba(0, 0, 0, 0.48)");
    ctx.fillStyle = sideAoR;
    ctx.fillRect(r.x + r.w - 22, r.y, 22, r.h);

    const botAo = ctx.createLinearGradient(0, r.y + r.h - 12, 0, r.y + r.h);
    botAo.addColorStop(0, "rgba(0, 0, 0, 0)");
    botAo.addColorStop(1, "rgba(0, 0, 0, 0.36)");
    ctx.fillStyle = botAo;
    ctx.fillRect(r.x, r.y + r.h - 12, r.w, 12);

    if (!unlocked && floor) {
      this.drawLockedBulkhead(ctx, r, floor);
      return;
    }

    // 3. Tier-aware volumetric god-rays, kinetic VFX & prestige architectural lighting
    this.drawFloorKineticLighting(ctx, id, r, level, visualTier, floor?.equippedChipIds.length ?? 0);

    // 3a. M1 Live AI Model Studio coders (z-mid)
    if (id === "m1") {
      this.residents.drawModelCodersOnM1(ctx, r, this.activeModels, this.tick);
    }

    // 3b. Living Chief Resident AI Advisor patrolling unlocked floors!
    if (this.residents.advisor && this.residents.advisor.phase !== "riding" && this.residents.advisor.floorId === id) {
      this.residents.drawAdvisor(ctx, this.tick, this.residents.advisor.vip.id === this.favoriteVipId);
    }

    // 4. Independent Living 3A Horse Crew patrolling this floor (true silhouette shadows + room-mood multiply lighting!)
    for (const res of this.residents.list) {
      if (res.phase !== "riding" && res.floorId === id) {
        this.residents.drawResident(ctx, res, this.tick, this.drillActive);
      }
    }
    if (!this.drillActive) {
      this.residents.drawSynergyBanter(ctx, id, this.synergies, this.tick);
    }

    // 4b. Elevator arrival glowing Token Supply Crate pulse sliding into the floor
    for (const sp of this.supplyPulses) {
      if (sp.floorId !== id) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, sp.life));
      const py = r.baselineY - 12;
      ctx.fillStyle = "#3a2717";
      ctx.strokeStyle = "#f5ce7d";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(sp.x - 10, py - 8, 20, 14, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#7eeeff";
      ctx.fillRect(sp.x - 5, py - 3, 10, 4);
      ctx.restore();
    }

    // 5. Active Official AI Squad VIP visiting this floor!
    if (this.residents.activeVip && this.residents.activeVip.floorId === id) {
      this.residents.drawActiveVip(ctx, this.tick, this.residents.activeVip.vip.id === this.favoriteVipId);
    }

    // 5a. Phase 2: 2.5D Foreground Structural Depth Occlusion (M1/B1/B2/B3/B4/B6/B10 pillars & ceiling frame over characters)
    const nearImg = this.roomNearImgs[id];
    if (nearImg) {
      ctx.drawImage(nearImg, r.x, r.y, r.w, r.h);
    }

    // 5a2. Phase 2/3: Dual-LED Floor Bulkhead Telemetry & Alarm Console beside the shaft doorway
    const elevProx = Math.max(0, 1 - Math.abs(this.elevatorY - r.elevatorY) / 115);
    const lampX = r.x + 11;
    const topLedY = r.y + 84;
    const statusLedY = r.y + 100;
    const floorAlert = this.drillActive
      ? this.drillTargets.find((t) => t.floorId === id)
      : this.events.find((e) => e.floorId === id);
    const hasVipHere = Boolean(this.residents.activeVip && this.residents.activeVip.floorId === id);
    const hasCrewHere = this.residents.list.some((res) => res.floorId === id);

    let statusRgb = "62, 232, 165"; // steady emerald nominal production
    let statusAlpha = 0.78;
    let statusHalo = 0;
    if (floorAlert) {
      const k = floorAlert.kind;
      statusRgb =
        k === "golden_surge" ? "255, 212, 92" : k === "steam_vent" ? "104, 236, 255" : k === "crawler_mole" ? "198, 126, 255" : "255, 82, 58";
      const strobe = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.tick * 11.0));
      statusAlpha = strobe;
      statusHalo = 0.52 * strobe;
    } else if (hasVipHere) {
      const breath = 0.62 + 0.38 * Math.sin(this.tick * 3.8);
      statusRgb = "255, 224, 134";
      statusAlpha = breath;
      statusHalo = 0.34 * breath;
    } else if (this.feverActive || this.overclockMult >= 1.5) {
      const ocPulse = 0.6 + 0.4 * Math.sin(this.tick * 5.2 + r.y * 0.01);
      statusRgb = "92, 236, 255";
      statusAlpha = ocPulse;
      statusHalo = 0.28 * ocPulse;
    } else if (!hasCrewHere && id !== "m1") {
      statusRgb = "226, 174, 92";
      statusAlpha = 0.46;
    }

    ctx.save();
    // Recessed cast-iron & brass housing plate
    ctx.fillStyle = "rgba(22, 16, 12, 0.92)";
    ctx.strokeStyle = floorAlert ? `rgba(${statusRgb}, 0.78)` : "rgba(182, 144, 88, 0.46)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(lampX - 6.5, topLedY - 7.5, 13, 31, 4);
    ctx.fill();
    ctx.stroke();

    // Top LED: Elevator Arrival Indicator
    ctx.fillStyle = elevProx > 0.25 ? `rgba(255, 226, 132, ${0.55 + elevProx * 0.45})` : "rgba(196, 146, 76, 0.24)";
    ctx.beginPath();
    ctx.arc(lampX, topLedY, 3.0, 0, Math.PI * 2);
    ctx.fill();

    // Bottom LED: Real Telemetry & Alarm Status Light
    ctx.fillStyle = `rgba(${statusRgb}, ${statusAlpha})`;
    ctx.beginPath();
    ctx.arc(lampX, statusLedY, 3.2, 0, Math.PI * 2);
    ctx.fill();

    if (elevProx > 0.18 || statusHalo > 0) {
      ctx.globalCompositeOperation = "lighter";
      if (elevProx > 0.18) {
        const lg = ctx.createRadialGradient(lampX, topLedY, 1, lampX, topLedY, 20 * elevProx + 6);
        lg.addColorStop(0, `rgba(255, 218, 122, ${0.42 * elevProx})`);
        lg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lampX, topLedY, 20 * elevProx + 6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (statusHalo > 0) {
        const sg = ctx.createRadialGradient(lampX, statusLedY, 1, lampX, statusLedY, 22);
        sg.addColorStop(0, `rgba(${statusRgb}, ${statusHalo})`);
        sg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(lampX, statusLedY, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 5b. 2x Fever Golden Overdrive room rim shimmer!
    if (this.feverActive) {
      const fp = 0.32 + 0.22 * Math.sin(this.tick * 6.5 + r.y * 0.01);
      ctx.strokeStyle = `rgba(255, 206, 86, ${fp})`;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6);
    }

    // 6. Floor HUD plaque & selection frame
    this.drawFloorPlaque(ctx, r, floor, visualTier);
  }

  private drawFloorKineticLighting(
    ctx: CanvasRenderingContext2D,
    id: UndergroundFloorId,
    r: FloorRect,
    level: number,
    visualTier: VisualTier,
    chipCount: number,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // A. Swaying volumetric ceiling god-ray cones (subtle warm/cyan depth haze across every room!)
    const lampXs =
      id === "b1"
        ? [0.27, 0.50, 0.70, 0.89]
        : id === "b2" || id === "b5" || id === "b8"
          ? [0.28, 0.54, 0.85]
          : id === "b3" || id === "b6" || id === "b10"
            ? [0.25, 0.53, 0.84]
            : [0.42, 0.76];
    const baseConeAlpha = visualTier === 3 ? 0.085 : visualTier === 2 ? 0.068 : 0.048 + Math.min(0.03, level * 0.005);
    const isCool = id === "m1" || id === "b2" || id === "b5" || id === "b8" || id === "b11" || id === "b13";
    lampXs.forEach((pctX, idx) => {
      const lx = r.x + r.w * pctX;
      const sway = Math.sin(this.tick * (0.75 + idx * 0.14) + r.y * 0.01) * 14;
      const topW = 28;
      const botW = 112 + visualTier * 16;
      const coneH = r.h * 0.74;
      const cg = ctx.createLinearGradient(lx, r.y + 18, lx + sway, r.y + 18 + coneH);
      cg.addColorStop(
        0,
        isCool ? `rgba(128, 238, 255, ${baseConeAlpha})` : `rgba(255, 218, 146, ${baseConeAlpha})`,
      );
      cg.addColorStop(
        0.55,
        isCool ? `rgba(92, 216, 255, ${baseConeAlpha * 0.35})` : `rgba(255, 198, 114, ${baseConeAlpha * 0.35})`,
      );
      cg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(lx - topW / 2, r.y + 14);
      ctx.lineTo(lx + topW / 2, r.y + 14);
      ctx.lineTo(lx + sway + botW / 2, r.y + 14 + coneH);
      ctx.lineTo(lx + sway - botW / 2, r.y + 14 + coneH);
      ctx.closePath();
      ctx.fill();
    });

    if (id === "m1") {
      // Overhead cyan fiber conduit shimmer + warm espresso corner glow
      const pulse = 0.14 + 0.08 * Math.sin(this.tick * 3.4);
      const fiberGrad = ctx.createLinearGradient(r.x + r.w * 0.35, r.y + 42, r.x + r.w * 0.85, r.y + 42);
      fiberGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
      fiberGrad.addColorStop(0.5, `rgba(92, 238, 255, ${pulse})`);
      fiberGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fiberGrad;
      ctx.fillRect(r.x + r.w * 0.34, r.y + 24, r.w * 0.56, 36);
    } else if (id === "b1") {
      // Live CRT / dual-monitor / holographic console screen pulse + animated scanline sweep
      [0.495, 0.690, 0.885].forEach((pctX, idx) => {
        const cx = r.x + r.w * pctX;
        const cy = r.y + r.h * 0.51;
        const glow = 0.12 + 0.07 * Math.sin(this.tick * (3.1 + idx * 0.7) + idx);
        const sg = ctx.createRadialGradient(cx, cy, 4, cx, cy, visualTier === 3 ? 72 : 54);
        sg.addColorStop(
          0,
          visualTier >= 2 ? `rgba(92, 238, 255, ${glow * 1.15})` : `rgba(98, 255, 178, ${glow})`,
        );
        sg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(cx, cy, visualTier === 3 ? 72 : 54, 0, Math.PI * 2);
        ctx.fill();

        // Sweeping horizontal CRT/hologram scanline bar
        const scanPhase = (this.tick * 0.65 + idx * 0.33) % 1;
        const scanY = cy - 22 + scanPhase * 42;
        ctx.fillStyle = visualTier >= 2 ? "rgba(140, 245, 255, 0.22)" : "rgba(130, 255, 195, 0.22)";
        ctx.fillRect(cx - 28, scanY, 56, 2);
      });

      // Cow Boss interactive click golden burst halo
      if (this.tick < this.bossFlashUntil) {
        const bx = r.x + r.w * 0.27;
        const by = r.y + r.h * 0.52;
        const bg = ctx.createRadialGradient(bx, by, 10, bx, by, 112);
        bg.addColorStop(0, "rgba(255, 224, 120, 0.38)");
        bg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, 112, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (id === "b2" || id === "b5" || id === "b8") {
      // Real Token-synced blinking GPU rack LED matrices
      const rate = Math.min(14, 4 + Math.log10(Math.max(1000, this.totalTokens)) * 0.8 + level * 0.5);
      const ledStep = Math.floor(this.tick * rate);
      const rackXs = visualTier === 3 ? [0.22, 0.31, 0.76, 0.85] : [0.215, 0.295, 0.405, 0.485, 0.565];
      rackXs.forEach((pctX, i) => {
        const rx = r.x + r.w * pctX;
        for (let row = 0; row < 6; row += 1) {
          if (((ledStep + i * 3 + row * 5) % 4) < 2) {
            ctx.fillStyle = (row + i) % 2 === 0 ? "rgba(88, 240, 255, 0.74)" : "rgba(255, 206, 98, 0.72)";
            ctx.fillRect(rx - 14 + (row % 3) * 11, r.y + 158 + row * 28, 6, 3);
          }
        }
      });

      if (visualTier === 3) {
        // Tier-3 Quantum Tensor Gyroscope Core: rotating plasma rings & breathing core singularity!
        const cx = r.x + r.w * 0.525;
        const cy = r.y + r.h * 0.52;
        const p = 0.20 + 0.10 * Math.sin(this.tick * 3.4);
        const cg = ctx.createRadialGradient(cx, cy, 8, cx, cy, 118);
        cg.addColorStop(0, `rgba(128, 245, 255, ${p})`);
        cg.addColorStop(0.55, `rgba(255, 214, 128, ${p * 0.42})`);
        cg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, 118, 0, Math.PI * 2);
        ctx.fill();

        for (let ring = 0; ring < 2; ring += 1) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(this.tick * (ring === 0 ? 1.15 : -0.85) + ring * 1.1);
          ctx.strokeStyle = ring === 0 ? "rgba(120, 242, 255, 0.42)" : "rgba(255, 216, 126, 0.36)";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.ellipse(0, 0, 68 - ring * 14, 24 + ring * 10, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        // Pulsing liquid-cooling reactor tank glow (T1/T2)
        for (const pctX of [0.818, 0.892]) {
          const tx = r.x + r.w * pctX;
          const ty = r.y + r.h * 0.57;
          const pulse = 0.15 + 0.09 * Math.sin(this.tick * 2.8 + pctX * 10);
          const tg = ctx.createRadialGradient(tx, ty, 6, tx, ty, 84);
          tg.addColorStop(0, id === "b8" ? `rgba(110, 255, 224, ${pulse})` : `rgba(82, 234, 255, ${pulse})`);
          tg.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(tx, ty, 84, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (id === "b3" || id === "b6" || id === "b10") {
      // Shimmering glass capsule gacha globe(s) + orbiting prismatic rainbow-gold sparkles!
      const gx = r.x + r.w * (visualTier === 2 ? 0.255 : 0.245);
      const gy = r.y + r.h * 0.50;
      const gp = 0.16 + 0.08 * Math.sin(this.tick * 3.0);
      const gg = ctx.createRadialGradient(gx, gy, 5, gx, gy, 72);
      gg.addColorStop(0, `rgba(255, 222, 152, ${gp})`);
      gg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(gx, gy, 72, 0, Math.PI * 2);
      ctx.fill();

      for (let k = 0; k < 4; k += 1) {
        const a = this.tick * 1.45 + (k * Math.PI) / 2;
        const sx = gx + Math.cos(a) * 34;
        const sy = gy + Math.sin(a * 1.3) * 24;
        const twinkle = 0.4 + 0.5 * Math.abs(Math.sin(this.tick * 3.8 + k * 1.7));
        ctx.fillStyle = k % 2 === 0 ? `rgba(255, 232, 156, ${twinkle})` : `rgba(128, 240, 255, ${twinkle})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Phase 2: B3 Alchemy rising embers & B6 cryo coolant floor mist
      if (id === "b3") {
        for (let e = 0; e < 4; e += 1) {
          const ep = (this.tick * (0.28 + e * 0.05) + e * 0.27) % 1;
          const ex = r.x + r.w * (0.58 + e * 0.055) + Math.sin(this.tick * 2.4 + e * 1.9) * 12;
          const ey = r.baselineY - 40 - ep * 168;
          ctx.fillStyle = `rgba(255, ${156 + e * 18}, 74, ${(1 - ep) * 0.48})`;
          ctx.beginPath();
          ctx.arc(ex, ey, 2.2 * (1 - ep * 0.4), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (id === "b6") {
        for (let m = 0; m < 3; m += 1) {
          const mx = r.x + ((this.tick * (18 + m * 6) + m * 380) % (r.w - 160)) + 80;
          const mg = ctx.createRadialGradient(mx, r.baselineY - 8, 8, mx, r.baselineY - 8, 128);
          mg.addColorStop(0, "rgba(116, 234, 255, 0.11)");
          mg.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.ellipse(mx, r.baselineY - 8, 128, 22, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (id === "b11" || id === "b12" || id === "b13" || id === "b14" || id === "b15") {
      // Phase 3: Bespoke High-Era Starship / Orbital / Singularity kinetic signatures per floor
      const ox = r.x + r.w * 0.50;
      const oy = r.y + r.h * 0.46;
      if (id === "b11") {
        // B11 Photonic Superconductor Array: dual high-speed cyan optical waveguide light packets
        const warpPhase = (this.tick * 150) % 140;
        ctx.strokeStyle = "rgba(96, 236, 255, 0.42)";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([32, 108]);
        ctx.lineDashOffset = -warpPhase;
        ctx.beginPath();
        ctx.moveTo(r.x + 36, r.y + 34);
        ctx.lineTo(r.x + r.w - 36, r.y + 34);
        ctx.moveTo(r.x + 36, r.baselineY + 12);
        ctx.lineTo(r.x + r.w - 36, r.baselineY + 12);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (id === "b12") {
        // B12 Antimatter Gravity Well: crimson-violet magnetic containment rings rotating in counter-phase
        const ap = 0.18 + 0.10 * Math.sin(this.tick * 3.4);
        const ag = ctx.createRadialGradient(ox, oy, 6, ox, oy, 118);
        ag.addColorStop(0, `rgba(255, 92, 168, ${ap})`);
        ag.addColorStop(0.55, `rgba(154, 92, 255, ${ap * 0.48})`);
        ag.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(ox, oy, 118, 0, Math.PI * 2);
        ctx.fill();
        for (let ring = 0; ring < 2; ring += 1) {
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(this.tick * (ring === 0 ? 1.25 : -0.95) + ring * 1.2);
          ctx.strokeStyle = ring === 0 ? "rgba(255, 112, 174, 0.44)" : "rgba(176, 126, 255, 0.38)";
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.ellipse(0, 0, 74 - ring * 14, 24 + ring * 10, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (id === "b13") {
        // B13 Warp Space Compute Dome: curved spatial-folding refraction arcs
        for (let a = 0; a < 3; a += 1) {
          const rad = 64 + a * 34 + Math.sin(this.tick * 2.1 + a) * 6;
          ctx.strokeStyle = `rgba(116, 236, 255, ${0.28 - a * 0.06})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(ox, oy + 20, rad, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        }
      } else if (id === "b14") {
        // B14 Hyperstring Compiler Bay: twin oscillating golden harmonic string waves
        for (let s = 0; s < 2; s += 1) {
          ctx.strokeStyle = s === 0 ? "rgba(255, 214, 118, 0.34)" : "rgba(255, 152, 92, 0.28)";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          for (let x = r.x + 80; x <= r.x + r.w - 80; x += 28) {
            const tNorm = (x - r.x) / r.w;
            const yWave = oy + Math.sin(tNorm * Math.PI * 4 + this.tick * (2.6 + s * 0.8) + s * 1.5) * (22 + s * 8);
            if (x === r.x + 80) ctx.moveTo(x, yWave); else ctx.lineTo(x, yWave);
          }
          ctx.stroke();
        }
      } else {
        // B15 Eternal Singularity Consensus Throne: concentric golden imperial halo + rotating crown dashes
        const sp = 0.22 + 0.10 * Math.sin(this.tick * 2.8);
        const sg = ctx.createRadialGradient(ox, oy, 8, ox, oy, 136);
        sg.addColorStop(0, `rgba(255, 226, 132, ${sp})`);
        sg.addColorStop(0.6, `rgba(120, 236, 255, ${sp * 0.35})`);
        sg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(ox, oy, 136, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(this.tick * 0.65);
        ctx.strokeStyle = "rgba(255, 226, 134, 0.42)";
        ctx.lineWidth = 2.0;
        ctx.setLineDash([16, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, 82, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Zero-G drifting stardust motes across all high-era decks
      for (let s = 0; s < 6; s += 1) {
        const sx = r.x + 90 + (((s * 187 + this.tick * (10 + s * 2)) % (r.w - 180)) + (r.w - 180)) % (r.w - 180);
        const sy = r.y + 68 + ((s * 59) % 270) + Math.sin(this.tick * 1.6 + s * 1.3) * 14;
        const sa = 0.28 + 0.36 * Math.abs(Math.sin(this.tick * 2.8 + s * 1.7));
        ctx.fillStyle = s % 2 === 0 ? `rgba(136, 244, 255, ${sa})` : `rgba(255, 224, 146, ${sa})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Deep refinery / Dyson crystal core lighting
      if (visualTier === 2) {
        // Tier-2 Laser Refinery pulsing plasma beam shimmer
        const beamPulse = 0.22 + 0.14 * Math.sin(this.tick * 14);
        const bx0 = r.x + r.w * 0.46;
        const bx1 = r.x + r.w * 0.72;
        const by = r.y + r.h * 0.56;
        ctx.strokeStyle = `rgba(255, 226, 130, ${beamPulse})`;
        ctx.lineWidth = 8 + Math.sin(this.tick * 18) * 2;
        ctx.beginPath();
        ctx.moveTo(bx0, by);
        ctx.lineTo(bx1, by);
        ctx.stroke();
      } else if (visualTier === 3) {
        // Tier-3 Dyson Crystal Core rotating golden energy rings
        const cx = r.x + r.w * 0.405;
        const cy = r.y + r.h * 0.47;
        const dp = 0.22 + 0.10 * Math.sin(this.tick * 2.9);
        const dg = ctx.createRadialGradient(cx, cy, 8, cx, cy, 128);
        dg.addColorStop(0, `rgba(255, 224, 122, ${dp})`);
        dg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(cx, cy, 128, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(this.tick * 0.75);
        ctx.strokeStyle = "rgba(255, 226, 134, 0.36)";
        ctx.lineWidth = 2.4;
        ctx.setLineDash([18, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Glowing crystal vein radiance (gold / amethyst / solar-magma) + slow mineral dust motes
      const clusters: Array<[number, number, number]> = [
        [0.72, 0.44, 76],
        [0.75, 0.70, 68],
        [0.84, 0.64, 80],
      ];
      clusters.forEach(([px, py, rad], idx) => {
        const cx = r.x + r.w * px;
        const cy = r.y + r.h * py;
        const p = 0.16 + 0.10 * Math.sin(this.tick * 2.6 + idx * 1.3);
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        cg.addColorStop(
          0,
          id === "b7" ? `rgba(198, 120, 255, ${p})` : id === "b9" ? `rgba(255, 130, 72, ${p})` : `rgba(255, 214, 96, ${p})`,
        );
        cg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      });
      if (id === "b4") {
        for (let m = 0; m < 5; m += 1) {
          const mp = (this.tick * (0.16 + m * 0.03) + m * 0.21) % 1;
          const mx = r.x + r.w * (0.64 + m * 0.06) + Math.sin(this.tick * 1.8 + m) * 14;
          const my = r.baselineY - 26 - mp * 190;
          ctx.fillStyle = `rgba(255, 224, 126, ${Math.sin(mp * Math.PI) * 0.44})`;
          ctx.beginPath();
          ctx.arc(mx, my, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Phase 2: Active Floor Hazard / Event Side-Pillar & Ceiling Alert Beacons (visible below Drill HUD!)
    const activeDrill = this.drillActive ? this.drillTargets.find((t) => t.floorId === id) : undefined;
    const activeEvt = !this.drillActive ? this.events.find((e) => e.floorId === id) : undefined;
    if (activeDrill || activeEvt) {
      const alertKind = activeDrill ? activeDrill.kind : activeEvt!.kind;
      const alertRgb =
        alertKind === "golden_surge"
          ? "255, 212, 92"
          : alertKind === "steam_vent"
            ? "104, 236, 255"
            : alertKind === "crawler_mole"
              ? "198, 126, 255"
              : "255, 82, 58";
      const strobe = 0.55 + 0.45 * Math.sin(this.tick * 7.5);

      // Twin eye-level pillar hazard beacons + inward volumetric cones (always visible below top Stress Drill HUD)
      const beaconY = r.y + 132;
      for (const side of [-1, 1] as const) {
        const bx = side === -1 ? r.x + 34 : r.x + r.w - 34;
        const inward = -side;
        const halo = ctx.createRadialGradient(bx, beaconY, 4, bx, beaconY, 56);
        halo.addColorStop(0, `rgba(${alertRgb}, ${0.58 * strobe})`);
        halo.addColorStop(0.45, `rgba(${alertRgb}, ${0.22 * strobe})`);
        halo.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(bx, beaconY, 56, 0, Math.PI * 2);
        ctx.fill();

        const cone = ctx.createLinearGradient(bx, beaconY, bx + inward * 240, beaconY + 60);
        cone.addColorStop(0, `rgba(${alertRgb}, ${0.26 * strobe})`);
        cone.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(bx, beaconY - 10);
        ctx.lineTo(bx + inward * 240, beaconY - 58);
        ctx.lineTo(bx + inward * 240, beaconY + 110);
        ctx.lineTo(bx, beaconY + 10);
        ctx.closePath();
        ctx.fill();

        // Crisp bright beacon core
        ctx.fillStyle = `rgba(${alertRgb}, ${0.72 + 0.28 * strobe})`;
        ctx.beginPath();
        ctx.arc(bx, beaconY, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // High-level prestige architectural conduits (T2 cyan-gold shimmer, T3 imperial gold overdrive)
    if (visualTier >= 2 || level >= 6) {
      const pulse = 0.45 + 0.25 * Math.sin(this.tick * 3.0 + r.y * 0.01);
      ctx.fillStyle =
        visualTier === 3 || level >= 9
          ? `rgba(255, 214, 102, ${pulse * 0.75})`
          : `rgba(92, 230, 255, ${pulse * 0.58})`;
      ctx.fillRect(r.x + 14, r.y + 1.5, r.w - 28, 2);
      ctx.fillRect(r.x + 14, r.y + r.h - 3, r.w - 28, 2);
    }

    // Active chip indicator dots on upper girder when floor boost chips are slotted
    if (chipCount > 0) {
      for (let c = 0; c < chipCount; c += 1) {
        const cx = r.x + r.w - 28 - c * 18;
        ctx.fillStyle = "#5ce6ff";
        ctx.beginPath();
        ctx.arc(cx, r.y + 44, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawLockedBulkhead(ctx: CanvasRenderingContext2D, r: FloorRect, floor: BunkerFloorState): void {
    const isHovered = this.hoveredFloor === floor.id;
    const isEraSealed = Boolean(floor.eraLocked || (floor.minEra ?? 1) > this.era);
    const minEra = floor.minEra ?? 1;
    const roman = ["I", "II", "III", "IV", "V", "VI"][minEra - 1] ?? String(minEra);

    const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    if (isEraSealed) {
      g.addColorStop(0, "rgba(18, 14, 34, 0.90)");
      g.addColorStop(0.5, "rgba(28, 20, 48, 0.94)");
      g.addColorStop(1, "rgba(14, 11, 26, 0.96)");
    } else {
      g.addColorStop(0, "rgba(22, 17, 14, 0.90)");
      g.addColorStop(0.5, "rgba(32, 24, 19, 0.93)");
      g.addColorStop(1, "rgba(18, 13, 10, 0.95)");
    }
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    ctx.strokeStyle = isEraSealed ? "rgba(154, 116, 255, 0.22)" : "rgba(118, 90, 64, 0.25)";
    ctx.lineWidth = 1.4;
    for (let gx = r.x + 158; gx < r.x + r.w; gx += 158) {
      ctx.beginPath();
      ctx.moveTo(gx, r.y);
      ctx.lineTo(gx, r.y + r.h);
      ctx.stroke();
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, 8);
    ctx.rect(r.x, r.y + r.h - 8, r.w, 8);
    ctx.clip();
    ctx.fillStyle = isEraSealed ? "#1a1430" : "#241b14";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = isEraSealed ? "#9b74ff" : "#c98f28";
    for (let sx = r.x - 24; sx < r.x + r.w + 24; sx += 28) {
      ctx.beginPath();
      ctx.moveTo(sx, r.y);
      ctx.lineTo(sx + 14, r.y);
      ctx.lineTo(sx + 6, r.y + 8);
      ctx.lineTo(sx - 8, r.y + 8);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx, r.y + r.h - 8);
      ctx.lineTo(sx + 14, r.y + r.h - 8);
      ctx.lineTo(sx + 6, r.y + r.h);
      ctx.lineTo(sx - 8, r.y + r.h);
      ctx.fill();
    }
    ctx.restore();

    const pw = isEraSealed ? 440 : 390;
    const ph = 72;
    const px = r.x + (r.w - pw) / 2;
    const py = r.y + (r.h - ph) / 2;
    ctx.fillStyle = isEraSealed
      ? isHovered
        ? "rgba(44, 30, 74, 0.96)"
        : "rgba(26, 18, 44, 0.95)"
      : isHovered
        ? "rgba(56, 40, 26, 0.96)"
        : "rgba(34, 25, 18, 0.95)";
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 10);
    ctx.fill();
    ctx.strokeStyle = isEraSealed
      ? isHovered
        ? "#d4b8ff"
        : "rgba(167, 130, 255, 0.78)"
      : isHovered
        ? "#f5ce7d"
        : "rgba(217, 164, 78, 0.72)";
    ctx.lineWidth = isHovered ? 2.2 : 1.5;
    ctx.stroke();

    this.drawLockGlyph(ctx, px + 32, py + ph / 2, isEraSealed ? "#c4a3ff" : "#e8bc68");

    const i18n = createBunkerI18n(this.locale);
    const flText = i18n.floorText({
      id: floor.id,
      code: floor.code,
      name: floor.name,
      subtitle: "",
      tierName: floor.tierName,
      level: floor.level,
    });
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = isEraSealed ? "#f3e8ff" : "#faecd0";
    ctx.font = "600 17px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    ctx.fillText(
      isEraSealed
        ? this.locale === "en"
          ? `Era ${roman} Seal · ${flText.code} ${flText.name}`
          : `纪元 ${roman} 飞升封印 · ${flText.code} ${flText.name}`
        : `${flText.code} ${flText.name}`,
      px + 56,
      py + 25,
    );
    ctx.fillStyle = isEraSealed ? "#c7b2f5" : "#d9c298";
    ctx.font = "400 13px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    ctx.fillText(
      isEraSealed
        ? this.locale === "en"
          ? `Ascend to Era ${minEra} to excavate · Base +${floor.yieldPerLevel}/h`
          : `需先飞升至纪元 ${minEra} 开放掘进  基础产出 +${floor.yieldPerLevel}/时`
        : this.locale === "en"
          ? `Tap to dig (${floor.discountedUnlockCost} TC) · Base +${floor.yieldPerLevel}/h`
          : `点击开挖 ${floor.discountedUnlockCost} 词元币  基础产出 +${floor.yieldPerLevel}/时`,
      px + 56,
      py + 48,
    );
  }

  private drawFloorPlaque(
    ctx: CanvasRenderingContext2D,
    r: FloorRect,
    floor: BunkerFloorState | undefined,
    visualTier: VisualTier,
  ): void {
    if (!floor) return;
    const isSelected = this.selectedFloor === floor.id;
    const isHovered = this.hoveredFloor === floor.id;

    if (isSelected || isHovered) {
      const pulse = 0.72 + Math.sin(this.tick * 3.8) * 0.28;
      ctx.save();
      ctx.strokeStyle = isSelected
        ? `rgba(248, 212, 132, ${(0.55 + pulse * 0.35).toFixed(2)})`
        : "rgba(245, 206, 125, 0.34)";
      ctx.lineWidth = isSelected ? 1.6 : 1.1;
      ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);

      // Architectural brass corner brackets (zero visual clutter, tactile 3A lock-on)
      const bl = isSelected ? 22 : 14;
      ctx.strokeStyle = isSelected ? "#ffe6a3" : "rgba(245, 206, 125, 0.78)";
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.lineCap = "square";
      const x1 = r.x + 3;
      const y1 = r.y + 3;
      const x2 = r.x + r.w - 3;
      const y2 = r.y + r.h - 3;
      ctx.beginPath();
      ctx.moveTo(x1, y1 + bl); ctx.lineTo(x1, y1); ctx.lineTo(x1 + bl, y1);
      ctx.moveTo(x2 - bl, y1); ctx.lineTo(x2, y1); ctx.lineTo(x2, y1 + bl);
      ctx.moveTo(x1, y2 - bl); ctx.lineTo(x1, y2); ctx.lineTo(x1 + bl, y2);
      ctx.moveTo(x2 - bl, y2); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 - bl);
      ctx.stroke();
      ctx.restore();
    }

    const t = this.getTransform();
    const viewLeftX = -t.offsetX / t.scale;
    const badgeX = Math.max(r.x + 12, Math.min(r.x + r.w - 260, viewLeftX + 10));

    // Brushed bronze left badge + distinct visual evolution tier pill (T1 / T2 / T3)
    const i18n = createBunkerI18n(this.locale);
    const flText = i18n.floorText({
      id: floor.id,
      code: floor.code,
      name: floor.name,
      subtitle: "",
      tierName: floor.tierName,
      level: floor.level,
    });
    const tierTag = localizeVisualTierText(visualTier, this.locale);
    const badge = `${flText.code} Lv.${floor.level} ${flText.tierName}`;
    ctx.font = "600 13px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    const textW = ctx.measureText(badge).width;
    ctx.font = "600 10.5px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    const pillW = ctx.measureText(tierTag).width + 12;
    const bw = textW + pillW + 28;

    const bgGrad = ctx.createLinearGradient(0, r.y + 10, 0, r.y + 36);
    bgGrad.addColorStop(0, "rgba(20, 19, 22, 0.90)");
    bgGrad.addColorStop(1, "rgba(12, 12, 14, 0.92)");
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.roundRect(badgeX, r.y + 10, bw, 26, 7);
    ctx.fill();
    ctx.strokeStyle = isSelected ? "#f3d79b" : visualTier === 3 ? "rgba(243, 215, 155, 0.62)" : "rgba(230, 193, 122, 0.36)";
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.font = "600 13px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    ctx.fillStyle = "#faecd0";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(badge, badgeX + 10, r.y + 23.5);

    const pillX = badgeX + 16 + textW;
    ctx.fillStyle =
      visualTier === 3
        ? "rgba(245, 194, 78, 0.26)"
        : visualTier === 2
          ? "rgba(92, 230, 255, 0.20)"
          : "rgba(217, 164, 78, 0.14)";
    ctx.beginPath();
    ctx.roundRect(pillX, r.y + 14.5, pillW, 17, 4);
    ctx.fill();
    ctx.strokeStyle =
      visualTier === 3
        ? "rgba(255, 218, 128, 0.72)"
        : visualTier === 2
          ? "rgba(92, 230, 255, 0.65)"
          : "rgba(217, 164, 78, 0.42)";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.font = "600 10.5px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    ctx.fillStyle = visualTier === 3 ? "#ffe596" : visualTier === 2 ? "#8ef0ff" : "#dfc08c";
    ctx.textAlign = "center";
    ctx.fillText(tierTag, pillX + pillW / 2, r.y + 23.5);

    // Right status plaque
    ctx.font = "600 13px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    const status =
      this.locale === "en"
        ? floor.nextUpgradeCost !== null
          ? `+${floor.effectiveYield}/h  Up ${floor.nextUpgradeCost}`
          : `+${floor.effectiveYield}/h  MAX Lv.${floor.maxLevel}`
        : floor.nextUpgradeCost !== null
          ? `产出 +${floor.effectiveYield}/时  升级 ${floor.nextUpgradeCost}`
          : `产出 +${floor.effectiveYield}/时  满级 Lv.${floor.maxLevel}`;
    const sw = ctx.measureText(status).width + 22;
    ctx.fillStyle = bgGrad;
    ctx.beginPath();
    ctx.roundRect(r.x + r.w - sw - 14, r.y + 10, sw, 26, 6);
    ctx.fill();
    ctx.strokeStyle = floor.nextUpgradeCost !== null ? "rgba(217, 164, 78, 0.58)" : "rgba(92, 230, 255, 0.75)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = floor.nextUpgradeCost !== null ? "#ffe09a" : "#7eeeff";
    ctx.textAlign = "center";
    ctx.fillText(status, r.x + r.w - sw / 2 - 14, r.y + 23.5);
  }

  private drawElevatorHoistCables(ctx: CanvasRenderingContext2D, viewTopY: number, viewBottomY: number): void {
    const cx = SHAFT_X + SHAFT_W / 2;
    const drawY = this.elevatorY + this.elevatorBounce;
    const cageH = 212;
    const cageTop = drawY - cageH / 2;
    const cableStartY = Math.max(SURFACE_H + 13, viewTopY - 24);
    const cableEndY = Math.min(cageTop + 14, viewBottomY + 24);
    if (cableEndY <= cableStartY) return;

    ctx.save();
    const cablePhase = (this.elevatorY * 0.25) % 10;
    for (const ox of [-11, 0, 11]) {
      ctx.strokeStyle = ox === 0 ? "rgba(182, 168, 146, 0.62)" : "rgba(146, 134, 118, 0.48)";
      ctx.lineWidth = ox === 0 ? 2.1 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + ox, cableStartY);
      ctx.lineTo(cx + ox, cableEndY);
      ctx.stroke();

      // Subtle traveling metallic glint along moving hoist wire
      ctx.strokeStyle = "rgba(255, 224, 164, 0.28)";
      ctx.setLineDash([4, 12]);
      ctx.lineDashOffset = -cablePhase;
      ctx.beginPath();
      ctx.moveTo(cx + ox, cableStartY);
      ctx.lineTo(cx + ox, cableEndY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawIndependentBrassElevator(ctx: CanvasRenderingContext2D, viewTopY: number, viewBottomY: number): void {
    const cx = SHAFT_X + SHAFT_W / 2;
    const drawY = this.elevatorY + this.elevatorBounce;
    const cageH = 212;
    const cageW = 122;
    const cageTop = drawY - cageH / 2;
    const cageLeft = cx - cageW / 2;
    const cageRight = cx + cageW / 2;
    const cageFloorY = cageTop + cageH * 0.942; // exact brass deck bottom of elevator-cage.webp!
    const leftRailX = SHAFT_X + 12;
    const rightRailX = SHAFT_X + SHAFT_W - 12;

    const cageVisible = cageTop + cageH + 80 >= viewTopY && cageTop - 80 <= viewBottomY;
    if (!cageVisible) return;

    ctx.save();

    // 2. Warm volumetric downward + ambient brass lantern spill onto shaft rails & dark iron walls
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createRadialGradient(cx, drawY - 12, 14, cx, drawY + 18, 132);
    glow.addColorStop(0, "rgba(255, 214, 128, 0.28)");
    glow.addColorStop(0.55, "rgba(255, 184, 88, 0.10)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, drawY + 6, 132, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Soft diffused radial shadow directly under brass cage base (ZERO hard dark rectangle!)
    const underShadow = ctx.createRadialGradient(cx, cageFloorY + 6, 6, cx, cageFloorY + 14, 58);
    underShadow.addColorStop(0, "rgba(0, 0, 0, 0.58)");
    underShadow.addColorStop(0.58, "rgba(0, 0, 0, 0.22)");
    underShadow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = underShadow;
    ctx.beginPath();
    ctx.ellipse(cx, cageFloorY + 10, 56, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4. Sleek dark cast-iron rail guide-shoe clamps locking the brass cage to the twin shaft rails
    for (const shoeY of [cageTop + 56, cageFloorY - 24]) {
      for (const isLeft of [true, false]) {
        const bx = isLeft ? leftRailX - 1 : cageRight - 3;
        const bw = isLeft ? cageLeft - leftRailX + 5 : rightRailX - cageRight + 4;
        const bg = ctx.createLinearGradient(0, shoeY - 4, 0, shoeY + 4);
        bg.addColorStop(0, "#433b35");
        bg.addColorStop(0.5, "#231e1b");
        bg.addColorStop(1, "#120f0d");
        ctx.fillStyle = bg;
        ctx.fillRect(bx, shoeY - 4, bw, 8);
        ctx.fillStyle = "rgba(218, 178, 108, 0.34)";
        ctx.fillRect(bx, shoeY - 4, bw, 1);
      }
    }

    // 5. Recessed dark-iron base skid subtly tucked behind cage floor perspective (no protruding 2D springs!)
    const chGrad = ctx.createLinearGradient(0, cageFloorY - 5, 0, cageFloorY + 4);
    chGrad.addColorStop(0, "#3b2c1e");
    chGrad.addColorStop(0.5, "#201914");
    chGrad.addColorStop(1, "rgba(14, 10, 8, 0)");
    ctx.fillStyle = chGrad;
    ctx.beginPath();
    ctx.roundRect(cx - cageW * 0.44, cageFloorY - 5, cageW * 0.88, 9, 3);
    ctx.fill();

    // 6. Native UE5 Pre-Lit Brass Elevator Cage sprite
    if (this.elevatorCageImg) {
      ctx.drawImage(this.elevatorCageImg, cageLeft, cageTop, cageW, cageH);
    }

    // 7. Riding 3A Horse Crew & Chief AI Advisor inside the brass cage
    for (const r of this.residents.list) {
      if (r.phase === "riding") {
        ctx.save();
        ctx.globalAlpha = 0.94;
        this.residents.drawResident(ctx, { ...r, x: cx, y: cageFloorY - 8 }, this.tick);
        ctx.restore();
      }
    }
    if (this.residents.advisor && this.residents.advisor.phase === "riding") {
      ctx.save();
      ctx.globalAlpha = 0.96;
      this.residents.drawAdvisor(ctx, this.tick, false, { x: cx, y: cageFloorY - 8 });
      ctx.restore();
    }
    ctx.restore();
  }

  private drawFloorMorphWaves(ctx: CanvasRenderingContext2D): void {
    if (this.morphWaves.length === 0 && this.shockRings.length === 0 && this.lightBeams.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // 1. Rising vertical volumetric architectural construction pillars
    for (const beam of this.lightBeams) {
      if (beam.progress < 0) continue;
      const r = FLOOR_RECTS[beam.floorId];
      const p = Math.min(1, beam.progress);
      const alpha = Math.sin(p * Math.PI) * 0.36;
      if (alpha <= 0.01) continue;
      const riseH = r.h * Math.min(1, p * 1.65);
      const g = ctx.createLinearGradient(0, r.y + r.h, 0, r.y + r.h - riseH);
      const rgb = beam.color === "#7eeeff" || beam.color === "#5ce6ff" ? "118, 238, 255" : "255, 222, 134";
      g.addColorStop(0, `rgba(${rgb}, ${alpha.toFixed(3)})`);
      g.addColorStop(0.6, `rgba(${rgb}, ${(alpha * 0.45).toFixed(3)})`);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(beam.x - beam.w * 0.5, r.y + r.h - riseH, beam.w, riseH);
    }

    // 2. Diagonal golden/cyan morph sweep waves
    for (const wave of this.morphWaves) {
      const r = FLOOR_RECTS[wave.floorId];
      const p = wave.progress;
      const alpha = Math.max(0, 1 - Math.abs(p - 0.35) * 1.45) * 0.65;
      if (alpha <= 0.01) continue;

      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();

      const sweepX = r.x - 160 + p * (r.w + 320);
      const sg = ctx.createLinearGradient(sweepX - 130, 0, sweepX + 130, 0);
      sg.addColorStop(0, "rgba(0, 0, 0, 0)");
      sg.addColorStop(0.5, wave.color === "#5ce6ff" ? `rgba(126, 238, 255, ${alpha})` : `rgba(255, 224, 134, ${alpha})`);
      sg.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(sweepX - 95, r.y);
      ctx.lineTo(sweepX + 135, r.y);
      ctx.lineTo(sweepX + 55, r.y + r.h);
      ctx.lineTo(sweepX - 175, r.y + r.h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = wave.color === "#5ce6ff" ? `rgba(126, 238, 255, ${alpha})` : `rgba(255, 220, 128, ${alpha})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
      ctx.restore();
    }

    // 3. Expanding radial shockwave rings
    for (const ring of this.shockRings) {
      if (ring.progress < 0) continue;
      const p = Math.min(1, ring.progress);
      const eased = 1 - Math.pow(1 - p, 3);
      const rad = 18 + eased * ring.maxR;
      const alpha = (1 - p) * 0.72;
      if (alpha <= 0.01) continue;
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(1, ring.lineWidth * (1 - p * 0.65));
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawLockGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string): void {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.arc(cx, cy - 5, 5.5, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(cx - 8, cy - 4, 16, 12, 2.5);
    ctx.stroke();
    ctx.restore();
  }

  private drawEventGlyph(ctx: CanvasRenderingContext2D, kind: BunkerEventKind, cx: number, cy: number): void {
    ctx.save();
    ctx.strokeStyle = "#f5ce7d";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (kind === "steam_vent") {
      for (const ox of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.moveTo(cx + ox, cy + 7);
        ctx.quadraticCurveTo(cx + ox - 2.5, cy, cx + ox, cy - 7);
        ctx.stroke();
      }
    } else if (kind === "feed_coffee") {
      ctx.beginPath();
      ctx.roundRect(cx - 7, cy - 4, 11, 10, 2);
      ctx.moveTo(cx + 4, cy - 2);
      ctx.arc(cx + 4, cy + 1, 3, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
    } else if (kind === "mine_crystal") {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 9);
      ctx.lineTo(cx + 7, cy - 1);
      ctx.lineTo(cx, cy + 9);
      ctx.lineTo(cx - 7, cy - 1);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === "overload_429") {
      ctx.strokeStyle = "#ff7878";
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy - 9);
      ctx.lineTo(cx - 5, cy + 1);
      ctx.lineTo(cx + 1, cy + 1);
      ctx.lineTo(cx - 2, cy + 9);
      ctx.lineTo(cx + 6, cy - 1);
      ctx.lineTo(cx, cy - 1);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === "crawler_mole") {
      ctx.strokeStyle = "#8ef0ff";
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.moveTo(cx - 9, cy - 4);
      ctx.lineTo(cx - 5, cy - 2);
      ctx.moveTo(cx + 9, cy - 4);
      ctx.lineTo(cx + 5, cy - 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 1);
      ctx.lineTo(cx - 5, cy - 7);
      ctx.lineTo(cx - 1, cy - 3);
      ctx.lineTo(cx + 1, cy - 3);
      ctx.lineTo(cx + 5, cy - 7);
      ctx.lineTo(cx + 7, cy + 1);
      ctx.arc(cx, cy + 1, 7, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, viewTopY: number, viewBottomY: number): void {
    ctx.save();
    for (const p of this.particles) {
      if (p.y < viewTopY - 60 || p.y > viewBottomY + 60) continue;
      const ratio = p.kind === "dust" ? 1 : Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = p.alpha * ratio;
      if (p.kind === "sleep") {
        ctx.font = `600 ${Math.round(p.r + (1 - ratio) * 4)}px 'PingFang SC', 'Microsoft YaHei UI', sans-serif`;
        ctx.fillStyle = p.color;
        ctx.textAlign = "center";
        ctx.fillText("Z", p.x, p.y);
      } else if (p.kind === "bubble") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
        ctx.beginPath();
        ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === "diamond") {
        const s = p.r * (0.65 + ratio * 0.45);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s);
        ctx.lineTo(p.x + s * 0.55, p.y);
        ctx.lineTo(p.x, p.y + s);
        ctx.lineTo(p.x - s * 0.55, p.y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private spawnDrillShatter(kind: string, x: number, y: number, color: string, size: number): void {
    if (kind !== "overload_429" && kind !== "steam_vent" && kind !== "crawler_mole" && kind !== "golden_surge") return;
    if (!this.drillSprites[kind]) return;
    this.drillShatters.push({
      kind,
      x,
      y,
      age: 0,
      hitStopDur: 0.085,
      shatterDur: 0.34,
      color,
      size,
    });
  }

  private drawDrillShatters(ctx: CanvasRenderingContext2D, viewTopY: number, viewBottomY: number): void {
    ctx.save();
    for (const sh of this.drillShatters) {
      if (sh.y < viewTopY - 110 || sh.y > viewBottomY + 110) continue;
      const img = this.drillSprites[sh.kind];
      if (!img) continue;
      if (sh.age < sh.hitStopDur) {
        // Frame 2: crisp fracture hit-stop flash + additive core burst
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const fg = ctx.createRadialGradient(sh.x, sh.y, 4, sh.x, sh.y, sh.size * 0.72);
        fg.addColorStop(0, "rgba(255, 248, 212, 0.82)");
        fg.addColorStop(0.55, sh.color);
        fg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, sh.size * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        const drawSz = sh.size * 1.12;
        ctx.drawImage(
          img,
          2 * DRILL_SPRITE_CELL,
          0,
          DRILL_SPRITE_CELL,
          DRILL_SPRITE_CELL,
          sh.x - drawSz / 2,
          sh.y - drawSz / 2,
          drawSz,
          drawSz,
        );
      } else {
        // Frame 3: expanding solid brass/crystal shatter debris burst
        const p = Math.min(1, (sh.age - sh.hitStopDur) / sh.shatterDur);
        const drawSz = sh.size * (0.98 + p * 0.46);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p * 0.78);
        ctx.drawImage(
          img,
          3 * DRILL_SPRITE_CELL,
          0,
          DRILL_SPRITE_CELL,
          DRILL_SPRITE_CELL,
          sh.x - drawSz / 2,
          sh.y - drawSz / 2,
          drawSz,
          drawSz,
        );
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawEventBubbles(ctx: CanvasRenderingContext2D, viewTopY: number, viewBottomY: number): void {
    ctx.save();
    for (const ev of this.events) {
      if (ev.y < viewTopY - 90 || ev.y > viewBottomY + 90) continue;
      const isCrisis = ev.kind === "overload_429" || ev.kind === "crawler_mole";
      const bob = Math.sin(this.tick * (isCrisis ? 7.2 : 4.8) + ev.id) * 4;
      const y = ev.y + bob;
      const smashSprite =
        ev.kind === "overload_429" || ev.kind === "steam_vent" || ev.kind === "crawler_mole"
          ? this.drillSprites[ev.kind]
          : undefined;
      if (smashSprite) {
        const col = Math.floor(this.tick * 5.2 + ev.id) % 2;
        const glowColor =
          ev.kind === "steam_vent"
            ? "rgba(92, 230, 255, 0.34)"
            : ev.kind === "crawler_mole"
              ? "rgba(245, 178, 72, 0.34)"
              : "rgba(255, 92, 72, 0.38)";
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(ev.x, y, 6, ev.x, y, 48);
        g.addColorStop(0, glowColor);
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ev.x, y, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        const sz = 78;
        ctx.drawImage(
          smashSprite,
          col * DRILL_SPRITE_CELL,
          0,
          DRILL_SPRITE_CELL,
          DRILL_SPRITE_CELL,
          ev.x - sz / 2,
          y - sz / 2,
          sz,
          sz,
        );
      } else {
        const pulseR = 28 + Math.sin(this.tick * (isCrisis ? 8.5 : 5.2)) * 5;
        ctx.fillStyle = isCrisis ? "rgba(255, 92, 92, 0.28)" : "rgba(245, 206, 125, 0.22)";
        ctx.beginPath();
        ctx.arc(ev.x, y, pulseR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isCrisis ? "rgba(42, 16, 16, 0.95)" : "rgba(30, 21, 15, 0.94)";
        ctx.beginPath();
        ctx.arc(ev.x, y, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isCrisis ? "#ff7878" : "#f2c66d";
        ctx.lineWidth = 2.2;
        ctx.stroke();

        this.drawEventGlyph(ctx, ev.kind, ev.x, y);
      }

      const cap = `${ev.label} ${ev.rewardText}`;
      ctx.font = "600 12px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const cw = ctx.measureText(cap).width + 16;
      const capTop = smashSprite ? y + 36 : y + 25;
      ctx.fillStyle = "rgba(26, 18, 13, 0.94)";
      ctx.beginPath();
      ctx.roundRect(ev.x - cw / 2, capTop, cw, 22, 6);
      ctx.fill();
      ctx.strokeStyle = isCrisis ? "rgba(255, 126, 108, 0.78)" : "rgba(217, 164, 78, 0.72)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = "#faecd0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cap, ev.x, capTop + 11.5);
    }
    ctx.restore();
  }

  private drawDrillTargets(ctx: CanvasRenderingContext2D, viewTopY: number, viewBottomY: number): void {
    ctx.save();
    for (const t of this.drillTargets) {
      if (t.y < viewTopY - 90 || t.y > viewBottomY + 90) continue;
      const age = this.tick - t.spawnedAt;
      const remainRatio = Math.max(0, Math.min(1, 1 - age / t.duration));
      const pop = age < 0.15 ? 0.55 + (age / 0.15) * 0.45 : 1 + Math.sin(this.tick * 11 + t.id) * 0.04;
      const smashSprite = this.drillSprites[t.kind];
      let pillOffsetY = 0;

      if (smashSprite) {
        const col = Math.floor(this.tick * 5.8 + t.id) % 2;
        const hoverY = Math.sin(this.tick * 6.8 + t.id) * 3.8;
        const sz = (t.kind === "golden_surge" ? 96 : 92) * pop;
        const auraColor =
          t.kind === "golden_surge"
            ? "rgba(255, 218, 102, 0.42)"
            : t.kind === "steam_vent"
              ? "rgba(92, 230, 255, 0.36)"
              : t.kind === "crawler_mole"
                ? "rgba(245, 178, 72, 0.36)"
                : col === 1
                  ? "rgba(255, 118, 56, 0.44)"
                  : "rgba(255, 72, 72, 0.32)";

        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(t.x, t.y + hoverY, 8, t.x, t.y + hoverY, 56 * pop);
        g.addColorStop(0, auraColor);
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(t.x, t.y + hoverY, 56 * pop, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.drawImage(
          smashSprite,
          col * DRILL_SPRITE_CELL,
          0,
          DRILL_SPRITE_CELL,
          DRILL_SPRITE_CELL,
          t.x - sz / 2,
          t.y - sz / 2 + hoverY,
          sz,
          sz,
        );

        // Crisp countdown ring around the 3A sprite
        ctx.strokeStyle = t.color;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(t.x, t.y + hoverY, 44 * pop, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remainRatio);
        ctx.stroke();
        pillOffsetY = 47 * pop;
      } else {
        const r = (t.kind === "golden_surge" ? 30 : 27) * pop;

        // Outer danger glow
        ctx.fillStyle = t.kind === "golden_surge" ? "rgba(255, 216, 102, 0.28)" : "rgba(255, 92, 92, 0.24)";
        ctx.beginPath();
        ctx.arc(t.x, t.y, r + 9, 0, Math.PI * 2);
        ctx.fill();

        // Core disc
        ctx.fillStyle = "rgba(26, 14, 14, 0.96)";
        ctx.beginPath();
        ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Countdown progress ring
        ctx.strokeStyle = t.color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(t.x, t.y, r + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remainRatio);
        ctx.stroke();

        // Inner glyph
        const glyphKind: BunkerEventKind =
          t.kind === "golden_surge" ? "mine_crystal" : t.kind;
        this.drawEventGlyph(ctx, glyphKind, t.x, t.y);
        pillOffsetY = r + 5;
      }

      // Score pill label
      const cap = `${t.label} +${t.baseScore}`;
      ctx.font = "700 12px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const cw = ctx.measureText(cap).width + 16;
      ctx.fillStyle = "rgba(22, 13, 12, 0.95)";
      ctx.beginPath();
      ctx.roundRect(t.x - cw / 2, t.y + pillOffsetY, cw, 22, 6);
      ctx.fill();
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = t.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(cap, t.x, t.y + pillOffsetY + 11);
    }
    ctx.restore();
  }

  private drawFloaters(ctx: CanvasRenderingContext2D, viewTopY: number, viewBottomY: number): void {
    ctx.save();
    for (const f of this.floaters) {
      if (f.y < viewTopY - 80 || f.y > viewBottomY + 80) continue;
      const ratio = Math.max(0, Math.min(1, f.life / f.maxLife));
      const age = f.maxLife - f.life;
      if (f.subtle) {
        ctx.globalAlpha = ratio * 0.78;
        ctx.font = "600 13px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#1c120a";
        ctx.fillText(f.text, f.x + 1.2, f.y + 1.2);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      } else {
        // Spring pop-in scale + obsidian-brass pill backing for crisp 3A readability
        const popT = Math.min(1, age / 0.18);
        const popScale = popT < 0.65 ? 0.68 + (popT / 0.65) * 0.44 : 1.12 - ((popT - 0.65) / 0.35) * 0.12;
        const fade = ratio < 0.28 ? ratio / 0.28 : 1;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(f.x, f.y);
        ctx.scale(popScale, popScale);
        ctx.font = "600 15px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
        const tw = ctx.measureText(f.text).width;
        const pw = tw + 24;
        const ph = 30;
        ctx.fillStyle = "rgba(24, 16, 11, 0.92)";
        ctx.beginPath();
        ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 999);
        ctx.fill();
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, 0, 0.5);
        ctx.restore();
      }
    }
    ctx.restore();
  }
}
