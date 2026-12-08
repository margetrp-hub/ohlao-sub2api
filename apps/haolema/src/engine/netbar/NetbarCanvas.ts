import { formatTokens } from "../../core/runtime";
import { soundEngine } from "../../core/sound";
import { randomCheerPhrase, randomPokePhrase, randomWorkerPhrase } from "../../data/workerPhrases";
import type { HorseMode, Player, ScreenTheme } from "../../types";
import {
  AMBIENT_ASSETS,
  drawDynamicScreenContent,
  drawQuadImage,
  drawRoundRect,
  loadImage,
  SCREEN_ART,
  STATION_STYLE_PRESETS,
  STATION_V3_ASSETS,
  tintHorseStrip,
  WORKSTATION_SCREEN_QUAD,
} from "./manifest";

const HALL_BASE_W = 1280;
const HALL_BASE_SLOTS = [
  { x: 18, baseY: 266, scale: 0.194, row: "back" as const },
  { x: 264, baseY: 266, scale: 0.194, row: "back" as const },
  { x: 510, baseY: 266, scale: 0.194, row: "back" as const },
  { x: 756, baseY: 266, scale: 0.194, row: "back" as const },
  { x: 1002, baseY: 266, scale: 0.194, row: "back" as const },
  { x: 6, baseY: 492, scale: 0.212, row: "front" as const },
  { x: 256, baseY: 492, scale: 0.212, row: "front" as const },
  { x: 506, baseY: 492, scale: 0.212, row: "front" as const },
  { x: 756, baseY: 492, scale: 0.212, row: "front" as const },
  { x: 1006, baseY: 492, scale: 0.212, row: "front" as const },
];

const BOSS_IDLE_ORDER = [0, 1, 0, 3, 0, 2, 4, 6, 1, 0];
const BOSS_PHRASES = [
  "都别切屏啊，算力榜我正盯着呢！",
  "谁在包厢里偷打 CS 沙漠灰？！",
  "加杯冰红茶，今晚算力继续冲！",
  "冲榜手速贼快啊，别忘了每日签到！",
];
const BOSS_HIT_PHRASES = [
  "哎哟！谁敢弹我墨镜？！",
  "扣你这小时泡面补贴…算了继续干活！",
  "大金链子差点甩掉，手速不错啊！",
];

const SLACK_CANDIDATES: Array<{ screen: ScreenTheme; label: string; alertText: string }> = [
  { screen: "shooter", label: "偷打 CS", alertText: "⚠ 偷打 CS! 点我抓包" },
  { screen: "moba", label: "偷偷打排位", alertText: "⚠ 偷打排位! 点我抓包" },
  { screen: "video", label: "摸鱼刷剧", alertText: "⚠ 摸鱼刷剧! 点我抓包" },
  { screen: "fishing", label: "上班摸鱼", alertText: "⚠ 上班摸鱼! 点我抓包" },
];

const SLACK_CAUGHT_EXCUSES = [
  "老板我错了！马上切回写代码！",
  "手滑点错图标了！这就调 API！",
  "别扣绩效！我其实在测显卡帧率！",
  "收到收到！立刻全速认真搬砖！",
  "刚赢一局准备退的！这就干活！",
];

const WORK_RETURN_SCREENS: ScreenTheme[] = ["api", "dashboard", "rank", "download"];

interface SlackEventState {
  screen: ScreenTheme;
  label: string;
  alertText: string;
  startedAt: number;
  expiresAt: number;
}

export interface AdaptiveHallMetrics {
  hallWidth: number;
  hallHeight: number;
  extraX: number;
  slots: Array<{ x: number; y: number; scale: number; row: "back" | "front" }>;
}

/**
 * 根据舞台实际宽高比自适应计算网吧逻辑分辨率与 10 座工位坐标：
 * 宽屏时平滑扩宽画布，确保横向零黑边且 10 座工位与吧台保持居中平衡。
 */
export function computeAdaptiveHallMetrics(viewAspect: number): AdaptiveHallMetrics {
  const aspect = Math.max(
    1.24,
    Math.min(2.15, Number.isFinite(viewAspect) && viewAspect > 0 ? viewAspect : HALL_BASE_W / 840),
  );
  const baseWideAspect = HALL_BASE_W / 760;
  const hallWidth =
    aspect > baseWideAspect
      ? Math.round(Math.min(1560, Math.max(HALL_BASE_W, 760 * aspect)))
      : HALL_BASE_W;
  const hallHeight = Math.round(Math.max(720, Math.min(960, hallWidth / aspect)));
  const extraW = Math.max(0, hallWidth - HALL_BASE_W);
  const extraX = Math.round(extraW / 2);
  const extraH = hallHeight - 776;
  const backY = 266 + Math.round(extraH * 0.22);
  const frontY = 492 + Math.round(extraH * 0.5);
  const spread =
    extraW > 0
      ? Math.min(24, extraW * 0.085)
      : aspect < 1.28
        ? -Math.min(18, (1.28 - aspect) * 70)
        : 0;

  const slots = HALL_BASE_SLOTS.map((s, idx) => {
    const col = idx % 5;
    const centerOffset = (col - 2) * spread;
    return {
      x: Math.round(s.x + extraX + centerOffset),
      y: s.row === "back" ? backY : frontY,
      scale: s.scale,
      row: s.row,
    };
  });

  return { hallWidth, hallHeight, extraX, slots };
}

export interface LabelMeasureContext {
  font: string;
  measureText: (text: string) => { width: number };
}

/**
 * 基于真实像素宽度收缩字号后再决定是否裁剪，避免短昵称（如 "玩家 272"）被字数阈值误截断。
 */
export function fitCanvasLabel(
  ctx: LabelMeasureContext,
  text: string,
  maxPxWidth: number,
  maxFontPx: number,
  minFontPx: number,
  weight = 600,
  family = '"Microsoft YaHei UI", sans-serif',
): { text: string; fontPx: number } {
  const clean = text.trim() || "待入驻";
  for (let size = maxFontPx; size >= minFontPx; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(clean).width <= maxPxWidth) {
      return { text: clean, fontPx: size };
    }
  }
  ctx.font = `${weight} ${minFontPx}px ${family}`;
  let cut = clean;
  while (cut.length > 2 && ctx.measureText(`${cut}…`).width > maxPxWidth) {
    cut = cut.slice(0, -1);
  }
  return {
    text: cut.length < clean.length ? `${cut}…` : clean,
    fontPx: minFontPx,
  };
}

function readHallAccentHex(): string {
  if (typeof document === "undefined") return "#dcc080";
  const val = getComputedStyle(document.documentElement).getPropertyValue("--hlm-primary").trim();
  return /^#[0-9a-f]{3,8}$/i.test(val) ? val : "#dcc080";
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

export class NetbarCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private readonly observer?: ResizeObserver;
  private readonly screenBufs: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>;

  private players: Player[] = [];
  private selectedRank = 1;
  private bossHits = 0;
  private paused = false;
  private destroyed = false;
  private ready = false;

  private tick = 0;
  private lastTime = 0;
  private rafId = 0;
  private viewAspect = 1238 / 812;
  private hallWidth = HALL_BASE_W;
  private hallHeight = 840;
  private hallExtraX = 0;
  private accentHex = "#dcc080";
  private hallSlots = computeAdaptiveHallMetrics(1238 / 812).slots;

  private camX = 0;
  private camY = 0;
  private targetCamX = 0;
  private targetCamY = 0;

  private bossSpeech = BOSS_PHRASES[0];
  private bossSpeechUntil = 4.5;
  private bossHitUntil = 0;
  private chatterCache = new Map<number, string>();
  private chatterWindow = -1;
  private celebratePopup: { rank: number; text: string; until: number } | null = null;
  private pokeUntil = new Map<number, number>();
  private pokeCounts = new Map<number, number>();
  private stationSpeech: { rank: number; text: string; until: number } | null = null;

  // 打地鼠式「抓摸鱼 / 拍回认真工作」随机事件状态
  private slackEvents = new Map<number, SlackEventState>();
  private reformedUntil = new Map<number, number>();
  private reformedScreens = new Map<number, ScreenTheme>();
  private nextSlackSpawnAt = 3.2;
  private slackCaughtCount = 0;
  private slackCaughtCombo = 0;

  private floatingTexts: FloatingText[] = [];
  private popups: BurstParticle[] = [];
  private dust: DustParticle[] = [];

  private assets: {
    hallBg: HTMLImageElement;
    deskFrame: HTMLImageElement;
    cowStrip: HTMLImageElement | null;
    signGlint: HTMLImageElement | null;
    fanMotion: HTMLImageElement | null;
    roomDust: HTMLImageElement | null;
    screens: Record<string, HTMLImageElement>;
  } | null = null;

  private rawHorseStrips: Partial<Record<"working" | "gaming" | "sleep", HTMLImageElement>> = {};
  private tintedHorses: Array<Partial<Record<"working" | "gaming" | "sleep", HTMLCanvasElement>>> =
    Array.from({ length: 10 }, () => ({}));
  private tintQueue: Array<{ index: number; key: "working" | "gaming" | "sleep" }> = [];
  private loadDoneCount = 0;
  private loadTotalCount = 19;

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onPlayerSelect: (player: Player) => void;
      onBossHit: (hits: number) => void;
      onStationInteract?: (player: Player, anchor: { xPct: number; yPct: number }, pokeCount: number) => void;
      onSlackCaught?: (caughtCount: number, combo: number, label: string) => void;
      onStageBlankClick?: () => void;
      onError?: (msg: string) => void;
      onEnterWorkstation?: () => void;
    },
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "hd2d-hall-canvas";
    this.canvas.setAttribute("aria-label", "OH! 薅乐马公共网吧实时算力工位");
    this.canvas.setAttribute("role", "img");
    this.mount.replaceChildren(this.canvas);

    const ctx = this.canvas.getContext("2d");
    if (!ctx) {
      throw new Error("无法创建 2D Canvas 上下文");
    }
    this.ctx = ctx;

    this.screenBufs = Array.from({ length: 10 }, () => {
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = 240;
      return { canvas: c, ctx: c.getContext("2d")! };
    });

    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 10 && height > 10) {
            this.viewAspect = width / height;
            if (this.ready) {
              this.applyCanvasResolution();
            }
          }
        }
      });
      this.observer.observe(this.mount);
    }

    this.canvas.addEventListener("click", this.handleClick);
    this.canvas.addEventListener("dblclick", this.handleDoubleClick);
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    this.canvas.addEventListener("pointerleave", this.handlePointerLeave);
    this.renderWarmBootScreen("正在点亮算力网吧…");
  }

  private renderWarmBootScreen(label: string): void {
    const rect = this.mount.getBoundingClientRect();
    const aspect = rect.width > 10 && rect.height > 10 ? rect.width / rect.height : this.viewAspect;
    const metrics = computeAdaptiveHallMetrics(aspect);
    this.canvas.width = metrics.hallWidth;
    this.canvas.height = metrics.hallHeight;
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#1d1712");
    bgGrad.addColorStop(0.55, "#2a2118");
    bgGrad.addColorStop(1, "#18130e");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.5, H * 0.44, 24, W * 0.5, H * 0.44, W * 0.42);
    glow.addColorStop(0, "rgba(220, 192, 128, 0.16)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const barW = 240;
    const barH = 8;
    const bx = Math.round((W - barW) / 2);
    const by = Math.round(H * 0.52);
    drawRoundRect(ctx, bx, by, barW, barH, 4, "rgba(255, 240, 210, 0.12)", "rgba(220, 192, 128, 0.35)", 1);
    const ratio = Math.max(0.14, Math.min(1, this.loadDoneCount / Math.max(1, this.loadTotalCount)));
    drawRoundRect(ctx, bx + 1, by + 1, Math.round((barW - 2) * ratio), barH - 2, 3, "#dcc080", "#dcc080", 0);

    ctx.fillStyle = "#f2e5cb";
    ctx.font = '600 15px "Microsoft YaHei UI", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, W / 2, by - 22);
    ctx.textAlign = "start";
  }

  async init(players: Player[], selectedRank = 1): Promise<void> {
    this.players = players;
    this.selectedRank = selectedRank;
    const screenKeys = Object.keys(SCREEN_ART) as Array<keyof typeof SCREEN_ART>;
    this.loadTotalCount = 9 + screenKeys.length;
    this.loadDoneCount = 0;

    try {
      // 第 1 梯队：仅等待最轻核心（hallBg + deskFrame ≈ 300KB）即刻首帧亮灯，彻底告别漫长纯黑屏！
      const [hallBg, deskFrame] = await Promise.all([
        loadImage(STATION_V3_ASSETS.background).then((img) => {
          this.loadDoneCount += 1;
          if (!this.ready && !this.destroyed) this.renderWarmBootScreen("正在布置像素工位…");
          return img;
        }),
        loadImage(STATION_V3_ASSETS.workstationFrame).then((img) => {
          this.loadDoneCount += 1;
          return img;
        }),
      ]);
      if (this.destroyed) return;

      this.assets = {
        hallBg,
        deskFrame,
        cowStrip: null,
        signGlint: null,
        fanMotion: null,
        roomDust: null,
        screens: {},
      };

      this.dust = Array.from({ length: 40 }, () => ({
        x: Math.random() * this.hallWidth,
        y: Math.random() * 880,
        vx: (Math.random() - 0.5) * 12,
        vy: -4 - Math.random() * 10,
        r: 1 + Math.random() * 1.8,
        alpha: 0.25 + Math.random() * 0.5,
      }));

      const rect = this.mount.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        this.viewAspect = rect.width / rect.height;
      }

      this.ready = true;
      this.applyCanvasResolution();
      this.render();
      if (!this.paused) this.startLoop();

      // 第 2 梯队：其余大贴图与 12 张屏幕后台并发加载，随到随显，并用每帧增量队列懒着色避免主线程掉帧
      const loadOptional = (url: string, onLoad: (img: HTMLImageElement) => void) => {
        void loadImage(url)
          .then((img) => {
            if (this.destroyed || !this.assets) return;
            this.loadDoneCount += 1;
            onLoad(img);
          })
          .catch(() => {
            // 单个装饰资源失败不影响主场景
          });
      };

      loadOptional(STATION_V3_ASSETS.cowBossStrip, (img) => {
        if (this.assets) this.assets.cowStrip = img;
      });
      loadOptional(AMBIENT_ASSETS.signGlint, (img) => {
        if (this.assets) this.assets.signGlint = img;
      });
      loadOptional(AMBIENT_ASSETS.fanMotion, (img) => {
        if (this.assets) this.assets.fanMotion = img;
      });
      loadOptional(AMBIENT_ASSETS.roomDust, (img) => {
        if (this.assets) this.assets.roomDust = img;
      });

      const enqueueHorseStrip = (key: "working" | "gaming" | "sleep", url: string) => {
        loadOptional(url, (img) => {
          this.rawHorseStrips[key] = img;
          for (let i = 0; i < STATION_STYLE_PRESETS.length; i += 1) {
            this.tintQueue.push({ index: i, key });
          }
        });
      };
      enqueueHorseStrip("working", STATION_V3_ASSETS.horseWorkingStrip);
      enqueueHorseStrip("gaming", STATION_V3_ASSETS.horseGamingStrip);
      enqueueHorseStrip("sleep", STATION_V3_ASSETS.horseSleepingStrip);

      for (const key of screenKeys) {
        loadOptional(SCREEN_ART[key], (img) => {
          if (this.assets) this.assets.screens[key] = img;
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "像素网吧画布初始化失败";
      this.handlers.onError?.(msg);
    }
  }

  setPlayers(players: Player[]): void {
    this.players = players;
  }

  selectRank(rank: number): void {
    this.selectedRank = Math.max(1, Math.min(10, rank));
  }

  celebrateStation(rank: number, message: string): void {
    this.celebratePopup = {
      rank,
      text: message,
      until: this.tick + 4.2,
    };
    const slot = this.hallSlots[rank - 1];
    if (slot) {
      const size = 1254 * slot.scale;
      this.spawnBurst(slot.x + size * 0.45, slot.y + size * 0.35, "#dcc080", 14);
    }
  }

  interactStation(rank: number, kind: "poke" | "cheer" = "poke"): number {
    const safeRank = Math.max(1, Math.min(10, rank));
    const player = this.players.find((p) => p.rank === safeRank) ?? this.players[safeRank - 1];
    const nextCount = (this.pokeCounts.get(safeRank) ?? 0) + 1;
    this.pokeCounts.set(safeRank, nextCount);
    this.pokeUntil.set(safeRank, this.tick + 0.65);

    const slot = this.hallSlots[safeRank - 1];
    const mode: HorseMode = player?.mode ?? "working";
    const phrase =
      kind === "cheer"
        ? randomCheerPhrase()
        : randomPokePhrase(mode, Boolean(player?.self), nextCount);
    this.stationSpeech = {
      rank: safeRank,
      text: phrase,
      until: this.tick + 3.4,
    };

    if (kind === "cheer") {
      soundEngine.playKudos();
    } else {
      soundEngine.playClick();
    }

    if (slot) {
      const size = 1254 * slot.scale;
      const fxX = slot.x + size * 0.38;
      const fxY = slot.y + size * 0.36;
      if (kind === "cheer") {
        this.spawnBurst(fxX, fxY, "#86b69d", 10);
        this.spawnBurst(fxX, fxY - 12, this.accentHex, 10);
      } else {
        const burstColor =
          mode === "gaming" ? "#f59e0b" : mode === "sleep" ? "#72d7e1" : this.accentHex;
        this.spawnBurst(fxX, fxY, burstColor, 12);
      }
      const badgeText =
        kind === "cheer"
          ? "加油冲榜！"
          : nextCount >= 5
            ? `连戳 x${nextCount}!`
            : mode === "sleep"
              ? "戳醒了！"
              : mode === "gaming"
                ? "摸鱼被抓！"
                : mode === "overdrive"
                  ? "算力 +1%!"
                  : "拍拍马头";
      this.floatingTexts.push({
        x: fxX,
        y: slot.y + 18,
        vy: -42,
        text: badgeText,
        color: kind === "cheer" ? "#86b69d" : this.accentHex,
        life: 1.05,
        maxLife: 1.05,
      });
    }
    return nextCount;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (this.ready && !this.destroyed && !this.rafId) {
      this.startLoop();
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.observer?.disconnect();
    this.canvas.removeEventListener("click", this.handleClick);
    this.canvas.removeEventListener("dblclick", this.handleDoubleClick);
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    this.mount.replaceChildren();
  }

  private applyCanvasResolution(): void {
    const metrics = computeAdaptiveHallMetrics(this.viewAspect);
    this.hallWidth = metrics.hallWidth;
    this.hallHeight = metrics.hallHeight;
    this.hallExtraX = metrics.extraX;
    this.hallSlots = metrics.slots;
    if (this.canvas.width !== this.hallWidth || this.canvas.height !== this.hallHeight) {
      this.canvas.width = this.hallWidth;
      this.canvas.height = this.hallHeight;
      if (this.ready) this.render();
    }
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const step = (now: number) => {
      if (this.destroyed || this.paused) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    this.targetCamX = Math.max(-1, Math.min(1, nx));
    this.targetCamY = Math.max(-1, Math.min(1, ny));
  };

  private handlePointerLeave = (): void => {
    this.targetCamX = 0;
    this.targetCamY = 0;
  };

  private resolveCanvasXY(e: MouseEvent): { lx: number; ly: number } {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
    return {
      lx: x - this.camX * 7,
      ly: y - this.camY * 4,
    };
  }

  private handleClick = (e: MouseEvent): void => {
    if (!this.ready) return;
    const { lx, ly } = this.resolveCanvasXY(e);
    const patrolX = Math.round(Math.sin(this.tick * 0.9) * 56);

    const bossLeft = Math.round(680 * (this.hallWidth / HALL_BASE_W));
    const bossRight = Math.round(920 * (this.hallWidth / HALL_BASE_W));
    const bossCenter = Math.round(800 * (this.hallWidth / HALL_BASE_W));
    if (lx >= bossLeft + patrolX && lx <= bossRight + patrolX && ly >= 44 && ly <= 285) {
      this.bossHits += 1;
      this.bossHitUntil = this.tick + 1.2;
      this.bossSpeech = BOSS_HIT_PHRASES[this.bossHits % BOSS_HIT_PHRASES.length];
      this.bossSpeechUntil = this.tick + 3.4;
      soundEngine.playClick();
      this.spawnBurst(bossCenter + patrolX, 155, this.accentHex, 14);
      this.floatingTexts.push({
        x: bossCenter + patrolX,
        y: 72,
        vy: -36,
        text: `摸鱼 +1 (${this.bossHits})`,
        color: this.accentHex,
        life: 1.0,
        maxLife: 1.0,
      });
      this.handlers.onBossHit(this.bossHits);
      return;
    }

    for (let i = this.hallSlots.length - 1; i >= 0; i -= 1) {
      const s = this.hallSlots[i];
      const size = 1254 * s.scale;
      if (lx >= s.x - 10 && lx <= s.x + size && ly >= s.y && ly <= s.y + size) {
        const player = this.players.find((p) => p.rank === i + 1) ?? this.players[i];
        if (player) {
          // 优先判定「抓摸鱼 / 打地鼠」：若该工位正在切屏摸鱼，直接拍回认真搬砖！
          const activeSlack = this.slackEvents.get(player.rank);
          if (activeSlack) {
            this.catchSlackingStation(player, activeSlack, s, size);
            return;
          }
          this.selectRank(player.rank);
          const count = this.interactStation(player.rank, "poke");
          this.handlers.onPlayerSelect(player);
          const xPct = Math.max(16, Math.min(84, ((s.x + size * 0.46) / Math.max(1, this.hallWidth)) * 100));
          const yPct = Math.max(24, Math.min(78, ((s.y + size * 0.16) / Math.max(1, this.hallHeight)) * 100));
          this.handlers.onStationInteract?.(player, { xPct, yPct }, count);
        }
        return;
      }
    }
    this.handlers.onStageBlankClick?.();
  };

  private catchSlackingStation(
    player: Player,
    slack: SlackEventState,
    slot: { x: number; y: number; scale: number },
    size: number,
  ): void {
    this.slackEvents.delete(player.rank);
    this.reformedUntil.set(player.rank, this.tick + 18);
    this.reformedScreens.set(
      player.rank,
      WORK_RETURN_SCREENS[(player.rank + this.slackCaughtCount) % WORK_RETURN_SCREENS.length],
    );
    this.slackCaughtCount += 1;
    this.slackCaughtCombo += 1;
    this.pokeUntil.set(player.rank, this.tick + 0.7);
    this.selectRank(player.rank);

    const excuse = SLACK_CAUGHT_EXCUSES[(this.slackCaughtCount - 1) % SLACK_CAUGHT_EXCUSES.length];
    this.stationSpeech = {
      rank: player.rank,
      text: excuse,
      until: this.tick + 3.2,
    };

    soundEngine.playClick();
    const cx = slot.x + size * 0.48;
    const cy = slot.y + size * 0.34;
    this.spawnBurst(cx, cy, "#34d399", 18);
    this.spawnBurst(cx, cy, "#fbbf24", 10);
    const comboText = this.slackCaughtCombo > 1 ? ` · 连击 x${this.slackCaughtCombo}` : "";
    this.floatingTexts.push({
      x: cx,
      y: Math.max(46, slot.y + 8),
      vy: -42,
      text: `抓到${slack.label}！回工位搬砖${comboText}`,
      color: "#6ee7b7",
      life: 1.45,
      maxLife: 1.45,
    });
    this.handlers.onPlayerSelect(player);
    this.handlers.onSlackCaught?.(this.slackCaughtCount, this.slackCaughtCombo, slack.label);
  }

  private handleDoubleClick = (e: MouseEvent): void => {
    if (!this.ready || !this.handlers.onEnterWorkstation) return;
    const { lx, ly } = this.resolveCanvasXY(e);
    for (let i = this.hallSlots.length - 1; i >= 0; i -= 1) {
      const s = this.hallSlots[i];
      const size = 1254 * s.scale;
      if (lx >= s.x - 10 && lx <= s.x + size && ly >= s.y && ly <= s.y + size) {
        const player = this.players.find((p) => p.rank === i + 1) ?? this.players[i];
        if (player?.self) {
          this.handlers.onEnterWorkstation();
        }
        return;
      }
    }
  };

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const sp = 40 + Math.random() * 90;
      this.popups.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: 0.75,
        color,
      });
    }
  }

  private update(dt: number): void {
    if (!this.ready) return;
    const rm = this.reducedMotion.matches;
    this.tick += rm ? dt * 0.15 : dt;

    const damp = Math.min(1, dt * 6);
    this.camX += (this.targetCamX - this.camX) * damp;
    this.camY += (this.targetCamY - this.camY) * damp;

    if (!rm) {
      for (const p of this.dust) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y < -8) {
          p.y = this.hallHeight + 8;
          p.x = Math.random() * this.hallWidth;
        }
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pt = this.popups[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 160 * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.popups.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    if (this.tick > this.bossSpeechUntil + 8) {
      const idx = ((this.tick / 12) | 0) % BOSS_PHRASES.length;
      this.bossSpeech = BOSS_PHRASES[idx];
      this.bossSpeechUntil = this.tick + 4.4;
    }

    const win = Math.floor(this.tick / 4.2);
    if (win !== this.chatterWindow) {
      this.chatterWindow = win;
      for (const p of this.players) {
        if (p.rank <= 10) {
          this.chatterCache.set(p.rank, randomWorkerPhrase(p.mode, this.chatterCache.get(p.rank)));
        }
      }
    }

    // 每帧增量着色最多 1 匹马儿贴图，彻底消除首帧 CPU 阻塞卡顿
    if (this.tintQueue.length > 0) {
      const job = this.tintQueue.shift()!;
      const raw = this.rawHorseStrips[job.key];
      const preset = STATION_STYLE_PRESETS[job.index];
      if (raw && preset && !this.tintedHorses[job.index]?.[job.key]) {
        this.tintedHorses[job.index][job.key] = tintHorseStrip(raw, preset.shirtTint);
      }
    }

    // 「抓摸鱼 / 打地鼠」随机事件调度：过期清理 + 定时随机让工位切屏偷玩
    for (const [rank, ev] of this.slackEvents.entries()) {
      if (this.tick >= ev.expiresAt) {
        this.slackEvents.delete(rank);
        this.slackCaughtCombo = 0;
        const slot = this.hallSlots[rank - 1];
        if (slot) {
          const size = 1254 * slot.scale;
          this.floatingTexts.push({
            x: slot.x + size * 0.48,
            y: Math.max(46, slot.y + 12),
            vy: -28,
            text: "呼~ 偷偷摸完一局没被发现",
            color: "#fbbf24",
            life: 1.15,
            maxLife: 1.15,
          });
        }
      }
    }

    if (this.players.length > 0 && this.tick >= this.nextSlackSpawnAt) {
      this.nextSlackSpawnAt = this.tick + 4.2 + Math.random() * 2.8;
      if (this.slackEvents.size < 2) {
        const eligible = this.players.filter(
          (p) =>
            p.rank >= 1 &&
            p.rank <= 10 &&
            !this.slackEvents.has(p.rank) &&
            (this.reformedUntil.get(p.rank) ?? 0) <= this.tick,
        );
        if (eligible.length > 0) {
          const chosen = eligible[Math.floor(Math.random() * eligible.length)];
          const candidate = SLACK_CANDIDATES[Math.floor(Math.random() * SLACK_CANDIDATES.length)];
          this.slackEvents.set(chosen.rank, {
            screen: candidate.screen,
            label: candidate.label,
            alertText: candidate.alertText,
            startedAt: this.tick,
            expiresAt: this.tick + 11.5,
          });
        }
      }
    }
  }

  private render(): void {
    if (!this.ready || !this.assets) return;
    const ctx = this.ctx;
    const W = this.hallWidth;
    const H = this.hallHeight;
    const t = this.tick;
    const wallScale = W / HALL_BASE_W;
    this.accentHex = readHallAccentHex();

    ctx.clearRect(0, 0, W, H);

    const bg = this.assets.hallBg;
    const targetW = W + 20;
    const targetH = H + 16;
    const bgSrcH = Math.min(bg.height, Math.round((bg.width * targetH) / targetW));
    const bgSrcY = Math.max(0, Math.round((bg.height - bgSrcH) * 0.14));
    const bgPx = Math.round(this.camX * 4);
    const bgPy = Math.round(this.camY * 3);
    ctx.drawImage(bg, 0, bgSrcY, bg.width, bgSrcH, -10 + bgPx, -8 + bgPy, targetW, targetH);

    // 两侧柔和渐晕，消除生硬边界感并保持背景无缝填满
    const edgeVignette = ctx.createLinearGradient(0, 0, W, 0);
    edgeVignette.addColorStop(0, "rgba(8, 7, 6, 0.24)");
    edgeVignette.addColorStop(0.05, "rgba(8, 7, 6, 0)");
    edgeVignette.addColorStop(0.95, "rgba(8, 7, 6, 0)");
    edgeVignette.addColorStop(1, "rgba(8, 7, 6, 0.24)");
    ctx.fillStyle = edgeVignette;
    ctx.fillRect(0, 0, W, H);

    // 冷暖双色环境光晕
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const warmAmbient = ctx.createRadialGradient(
      840 * wallScale + bgPx,
      180 + bgPy,
      40,
      840 * wallScale + bgPx,
      260 + bgPy,
      640 * wallScale,
    );
    warmAmbient.addColorStop(0, "rgba(255, 196, 108, 0.20)");
    warmAmbient.addColorStop(0.55, "rgba(255, 150, 72, 0.08)");
    warmAmbient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = warmAmbient;
    ctx.fillRect(0, 0, W, H);

    const neonWash = ctx.createRadialGradient(
      280 * wallScale + bgPx,
      120 + bgPy,
      20,
      280 * wallScale + bgPx,
      190 + bgPy,
      430 * wallScale,
    );
    neonWash.addColorStop(0, "rgba(72, 232, 255, 0.22)");
    neonWash.addColorStop(0.5, "rgba(255, 92, 68, 0.12)");
    neonWash.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = neonWash;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // 霓虹闪烁 + 15fps 排风扇
    ctx.save();
    ctx.translate(bgPx, bgPy);
    if (this.assets.signGlint) {
      const glintFrame = ((t * 8) | 0) % 12;
      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.drawImage(
        this.assets.signGlint,
        glintFrame * 520,
        0,
        520,
        112,
        Math.round(86 * wallScale),
        34,
        Math.round(402 * wallScale),
        88,
      );
      ctx.restore();
    }
    if (this.assets.fanMotion) {
      const fanFrame = ((t * 15) | 0) % 12;
      ctx.drawImage(
        this.assets.fanMotion,
        fanFrame * 176,
        0,
        176,
        176,
        Math.round(408 * wallScale),
        16,
        136,
        114,
      );
    }
    ctx.restore();

    // 吧台奶牛老板左右踱步与转身
    const cowHit = t < this.bossHitUntil;
    const cowFrame = cowHit ? 7 : BOSS_IDLE_ORDER[((t * 6.5) | 0) % BOSS_IDLE_ORDER.length];
    const patrolX = Math.round(Math.sin(t * 0.9) * 56);
    const walkBob = Math.round(Math.abs(Math.sin(t * 5.4)) * 6);
    const shakeX = cowHit ? Math.round(Math.sin(t * 60) * 6) : 0;
    const facingLeft = Math.cos(t * 0.9) < -0.15;
    const fgPx = Math.round(this.camX * 7);
    const fgPy = Math.round(this.camY * 4);
    const bossDrawX = Math.round(674 * wallScale) + patrolX + shakeX + fgPx;
    const bossDrawY = 44 - walkBob + fgPy;

    if (this.assets.cowStrip) {
      if (facingLeft && !cowHit) {
        ctx.save();
        ctx.translate(bossDrawX + 134, bossDrawY);
        ctx.scale(-1, 1);
        ctx.drawImage(this.assets.cowStrip, cowFrame * 448, 0, 448, 448, -134, 0, 268, 268);
        ctx.restore();
      } else {
        ctx.drawImage(
          this.assets.cowStrip,
          cowFrame * 448,
          0,
          448,
          448,
          bossDrawX,
          bossDrawY,
          268,
          268,
        );
      }
    }

    // 前后两排 10 座精绘工位
    ctx.save();
    ctx.translate(fgPx, fgPy);
    for (let i = 0; i < 10; i += 1) {
      this.renderWorkstation(ctx, i, t);
    }
    ctx.restore();

    // 体积光与金色浮尘
    ctx.save();
    ctx.translate(Math.round(this.camX * 12), Math.round(this.camY * 7));
    this.renderVolumetricLights(ctx, t);
    ctx.restore();

    // 气泡与跳字
    this.renderOverlays(ctx, t, patrolX);
    ctx.save();
    ctx.translate(fgPx, fgPy);
    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 14px "Geist Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(10, 12, 18, 0.85)";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
    for (const pt of this.popups) {
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x | 0, pt.y | 0, 4, 4);
    }
    ctx.restore();
  }

  private renderWorkstation(ctx: CanvasRenderingContext2D, index: number, t: number): void {
    if (!this.assets) return;
    const rank = index + 1;
    const player = this.players.find((p) => p.rank === rank) ?? this.players[index] ?? null;
    const slot = this.hallSlots[index];
    const preset = STATION_STYLE_PRESETS[index % STATION_STYLE_PRESETS.length];
    const s = slot.scale;
    const ox = slot.x;
    const oy = slot.y;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);

    // 接地阴影
    ctx.fillStyle = "rgba(8, 6, 14, 0.44)";
    ctx.beginPath();
    ctx.ellipse(630, 1080, 460, 110, 0, 0, Math.PI * 2);
    ctx.fill();

    const isSelected = Boolean(player && player.rank === this.selectedRank);
    const isSelf = Boolean(player?.self);
    const activeSlack = player ? this.slackEvents.get(player.rank) : undefined;
    const isReformed = Boolean(player && (this.reformedUntil.get(player.rank) ?? 0) > t);
    const pokeRemain = Math.max(0, (this.pokeUntil.get(rank) ?? 0) - t);
    const pokeFrac = pokeRemain > 0 ? pokeRemain / 0.65 : 0;
    if (player && (activeSlack || rank <= 3 || isSelected || isSelf || pokeFrac > 0)) {
      const ringCol = activeSlack
        ? "#ef4444"
        : isSelected
          ? this.accentHex
          : isSelf
            ? "#86b69d"
            : rank === 1
              ? this.accentHex
              : rank === 2
                ? "#c2b49a"
                : "#8b651c";
      const pulse = activeSlack
        ? 0.55 + Math.abs(Math.sin(t * 7.5)) * 0.45
        : pokeFrac > 0
          ? 0.92
          : 0.45 + Math.sin(t * 3 + index) * 0.22;
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = activeSlack ? 20 : pokeFrac > 0 ? 18 : isSelected ? 14 : 10;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.ellipse(630, 1045, 470 + pokeFrac * 36, 115 + pokeFrac * 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 实时透视 CRT 贴屏（摸鱼事件优先切到摸鱼屏幕；刚被抓包则强制切回认真工作屏）
    const scr = this.screenBufs[index];
    const screenTheme: ScreenTheme = activeSlack
      ? activeSlack.screen
      : isReformed && player
        ? (this.reformedScreens.get(player.rank) ?? "api")
        : player
          ? player.screen
          : "afk";
    drawDynamicScreenContent(scr.ctx, this.assets.screens, screenTheme, t, index, false);
    drawQuadImage(ctx, scr.canvas, WORKSTATION_SCREEN_QUAD);

    // 桌体框架
    ctx.drawImage(this.assets.deskFrame, 0, 0, 1254, 1254);

    if (player) {
      const mode: HorseMode = activeSlack ? "gaming" : isReformed ? "working" : player.mode;
      const animKey: "working" | "gaming" | "sleep" =
        mode === "gaming" ? "gaming" : mode === "sleep" ? "sleep" : "working";
      const strip = this.tintedHorses[index]?.[animKey] ?? this.rawHorseStrips[animKey];
      const fps =
        mode === "overdrive" ? 12 : mode === "gaming" ? 9.5 : mode === "working" ? 7.5 : 3.5;
      const hf = ((t * fps + index) | 0) % 8;

      let bobY = 0;
      let tiltAngle = 0;
      let jumpOffset = 0;
      let scaleY = 1;

      if (mode === "overdrive") {
        bobY = Math.round(Math.sin(t * 15) * 14);
        tiltAngle = Math.sin(t * 7.5) * 0.03;
      } else if (mode === "gaming") {
        bobY = Math.round(Math.sin(t * 8.5 + index) * 13);
        tiltAngle = Math.sin(t * 5.5 + index * 1.7) * 0.04;
        if (((t / 3.2 + index) | 0) % 4 === 0 && (t % 3.2) / 0.55 < 1) {
          jumpOffset = Math.round(Math.sin(((t % 3.2) / 0.55) * Math.PI) * 26);
        }
      } else if (mode === "working") {
        bobY = Math.round(Math.sin(t * 6 + index) * 10);
        tiltAngle = Math.sin(t * 3.8 + index) * 0.025;
      } else if (mode === "sleep") {
        scaleY = 1 + Math.sin(t * 2.4) * 0.025;
      }

      if (pokeFrac > 0) {
        jumpOffset += Math.round(Math.sin(pokeFrac * Math.PI) * 56);
        tiltAngle += Math.sin(pokeFrac * Math.PI * 4) * 0.08;
      }

      if (strip) {
        ctx.save();
        ctx.translate(280, 760 - jumpOffset);
        if (tiltAngle !== 0) ctx.rotate(tiltAngle);
        if (scaleY !== 1) ctx.scale(1, scaleY);
        ctx.drawImage(strip, hf * 576, 0, 576, 576, -500, -680 + bobY, 576 * 1.75, 576 * 1.75);
        ctx.restore();
      }

      if (mode === "overdrive") {
        for (let sp = 0; sp < 4; sp += 1) {
          const phase = (t * 6 + sp * 0.25) % 1;
          const sx = 525 + Math.sin(t * 22 + sp * 2.1) * 42;
          const sy = 568 - phase * 64;
          ctx.fillStyle =
            sp % 2 === 0
              ? `rgba(220, 192, 128, ${1 - phase})`
              : `rgba(134, 182, 157, ${1 - phase})`;
          ctx.fillRect(sx | 0, sy | 0, 14, 14);
        }
      } else if (jumpOffset > 4) {
        ctx.save();
        ctx.fillStyle = "#dcc080";
        ctx.strokeStyle = "#1b140d";
        ctx.lineWidth = 8;
        ctx.font = '700 68px "Microsoft YaHei", sans-serif';
        ctx.strokeText("!!", 215, 110 - jumpOffset);
        ctx.fillText("!!", 215, 110 - jumpOffset);
        ctx.restore();
      } else if (mode === "sleep") {
        ctx.save();
        for (let zi = 0; zi < 3; zi += 1) {
          const zp = (t * 0.55 + zi * 0.33) % 1;
          const zx = 260 + Math.sin(t * 3 + zi * 2) * 26 + zp * 32;
          const zy = 180 - zp * 135;
          ctx.globalAlpha = Math.sin(zp * Math.PI);
          ctx.fillStyle = "#a8c9d4";
          ctx.font = `700 ${Math.round(44 + zp * 36)}px monospace`;
          ctx.fillText(zi === 0 ? "Z" : "z", zx, zy);
        }
        ctx.restore();
      }
    }

    // 桌面与屏幕呼吸光晕
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const scrGlow = ctx.createRadialGradient(640, 390, 20, 560, 440, 460);
    const glowBase = player ? preset.glowColor : "#72d7e1";
    scrGlow.addColorStop(0, `${glowBase}${player ? "55" : "2a"}`);
    scrGlow.addColorStop(0.5, `${glowBase}1d`);
    scrGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = scrGlow;
    ctx.fillRect(140, 60, 880, 760);
    ctx.restore();

    // 桌沿 OHLao Craft 铭牌（加宽至 468×104 并按实际像素自适应缩放，保证 "玩家 272" / "玩家 1089" 零截断）
    const seatStr = String(rank).padStart(2, "0");
    const badgeBg = isSelf
      ? "rgba(58, 47, 28, 0.94)"
      : player
        ? "rgba(19, 16, 12, 0.92)"
        : "rgba(16, 14, 11, 0.72)";
    const badgeBd = isSelected || isSelf ? this.accentHex : "#3c3324";
    drawRoundRect(ctx, 585, 944, 468, 104, 16, badgeBg, badgeBd, 9);
    ctx.fillStyle = player ? this.accentHex : "#706350";
    ctx.font = '700 48px "Geist Mono", "Microsoft YaHei UI", monospace';
    ctx.textBaseline = "middle";
    ctx.fillText(seatStr, 612, 996);
    ctx.fillStyle = player ? "#f4edde" : "#8d806b";
    const rawName = player ? player.name : "待入驻";
    const fitted = fitCanvasLabel(ctx, rawName, 326, 44, 28, 600);
    ctx.font = `600 ${fitted.fontPx}px "Microsoft YaHei UI", sans-serif`;
    ctx.fillText(fitted.text, 698, 996);

    ctx.restore();
  }

  private renderVolumetricLights(ctx: CanvasRenderingContext2D, t: number): void {
    if (!this.assets) return;
    ctx.save();
    ctx.globalCompositeOperation = "screen";

    const signPulse = 0.72 + Math.sin(t * 2.4) * 0.14;
    const signGlow = ctx.createRadialGradient(288, 86, 20, 288, 105, 290);
    signGlow.addColorStop(0, `rgba(90, 240, 255, ${0.34 * signPulse})`);
    signGlow.addColorStop(0.45, `rgba(255, 138, 60, ${0.18 * signPulse})`);
    signGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = signGlow;
    ctx.fillRect(0, 0, 620, 340);

    const sway = Math.sin(t * 1.4) * 8;
    const lampX = 892;
    const lampY = 82;
    const softCone = ctx.createRadialGradient(
      lampX + sway * 0.5,
      210,
      18,
      lampX + sway,
      240,
      220,
    );
    softCone.addColorStop(0, "rgba(255, 230, 145, 0.30)");
    softCone.addColorStop(0.5, "rgba(255, 190, 90, 0.14)");
    softCone.addColorStop(1, "rgba(255, 160, 60, 0)");
    ctx.fillStyle = softCone;
    ctx.beginPath();
    ctx.ellipse(lampX + sway * 0.6, 236, 175, 190, 0, 0, Math.PI * 2);
    ctx.fill();

    const bulbSpot = ctx.createRadialGradient(lampX, lampY + 12, 4, lampX, lampY + 32, 92);
    bulbSpot.addColorStop(0, "rgba(255, 248, 200, 0.55)");
    bulbSpot.addColorStop(1, "rgba(255, 210, 120, 0)");
    ctx.fillStyle = bulbSpot;
    ctx.beginPath();
    ctx.arc(lampX, lampY + 28, 92, 0, Math.PI * 2);
    ctx.fill();

    if (this.assets.roomDust) {
      const dustFrame = ((t * 6) | 0) % 12;
      ctx.globalAlpha = 0.24;
      ctx.drawImage(this.assets.roomDust, dustFrame * 512, 0, 512, 288, 40, 120, 620, 350);
      ctx.drawImage(
        this.assets.roomDust,
        ((dustFrame + 5) % 12) * 512,
        0,
        512,
        288,
        630,
        180,
        620,
        350,
      );
    }

    ctx.globalAlpha = 1;
    for (const p of this.dust) {
      ctx.fillStyle = `rgba(255, 226, 150, ${p.alpha * 0.65})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private renderOverlays(ctx: CanvasRenderingContext2D, t: number, patrolX: number): void {
    const W = this.hallWidth;
    if (t < this.bossSpeechUntil) {
      const text = this.bossSpeech;
      ctx.font = '600 13px "Microsoft YaHei UI", sans-serif';
      const tw = ctx.measureText(text).width;
      const bx = Math.min(W - tw - 28, Math.max(480, Math.round(896 * (W / HALL_BASE_W)) + patrolX));
      const by = 82;
      drawRoundRect(ctx, bx, by, tw + 24, 32, 8, "rgba(246, 238, 220, 0.96)", "#4a3926", 1.6);
      ctx.fillStyle = "#2b2015";
      ctx.textBaseline = "middle";
      ctx.fillText(text, bx + 12, by + 16);
    }

    // 优先醒目渲染正在摸鱼的工位告警气泡（打地鼠式抓包提示）
    for (const [rank, ev] of this.slackEvents.entries()) {
      const slot = this.hallSlots[rank - 1];
      if (!slot) continue;
      const bounce = Math.sin(t * 8 + rank) * 3.5;
      ctx.font = '700 12.5px "Microsoft YaHei UI", sans-serif';
      const tw = ctx.measureText(ev.alertText).width;
      const px = Math.min(W - tw - 28, Math.max(20, slot.x + 10));
      const py = Math.max(16, slot.y - 26 + bounce);
      drawRoundRect(ctx, px, py, tw + 22, 28, 8, "rgba(185, 28, 28, 0.94)", "#fbbf24", 2);
      ctx.fillStyle = "#fef3c7";
      ctx.textBaseline = "middle";
      ctx.fillText(ev.alertText, px + 11, py + 14);
    }

    if (this.celebratePopup && t < this.celebratePopup.until) {
      const slot = this.hallSlots[this.celebratePopup.rank - 1];
      if (slot) {
        const msg = this.celebratePopup.text;
        ctx.font = '600 13px "Microsoft YaHei UI", sans-serif';
        const tw = ctx.measureText(msg).width;
        const px = Math.min(W - tw - 28, Math.max(24, slot.x + 16));
        const py = slot.y - 26;
        drawRoundRect(ctx, px, py, tw + 22, 28, 8, "rgba(246, 238, 220, 0.98)", "#8b651c", 1.8);
        ctx.fillStyle = "#2b2015";
        ctx.textBaseline = "middle";
        ctx.fillText(msg, px + 11, py + 14);
      }
      return;
    }

    if (this.stationSpeech && t < this.stationSpeech.until) {
      const slot = this.hallSlots[this.stationSpeech.rank - 1];
      if (slot) {
        const msg = this.stationSpeech.text;
        ctx.font = '600 13px "Microsoft YaHei UI", sans-serif';
        const tw = ctx.measureText(msg).width;
        const px = Math.min(W - tw - 28, Math.max(24, slot.x + 14));
        const py = slot.y - 22;
        drawRoundRect(ctx, px, py, tw + 22, 28, 8, "rgba(246, 238, 220, 0.98)", this.accentHex, 1.8);
        ctx.fillStyle = "#2b2015";
        ctx.textBaseline = "middle";
        ctx.fillText(msg, px + 11, py + 14);
      }
      return;
    }

    if (this.players.length > 0) {
      const activeIdx = ((t / 2.8) | 0) % this.players.length;
      const targetPlayer = this.players[activeIdx];
      if (targetPlayer && targetPlayer.rank >= 1 && targetPlayer.rank <= 10) {
        const s = this.hallSlots[targetPlayer.rank - 1];
        const phrase =
          this.chatterCache.get(targetPlayer.rank) ??
          `${targetPlayer.state} · ${formatTokens(targetPlayer.tokens)}`;
        ctx.font = '600 12px "Microsoft YaHei UI", sans-serif';
        const tw = ctx.measureText(phrase).width;
        const floatY = Math.sin(t * 3 + targetPlayer.rank) * 3;
        const px = Math.min(W - tw - 28, Math.max(24, s.x + 18));
        const py = s.y - 12 + floatY;
        drawRoundRect(
          ctx,
          px,
          py,
          tw + 20,
          26,
          7,
          "rgba(246, 238, 220, 0.95)",
          targetPlayer.self ? "#8b651c" : "#4a3926",
          1.5,
        );
        ctx.fillStyle = "#2b2015";
        ctx.textBaseline = "middle";
        ctx.fillText(phrase, px + 10, py + 13);
      }
    }
  }
}
