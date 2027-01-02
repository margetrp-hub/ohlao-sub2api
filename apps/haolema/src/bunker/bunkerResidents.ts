import { localizeStatusText, type BunkerLocale } from "./i18n";
import type {
  ActiveModelCoder,
  AiVipState,
  CrewMemberState,
  CrewSynergyState,
  UndergroundFloorId,
} from "./types";

export type RoomMood = "warm" | "cool" | "cavern";

const CELL_W = 160;
const CELL_H = 180;
const FOOT_RATIO = 171 / 180;
const DRAW_W = 132;
const DRAW_H = 148;

const VIP_CELL_W = 180;
const VIP_CELL_H = 200;
const VIP_FOOT_RATIO = 191 / 200;
const VIP_DRAW_W = 144;
const VIP_DRAW_H = 160;

/** ASF Phase 1: 4x2 (512x368) animated AI Squad atlases (Row 0 = 4-frame walk, Row 1 = idle/codeA/codeB/wave). */
export const ANIMATED_SQUAD_IDS = [
  "hajimi",
  "cmei",
  "gmei",
  "dafeiyu",
  "luna-lab",
  "xiaoman",
  "doubao",
] as const;

/** ASF Phase 2: per-pony individualized 3A crew atlases (1x4 walk strips; auto-upgrades if future 2x4 multi-action sheet is dropped in). */
export const CREW_VARIANT_IDS = [
  "model_broker",
  "code_xiaoma",
  "cryo_chen",
  "tensor_sage",
  "alch_laoma",
  "star_admiral",
  "vault_guard",
  "dyson_chief",
  "photon_rider",
  "antimatter_smith",
  "warp_pilot",
  "string_weaver",
  "singularity_king",
] as const;

/** Enforce strict 1-character-per-VIP semantics on M1 (defense-in-depth mirror of backend dedup). */
export function deduplicateActiveModelsByVip(models: ActiveModelCoder[], limit = 5): ActiveModelCoder[] {
  if (!models || models.length === 0) return [];
  const byVip = new Map<string, { item: ActiveModelCoder; primaryRaw: string; modelSet: Set<string>; order: number }>();
  const ordered: Array<{ item: ActiveModelCoder; primaryRaw: string; modelSet: Set<string>; order: number }> = [];

  for (const m of models) {
    const vipKey = (m.vipId || m.model || "").trim();
    if (!vipKey) continue;
    const rawBase = (m.displayName || m.model || "").trim();
    const existing = byVip.get(vipKey);
    if (existing) {
      existing.item.tokens24h += Math.max(0, m.tokens24h || 0);
      existing.item.tokens7d += Math.max(0, m.tokens7d || 0);
      existing.item.requests24h += Math.max(0, m.requests24h || 0);
      if ((m.lastUsedAt || 0) > (existing.item.lastUsedAt || 0)) {
        existing.item.lastUsedAt = m.lastUsedAt;
      }
      if (m.activeNow && !existing.item.activeNow) {
        existing.item.activeNow = true;
        existing.item.statusText = m.statusText || "热敲中";
        if (m.model) {
          existing.item.model = m.model;
          existing.primaryRaw = rawBase;
        }
      }
      const addList = m.models?.length ? m.models : m.model ? [m.model] : [];
      for (const mn of addList) {
        const clean = mn.trim();
        if (clean && !existing.modelSet.has(clean)) {
          existing.modelSet.add(clean);
        }
      }
      continue;
    }

    const modelSet = new Set<string>();
    const initList = m.models?.length ? m.models : m.model ? [m.model] : [];
    for (const mn of initList) {
      const clean = mn.trim();
      if (clean) modelSet.add(clean);
    }
    const entry = {
      item: {
        ...m,
        tokens24h: Math.max(0, m.tokens24h || 0),
        tokens7d: Math.max(0, m.tokens7d || 0),
        requests24h: Math.max(0, m.requests24h || 0),
      },
      primaryRaw: rawBase,
      modelSet,
      order: ordered.length,
    };
    byVip.set(vipKey, entry);
    ordered.push(entry);
  }

  ordered.sort((a, b) => {
    if (a.item.activeNow !== b.item.activeNow) return a.item.activeNow ? -1 : 1;
    if (a.item.tokens24h !== b.item.tokens24h) return b.item.tokens24h - a.item.tokens24h;
    if (a.item.tokens7d !== b.item.tokens7d) return b.item.tokens7d - a.item.tokens7d;
    return a.order - b.order;
  });

  return ordered.slice(0, limit).map((e) => {
    const modelsArr = [...e.modelSet];
    const cnt = Math.max(e.item.modelCount || 0, modelsArr.length || 1);
    let displayName = e.primaryRaw;
    if (cnt > 1 && !/\+\d+$/.test(displayName)) {
      const suffix = ` +${cnt - 1}`;
      const maxBase = Math.max(6, 17 - suffix.length);
      const trimmed = displayName.length > maxBase ? `${displayName.slice(0, maxBase - 1)}…` : displayName;
      displayName = `${trimmed}${suffix}`;
    }
    return {
      ...e.item,
      displayName,
      modelCount: cnt,
      models: modelsArr,
    };
  });
}
const SQUAD_ANIM_CELL_W = 128;
const SQUAD_ANIM_CELL_H = 184;
const SQUAD_ANIM_FOOT_RATIO = 180 / 184;
const SQUAD_ANIM_DRAW_W = 108;
const SQUAD_ANIM_DRAW_H = 156;

export type SquadAnimAction = "walk" | "idle" | "coding" | "coffee" | "wave";

export type ResidentPhase = "patrol" | "to_elevator" | "waiting_elevator" | "riding" | "exiting";

export interface BunkerResident {
  id: string;
  name: string;
  spriteRow: 0 | 1 | 2;
  stars: number;
  resonating: boolean;
  homeFloor: UndergroundFloorId | "";
  floorId: UndergroundFloorId;
  targetFloorId: UndergroundFloorId;
  x: number;
  y: number;
  targetX: number;
  facing: 1 | -1;
  speed: number;
  phase: ResidentPhase;
  pauseTimer: number;
  walkCycle: number;
}

export interface ActiveAiVip {
  vip: AiVipState;
  floorId: UndergroundFloorId;
  x: number;
  y: number;
  targetX: number;
  facing: 1 | -1;
  phase: "arriving" | "visiting" | "leaving";
  stayTimer: number;
  bobPhase: number;
  walkCycle: number;
  patrolPause: number;
  fromInvite: boolean;
}

export interface AdvisorActor {
  vip: AiVipState;
  floorId: UndergroundFloorId;
  targetFloorId: UndergroundFloorId;
  x: number;
  y: number;
  targetX: number;
  facing: 1 | -1;
  speed: number;
  phase: ResidentPhase;
  pauseTimer: number;
  walkCycle: number;
  emoteTimer: number;
  speechText: string;
  speechTimer: number;
  nextSpeechTimer: number;
  quoteIndex: number;
  patrolSteps: number;
}

interface ChibiMotion {
  tilt: number;
  scaleX: number;
  scaleY: number;
  hopY: number;
}

function computeChibiMotion(
  moving: boolean,
  walkCycle: number,
  tick: number,
  seed: number,
  emoteTimer = 0,
): ChibiMotion {
  if (emoteTimer > 0) {
    const p = 1 - Math.min(1, emoteTimer / 0.85);
    const arc = Math.sin(p * Math.PI);
    const stretch = Math.sin(p * Math.PI * 2) * 0.085;
    return {
      hopY: -arc * 20,
      tilt: Math.sin(p * Math.PI * 3) * 0.14 * (1 - p * 0.35),
      scaleX: 1 - stretch,
      scaleY: 1 + stretch,
    };
  }

  if (moving) {
    const squash = Math.cos(walkCycle * 2);
    return {
      hopY: -Math.abs(Math.sin(walkCycle)) * 8.5,
      tilt: Math.sin(walkCycle) * 0.082,
      scaleX: 1 + squash * 0.058,
      scaleY: 1 - squash * 0.058,
    };
  }

  const br = Math.sin(tick * 3.5 + seed);
  let scaleX = 1 - br * 0.025;
  let scaleY = 1 + br * 0.036;
  let tilt = Math.sin(tick * 2.1 + seed) * 0.044;
  let hopY = 0;

  const hopSlot = (tick + seed) % 3.6;
  if (hopSlot < 0.52) {
    const hp = hopSlot / 0.52;
    hopY = -Math.abs(Math.sin(hp * Math.PI * 2)) * 9.5;
    tilt += Math.sin(hp * Math.PI * 2) * 0.06;
    const sq = Math.cos(hp * Math.PI * 4) * 0.045;
    scaleX += sq;
    scaleY -= sq;
  }

  return { hopY, tilt, scaleX, scaleY };
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.closePath();
  ctx.fill();
}

interface BakedAtlasSet {
  lit: Record<RoomMood, HTMLCanvasElement>;
  shadow: HTMLCanvasElement;
}

const ROOM_MIN_X = 360;
const ROOM_MAX_X = 1275;
const ELEVATOR_DOOR_X = 296;
const ELEVATOR_CAB_X = 164;

export function moodForFloor(floorId: UndergroundFloorId): RoomMood {
  if (
    floorId === "m1" ||
    floorId === "b2" ||
    floorId === "b5" ||
    floorId === "b8" ||
    floorId === "b11" ||
    floorId === "b13"
  ) {
    return "cool";
  }
  if (
    floorId === "b4" ||
    floorId === "b7" ||
    floorId === "b9" ||
    floorId === "b12" ||
    floorId === "b14" ||
    floorId === "b15"
  ) {
    return "cavern";
  }
  return "warm";
}

function pickRoomX(avoidX?: number): number {
  const spots = [405, 560, 725, 895, 1065, 1215];
  const candidates = avoidX !== undefined ? spots.filter((sx) => Math.abs(sx - avoidX) > 120) : spots;
  const list = candidates.length > 0 ? candidates : spots;
  return list[Math.floor(Math.random() * list.length)] + (Math.random() - 0.5) * 38;
}

function bakeRoomMatchedAtlas(img: HTMLImageElement, cellH: number, mood: RoomMood): HTMLCanvasElement {
  const off = document.createElement("canvas");
  off.width = img.width;
  off.height = img.height;
  const octx = off.getContext("2d");
  if (!octx) return off;

  // 1. Base crisp sprite
  octx.drawImage(img, 0, 0);

  // 2. True photographic multiply color-temperature & exposure match (kills neutral studio cutout glow!)
  octx.globalCompositeOperation = "multiply";
  octx.fillStyle =
    mood === "cool"
      ? "#bfd5e2"
      : mood === "cavern"
        ? "#dfc096"
        : "#e3c39b";
  octx.fillRect(0, 0, off.width, off.height);

  // 3. Natural overhead ceiling-lamp falloff per sprite row (top illuminated, boots darkened toward floorboards)
  for (let rowY = 0; rowY < off.height; rowY += cellH) {
    const vg = octx.createLinearGradient(0, rowY, 0, rowY + cellH);
    vg.addColorStop(0, "#ffffff");
    vg.addColorStop(0.58, "#eedfd0");
    vg.addColorStop(0.86, "#b4987e");
    vg.addColorStop(1, "#7b604a");
    octx.fillStyle = vg;
    octx.fillRect(0, rowY, off.width, cellH);
  }

  // 4. Re-clip strictly to the original sprite alpha silhouette
  octx.globalCompositeOperation = "destination-in";
  octx.drawImage(img, 0, 0);

  // 5. Subtle overhead pendant-lamp rim sheen across the top 22% of head/shoulders
  octx.globalCompositeOperation = "source-atop";
  for (let rowY = 0; rowY < off.height; rowY += cellH) {
    const rim = octx.createLinearGradient(0, rowY, 0, rowY + cellH * 0.28);
    rim.addColorStop(0, mood === "cool" ? "rgba(186, 240, 255, 0.14)" : "rgba(255, 224, 158, 0.16)");
    rim.addColorStop(1, "rgba(0, 0, 0, 0)");
    octx.fillStyle = rim;
    octx.fillRect(0, rowY, off.width, cellH * 0.28);
  }

  octx.globalCompositeOperation = "source-over";
  return off;
}

function bakeShadowAtlas(img: HTMLImageElement): HTMLCanvasElement {
  const sil = document.createElement("canvas");
  sil.width = img.width;
  sil.height = img.height;
  const sctx = sil.getContext("2d");
  if (!sctx) return sil;
  sctx.drawImage(img, 0, 0);
  sctx.globalCompositeOperation = "source-in";
  sctx.fillStyle = "#080401";
  sctx.fillRect(0, 0, sil.width, sil.height);
  sctx.globalCompositeOperation = "source-over";

  // Pre-bake soft shadow blur ONCE at sprite-load time (eliminates per-frame ctx.filter GPU stall!)
  const off = document.createElement("canvas");
  off.width = img.width;
  off.height = img.height;
  const octx = off.getContext("2d");
  if (!octx) return sil;
  try {
    octx.filter = "blur(2.5px)";
    octx.drawImage(sil, 0, 0);
    octx.filter = "none";
  } catch {
    octx.drawImage(sil, 0, 0);
  }
  return off;
}

let cachedContactAoSprite: HTMLCanvasElement | null = null;
function getContactAoSprite(): HTMLCanvasElement | null {
  if (cachedContactAoSprite) return cachedContactAoSprite;
  if (typeof document === "undefined") return null;
  const off = document.createElement("canvas");
  off.width = 64;
  off.height = 20;
  const octx = off.getContext("2d");
  if (!octx) return null;
  octx.save();
  octx.translate(32, 10);
  octx.scale(1, 10 / 32);
  const ao = octx.createRadialGradient(0, 0, 2, 0, 0, 32);
  ao.addColorStop(0, "rgba(5, 2, 0, 0.56)");
  ao.addColorStop(0.55, "rgba(8, 4, 2, 0.22)");
  ao.addColorStop(1, "rgba(8, 4, 2, 0)");
  octx.fillStyle = ao;
  octx.beginPath();
  octx.arc(0, 0, 32, 0, Math.PI * 2);
  octx.fill();
  octx.restore();
  cachedContactAoSprite = off;
  return off;
}

function buildAtlasSet(img: HTMLImageElement, cellH: number): BakedAtlasSet {
  return {
    lit: {
      warm: bakeRoomMatchedAtlas(img, cellH, "warm"),
      cool: bakeRoomMatchedAtlas(img, cellH, "cool"),
      cavern: bakeRoomMatchedAtlas(img, cellH, "cavern"),
    },
    shadow: bakeShadowAtlas(img),
  };
}

export interface M1RoomActor {
  model: ActiveModelCoder;
  deskIndex: number;
  x: number;
  targetX: number;
  facing: 1 | -1;
  state: "coding" | "walking" | "coffee";
  stateTimer: number;
  walkCycle: number;
  speed: number;
  seed: number;
}

export class BunkerResidentManager {
  readonly list: BunkerResident[] = [];
  readonly m1Actors: M1RoomActor[] = [];
  activeVip: ActiveAiVip | null = null;
  advisor: AdvisorActor | null = null;
  private crewSet: BakedAtlasSet | null = null;
  private crewVariantSets = new Map<string, BakedAtlasSet>();
  private vipSet: BakedAtlasSet | null = null;
  private squadAnimSets = new Map<string, BakedAtlasSet>();
  private locale: BunkerLocale = "zh-CN";

  setLocale(locale: BunkerLocale): void {
    this.locale = locale;
  }

  setCrewAtlas(img: HTMLImageElement): void {
    this.crewSet = buildAtlasSet(img, CELL_H);
  }

  setCrewVariantAtlas(crewId: string, img: HTMLImageElement): void {
    this.crewVariantSets.set(crewId, buildAtlasSet(img, CELL_H));
  }

  getCrewVariantCount(): number {
    return this.crewVariantSets.size;
  }

  setVipAtlas(img: HTMLImageElement): void {
    this.vipSet = buildAtlasSet(img, VIP_CELL_H);
  }

  setSquadAnimAtlas(vipId: string, img: HTMLImageElement): void {
    this.squadAnimSets.set(vipId, buildAtlasSet(img, SQUAD_ANIM_CELL_H));
  }

  getAnimatedSquadCount(): number {
    return this.squadAnimSets.size;
  }

  hasAtlases(): boolean {
    return this.crewSet !== null && this.vipSet !== null;
  }

  syncCrew(
    crew: CrewMemberState[],
    unlockedFloors: UndergroundFloorId[],
    floorBaselines: Record<UndergroundFloorId, number>,
  ): void {
    const valid: UndergroundFloorId[] = unlockedFloors.length > 0 ? unlockedFloors : ["b1"];
    const owned = crew.filter((c) => c.owned);
    const keepIds = new Set(owned.map((c) => c.id));

    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      if (!keepIds.has(this.list[i].id)) this.list.splice(i, 1);
    }

    owned.forEach((member, idx) => {
      const existing = this.list.find((r) => r.id === member.id);
      const desiredFloor: UndergroundFloorId =
        member.assignedFloor && valid.includes(member.assignedFloor)
          ? member.assignedFloor
          : valid[idx % valid.length];

      if (!existing) {
        const x = pickRoomX();
        this.list.push({
          id: member.id,
          name: member.name,
          spriteRow: member.spriteRow,
          stars: member.stars,
          resonating: member.resonating,
          homeFloor: member.assignedFloor,
          floorId: desiredFloor,
          targetFloorId: desiredFloor,
          x,
          y: floorBaselines[desiredFloor],
          targetX: pickRoomX(x),
          facing: idx % 2 === 0 ? 1 : -1,
          speed: 62 + (idx % 3) * 10,
          phase: "patrol",
          pauseTimer: 0.4 + idx * 0.35,
          walkCycle: idx * 1.1,
        });
      } else {
        existing.stars = member.stars;
        existing.resonating = member.resonating;
        existing.homeFloor = member.assignedFloor;
        if (member.assignedFloor && valid.includes(member.assignedFloor) && existing.floorId !== member.assignedFloor && existing.phase === "patrol") {
          existing.targetFloorId = member.assignedFloor;
          existing.phase = "to_elevator";
          existing.targetX = ELEVATOR_DOOR_X;
        }
        if (!valid.includes(existing.floorId)) {
          existing.floorId = valid[0];
          existing.targetFloorId = valid[0];
          existing.y = floorBaselines[valid[0]];
          existing.phase = "patrol";
        }
      }
    });
  }

  syncAdvisor(
    vip: AiVipState | null,
    unlockedFloors: UndergroundFloorId[],
    floorBaselines: Record<UndergroundFloorId, number>,
  ): void {
    if (!vip) {
      this.advisor = null;
      return;
    }
    const valid: UndergroundFloorId[] = unlockedFloors.length > 0 ? unlockedFloors : ["b1"];
    if (!this.advisor || this.advisor.vip.id !== vip.id) {
      const startFloor = valid[0];
      const startX = 672;
      const firstTarget = pickRoomX(startX);
      this.advisor = {
        vip,
        floorId: startFloor,
        targetFloorId: startFloor,
        x: startX,
        y: floorBaselines[startFloor],
        targetX: firstTarget,
        facing: firstTarget >= startX ? 1 : -1,
        speed: 68,
        phase: "patrol",
        pauseTimer: 0.65,
        walkCycle: 0,
        emoteTimer: 0.85,
        speechText: vip.quote,
        speechTimer: 3.2,
        nextSpeechTimer: 11,
        quoteIndex: 1,
        patrolSteps: 0,
      };
      return;
    }
    this.advisor.vip = vip;
    if (!valid.includes(this.advisor.floorId)) {
      this.advisor.floorId = valid[0];
      this.advisor.targetFloorId = valid[0];
      this.advisor.y = floorBaselines[valid[0]];
      this.advisor.phase = "patrol";
    }
  }

  private pickAdvisorSpeech(adv: AdvisorActor): string {
    const isEn = this.locale === "en";
    const lines = isEn
      ? [
          `Inspecting ${adv.floorId.toUpperCase()} compute nodes`,
          `All systems nominal on ${adv.floorId.toUpperCase()}`,
          `Boost aura active across bunker`,
        ]
      : [
          adv.vip.bondQuote || adv.vip.quote,
          adv.vip.quote,
          `巡检 ${adv.floorId.toUpperCase()} 算力节点中`,
          adv.vip.favDrink ? `特调「${adv.vip.favDrink}」满电开工` : adv.vip.advisorPassive,
        ].filter(Boolean);
    const line = lines[adv.quoteIndex % lines.length] ?? adv.vip.quote;
    adv.quoteIndex += 1;
    return line;
  }

  hitTestAdvisor(wx: number, wy: number): AdvisorActor | null {
    const adv = this.advisor;
    if (!adv || adv.phase === "riding") return null;
    if (this.activeVip && this.activeVip.vip.id === adv.vip.id) return null;
    if (Math.abs(wx - adv.x) <= 66 && wy >= adv.y - 165 && wy <= adv.y + 14) {
      return adv;
    }
    return null;
  }

  pokeAdvisor(): string {
    const adv = this.advisor;
    if (!adv) return "";
    adv.emoteTimer = 0.85;
    adv.speechText = this.pickAdvisorSpeech(adv);
    adv.speechTimer = 3.8;
    adv.nextSpeechTimer = 12 + Math.random() * 5;
    if (adv.phase === "patrol") {
      adv.pauseTimer = Math.max(adv.pauseTimer, 0.95);
    }
    return adv.speechText;
  }

  spawnAiVip(
    vip: AiVipState,
    floorId: UndergroundFloorId,
    floorBaselines: Record<UndergroundFloorId, number>,
    fromInvite = false,
  ): void {
    this.activeVip = {
      vip,
      floorId,
      x: ELEVATOR_DOOR_X + 20,
      y: floorBaselines[floorId],
      targetX: 620 + Math.random() * 440,
      facing: 1,
      phase: "arriving",
      stayTimer: 26,
      bobPhase: 0,
      walkCycle: 0,
      patrolPause: 1.8,
      fromInvite,
    };
  }

  dismissVip(): void {
    if (this.activeVip) {
      this.activeVip.phase = "leaving";
      this.activeVip.targetX = ELEVATOR_DOOR_X;
    }
  }

  hitTestVip(wx: number, wy: number): ActiveAiVip | null {
    const v = this.activeVip;
    if (!v || v.phase === "leaving") return null;
    if (Math.abs(wx - v.x) <= 72 && wy >= v.y - 185 && wy <= v.y + 14) {
      return v;
    }
    return null;
  }

  update(
    dt: number,
    unlockedFloors: UndergroundFloorId[],
    elevatorY: number,
    floorElevatorYs: Record<UndergroundFloorId, number>,
    floorBaselines: Record<UndergroundFloorId, number>,
  ): { requestedFloor: UndergroundFloorId | null } {
    const valid = unlockedFloors.length > 0 ? unlockedFloors : (["b1"] as UndergroundFloorId[]);
    let requestedFloor: UndergroundFloorId | null = null;
    const someoneUsingElevator =
      this.list.some((r) => r.phase === "riding" || r.phase === "waiting_elevator") ||
      Boolean(this.advisor && (this.advisor.phase === "riding" || this.advisor.phase === "waiting_elevator"));

    for (const r of this.list) {
      if (r.phase === "patrol") {
        if (r.pauseTimer > 0) {
          r.pauseTimer -= dt;
          continue;
        }
        const dx = r.targetX - r.x;
        if (Math.abs(dx) < 5) {
          r.pauseTimer = 1.8 + Math.random() * 2.5;
          const commuteChance = r.homeFloor ? 0.06 : 0.34;
          if (valid.length > 1 && !someoneUsingElevator && Math.random() < commuteChance) {
            const dest = r.homeFloor && valid.includes(r.homeFloor) && r.floorId !== r.homeFloor
              ? r.homeFloor
              : valid.filter((f) => f !== r.floorId)[Math.floor(Math.random() * (valid.length - 1))];
            if (dest) {
              r.targetFloorId = dest;
              r.phase = "to_elevator";
              r.targetX = ELEVATOR_DOOR_X;
            }
          } else {
            r.targetX = Math.max(ROOM_MIN_X, Math.min(ROOM_MAX_X, pickRoomX(r.x)));
          }
        } else {
          r.facing = dx > 0 ? 1 : -1;
          r.x += Math.sign(dx) * Math.min(Math.abs(dx), r.speed * dt);
          r.walkCycle += dt * 5.8;
        }
        r.y = floorBaselines[r.floorId];
      } else if (r.phase === "to_elevator") {
        const dx = ELEVATOR_DOOR_X - r.x;
        if (Math.abs(dx) < 5) {
          r.x = ELEVATOR_DOOR_X;
          r.facing = -1;
          r.phase = "waiting_elevator";
        } else {
          r.facing = dx > 0 ? 1 : -1;
          r.x += Math.sign(dx) * Math.min(Math.abs(dx), r.speed * 1.15 * dt);
          r.walkCycle += dt * 6.4;
        }
      } else if (r.phase === "waiting_elevator") {
        const waitY = floorElevatorYs[r.floorId];
        if (!requestedFloor) requestedFloor = r.floorId;
        if (Math.abs(elevatorY - waitY) < 12) {
          r.phase = "riding";
          r.x = ELEVATOR_CAB_X;
          r.y = elevatorY + 78;
        }
      } else if (r.phase === "riding") {
        const destY = floorElevatorYs[r.targetFloorId];
        requestedFloor = r.targetFloorId;
        r.x = ELEVATOR_CAB_X;
        r.y = elevatorY + 78;
        if (Math.abs(elevatorY - destY) < 12) {
          r.floorId = r.targetFloorId;
          r.y = floorBaselines[r.floorId];
          r.x = ELEVATOR_DOOR_X;
          r.facing = 1;
          r.targetX = pickRoomX(ELEVATOR_DOOR_X);
          r.phase = "exiting";
        }
      } else if (r.phase === "exiting") {
        const dx = 370 - r.x;
        if (Math.abs(dx) < 5) {
          r.phase = "patrol";
        } else {
          r.facing = 1;
          r.x += Math.min(dx, r.speed * dt);
          r.walkCycle += dt * 5.8;
        }
      }
    }

    if (this.advisor) {
      const adv = this.advisor;
      if (adv.emoteTimer > 0) adv.emoteTimer = Math.max(0, adv.emoteTimer - dt);
      if (adv.speechTimer > 0) {
        adv.speechTimer -= dt;
        if (adv.speechTimer <= 0) adv.speechText = "";
      }
      if (adv.nextSpeechTimer > 0) adv.nextSpeechTimer -= dt;

      const crewUsingElevator = this.list.some((r) => r.phase === "riding" || r.phase === "waiting_elevator");
      if (adv.phase === "patrol") {
        if (adv.nextSpeechTimer <= 0 && !adv.speechText) {
          adv.speechText = this.pickAdvisorSpeech(adv);
          adv.speechTimer = 3.5;
          adv.nextSpeechTimer = 12 + Math.random() * 6;
          adv.emoteTimer = Math.max(adv.emoteTimer, 0.45);
        }
        if (adv.pauseTimer > 0) {
          adv.pauseTimer -= dt;
        } else {
          const dx = adv.targetX - adv.x;
          if (Math.abs(dx) < 5) {
            adv.pauseTimer = 1.6 + Math.random() * 2.1;
            adv.patrolSteps += 1;
            const commuteChance = adv.floorId === "b1" ? 0.42 : 0.62;
            if (valid.length > 1 && !crewUsingElevator && adv.patrolSteps >= 2 && Math.random() < commuteChance) {
              const others = valid.filter((f) => f !== adv.floorId);
              const dest =
                adv.floorId !== "b1" && valid.includes("b1") && Math.random() < 0.65
                  ? "b1"
                  : others[Math.floor(Math.random() * others.length)];
              if (dest) {
                adv.targetFloorId = dest;
                adv.phase = "to_elevator";
                adv.targetX = ELEVATOR_DOOR_X;
                adv.patrolSteps = 0;
              }
            } else {
              adv.targetX = Math.max(ROOM_MIN_X, Math.min(ROOM_MAX_X, pickRoomX(adv.x)));
            }
          } else {
            adv.facing = dx > 0 ? 1 : -1;
            adv.x += Math.sign(dx) * Math.min(Math.abs(dx), adv.speed * dt);
            adv.walkCycle += dt * 7.6;
          }
        }
        adv.y = floorBaselines[adv.floorId];
      } else if (adv.phase === "to_elevator") {
        const dx = ELEVATOR_DOOR_X - adv.x;
        if (Math.abs(dx) < 5) {
          adv.x = ELEVATOR_DOOR_X;
          adv.facing = -1;
          adv.phase = "waiting_elevator";
        } else {
          adv.facing = dx > 0 ? 1 : -1;
          adv.x += Math.sign(dx) * Math.min(Math.abs(dx), adv.speed * 1.15 * dt);
          adv.walkCycle += dt * 8.2;
        }
      } else if (adv.phase === "waiting_elevator") {
        const waitY = floorElevatorYs[adv.floorId];
        if (!requestedFloor) requestedFloor = adv.floorId;
        if (Math.abs(elevatorY - waitY) < 12) {
          adv.phase = "riding";
          adv.x = ELEVATOR_CAB_X;
          adv.y = elevatorY + 78;
        }
      } else if (adv.phase === "riding") {
        const destY = floorElevatorYs[adv.targetFloorId];
        requestedFloor = adv.targetFloorId;
        adv.x = ELEVATOR_CAB_X;
        adv.y = elevatorY + 78;
        if (Math.abs(elevatorY - destY) < 12) {
          adv.floorId = adv.targetFloorId;
          adv.y = floorBaselines[adv.floorId];
          adv.x = ELEVATOR_DOOR_X;
          adv.facing = 1;
          adv.targetX = pickRoomX(ELEVATOR_DOOR_X);
          adv.phase = "exiting";
        }
      } else if (adv.phase === "exiting") {
        const dx = 378 - adv.x;
        if (Math.abs(dx) < 5) {
          adv.phase = "patrol";
          adv.pauseTimer = 0.4;
        } else {
          adv.facing = 1;
          adv.x += Math.min(dx, adv.speed * dt);
          adv.walkCycle += dt * 7.6;
        }
      }
    }

    if (this.activeVip) {
      const v = this.activeVip;
      v.bobPhase += dt * 4.4;
      v.y = floorBaselines[v.floorId];
      if (v.phase === "arriving") {
        const dx = v.targetX - v.x;
        if (Math.abs(dx) < 5) {
          v.phase = "visiting";
          v.patrolPause = 1.9 + Math.random() * 1.1;
          v.targetX = pickRoomX(v.x);
        } else {
          v.facing = dx > 0 ? 1 : -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), 84 * dt);
          v.walkCycle += dt * 8.2;
        }
      } else if (v.phase === "visiting") {
        v.stayTimer -= dt;
        if (v.stayTimer <= 0) {
          v.phase = "leaving";
          v.targetX = ELEVATOR_DOOR_X;
        } else if (v.patrolPause > 0) {
          v.patrolPause -= dt;
        } else {
          const dx = v.targetX - v.x;
          if (Math.abs(dx) < 5) {
            v.patrolPause = 2.0 + Math.random() * 1.8;
            v.targetX = Math.max(ROOM_MIN_X + 30, Math.min(ROOM_MAX_X - 30, pickRoomX(v.x)));
          } else {
            v.facing = dx > 0 ? 1 : -1;
            v.x += Math.sign(dx) * Math.min(Math.abs(dx), 64 * dt);
            v.walkCycle += dt * 7.4;
          }
        }
      } else if (v.phase === "leaving") {
        const dx = ELEVATOR_DOOR_X - v.x;
        if (Math.abs(dx) < 6) {
          this.activeVip = null;
        } else {
          v.facing = -1;
          v.x += Math.sign(dx) * Math.min(Math.abs(dx), 92 * dt);
          v.walkCycle += dt * 8.6;
        }
      }
    }

    return { requestedFloor };
  }

  private drawGroundedSprite(
    ctx: CanvasRenderingContext2D,
    set: BakedAtlasSet,
    mood: RoomMood,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dw: number,
    dh: number,
    footRatio: number,
    flipX: 1 | -1,
    breathY: number,
    bobY: number,
    onFloor: boolean,
    tilt = 0,
    scaleX = 1.0,
  ): void {
    const litImg = set.lit[mood];
    const air = Math.min(1, Math.max(0, -bobY) / 22);

    if (onFloor) {
      // 1. Subtle floor specular reflection on polished oak / steel deck (zero stencil clip overhead)
      ctx.save();
      ctx.globalAlpha = (mood === "cool" ? 0.14 : 0.10) * (1 - air * 0.45);
      ctx.scale(flipX * scaleX, -0.22);
      ctx.translate(0, -bobY * 0.45);
      ctx.drawImage(litImg, sx, sy, sw, sh, -dw * 0.5, -dh * footRatio, dw, dh);
      ctx.restore();

      // 2. Pre-blurred silhouette cast floor shadow (ZERO per-frame ctx.filter GPU passes!)
      const shScale = 1 - air * 0.22;
      ctx.save();
      ctx.globalAlpha = 0.36 * (1 - air * 0.36);
      ctx.transform(flipX * 1.04 * shScale, 0, -0.16 * flipX, -0.18 * shScale, 0, 1);
      ctx.drawImage(set.shadow, sx, sy, sw, sh, -dw * 0.5, -dh * footRatio, dw, dh);
      ctx.restore();

      // 3. Cached radial ambient-occlusion contact pool (zero per-frame CanvasGradient allocations!)
      const aoSprite = getContactAoSprite();
      const aoRx = dw * 0.32 * (1 - air * 0.24);
      const aoRy = 6.5 * (1 - air * 0.2);
      if (aoSprite) {
        ctx.save();
        ctx.globalAlpha = 1 - air * 0.32;
        ctx.drawImage(aoSprite, -aoRx, -aoRy, aoRx * 2, aoRy * 2);
        ctx.restore();
      }
    }

    // 4. Room-mood multiply-lit 3A character sprite with grounded foot pivot
    ctx.save();
    ctx.translate(0, bobY);
    if (tilt !== 0) ctx.rotate(tilt);
    ctx.scale(flipX * scaleX, breathY);
    ctx.drawImage(litImg, sx, sy, sw, sh, -dw * 0.5, -dh * footRatio, dw, dh);
    ctx.restore();
  }

  private drawSquadCharacter(
    ctx: CanvasRenderingContext2D,
    vipId: string,
    spriteIndex: number,
    mood: RoomMood,
    action: SquadAnimAction,
    walkCycle: number,
    tick: number,
    seed: number,
    facing: 1 | -1,
    scale: number,
    onFloor: boolean,
    emoteTimer = 0,
    isLive = false,
  ): { drawH: number; hopY: number } {
    const animSet = this.squadAnimSets.get(vipId);
    if (animSet) {
      const dw = SQUAD_ANIM_DRAW_W * scale;
      const dh = SQUAD_ANIM_DRAW_H * scale;
      let row = 1;
      let col = 0;
      let hopY = 0;
      let tilt = 0;
      let scaleX = 1.0;
      let scaleY = 1.0;
      let flipX: 1 | -1 = facing;

      if (action === "walk") {
        row = 0;
        col = ((Math.floor(walkCycle * 0.85) % 4) + 4) % 4;
        hopY = col % 2 === 1 ? -2.2 * scale : 0;
      } else if (action === "coding") {
        row = 1;
        col = Math.floor(tick * (isLive ? 5.4 : 3.2) + seed) % 2 === 0 ? 1 : 2;
        const br = Math.sin(tick * (isLive ? 5.4 : 3.0) + seed);
        scaleX = 1 - br * 0.01;
        scaleY = 1 + br * 0.014;
      } else if (action === "coffee" || action === "wave") {
        row = 1;
        col = 3;
        // Front-facing celebratory/drink emote stays unflipped so asymmetric clips/mugs keep canonical side
        flipX = 1;
        if (emoteTimer > 0) {
          const p = 1 - Math.min(1, emoteTimer / 0.85);
          hopY = -Math.sin(p * Math.PI) * 16 * scale;
          const st = Math.sin(p * Math.PI * 2) * 0.06;
          scaleX = 1 - st;
          scaleY = 1 + st;
        } else {
          const br = Math.sin(tick * 3.0 + seed);
          scaleX = 1 - br * 0.014;
          scaleY = 1 + br * 0.018;
        }
      } else {
        row = 1;
        col = 0;
        const br = Math.sin(tick * 2.8 + seed);
        scaleX = 1 - br * 0.014;
        scaleY = 1 + br * 0.018;
      }

      this.drawGroundedSprite(
        ctx,
        animSet,
        mood,
        col * SQUAD_ANIM_CELL_W,
        row * SQUAD_ANIM_CELL_H,
        SQUAD_ANIM_CELL_W,
        SQUAD_ANIM_CELL_H,
        dw,
        dh,
        SQUAD_ANIM_FOOT_RATIO,
        flipX,
        scaleY,
        hopY,
        onFloor,
        tilt,
        scaleX,
      );
      return { drawH: dh, hopY };
    }

    if (!this.vipSet) return { drawH: VIP_DRAW_H * scale, hopY: 0 };
    const moving = action === "walk";
    const motion =
      action === "coding"
        ? (() => {
            const speed = isLive ? 10.2 : 5.0;
            const beat = Math.sin(tick * speed + seed);
            return {
              hopY: -Math.abs(beat) * (isLive ? 3.8 : 1.8),
              tilt: Math.sin(tick * (isLive ? 4.8 : 2.4) + seed) * (isLive ? 0.05 : 0.025),
              scaleX: 1 - beat * (isLive ? 0.016 : 0.008),
              scaleY: 1 + beat * (isLive ? 0.022 : 0.012),
            };
          })()
        : computeChibiMotion(moving, walkCycle, tick, seed, emoteTimer);
    const sx = Math.max(0, Math.min(7, spriteIndex)) * VIP_CELL_W;
    const dw = VIP_DRAW_W * scale;
    const dh = VIP_DRAW_H * scale;
    this.drawGroundedSprite(
      ctx,
      this.vipSet,
      mood,
      sx,
      0,
      VIP_CELL_W,
      VIP_CELL_H,
      dw,
      dh,
      VIP_FOOT_RATIO,
      facing,
      motion.scaleY,
      onFloor ? motion.hopY : Math.sin(tick * 3.2) * 1.2,
      onFloor,
      onFloor ? motion.tilt : Math.sin(tick * 2.2) * 0.03,
      motion.scaleX,
    );
    return { drawH: dh, hopY: motion.hopY };
  }

  private drawSparkleAura(
    ctx: CanvasRenderingContext2D,
    accentColor: string,
    drawH: number,
    tick: number,
    seed: number,
  ): void {
    ctx.save();
    for (let i = 0; i < 3; i += 1) {
      const ang = tick * (1.4 + i * 0.35) + seed + i * 2.1;
      const sx = Math.cos(ang) * (36 + i * 7);
      const sy = -drawH * (0.28 + i * 0.22) + Math.sin(ang * 1.4) * 9;
      const alpha = 0.28 + 0.45 * (0.5 + 0.5 * Math.sin(tick * 4.2 + i * 1.9 + seed));
      const r = 3.2 + (i % 2) * 1.4;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = i === 1 ? "#fff1be" : accentColor;
      drawFourPointStar(ctx, sx, sy, r);
    }
    ctx.restore();
  }

  drawResident(ctx: CanvasRenderingContext2D, r: BunkerResident, tick: number, hideTag = false): void {
    if (!this.crewSet) return;
    const walking = (r.phase === "patrol" && r.pauseTimer <= 0) || r.phase === "to_elevator" || r.phase === "exiting";
    const variantSet = this.crewVariantSets.get(r.id);
    const activeSet = variantSet ?? this.crewSet;
    const hasCustomIdleRow = Boolean(variantSet && variantSet.lit.warm.height >= CELL_H * 2);
    const frameCol = walking ? Math.floor(r.walkCycle) % 4 : hasCustomIdleRow ? Math.floor(tick * 2.2) % 4 : 1;
    const sx = frameCol * CELL_W;
    const sy = variantSet ? (hasCustomIdleRow && !walking ? CELL_H : 0) : r.spriteRow * CELL_H;
    const scale = r.phase === "riding" ? 0.76 : 1.0;
    const dw = DRAW_W * scale;
    const dh = DRAW_H * scale;
    const breathY = walking ? 1.0 : 1.0 + Math.sin(tick * 2.4 + r.x * 0.01) * 0.012;
    const bobY = walking ? -Math.abs(Math.sin(r.walkCycle * Math.PI * 0.5)) * 1.1 : 0;
    const mood = r.phase === "riding" ? "warm" : moodForFloor(r.floorId);

    ctx.save();
    ctx.translate(r.x, r.y);

    if (r.phase !== "riding" && r.resonating) {
      ctx.strokeStyle = "rgba(245, 206, 125, 0.34)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 1, 34, 8.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    this.drawGroundedSprite(
      ctx,
      activeSet,
      mood,
      sx,
      sy,
      CELL_W,
      CELL_H,
      dw,
      dh,
      FOOT_RATIO,
      r.facing,
      breathY,
      bobY,
      r.phase !== "riding",
    );

    // Phase 2: restrained Quiet-Luxury per-pony role micro-VFX (hidden during Stress Drill)
    if (!hideTag && r.phase !== "riding") {
      const seed = r.id.length * 1.7 + r.spriteRow * 2.3;
      if (
        r.id === "tensor_sage" ||
        r.id === "star_admiral" ||
        r.id === "string_weaver" ||
        r.id === "singularity_king" ||
        r.id === "warp_pilot"
      ) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 2; i += 1) {
          const ang = tick * 1.35 + seed + i * Math.PI;
          const ox = Math.cos(ang) * 34;
          const oy = -dh * (0.42 + i * 0.22) + Math.sin(ang * 1.5) * 6;
          ctx.globalAlpha = 0.36 + 0.32 * Math.abs(Math.sin(tick * 3.1 + i * 1.6));
          ctx.fillStyle =
            r.id === "star_admiral" || r.id === "singularity_king"
              ? "#ffe39a"
              : r.id === "warp_pilot"
                ? "#7eeeff"
                : "#b89bff";
          drawFourPointStar(ctx, ox, oy, 3.0);
        }
        ctx.restore();
      } else if (!walking) {
        const phase = (tick * 0.85 + seed) % 1;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        if (r.id === "alch_laoma" || r.id === "dyson_chief" || r.id === "antimatter_smith") {
          for (let i = 0; i < 2; i += 1) {
            const p = (phase + i * 0.5) % 1;
            ctx.globalAlpha = (1 - p) * 0.58;
            ctx.fillStyle =
              r.id === "antimatter_smith"
                ? i === 0 ? "#d580ff" : "#ff85e4"
                : i === 0 ? "#ff9d48" : "#ffe186";
            ctx.beginPath();
            ctx.arc(r.facing * (14 + i * 8) + Math.sin(tick * 4 + i) * 3, -dh * 0.35 - p * 32, 2.0, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (r.id === "cryo_chen" || r.id === "photon_rider") {
          for (let i = 0; i < 2; i += 1) {
            const p = (phase + i * 0.5) % 1;
            ctx.globalAlpha = Math.sin(p * Math.PI) * 0.56;
            ctx.fillStyle = "#9ef2ff";
            ctx.beginPath();
            ctx.arc(r.facing * (12 + i * 10), -dh * 0.52 + p * 24, 1.9, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (r.id === "code_xiaoma" || r.id === "model_broker") {
          ctx.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(tick * 4.5 + seed));
          ctx.fillStyle = "#5ef0ff";
          ctx.fillRect(r.facing * 20 - 3, -dh * 0.52, 6, 2.4);
        } else if (r.id === "vault_guard" || r.id === "drill_zhuang") {
          ctx.globalAlpha = 0.28 + 0.35 * Math.abs(Math.sin(tick * 3.4 + seed));
          ctx.fillStyle = r.id === "vault_guard" ? "#d09eff" : "#ffd875";
          drawFourPointStar(ctx, r.facing * 18, -dh * 0.44, 2.8);
        }
        ctx.restore();
      }
    }

    if (!hideTag && r.phase !== "riding" && r.homeFloor) {
      const tag = `${r.name} ${r.stars}星`;
      ctx.font = "500 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const tw = ctx.measureText(tag).width + 14;
      ctx.fillStyle = "rgba(22, 15, 10, 0.80)";
      ctx.beginPath();
      ctx.roundRect(-tw / 2, -dh - 18, tw, 18, 5);
      ctx.fill();
      ctx.strokeStyle = r.resonating ? "rgba(245, 206, 125, 0.72)" : "rgba(217, 164, 78, 0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = r.resonating ? "#ffe296" : "#dfd0b4";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, 0, -dh - 9);
    }

    ctx.restore();
  }

  drawActiveVip(ctx: CanvasRenderingContext2D, tick: number, isFavoriteModel = false): void {
    const v = this.activeVip;
    if (!v || !this.vipSet) return;

    const moving = v.phase !== "visiting" || v.patrolPause <= 0;
    const mood = moodForFloor(v.floorId);

    ctx.save();
    ctx.translate(v.x, v.y);

    // Pulsing VIP spotlight ring on floor (double golden halo when matched with player's top API model!)
    const pulse = 0.35 + 0.25 * Math.sin(tick * 4.5);
    ctx.strokeStyle = isFavoriteModel ? "#ffd866" : v.vip.accentColor;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = isFavoriteModel ? 2.8 : 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 1, 42, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (isFavoriteModel) {
      ctx.strokeStyle = v.vip.accentColor;
      ctx.globalAlpha = pulse * 0.72;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 1, 52, 13, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const vipAction: SquadAnimAction = moving ? "walk" : "wave";
    const { drawH, hopY } = this.drawSquadCharacter(
      ctx,
      v.vip.id,
      v.vip.spriteIndex,
      mood,
      vipAction,
      v.walkCycle,
      tick,
      v.vip.spriteIndex * 1.7,
      v.facing,
      1.0,
      true,
    );

    this.drawSparkleAura(ctx, isFavoriteModel ? "#ffd866" : v.vip.accentColor, drawH, tick, v.vip.spriteIndex * 2.3);

    if (v.phase !== "leaving") {
      const isEn = this.locale === "en";
      const topY = -drawH - 46 + hopY * 0.35 + Math.sin(tick * 3.2) * 2.2;
      const line1 = isEn
        ? isFavoriteModel
          ? `Top Model Sync · ${v.vip.name}`
          : `AI Squad Visit · ${v.vip.name}`
        : isFavoriteModel
          ? `主力模型共鸣  ${v.vip.name}`
          : `AI 天团来访  ${v.vip.name}`;
      const line2 = isEn
        ? isFavoriteModel
          ? `Tap to Greet · +50% TC & 2x Bond`
          : `Tap to Greet & Claim Gift`
        : isFavoriteModel
          ? `点击接待 词元币 +50% 双倍羁绊`
          : `点击接待领取奖励`;
      ctx.font = "600 12px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const w1 = ctx.measureText(line1).width;
      ctx.font = "500 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const w2 = ctx.measureText(line2).width;
      const bw = Math.max(w1, w2) + 28;
      const bh = 42;

      ctx.fillStyle = "rgba(22, 15, 10, 0.94)";
      ctx.beginPath();
      ctx.roundRect(-bw / 2, topY, bw, bh, 8);
      ctx.fill();
      ctx.strokeStyle = isFavoriteModel ? "#ffd866" : v.vip.accentColor;
      ctx.lineWidth = isFavoriteModel ? 2 : 1.6;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = isFavoriteModel ? "#ffe48f" : v.vip.accentColor;
      ctx.font = "600 12px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      ctx.fillText(line1, 0, topY + 14);
      ctx.fillStyle = "#faecd0";
      ctx.font = "500 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      ctx.fillText(line2, 0, topY + 30);
    }

    ctx.restore();
  }

  drawAdvisor(
    ctx: CanvasRenderingContext2D,
    tick: number,
    isFavoriteModel = false,
    overridePos?: { x: number; y: number },
  ): void {
    const adv = this.advisor;
    if (!adv || !this.vipSet) return;
    if (!overridePos && this.activeVip && this.activeVip.vip.id === adv.vip.id) return;

    const riding = Boolean(overridePos) || adv.phase === "riding";
    const moving =
      !riding &&
      ((adv.phase === "patrol" && adv.pauseTimer <= 0) ||
        adv.phase === "to_elevator" ||
        adv.phase === "exiting");
    const scale = riding ? 0.74 : 0.94;
    const mood = riding ? "warm" : moodForFloor(adv.floorId);
    const px = overridePos ? overridePos.x : adv.x;
    const py = overridePos ? overridePos.y : adv.y;

    ctx.save();
    ctx.translate(px, py);

    if (!riding) {
      const pulse = 0.42 + 0.18 * Math.sin(tick * 3.8);
      ctx.strokeStyle = isFavoriteModel ? "#ffd866" : "rgba(245, 206, 125, 0.72)";
      ctx.globalAlpha = pulse;
      ctx.lineWidth = isFavoriteModel ? 2.2 : 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 1, 38, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const advAction: SquadAnimAction = riding
      ? "idle"
      : moving
        ? "walk"
        : adv.emoteTimer > 0 || adv.speechTimer > 0
          ? "wave"
          : "idle";
    const { drawH: dh, hopY } = this.drawSquadCharacter(
      ctx,
      adv.vip.id,
      adv.vip.spriteIndex,
      mood,
      advAction,
      adv.walkCycle,
      tick,
      adv.vip.spriteIndex * 1.9 + 0.7,
      riding ? 1 : adv.facing,
      scale,
      !riding,
      adv.emoteTimer,
    );

    if (!riding) {
      this.drawSparkleAura(ctx, adv.vip.accentColor, dh, tick, adv.vip.spriteIndex * 1.5 + 1.1);

      const tag = this.locale === "en" ? `Chief Advisor · ${adv.vip.name}` : `首席顾问 ${adv.vip.name}`;
      ctx.font = "600 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const tw = ctx.measureText(tag).width + 16;
      const ty = -dh - 20 + hopY * 0.42;
      ctx.fillStyle = "rgba(28, 19, 12, 0.92)";
      ctx.beginPath();
      ctx.roundRect(-tw / 2, ty, tw, 19, 5);
      ctx.fill();
      ctx.strokeStyle = adv.vip.accentColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = "#ffe59c";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, 0, ty + 10);

      if (adv.speechText && adv.speechTimer > 0) {
        const fade = Math.min(1, adv.speechTimer / 0.45);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.font = "500 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
        const sw = Math.min(250, ctx.measureText(adv.speechText).width + 18);
        const sy = ty - 25;
        ctx.fillStyle = "rgba(32, 22, 15, 0.94)";
        ctx.beginPath();
        ctx.roundRect(-sw / 2, sy, sw, 20, 6);
        ctx.fill();
        ctx.strokeStyle = adv.vip.accentColor;
        ctx.lineWidth = 1.15;
        ctx.stroke();
        ctx.fillStyle = "#fff1d0";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(adv.speechText, 0, sy + 10.5, sw - 12);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  syncModelCoders(models: ActiveModelCoder[], r: { x: number; y: number; w: number; h: number }): void {
    const visible = deduplicateActiveModelsByVip(models, 5);
    const deskRatios = [0.19, 0.345, 0.5, 0.655, 0.81];
    const slotIndexes =
      visible.length === 1
        ? [2]
        : visible.length === 2
          ? [1, 3]
          : visible.length === 3
            ? [1, 2, 3]
            : visible.length === 4
              ? [0, 1, 3, 4]
              : [0, 1, 2, 3, 4];

    const byVip = new Map(this.m1Actors.map((a) => [a.model.vipId || a.model.model, a]));
    const next: M1RoomActor[] = [];
    visible.forEach((m, idx) => {
      const slot = slotIndexes[idx] ?? idx;
      const deskX = r.x + r.w * deskRatios[slot];
      const existing = byVip.get(m.vipId || m.model);
      if (existing) {
        existing.model = m;
        existing.deskIndex = slot;
        next.push(existing);
      } else {
        next.push({
          model: m,
          deskIndex: slot,
          x: deskX,
          targetX: deskX,
          facing: slot < 2 ? 1 : -1,
          state: "coding",
          stateTimer: 6 + idx * 2.1 + Math.random() * 4,
          walkCycle: idx * 1.4,
          speed: 50 + (idx % 3) * 7,
          seed: idx * 1.7 + 0.5,
        });
      }
    });
    this.m1Actors.splice(0, this.m1Actors.length, ...next);
  }

  updateModelCoders(dt: number, r: { x: number; y: number; w: number; h: number }): void {
    const deskRatios = [0.19, 0.345, 0.5, 0.655, 0.81];
    const coffeeX = r.x + r.w * 0.89;
    const minX = r.x + r.w * 0.14;
    const maxX = r.x + r.w * 0.90;
    const zoneRadius = Math.max(26, Math.min(44, r.w * 0.036));
    const someoneAtCoffee = this.m1Actors.some(
      (o) => o.state === "coffee" || (o.state === "walking" && Math.abs(o.targetX - coffeeX) < 40),
    );

    for (const a of this.m1Actors) {
      const homeX = r.x + r.w * (deskRatios[a.deskIndex] ?? 0.5);
      if (a.state === "walking") {
        const dx = a.targetX - a.x;
        const step = a.speed * dt;
        a.walkCycle += dt * 7.8;
        if (Math.abs(dx) <= step) {
          a.x = a.targetX;
          if (Math.abs(a.targetX - coffeeX) < 34) {
            a.state = "coffee";
            a.facing = 1;
            a.stateTimer = 3.2 + Math.random() * 2.4;
          } else {
            a.state = "coding";
            a.facing = a.deskIndex < 2 ? 1 : -1;
            a.stateTimer = (a.model.activeNow ? 9.0 : 6.0) + Math.random() * 5.5;
          }
        } else {
          a.facing = dx >= 0 ? 1 : -1;
          a.x += Math.sign(dx) * step;
        }
        continue;
      }

      a.stateTimer -= dt;
      if (a.stateTimer <= 0) {
        if (a.state === "coffee") {
          a.state = "walking";
          a.targetX = homeX;
        } else {
          const roll = Math.random();
          if (!someoneAtCoffee && roll < (a.model.activeNow ? 0.24 : 0.36)) {
            a.state = "walking";
            a.targetX = coffeeX - Math.random() * 14;
          } else if (roll < (a.model.activeNow ? 0.52 : 0.76)) {
            // Patrol strictly inside this VIP's dedicated workstation bay so bodies & nameplates never collide
            const lo = Math.max(minX, homeX - zoneRadius);
            const hi = Math.min(maxX, homeX + zoneRadius);
            const wander = lo + Math.random() * (hi - lo);
            a.state = "walking";
            a.targetX = Math.abs(wander - a.x) < 16 ? homeX : wander;
          } else {
            a.stateTimer = 5.5 + Math.random() * 4.5;
          }
        }
      }
    }
  }

  drawModelCodersOnM1(
    ctx: CanvasRenderingContext2D,
    r: { x: number; y: number; w: number; h: number },
    models: ActiveModelCoder[],
    tick: number,
  ): void {
    const deduped = deduplicateActiveModelsByVip(models, 5);
    if (
      deduped.length !== this.m1Actors.length ||
      deduped.some((m, i) => (this.m1Actors[i]?.model.vipId || "") !== m.vipId)
    ) {
      this.syncModelCoders(deduped, r);
    }
    const floorY = r.y + r.h * 0.885;
    const monitorY = r.y + r.h * 0.54;
    const glyphs = ["fn()", "=>", "tok", "git", "{}", "diff", "async", "0xF"];

    if (this.m1Actors.length === 0) {
      ctx.save();
      const label =
        this.locale === "en"
          ? "M1 Studio Ready · Active Sub2API models will move in here"
          : "M1 实况房间就绪 · 调用模型后对应 AI 天团将自动进房活动";
      ctx.font = "500 11.5px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const bw = Math.min(r.w - 48, ctx.measureText(label).width + 26);
      const bx = r.x + r.w - bw - 16;
      const by = r.y + r.h - 38;
      ctx.fillStyle = "rgba(18, 15, 13, 0.78)";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 26, 7);
      ctx.fill();
      ctx.strokeStyle = "rgba(217, 164, 78, 0.42)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "rgba(248, 236, 212, 0.86)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, bx + bw / 2, by + 13.5);
      ctx.restore();
      return;
    }

    const sorted = [...this.m1Actors].sort((a, b) => a.x - b.x);
    sorted.forEach((actor, idx) => {
      const m = actor.model;
      const accent = m.accentColor || "#5ce6ff";
      const isLive = Boolean(m.activeNow);
      const isWalking = actor.state === "walking";
      const isCoffee = actor.state === "coffee";
      const isCoding = actor.state === "coding";

      ctx.save();

      if (isCoding) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const glowAlpha = (isLive ? 0.22 : 0.11) + 0.06 * Math.sin(tick * (isLive ? 6.0 : 2.8) + idx);
        const mg = ctx.createRadialGradient(actor.x, monitorY, 6, actor.x, monitorY, 58);
        mg.addColorStop(0, accent);
        mg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.globalAlpha = glowAlpha;
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(actor.x, monitorY, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const tokenCount = isLive ? 2 : 1;
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let k = 0; k < tokenCount; k += 1) {
          const phase = ((tick * (isLive ? 0.54 : 0.28) + idx * 0.29 + k * 0.45) % 1 + 1) % 1;
          const gx = actor.x + actor.facing * 24 + Math.sin(tick * 2.0 + idx + k * 2.4) * 12 + (k - 0.5) * 14;
          const gy = floorY - 52 - phase * 26;
          ctx.save();
          ctx.globalAlpha = Math.sin(phase * Math.PI) * (isLive ? 0.8 : 0.42);
          ctx.fillStyle = k === 0 ? "#ffffff" : accent;
          ctx.fillText(glyphs[(idx * 3 + k + Math.floor(tick * 0.55)) % glyphs.length], gx, gy);
          ctx.restore();
        }
      } else if (isCoffee) {
        ctx.save();
        for (let k = 0; k < 2; k += 1) {
          const ph = ((tick * 0.45 + idx * 0.37 + k * 0.5) % 1 + 1) % 1;
          ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.48;
          ctx.fillStyle = "#ffe8c2";
          ctx.beginPath();
          ctx.arc(actor.x + 22 + Math.sin(tick * 3 + k) * 5, floorY - 58 - ph * 26, 3 + ph * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.translate(actor.x, floorY);
      const m1Action: SquadAnimAction = isWalking ? "walk" : isCoffee ? "coffee" : "coding";
      const { drawH: dh, hopY } = this.drawSquadCharacter(
        ctx,
        m.vipId,
        m.spriteIndex,
        "warm",
        m1Action,
        actor.walkCycle,
        tick,
        actor.seed,
        actor.facing,
        0.84,
        true,
        0,
        isLive,
      );

      const staggerY = idx % 2 === 1 && sorted.length >= 4 ? -32 : 0;
      const topY = -dh - 42 + staggerY + hopY * 0.28;
      const shortModel = m.displayName.length > 17 ? `${m.displayName.slice(0, 15)}..` : m.displayName;
      const actLabel = isCoffee
        ? this.locale === "en"
          ? "Coffee Break"
          : "咖啡小憩"
        : isWalking
          ? this.locale === "en"
            ? "Strolling"
            : "巡房中"
          : localizeStatusText(m.statusText || (isLive ? "热敲中" : "在岗"), isLive, this.locale);
      const line1 = `${m.vipName} · ${actLabel}`;
      ctx.font = "600 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      const w1 = ctx.measureText(line1).width + 14;
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      const w2 = ctx.measureText(shortModel).width;
      const bw = Math.min(156, Math.max(w1, w2) + 20);
      const bh = 34;

      ctx.fillStyle = "rgba(18, 15, 13, 0.88)";
      ctx.beginPath();
      ctx.roundRect(-bw / 2, topY, bw, bh, 7);
      ctx.fill();
      ctx.strokeStyle = isLive ? accent : "rgba(217, 164, 78, 0.45)";
      ctx.lineWidth = isLive ? 1.35 : 1.0;
      ctx.stroke();

      const dotPulse = isLive ? 0.55 + 0.45 * Math.sin(tick * 6.5 + idx) : 0.72;
      ctx.fillStyle = isLive ? "#4ade80" : isCoffee ? "#fbbf24" : accent;
      ctx.globalAlpha = dotPulse;
      ctx.beginPath();
      ctx.arc(-bw / 2 + 10, topY + 11, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = accent;
      ctx.font = "600 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
      ctx.fillText(line1, 5, topY + 11, bw - 20);
      ctx.fillStyle = "#efe6d8";
      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
      ctx.fillText(shortModel, 0, topY + 25, bw - 12);

      ctx.restore();
    });
  }

  drawSynergyBanter(
    ctx: CanvasRenderingContext2D,
    floorId: UndergroundFloorId,
    synergies: CrewSynergyState[],
    tick: number,
  ): void {
    const active = synergies.find((s) => s.active && s.activeFloor === floorId);
    if (!active) return;
    // Show banter bubble for 3.6s every 9s cycle
    const cycle = tick % 9.0;
    if (cycle > 3.6) return;
    const speakerIdx = Math.floor(tick / 9.0) % 2;
    const speakerId = active.crewIds[speakerIdx];
    const res = this.list.find((r) => r.id === speakerId && r.floorId === floorId && r.phase !== "riding");
    if (!res) return;

    const line = active.banter[speakerIdx];
    ctx.save();
    ctx.font = "500 11px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    const bw = ctx.measureText(line).width + 18;
    const bx = res.x - bw / 2;
    const by = res.y - DRAW_H - 42;
    ctx.fillStyle = "rgba(32, 22, 15, 0.92)";
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, 20, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(92, 230, 255, 0.68)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = "#c8f7ff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(line, res.x, by + 10.5);
    ctx.restore();
  }
}
