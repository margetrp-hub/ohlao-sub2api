import {
  computeVernierTick,
  quinticEaseOut,
  springOvershoot,
} from "@ai-design-system/effects";
import { resolveCanvasThemePalette } from "../../core/runtime";
import { soundEngine } from "../../core/sound";
import type { LotteryDrawnPrize, LotteryPrizePublic } from "../../types";

export interface WheelSegment {
  id: string;
  main: string;
  sub: string;
  kind: "empty" | "balance" | "points" | "subscription_pass";
  highlight: boolean;
  value: number;
  durationHours?: number;
}

export type WheelToneKey = "a" | "b" | "c" | "jackpot";

export interface FormattedWheelCopy {
  headline: string;
  caption: string;
}

interface WheelParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  life: number;
  maxLife: number;
  color: string;
}

const LOGICAL_SIZE = 800;
const CX = 400;
const CY = 400;
const OUTER_R = 382;
const RIM_INNER_R = 354;
const WHEEL_R = 348;

export const FALLBACK_WHEEL_SEGMENTS: WheelSegment[] = [
  { id: "demo_b5", main: "$5.00", sub: "锦鲤额度", kind: "balance", highlight: true, value: 5 },
  { id: "demo_e1", main: "谢谢参与", sub: "下次更欧", kind: "empty", highlight: false, value: 0 },
  { id: "demo_p300", main: "+300", sub: "积分回血", kind: "points", highlight: false, value: 300 },
  { id: "demo_b1", main: "$1.00", sub: "实时额度", kind: "balance", highlight: false, value: 1 },
  { id: "demo_p100", main: "+100", sub: "积分回血", kind: "points", highlight: false, value: 100 },
  { id: "demo_e2", main: "谢谢参与", sub: "保底累计", kind: "empty", highlight: false, value: 0 },
  { id: "demo_b2", main: "$2.00", sub: "高额余额", kind: "balance", highlight: true, value: 2 },
  { id: "demo_p150", main: "+150", sub: "积分回血", kind: "points", highlight: false, value: 150 },
];

export function buildWheelSegments(prizes?: LotteryPrizePublic[] | null): WheelSegment[] {
  if (!prizes || prizes.length < 2) {
    return FALLBACK_WHEEL_SEGMENTS;
  }
  const maxBalance = Math.max(
    0,
    ...prizes.filter((p) => p.kind === "balance").map((p) => Number(p.value) || 0),
  );
  return prizes.map((pz) => {
    const val = Number(pz.value) || 0;
    const isTopBalance = pz.kind === "balance" && maxBalance > 0 && val >= maxBalance;
    const subFallback =
      pz.kind === "subscription_pass"
        ? pz.groupName || "专属畅用"
        : pz.kind === "balance"
          ? "实时额度"
          : pz.kind === "points"
            ? "积分回血"
            : "下次更欧";
    return {
      id: pz.id,
      main: pz.label || subFallback,
      sub: pz.detail || subFallback,
      kind: pz.kind,
      highlight: isTopBalance || pz.kind === "subscription_pass",
      value: val,
      durationHours: pz.durationHours,
    };
  });
}

/**
 * 提炼大转盘扇区的两行简明展示文案（主数值放大、副标清晰），杜绝长串挤压与省略号。
 */
export function formatWheelPrizeCopy(seg: WheelSegment): FormattedWheelCopy {
  const rawMain = (seg.main || "").trim();
  const rawSub = (seg.sub || "").trim();

  if (seg.kind === "balance") {
    const moneyMatch = rawMain.match(/\$?\s*(\d+(?:\.\d{1,2})?)/);
    const headline = moneyMatch
      ? `$${Number(moneyMatch[1]).toFixed(2)}`
      : rawMain || `$${Number(seg.value || 0).toFixed(2)}`;
    const stripped = rawMain.replace(/\$?\s*\d+(?:\.\d{1,2})?/, "").trim();
    const caption =
      stripped && stripped !== "额度"
        ? stripped
        : rawSub && rawSub.length <= 8
          ? rawSub
          : "实时额度";
    return { headline, caption };
  }

  if (seg.kind === "subscription_pass") {
    const hours = Number(seg.durationHours || 0);
    const headline = hours > 0 ? `+${hours}h` : rawMain.slice(0, 6) || "专属体验";
    const caption = rawSub && rawSub.length <= 8 ? rawSub : "专属畅用";
    return { headline, caption };
  }

  if (seg.kind === "points") {
    const ptsMatch = rawMain.match(/[+-]?\s*(\d+)/);
    const ptsNum = ptsMatch ? Number(ptsMatch[1]) : Math.max(0, Math.round(seg.value || 0));
    const headline = `+${ptsNum}`;
    const stripped = rawMain.replace(/[+-]?\s*\d+/, "").trim();
    const caption =
      stripped && stripped !== "积分"
        ? stripped
        : rawSub && rawSub.length <= 8
          ? rawSub
          : "积分回血";
    return { headline, caption };
  }

  const headline = rawMain && rawMain.length <= 6 ? rawMain : "谢谢参与";
  const caption = rawSub && rawSub.length <= 8 ? rawSub : "下次更欧";
  return { headline, caption };
}

/**
 * 为任意扇区数量（含 5、7 等奇数扇区）计算环状 3 阶分色序列，确保闭合圆环中无两个相邻普通扇区同色。
 */
export function resolveSegmentTones(count: number, highlights: boolean[]): WheelToneKey[] {
  const safeCount = Math.max(2, count);
  const tones: WheelToneKey[] = Array.from({ length: safeCount }, () => "a");
  const pool: Array<"a" | "b" | "c"> = ["a", "b", "c"];

  for (let i = 0; i < safeCount; i += 1) {
    if (highlights[i]) {
      tones[i] = "jackpot";
      continue;
    }
    const prev = i > 0 ? tones[i - 1] : null;
    let choice = pool[0];
    for (const candidate of pool) {
      if (candidate !== prev) {
        choice = candidate;
        break;
      }
    }
    tones[i] = choice;
  }

  // 检查首尾相接处的普通扇区碰撞
  if (safeCount >= 3 && tones[0] !== "jackpot" && tones[safeCount - 1] === tones[0]) {
    const left = tones[safeCount - 2];
    const right = tones[0];
    for (const candidate of pool) {
      if (candidate !== left && candidate !== right) {
        tones[safeCount - 1] = candidate;
        break;
      }
    }
  }

  return tones;
}

function drawResultWeight(r: LotteryDrawnPrize): number {
  if (r.kind === "subscription_pass") return 2_000_000 + (Number(r.durationHours) || 0);
  if (r.kind === "balance") return 1_000_000 + (Number(r.value) || 0) * 100;
  if (r.kind === "points") return 1_000 + (Number(r.value) || 0);
  return 0;
}

export function resolveTargetSegmentIndex(
  segments: WheelSegment[],
  results: LotteryDrawnPrize[],
): number {
  if (segments.length === 0) return 0;
  if (!results || results.length === 0) return 0;

  let best = results[0];
  let bestScore = drawResultWeight(best);
  for (let i = 1; i < results.length; i += 1) {
    const score = drawResultWeight(results[i]);
    if (score > bestScore) {
      bestScore = score;
      best = results[i];
    }
  }

  const byId = segments.findIndex((s) => s.id === best.id);
  if (byId >= 0) return byId;

  const byLabel = segments.findIndex((s) => s.main === best.label);
  if (byLabel >= 0) return byLabel;

  const byKind = segments.findIndex((s) => s.kind === best.kind);
  return byKind >= 0 ? byKind : 0;
}

function normalizeSignedAngle(delta: number): number {
  let d = delta % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class LuckyWheelCanvas {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");

  private segments: WheelSegment[] = FALLBACK_WHEEL_SEGMENTS;
  private rotation = 0;
  private tickAngle = 0;
  private angularSpeed = 0;
  private spinning = false;
  private activeIndex = -1;
  private shimmerPhase = 0;
  private particles: WheelParticle[] = [];
  private rafId = 0;
  private celebrateRafId = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onCenterClick?: () => void,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("无法创建转盘 2D 上下文");
    }
    this.ctx = ctx;
    this.syncBackingStore();
    this.canvas.addEventListener("click", this.handleCanvasClick);
    this.draw();
  }

  private syncBackingStore(): number {
    const dpr =
      typeof window !== "undefined" ? Math.max(1, Math.min(2, window.devicePixelRatio || 1)) : 1;
    const targetPx = Math.round(LOGICAL_SIZE * dpr);
    if (this.canvas.width !== targetPx || this.canvas.height !== targetPx) {
      this.canvas.width = targetPx;
      this.canvas.height = targetPx;
    }
    return dpr;
  }

  getSegments(): readonly WheelSegment[] {
    return this.segments;
  }

  isSpinning(): boolean {
    return this.spinning;
  }

  setSegments(next: WheelSegment[]): void {
    const safeNext = next.length >= 2 ? next : FALLBACK_WHEEL_SEGMENTS;
    this.segments = safeNext;
    if (!this.spinning) {
      if (this.activeIndex >= safeNext.length) {
        this.activeIndex = -1;
      }
      this.draw();
    }
  }

  setActiveIndex(idx: number): void {
    this.activeIndex = idx;
    this.draw();
  }

  redraw(): void {
    this.draw();
  }

  async spinToSegment(targetIdx: number, extraTurns = 5, durationMs = 2350): Promise<void> {
    if (this.spinning) return;
    this.stopCelebrate();

    const count = this.segments.length;
    const safeIdx = ((targetIdx % count) + count) % count;
    const step = (Math.PI * 2) / count;
    const jitter = (Math.random() - 0.5) * step * 0.22;
    const desiredMod = (((-safeIdx * step + jitter) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const currentMod = ((this.rotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let deltaMod = (desiredMod - currentMod + Math.PI * 2) % (Math.PI * 2);
    if (deltaMod < 0.45) deltaMod += Math.PI * 2;
    const startRot = this.rotation;
    const targetRot = startRot + extraTurns * Math.PI * 2 + deltaMod;
    const windupAngle = -0.114; // -6.5° 逆向蓄力回拉

    this.spinning = true;
    this.activeIndex = -1;
    this.shimmerPhase = 0;

    if (this.reducedMotion?.matches) {
      this.rotation = targetRot;
      this.angularSpeed = 0;
      this.spinning = false;
      this.activeIndex = safeIdx;
      this.draw();
      return;
    }

    await new Promise<void>((resolve) => {
      const startTime = performance.now();
      let prevRot = startRot;
      let prevTime = startTime;
      let pointerVel = 0;
      let pointerAng = 0;
      const windupRatio = 0.11;

      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
        prevTime = now;
        const p = Math.min(1, (now - startTime) / durationMs);

        let currRot: number;
        if (p < windupRatio) {
          const wp = p / windupRatio;
          currRot = startRot + windupAngle * Math.sin(wp * Math.PI * 0.5);
        } else {
          const mp = (p - windupRatio) / (1 - windupRatio);
          const q = quinticEaseOut(mp);
          // 末段融合轻微弹簧阻尼落锁（过冲 1.0 -> 0）
          const settleWeight = mp > 0.86 ? (mp - 0.86) / 0.14 : 0;
          const tailOffset =
            settleWeight > 0
              ? (springOvershoot(settleWeight) - 1) * Math.min(0.035, step * 0.04) * (1 - settleWeight)
              : 0;
          const windupAnchor = startRot + windupAngle;
          currRot = windupAnchor + (targetRot - windupAnchor) * q + tailOffset;
        }

        const instVel = (currRot - prevRot) / dt;
        this.angularSpeed = instVel;

        // 跨越扇区边界时拨动顶部棘轮指针
        const prevStep = Math.floor((prevRot + step * 0.5) / step);
        const currStep = Math.floor((currRot + step * 0.5) / step);
        if (currStep !== prevStep) {
          const speedNorm = Math.min(1, Math.abs(instVel) / 18);
          const sign = instVel >= 0 ? -1 : 1;
          pointerVel += sign * (6.5 + speedNorm * 11.5);
          if (p >= windupRatio && p < 0.94) {
            soundEngine.playClick();
          }
        }

        // 二阶弹簧阻尼回弹指针拨片
        const springForce = -220 * pointerAng - 16 * pointerVel;
        pointerVel += springForce * dt;
        pointerAng = Math.max(-0.46, Math.min(0.46, pointerAng + pointerVel * dt));
        this.tickAngle = pointerAng;

        prevRot = currRot;
        this.rotation = currRot;
        this.draw();

        if (p < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = 0;
          this.rotation = targetRot;
          this.angularSpeed = 0;
          this.tickAngle = 0;
          this.spinning = false;
          this.activeIndex = safeIdx;
          this.spawnWinCelebration(safeIdx);
          this.draw();
          resolve();
        }
      };
      this.rafId = requestAnimationFrame(tick);
    });
  }

  destroy(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.stopCelebrate();
    this.canvas.removeEventListener("click", this.handleCanvasClick);
  }

  private stopCelebrate(): void {
    if (this.celebrateRafId) cancelAnimationFrame(this.celebrateRafId);
    this.celebrateRafId = 0;
    this.particles = [];
    this.shimmerPhase = 0;
  }

  private spawnWinCelebration(segIdx: number): void {
    const pal = resolveCanvasThemePalette();
    const seg = this.segments[segIdx];
    const isReward = Boolean(seg && seg.kind !== "empty");
    const count = isReward ? 42 : 18;
    const colors = [pal.primary, pal.text, "#f5d78e", "#8ce9d0", pal.surfaceMuted];

    this.particles = Array.from({ length: count }, (_, idx) => {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.45;
      const spd = (isReward ? 210 : 120) + Math.random() * (isReward ? 290 : 160);
      return {
        x: CX + (Math.random() - 0.5) * 42,
        y: CY - 140 + (Math.random() - 0.5) * 60,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (isReward ? 80 : 40),
        size: 5 + Math.random() * 6,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 12,
        life: 1.05 + Math.random() * 0.45,
        maxLife: 1.35,
        color: colors[idx % colors.length],
      };
    });

    const start = performance.now();
    let prev = start;
    const stepCelebrate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
      prev = now;
      const elapsed = (now - start) / 1000;
      this.shimmerPhase = Math.min(1, elapsed / 1.15);

      let alive = false;
      for (const pt of this.particles) {
        pt.vx *= Math.pow(0.28, dt);
        pt.vy += 420 * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.angle += pt.spin * dt;
        pt.life -= dt;
        if (pt.life > 0) alive = true;
      }

      this.draw();
      if (alive || this.shimmerPhase < 1) {
        this.celebrateRafId = requestAnimationFrame(stepCelebrate);
      } else {
        this.celebrateRafId = 0;
        this.particles = [];
        this.shimmerPhase = 0;
        this.draw();
      }
    };
    this.celebrateRafId = requestAnimationFrame(stepCelebrate);
  }

  private handleCanvasClick = (e: MouseEvent): void => {
    if (this.spinning || !this.onCenterClick) return;
    const rect = this.canvas.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    if (dx * dx + dy * dy <= 52 * 52) {
      this.onCenterClick();
    }
  };

  private fitTextSize(text: string, maxWidth: number, startPx: number, minPx: number, weight: number): number {
    const ctx = this.ctx;
    for (let px = startPx; px >= minPx; px -= 2) {
      ctx.font = `${weight} ${px}px "Geist Variable", "Geist", "Microsoft YaHei UI", sans-serif`;
      if (ctx.measureText(text).width <= maxWidth) {
        return px;
      }
    }
    return minPx;
  }

  private draw(): void {
    const dpr = this.syncBackingStore();
    const pal = resolveCanvasThemePalette();
    const ctx = this.ctx;
    const count = this.segments.length;
    const step = (Math.PI * 2) / count;
    const tones = resolveSegmentTones(
      count,
      this.segments.map((s) => s.highlight),
    );

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, LOGICAL_SIZE, LOGICAL_SIZE);

    // 1. 外圈金属表圈 + 60 刻度光学游标波浪（computeVernierTick）
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, OUTER_R, 0, Math.PI * 2);
    ctx.fillStyle = pal.surfaceMuted;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    const tickCount = 60;
    const majorEvery = Math.max(5, Math.round(tickCount / count));
    for (let k = 0; k < tickCount; k += 1) {
      const a = (k / tickCount) * Math.PI * 2 - Math.PI / 2;
      const distNorm = normalizeSignedAngle(a + Math.PI / 2) / Math.PI;
      const vernier = computeVernierTick(distNorm, 0.16);
      const major = k % majorEvery === 0;
      const r1 = (major ? 356 : 362) - vernier.heightBoost * 5.5;
      const r2 = 376;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1);
      ctx.lineTo(CX + Math.cos(a) * r2, CY + Math.sin(a) * r2);
      ctx.strokeStyle = major || vernier.brightness > 0.35 ? pal.primary : pal.border;
      ctx.globalAlpha = major ? 0.95 : 0.48 + vernier.brightness * 0.5;
      ctx.lineWidth = (major ? 2.8 : 1.5) + vernier.weight * 1.1;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 2. 旋转扇区面片（三阶分色避免奇数撞色）
    ctx.save();
    ctx.translate(CX, CY);
    ctx.rotate(this.rotation);

    for (let i = 0; i < count; i += 1) {
      const seg = this.segments[i];
      const tone = tones[i];
      const midAngle = -Math.PI / 2 + i * step;
      const startAngle = midAngle - step / 2;
      const endAngle = midAngle + step / 2;
      const isWinner = !this.spinning && this.activeIndex === i;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, WHEEL_R, startAngle, endAngle);
      ctx.closePath();

      if (tone === "jackpot") {
        const grad = ctx.createRadialGradient(0, 0, 56, 0, 0, WHEEL_R);
        grad.addColorStop(0, pal.surface);
        grad.addColorStop(0.45, pal.primarySoft);
        grad.addColorStop(1, pal.primary);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = pal.surface;
        ctx.fill();
        ctx.restore();
      } else if (tone === "a") {
        ctx.fillStyle = pal.surface;
        ctx.fill();
      } else if (tone === "b") {
        ctx.fillStyle = pal.surfaceMuted;
        ctx.fill();
      } else {
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.save();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = pal.primary;
        ctx.fill();
        ctx.restore();
      }

      if (isWinner) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = pal.primary;
        ctx.fill();
        if (this.shimmerPhase > 0 && this.shimmerPhase < 1) {
          const sweepR = 80 + this.shimmerPhase * (WHEEL_R - 70);
          const sweepGrad = ctx.createRadialGradient(0, 0, Math.max(10, sweepR - 64), 0, 0, sweepR + 30);
          sweepGrad.addColorStop(0, "rgba(255,255,255,0)");
          sweepGrad.addColorStop(0.5, "rgba(255,255,255,0.42)");
          sweepGrad.addColorStop(1, "rgba(255,255,255,0)");
          ctx.globalAlpha = 0.85 * (1 - this.shimmerPhase);
          ctx.fillStyle = sweepGrad;
          ctx.fill();
        }
        ctx.restore();
        ctx.lineWidth = 4;
        ctx.strokeStyle = pal.primary;
        ctx.stroke();
      }

      // 旋转速度弧线尾迹
      const speedNorm = Math.min(1, Math.abs(this.angularSpeed) / 28);
      if (this.spinning && speedNorm > 0.28 && i % 2 === 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, WHEEL_R - 18, startAngle + 0.08, endAngle - 0.08);
        ctx.lineWidth = 4;
        ctx.globalAlpha = speedNorm * 0.28;
        ctx.strokeStyle = pal.primary;
        ctx.stroke();
        ctx.restore();
      }

      // 分隔细线
      ctx.beginPath();
      ctx.moveTo(Math.cos(startAngle) * 78, Math.sin(startAngle) * 78);
      ctx.lineTo(Math.cos(startAngle) * WHEEL_R, Math.sin(startAngle) * WHEEL_R);
      ctx.lineWidth = 2;
      ctx.strokeStyle = pal.border;
      ctx.stroke();

      // 外缘铆钉
      ctx.beginPath();
      ctx.arc(
        Math.cos(startAngle) * (RIM_INNER_R + 11),
        Math.sin(startAngle) * (RIM_INNER_R + 11),
        4,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = pal.primary;
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(0, 0, WHEEL_R, 0, Math.PI * 2);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = pal.border;
    ctx.stroke();
    ctx.restore();

    // 3. 摩天轮重力自平衡水平排版（所有文字永远水平正立，绝不倒立与截断）
    const labelRadius = count <= 6 ? 216 : 228;
    const maxChordW = Math.max(120, Math.min(230, 2 * labelRadius * Math.sin(step / 2) * 0.86));
    const maxMainPx = count <= 5 ? 48 : count <= 7 ? 42 : 34;
    const maxSubPx = count <= 5 ? 23 : 20;

    for (let i = 0; i < count; i += 1) {
      const seg = this.segments[i];
      const isWinner = !this.spinning && this.activeIndex === i;
      const worldMidAngle = -Math.PI / 2 + i * step + this.rotation;
      const tx = CX + Math.cos(worldMidAngle) * labelRadius;
      const ty = CY + Math.sin(worldMidAngle) * labelRadius;
      const copy = formatWheelPrizeCopy(seg);

      const mainPx = this.fitTextSize(copy.headline, maxChordW, maxMainPx, 24, 700);
      const subPx = this.fitTextSize(copy.caption, maxChordW * 0.94, maxSubPx, 15, 500);

      ctx.save();
      ctx.translate(tx, ty);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.fillStyle =
        isWinner || seg.highlight
          ? pal.primary
          : seg.kind === "empty"
            ? pal.textMuted
            : pal.text;
      ctx.font = `700 ${mainPx}px "Geist Variable", "Geist", "Microsoft YaHei UI", sans-serif`;
      ctx.fillText(copy.headline, 0, -14);

      ctx.fillStyle = seg.highlight || isWinner ? pal.text : pal.textMuted;
      ctx.font = `500 ${subPx}px "Geist Variable", "Geist", "Microsoft YaHei UI", sans-serif`;
      ctx.fillText(copy.caption, 0, 22);
      ctx.restore();
    }

    // 4. 中心精密轴盖
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, 78, 0, Math.PI * 2);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = pal.primary;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(CX, CY, 66, 0, Math.PI * 2);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = this.spinning ? pal.textMuted : pal.primary;
    ctx.font = '700 26px "Geist Variable", "Geist", "Microsoft YaHei UI", sans-serif';
    ctx.fillText(this.spinning ? "运转中" : "开转", CX, CY);
    ctx.restore();

    // 5. 停稳主题礼花粒子迸发
    if (this.particles.length > 0) {
      ctx.save();
      for (const pt of this.particles) {
        if (pt.life <= 0) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.angle);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size * 0.5, -pt.size * 0.3, pt.size, pt.size * 0.6);
        ctx.restore();
      }
      ctx.restore();
    }

    // 6. 顶部 12 点钟二阶弹簧阻尼棘轮拨片
    ctx.save();
    ctx.translate(CX, 28);
    ctx.rotate(this.tickAngle);

    ctx.beginPath();
    ctx.moveTo(0, 44);
    ctx.lineTo(-16, -4);
    ctx.lineTo(16, -4);
    ctx.closePath();
    ctx.fillStyle = pal.primary;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = pal.surface;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 3, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }
}
