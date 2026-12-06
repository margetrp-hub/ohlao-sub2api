import { resolveCanvasThemePalette } from "../../core/runtime";
import { soundEngine } from "../../core/sound";
import type { LotteryDrawnPrize, LotteryPrizePublic } from "../../types";

export interface WheelSegment {
  id: string;
  main: string;
  sub: string;
  kind: "empty" | "balance" | "points";
  highlight: boolean;
  value: number;
}

export const FALLBACK_WHEEL_SEGMENTS: WheelSegment[] = [
  { id: "demo_b5", main: "$5.00", sub: "余额奖励", kind: "balance", highlight: true, value: 5 },
  { id: "demo_e1", main: "谢谢参与", sub: "试玩预览", kind: "empty", highlight: false, value: 0 },
  { id: "demo_p300", main: "+300分", sub: "积分回血", kind: "points", highlight: false, value: 300 },
  { id: "demo_b1", main: "$1.00", sub: "余额奖励", kind: "balance", highlight: false, value: 1 },
  { id: "demo_p100", main: "+100分", sub: "积分回血", kind: "points", highlight: false, value: 100 },
  { id: "demo_e2", main: "谢谢参与", sub: "保底累计", kind: "empty", highlight: false, value: 0 },
  { id: "demo_b2", main: "$2.00", sub: "余额奖励", kind: "balance", highlight: true, value: 2 },
  { id: "demo_p150", main: "+150分", sub: "积分回血", kind: "points", highlight: false, value: 150 },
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
    const isTopBalance = pz.kind === "balance" && (val >= 1 || (maxBalance > 0 && val >= maxBalance));
    const subFallback =
      pz.kind === "balance" ? "实时余额" : pz.kind === "points" ? "积分回血" : "谢谢参与";
    return {
      id: pz.id,
      main: pz.label || subFallback,
      sub: pz.detail || subFallback,
      kind: pz.kind,
      highlight: isTopBalance,
      value: val,
    };
  });
}

function drawResultWeight(r: LotteryDrawnPrize): number {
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

function truncateText(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export class LuckyWheelCanvas {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");

  private segments: WheelSegment[] = FALLBACK_WHEEL_SEGMENTS;
  private rotation = 0;
  private tickAngle = 0;
  private spinning = false;
  private activeIndex = -1;
  private rafId = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onCenterClick?: () => void,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("无法创建转盘 2D 上下文");
    }
    this.ctx = ctx;
    this.canvas.addEventListener("click", this.handleCanvasClick);
    this.draw();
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

  async spinToSegment(targetIdx: number, extraTurns = 5, durationMs = 2050): Promise<void> {
    if (this.spinning) return;
    const count = this.segments.length;
    const safeIdx = ((targetIdx % count) + count) % count;
    const step = (Math.PI * 2) / count;
    const jitter = (Math.random() - 0.5) * step * 0.24;
    const desiredMod = (((-safeIdx * step + jitter) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const currentMod = ((this.rotation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    let deltaMod = (desiredMod - currentMod + Math.PI * 2) % (Math.PI * 2);
    if (deltaMod < 0.4) deltaMod += Math.PI * 2;
    const startRot = this.rotation;
    const targetRot = startRot + extraTurns * Math.PI * 2 + deltaMod;

    this.spinning = true;
    this.activeIndex = -1;

    if (this.reducedMotion?.matches) {
      this.rotation = targetRot;
      this.spinning = false;
      this.activeIndex = safeIdx;
      this.draw();
      return;
    }

    await new Promise<void>((resolve) => {
      const startTime = performance.now();
      let prevRot = startRot;
      let prevTime = startTime;

      const tick = (now: number) => {
        const dt = Math.max(0.001, (now - prevTime) / 1000);
        prevTime = now;
        const p = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - p, 4);
        const currRot = startRot + (targetRot - startRot) * eased;

        const prevStep = Math.floor((prevRot + step * 0.5) / step);
        const currStep = Math.floor((currRot + step * 0.5) / step);
        if (currStep !== prevStep) {
          const speedNorm = Math.min(1, (currRot - prevRot) / dt / 18);
          this.tickAngle = -(0.12 + speedNorm * 0.24);
          if (p < 0.92) {
            soundEngine.playClick();
          }
        }
        this.tickAngle *= Math.pow(0.0005, dt);
        prevRot = currRot;

        this.rotation = currRot;
        this.draw();

        if (p < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.rafId = 0;
          this.tickAngle = 0;
          this.spinning = false;
          this.activeIndex = safeIdx;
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
    this.canvas.removeEventListener("click", this.handleCanvasClick);
  }

  private handleCanvasClick = (e: MouseEvent): void => {
    if (this.spinning || !this.onCenterClick) return;
    const rect = this.canvas.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    if (dx * dx + dy * dy <= 42 * 42) {
      this.onCenterClick();
    }
  };

  private draw(): void {
    const pal = resolveCanvasThemePalette();
    const ctx = this.ctx;
    const W = 680;
    const H = 680;
    const cx = 340;
    const cy = 340;
    const outerR = 324;
    const rimInnerR = 300;
    const wheelR = 296;
    const count = this.segments.length;
    const step = (Math.PI * 2) / count;

    ctx.clearRect(0, 0, W, H);

    // 1. 外圈表圈与精密刻度（自适应亮/暗与四套 Pearl 主题色）
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = pal.surfaceMuted;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    const tickCount = Math.max(48, count * 6);
    const majorEvery = Math.max(4, Math.round(tickCount / count));
    for (let k = 0; k < tickCount; k += 1) {
      const a = (k / tickCount) * Math.PI * 2 - Math.PI / 2;
      const major = k % majorEvery === 0;
      const r1 = major ? 304 : 309;
      const r2 = 318;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.strokeStyle = major ? pal.primary : pal.border;
      ctx.lineWidth = major ? 2.4 : 1.4;
      ctx.stroke();
    }
    ctx.restore();

    // 2. 旋转盘面扇区
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.rotation);

    const fontMainSize = count > 8 ? 20 : 23;
    const fontSubSize = count > 8 ? 13 : 15;
    const maxMainChars = count > 8 ? 6 : 8;
    const maxSubChars = count > 8 ? 6 : 8;

    for (let i = 0; i < count; i += 1) {
      const seg = this.segments[i];
      const midAngle = -Math.PI / 2 + i * step;
      const startAngle = midAngle - step / 2;
      const endAngle = midAngle + step / 2;
      const isWinner = !this.spinning && this.activeIndex === i;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelR, startAngle, endAngle);
      ctx.closePath();

      ctx.fillStyle = i % 2 === 0 ? pal.surface : pal.surfaceMuted;
      ctx.fill();

      if (seg.highlight || isWinner) {
        ctx.save();
        ctx.globalAlpha = isWinner ? 0.2 : 0.09;
        ctx.fillStyle = pal.primary;
        ctx.fill();
        ctx.restore();
      }

      if (isWinner) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = pal.primary;
        ctx.stroke();
      }

      // 分隔细线
      ctx.beginPath();
      ctx.moveTo(Math.cos(startAngle) * 66, Math.sin(startAngle) * 66);
      ctx.lineTo(Math.cos(startAngle) * wheelR, Math.sin(startAngle) * wheelR);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = pal.border;
      ctx.stroke();

      // 外缘铆钉点
      ctx.beginPath();
      ctx.arc(
        Math.cos(startAngle) * (rimInnerR + 10),
        Math.sin(startAngle) * (rimInnerR + 10),
        3.2,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = pal.primary;
      ctx.fill();

      // 水平切向排版文字
      ctx.save();
      ctx.rotate(midAngle + Math.PI / 2);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.fillStyle = isWinner || seg.highlight
        ? pal.primary
        : seg.kind === "empty"
          ? pal.textMuted
          : pal.text;
      ctx.font = `600 ${fontMainSize}px "Geist Variable", "Geist", "Microsoft YaHei UI", sans-serif`;
      ctx.fillText(truncateText(seg.main, maxMainChars), 0, -212);

      ctx.fillStyle = pal.textMuted;
      ctx.font = `500 ${fontSubSize}px "Geist Variable", "Geist", "Microsoft YaHei UI", sans-serif`;
      ctx.fillText(truncateText(seg.sub, maxSubChars), 0, -172);
      ctx.restore();
    }

    // 外收口细圆
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.border;
    ctx.stroke();
    ctx.restore();

    // 3. 中心精密轴盖
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 66, 0, Math.PI * 2);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = pal.primary;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = this.spinning ? pal.textMuted : pal.primary;
    ctx.font = '600 22px "Geist Variable", "Geist", "Microsoft YaHei UI", sans-serif';
    ctx.fillText(this.spinning ? "运行中" : "转动", cx, cy);
    ctx.restore();

    // 4. 顶部 12 点钟棘轮摆动游标指针
    ctx.save();
    ctx.translate(cx, 24);
    ctx.rotate(this.tickAngle);

    ctx.beginPath();
    ctx.moveTo(0, 38);
    ctx.lineTo(-14, -4);
    ctx.lineTo(14, -4);
    ctx.closePath();
    ctx.fillStyle = pal.primary;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.surface;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 2, 5, 0, Math.PI * 2);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.restore();
  }
}
