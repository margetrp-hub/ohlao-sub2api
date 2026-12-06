import {
  CLOSEUP_METRICS,
  drawDynamicScreenContent,
  drawRoundRect,
  loadImage,
  SCREEN_ART,
  STATION_V3_ASSETS,
} from "../engine/netbar/manifest";
import type { ScreenTheme } from "../types";
import type { RoundSnapshot } from "./rules";

interface BonusOrb {
  x: number;
  y: number;
  pts: number;
  expiresAt: number;
}

interface FloatingNotice {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  spd: number;
}

const SLACK_SCREENS: ScreenTheme[] = ["shooter", "moba", "video", "fishing"];
const BOSS_IDLE_ORDER = [0, 1, 0, 3];
const INSPECT_ORDER = [2, 4, 2, 6];

export class PracticeScene {
  readonly view: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly crtCanvas: HTMLCanvasElement;
  private readonly crtCtx: CanvasRenderingContext2D;
  private readonly observer?: ResizeObserver;
  private readonly orbCallback?: (pts: number) => void;

  private closeupWidth: number = CLOSEUP_METRICS.width;
  private viewAspect = CLOSEUP_METRICS.width / CLOSEUP_METRICS.height;
  private ready = false;
  private disposed = false;
  private loadPromise?: Promise<void>;

  private backgroundImg: HTMLImageElement | null = null;
  private cowBossImg: HTMLImageElement | null = null;
  private screens: Partial<Record<ScreenTheme, HTMLImageElement>> = {};

  private slackScreenIndex = 0;
  private idleSlacking = false;
  private lastSlacking: boolean | null = null;
  private crtFlashTimer = 0;
  private shakeTimer = 0;
  private lastCatches = 0;
  private bossSlide = 0;
  private camX = 0;
  private camY = 0;
  private targetCamX = 0;
  private targetCamY = 0;
  private lastRenderMs = 0;

  private activeOrb: BonusOrb | null = null;
  private nextOrbAt = 0;
  private floaters: FloatingNotice[] = [];
  private readonly rainDrops: RainDrop[] = Array.from({ length: 54 }, (_, i) => ({
    x: (i * 37) % 340,
    y: (i * 53) % 620,
    len: 11 + (i % 4) * 5,
    spd: 270 + (i % 5) * 45,
  }));

  constructor(
    private readonly mount: HTMLElement,
    options?: { onOrbClaim?: (pts: number) => void },
  ) {
    this.orbCallback = options?.onOrbClaim;
    this.view = document.createElement("canvas");
    this.view.className = "practice-pixi-canvas";
    this.view.setAttribute("aria-label", "我的工位：近景摸鱼与老板巡场");
    this.view.setAttribute("role", "img");
    this.view.width = CLOSEUP_METRICS.width;
    this.view.height = CLOSEUP_METRICS.height;
    this.mount.append(this.view);

    const ctx = this.view.getContext("2d");
    if (!ctx) {
      throw new Error("无法初始化近景工位画布");
    }
    this.ctx = ctx;

    this.crtCanvas = document.createElement("canvas");
    this.crtCanvas.width = 320;
    this.crtCanvas.height = 240;
    this.crtCtx = this.crtCanvas.getContext("2d")!;

    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 10 && height > 10) {
            this.viewAspect = width / height;
            this.applyResolution();
          }
        }
      });
      this.observer.observe(this.mount);
    }

    this.view.addEventListener("pointermove", this.handlePointerMove);
    this.view.addEventListener("pointerleave", this.handlePointerLeave);
    this.view.addEventListener("click", this.handleClick);
  }

  isReady(): boolean {
    return this.ready;
  }

  getActiveOrb(): boolean {
    return Boolean(this.activeOrb && performance.now() < this.activeOrb.expiresAt);
  }

  resetRound(): void {
    this.activeOrb = null;
    this.nextOrbAt = 0;
    this.lastCatches = 0;
    this.lastSlacking = null;
    this.slackScreenIndex = Math.floor(Math.random() * SLACK_SCREENS.length);
    this.floaters.length = 0;
  }

  hitOrb(): number {
    if (!this.activeOrb) return 0;
    const now = performance.now();
    if (now >= this.activeOrb.expiresAt) {
      this.activeOrb = null;
      return 0;
    }
    const { pts, x, y } = this.activeOrb;
    this.activeOrb = null;
    this.nextOrbAt = now + 6_500 + Math.random() * 4_500;
    this.spawnFloater(`+${pts} 灵感暴击`, x, y - 16, "#dcc080");
    return pts;
  }

  async load(): Promise<void> {
    if (this.ready) return;
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = (async () => {
      const screenKeys = Object.keys(SCREEN_ART) as ScreenTheme[];
      const [bg, boss, ...screenImgs] = await Promise.all([
        loadImage(STATION_V3_ASSETS.closeupWorkstationBg),
        loadImage(STATION_V3_ASSETS.cowBossStrip),
        ...screenKeys.map((k) => loadImage(SCREEN_ART[k])),
      ]);
      if (this.disposed) return;

      this.backgroundImg = bg;
      this.cowBossImg = boss;
      screenKeys.forEach((k, i) => {
        this.screens[k] = screenImgs[i];
      });

      const rect = this.mount.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        this.viewAspect = rect.width / rect.height;
      }
      this.ready = true;
      this.applyResolution();
      this.render(performance.now());
    })();
    return this.loadPromise;
  }

  render(now: number, state?: RoundSnapshot, reducedMotion = false): void {
    if (!this.ready || this.disposed || !this.backgroundImg) return;

    const dt =
      this.lastRenderMs > 0 ? Math.min(0.05, Math.max(0.001, (now - this.lastRenderMs) / 1000)) : 0.016;
    this.lastRenderMs = now;
    const t = reducedMotion ? 0 : now / 1000;

    // 更新微视差、雨滴与特效
    const damp = Math.min(1, dt * 6);
    this.camX += (this.targetCamX - this.camX) * damp;
    this.camY += (this.targetCamY - this.camY) * damp;
    if (this.crtFlashTimer > 0) this.crtFlashTimer = Math.max(0, this.crtFlashTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    if (!reducedMotion) {
      for (const r of this.rainDrops) {
        r.x -= r.spd * 0.14 * dt;
        r.y += r.spd * dt;
        if (r.y > 600 || r.x < 10) {
          r.y = 40 + Math.random() * 60;
          r.x = 60 + Math.random() * 260;
        }
      }
    }

    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const f = this.floaters[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    const playing = state?.phase === "playing";
    const recovery = Boolean(state && state.recovery > 0);
    const slacking = playing ? Boolean(state?.slacking && !recovery) : this.idleSlacking;

    if (this.lastSlacking !== null && this.lastSlacking !== slacking) {
      this.crtFlashTimer = 0.14;
    }
    this.lastSlacking = slacking;

    if (state && state.catches > this.lastCatches) {
      this.lastCatches = state.catches;
      this.shakeTimer = 0.35;
      this.spawnFloater(
        "被老板发现",
        CLOSEUP_METRICS.crtRect.x + CLOSEUP_METRICS.crtRect.w / 2,
        CLOSEUP_METRICS.crtRect.y - 12,
        "#eaa38c",
      );
    }

    // 老板滑步进退场进度
    if (playing && state?.boss === "inspecting") {
      this.bossSlide = Math.min(1, this.bossSlide + dt * 2.8);
    } else {
      this.bossSlide = Math.max(0, this.bossSlide - dt * 2.4);
    }

    // 灵感暴击球逻辑
    if (playing && !recovery) {
      if (this.activeOrb && now >= this.activeOrb.expiresAt) {
        this.activeOrb = null;
        this.nextOrbAt = now + 5_500;
      } else if (!this.activeOrb && (this.nextOrbAt === 0 || now >= this.nextOrbAt)) {
        const crt = CLOSEUP_METRICS.crtRect;
        this.activeOrb = {
          x: crt.x + crt.w + 48,
          y: crt.y + 68 + Math.sin(t * 2) * 32,
          pts: 55,
          expiresAt: now + 4_200,
        };
        this.nextOrbAt = now + 10_000;
      }
    } else {
      this.activeOrb = null;
    }

    // 绘制近景场景
    const ctx = this.ctx;
    const W = this.closeupWidth;
    const H = CLOSEUP_METRICS.height;
    const centerShift = Math.round((W - CLOSEUP_METRICS.width) / 2);
    const shakeOffset =
      this.shakeTimer > 0 && !reducedMotion
        ? Math.round(Math.sin(t * 75) * 6 * (this.shakeTimer / 0.35))
        : 0;
    const px = centerShift + Math.round(this.camX * 7) + shakeOffset;
    const py = Math.round(this.camY * 4);

    ctx.clearRect(0, 0, W, H);

    // 刚体组：底图 + 雨夜 + 泡面热气 + 中央 CRT 100% 锁死零错位
    ctx.save();
    ctx.translate(px, py);
    ctx.drawImage(
      this.backgroundImg,
      CLOSEUP_METRICS.drawX - 14,
      -12,
      CLOSEUP_METRICS.drawWidth + 28,
      H + 24,
    );

    // 木窗斜雨与泡面蒸汽
    ctx.save();
    ctx.strokeStyle = "rgba(158, 224, 255, 0.44)";
    ctx.lineWidth = 1.6;
    for (const r of this.rainDrops) {
      if (r.x > 10 && r.x < 290 && r.y > 40 && r.y < 590) {
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x - 3, r.y + r.len);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 6; i += 1) {
      const p = (t * 0.55 + i * 0.16) % 1;
      const sx = 310 + Math.sin(t * 2.5 + i * 1.4) * 14;
      const sy = 670 - p * 98;
      ctx.fillStyle = `rgba(255, 248, 232, ${(1 - p) * 0.38})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 6 + p * 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 中央大 CRT 屏幕动态画面
    const theme: ScreenTheme = slacking ? SLACK_SCREENS[this.slackScreenIndex] : "api";
    drawDynamicScreenContent(this.crtCtx, this.screens, theme, t, 7, true);
    const { x: sx, y: sy, w: sw, h: sh } = CLOSEUP_METRICS.crtRect;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, 8);
    ctx.clip();
    ctx.drawImage(this.crtCanvas, 0, 0, 320, 240, sx, sy, sw, sh);

    ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
    for (let y = sy; y < sy + sh; y += 3) {
      ctx.fillRect(sx, y, sw, 1);
    }
    const glassVig = ctx.createRadialGradient(
      sx + sw / 2,
      sy + sh / 2,
      sw * 0.25,
      sx + sw / 2,
      sy + sh / 2,
      sw * 0.72,
    );
    glassVig.addColorStop(0, "rgba(0,0,0,0)");
    glassVig.addColorStop(1, "rgba(6,10,16,0.44)");
    ctx.fillStyle = glassVig;
    ctx.fillRect(sx, sy, sw, sh);

    ctx.fillStyle = "rgba(180, 238, 255, 0.06)";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + sw * 0.52, sy);
    ctx.lineTo(sx + sw * 0.18, sy + sh);
    ctx.lineTo(sx, sy + sh);
    ctx.closePath();
    ctx.fill();

    if (this.crtFlashTimer > 0) {
      ctx.fillStyle = `rgba(235, 255, 250, ${Math.min(1, this.crtFlashTimer * 7)})`;
      ctx.fillRect(sx, sy, sw, sh);
    }
    ctx.restore();

    // 桌面冷暖溢光
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const crtWashCol = slacking ? "rgba(255, 194, 96, 0.24)" : "rgba(82, 227, 164, 0.22)";
    const crtGlow = ctx.createRadialGradient(
      sx + sw / 2,
      sy + sh / 2,
      40,
      sx + sw / 2,
      sy + sh + 45,
      360,
    );
    crtGlow.addColorStop(0, crtWashCol);
    crtGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = crtGlow;
    ctx.fillRect(320, 240, 780, 560);
    ctx.restore();

    // 右侧过道红光预警
    const dangerPulse = 0.55 + Math.sin(t * 7) * 0.28;
    const isWarning = playing && state?.boss === "warning";
    const isInspect = playing && state?.boss === "inspecting";
    if (isWarning || isInspect || this.bossSlide > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const warnAlpha = isWarning ? 0.28 : 0.42 * Math.max(0.25, this.bossSlide);
      const warnGlow = ctx.createRadialGradient(1180, 360, 40, 1180, 400, 360);
      warnGlow.addColorStop(0, `rgba(255, 72, 58, ${warnAlpha * dangerPulse})`);
      warnGlow.addColorStop(0.6, `rgba(255, 150, 60, ${warnAlpha * 0.45 * dangerPulse})`);
      warnGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = warnGlow;
      ctx.fillRect(920, 0, 456, H);
      ctx.restore();
    }

    // 金色灵感暴击球
    if (this.activeOrb) {
      const pulse = 1 + Math.sin(t * 6) * 0.1;
      ctx.save();
      ctx.translate(this.activeOrb.x, this.activeOrb.y);
      ctx.scale(pulse, pulse);
      const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
      halo.addColorStop(0, "rgba(220, 192, 128, 0.52)");
      halo.addColorStop(1, "rgba(220, 192, 128, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fillStyle = "#dcc080";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#1d160c";
      ctx.stroke();

      ctx.fillStyle = "#1d160c";
      ctx.font = '700 16px "Geist Mono", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`+${this.activeOrb.pts}`, 0, 1);
      ctx.restore();
    }

    ctx.restore(); // 结束刚体组

    // 牛老板平滑滑步探头盯屏
    if (this.bossSlide > 0.01 && this.cowBossImg) {
      const ease = 1 - Math.pow(1 - this.bossSlide, 3);
      const cf = !slacking
        ? BOSS_IDLE_ORDER[((t * 2.5) | 0) % BOSS_IDLE_ORDER.length]
        : INSPECT_ORDER[((t * 4.5) | 0) % INSPECT_ORDER.length];
      const startX = W + 34;
      const targetX = W - 401;
      const bx = Math.round(startX + (targetX - startX) * ease) + Math.round(this.camX * 9);
      const size = 468;
      const walkBob =
        this.bossSlide < 0.99 ? -Math.abs(Math.sin(this.bossSlide * Math.PI * 3)) * 8 : 0;
      const by = H - size + 18 + Math.round(Math.sin(t * 3.8) * 4 + walkBob) + Math.round(this.camY * 5);
      ctx.drawImage(this.cowBossImg, cf * 448, 0, 448, 448, bx, by, size, size);

      const glintPhase = (t * 0.9) % 2.5;
      if (glintPhase < 0.45 && this.bossSlide > 0.65) {
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
        ctx.fillRect(bx + 150 + glintPhase * 260, by + 168, 16, 28);
        ctx.restore();
      }
    }

    // 老板巡场/预警右上提示胶囊
    if (isInspect && slacking) {
      const boxX = Math.max(540, W - 384);
      const boxY = 92;
      drawRoundRect(ctx, boxX, boxY, 334, 44, 11, "rgba(19, 16, 12, 0.90)", "#eaa38c", 1.4);
      ctx.fillStyle = "#eaa38c";
      ctx.beginPath();
      ctx.arc(boxX + 20, boxY + 22, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4edde";
      ctx.font = '600 13px "Microsoft YaHei UI", sans-serif';
      ctx.textBaseline = "middle";
      ctx.fillText("老板正在巡视工位 · 松手保分", boxX + 34, boxY + 23);
    } else if (isWarning) {
      const boxX = Math.max(540, W - 280);
      drawRoundRect(ctx, boxX, 92, 230, 40, 11, "rgba(19, 16, 12, 0.88)", "#8b651c", 1.2);
      ctx.fillStyle = "#dcc080";
      ctx.beginPath();
      ctx.arc(boxX + 20, 112, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4edde";
      ctx.font = '500 13px "Microsoft YaHei UI", sans-serif';
      ctx.textBaseline = "middle";
      ctx.fillText("走廊脚步声逼近…", boxX + 34, 113);
    }

    // 上浮加分跳字
    ctx.save();
    ctx.translate(centerShift, 0);
    for (const ft of this.floaters) {
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 16px "Microsoft YaHei UI", monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(10, 12, 18, 0.85)";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
    ctx.restore();
  }

  destroy(): void {
    this.disposed = true;
    this.observer?.disconnect();
    this.view.removeEventListener("pointermove", this.handlePointerMove);
    this.view.removeEventListener("pointerleave", this.handlePointerLeave);
    this.view.removeEventListener("click", this.handleClick);
    this.view.remove();
  }

  private applyResolution(): void {
    this.closeupWidth = Math.round(
      Math.max(1140, Math.min(CLOSEUP_METRICS.drawWidth - 28, CLOSEUP_METRICS.height * this.viewAspect)),
    );
    if (
      this.view.width !== this.closeupWidth ||
      this.view.height !== CLOSEUP_METRICS.height
    ) {
      this.view.width = this.closeupWidth;
      this.view.height = CLOSEUP_METRICS.height;
      if (this.ready) this.render(performance.now());
    }
  }

  private spawnFloater(text: string, x: number, y: number, color: string): void {
    this.floaters.push({ text, x, y, vy: -38, color, life: 1.2, maxLife: 1.2 });
  }

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.view.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.targetCamX = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    this.targetCamY = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
  };

  private handlePointerLeave = (): void => {
    this.targetCamX = 0;
    this.targetCamY = 0;
  };

  private handleClick = (e: MouseEvent): void => {
    if (!this.ready) return;
    const rect = this.view.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * this.view.width;
    const y = ((e.clientY - rect.top) / rect.height) * this.view.height;
    const centerShift = Math.round((this.closeupWidth - CLOSEUP_METRICS.width) / 2);
    const lx = x - centerShift - this.camX * 7;
    const ly = y - this.camY * 4;

    // 优先检测是否击破灵感暴击球
    if (this.activeOrb) {
      const dx = lx - this.activeOrb.x;
      const dy = ly - this.activeOrb.y;
      if (dx * dx + dy * dy <= 42 * 42) {
        const pts = this.hitOrb();
        if (pts > 0) this.orbCallback?.(pts);
        return;
      }
    }

    // 待机态点击 CRT 可自由切换画面预览
    const crt = CLOSEUP_METRICS.crtRect;
    if (lx >= crt.x && lx <= crt.x + crt.w && ly >= crt.y && ly <= crt.y + crt.h) {
      this.idleSlacking = !this.idleSlacking;
      this.crtFlashTimer = 0.14;
      if (this.idleSlacking) {
        this.slackScreenIndex = (this.slackScreenIndex + 1) % SLACK_SCREENS.length;
      }
    }
  };
}
