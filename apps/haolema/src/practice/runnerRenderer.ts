import { assetPath } from "../core/runtime";
import type { RunnerSnapshot } from "./runnerRules";

interface RunnerFloater {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

function loadImg(url: string): HTMLImageElement {
  const img = new Image();
  img.src = url;
  return img;
}

export class RunnerCanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private floaters: RunnerFloater[] = [];
  private trackOffset = 0;

  private readonly bgImg = loadImg(assetPath("station-master-v3/netbar-background-empty.webp"));
  private readonly horseImg = loadImg(assetPath("station-master-v3/horse-gaming-strip.webp"));
  private readonly bossImg = loadImg(assetPath("station-master-v3/cow-boss-strip.webp"));

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.ctx = ctx;
  }

  reset(): void {
    this.floaters = [];
    this.trackOffset = 0;
  }

  render(snap: RunnerSnapshot, dtMs: number, now: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    for (const ev of snap.events) {
      const color =
        ev.type === "hit"
          ? "#ff9a86"
          : ev.type === "powerup" || ev.type === "shield_block"
            ? "#ffe066"
            : "#c1ef73";
      this.floaters.push({
        x: ev.x,
        y: Math.min(0.84, ev.y),
        text: ev.label,
        color,
        life: 0,
        maxLife: 950,
      });
    }
    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const fl = this.floaters[i];
      fl.life += dtMs;
      fl.y -= (dtMs / 1000) * 0.1;
      if (fl.life >= fl.maxLife) this.floaters.splice(i, 1);
    }

    if (snap.phase === "playing") {
      this.trackOffset = (this.trackOffset + (dtMs / 1000) * 1.45) % 1;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = false;
    const W = rect.width;
    const H = rect.height;

    // 使用原版像素网吧背景做 cover 铺底 + 暗角遮罩
    ctx.fillStyle = "#10161d";
    ctx.fillRect(0, 0, W, H);
    if (this.bgImg.complete && this.bgImg.naturalWidth > 0) {
      const cover = Math.max(W / this.bgImg.naturalWidth, H / this.bgImg.naturalHeight);
      const dw = this.bgImg.naturalWidth * cover;
      const dh = this.bgImg.naturalHeight * cover;
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.drawImage(this.bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.restore();
    }

    // 霓虹透视跑道网格（贴合像素复古夜色）
    ctx.strokeStyle = "rgba(193, 239, 115, 0.14)";
    ctx.lineWidth = 1;
    const topSpread = W * 0.44;
    const botSpread = W * 0.96;
    for (let i = -3; i <= 3; i += 1) {
      const t = i / 3;
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + (topSpread / 2) * t, 0);
      ctx.lineTo(W * 0.5 + (botSpread / 2) * t, H);
      ctx.stroke();
    }

    for (let row = 0; row < 8; row += 1) {
      const p = ((row / 8 + this.trackOffset / 8) % 1) ** 1.45;
      const y = p * H;
      ctx.strokeStyle = `rgba(131, 222, 202, ${0.06 + p * 0.14})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // 老板红线查岗激光（带像素牛老板预警头像）
    for (const ls of snap.lasers) {
      const lx = ls.x * W;
      if (ls.warnMs > 0) {
        const blink = 0.35 + 0.45 * Math.sin(now / 65);
        ctx.fillStyle = `rgba(245, 158, 11, ${blink * 0.18})`;
        ctx.fillRect(lx - 22, 0, 44, H);
        ctx.strokeStyle = `rgba(245, 158, 11, ${blink})`;
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, H);
        ctx.stroke();
        ctx.setLineDash([]);
        if (this.bossImg.complete && this.bossImg.naturalWidth > 0) {
          ctx.drawImage(this.bossImg, 0, 0, 448, 448, lx - 22, 6, 44, 44);
        }
        ctx.fillStyle = "#fde68a";
        ctx.font = 'bold 11px "Cascadia Mono", "Microsoft YaHei", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("⚠ 老板查岗线", lx, 60);
      } else {
        ctx.fillStyle = "rgba(239, 68, 68, 0.45)";
        ctx.fillRect(lx - 26, 0, 52, H);
        ctx.fillStyle = "#fca5a5";
        ctx.fillRect(lx - 8, 0, 16, H);
      }
    }

    // 掉落道具（像素方块感宝石 / SSR 核心 / 续命咖啡 / 429 炸弹）
    for (const item of snap.items) {
      const ix = item.x * W;
      const iy = item.y * H;
      if (item.kind === "token") {
        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(now / 420);
        ctx.fillStyle = "#83deca";
        ctx.strokeStyle = "#e2fceb";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(11, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-11, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (item.kind === "ssr") {
        ctx.save();
        ctx.translate(ix, iy);
        ctx.fillStyle = "rgba(245, 158, 11, 0.25)";
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f59e0b";
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 2;
        ctx.fillRect(-13, -13, 26, 26);
        ctx.strokeRect(-13, -13, 26, 26);
        ctx.fillStyle = "#1c1204";
        ctx.font = '900 10px "Cascadia Mono", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("SSR", 0, 3.5);
        ctx.restore();
      } else if (item.kind === "coffee") {
        ctx.save();
        ctx.translate(ix, iy);
        ctx.fillStyle = "rgba(193, 239, 115, 0.22)";
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fffdf9";
        ctx.fillRect(-10, -8, 20, 17);
        ctx.fillStyle = "#78350f";
        ctx.fillRect(-8, -8, 16, 5);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(ix, iy);
        ctx.fillStyle = "rgba(239, 68, 68, 0.26)";
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#b91c1c";
        ctx.strokeStyle = "#fecaca";
        ctx.lineWidth = 2;
        ctx.fillRect(-14, -14, 28, 28);
        ctx.strokeRect(-14, -14, 28, 28);
        ctx.fillStyle = "#ffffff";
        ctx.font = '800 10px "Cascadia Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText("429", 0, 3.5);
        ctx.restore();
      }
    }

    // 玩家主角：原版像素马仔 8 帧精灵动画
    const px = snap.playerX * W;
    const py = H * 0.84;
    const isStunned = snap.stunMs > 0;
    const hasShield = snap.shieldMs > 0;

    if (hasShield) {
      const pulse = 44 + Math.sin(now / 80) * 3;
      ctx.strokeStyle = "#c1ef73";
      ctx.fillStyle = "rgba(193, 239, 115, 0.14)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const shakeX = isStunned ? Math.sin(now / 28) * 5 : 0;
    if (this.horseImg.complete && this.horseImg.naturalWidth > 0) {
      const frameIdx = Math.floor(now / 110) % 8;
      ctx.save();
      if (isStunned) ctx.globalAlpha = 0.65;
      ctx.drawImage(this.horseImg, frameIdx * 576, 0, 576, 576, px - 48 + shakeX, py - 52, 96, 96);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(px + shakeX, py);
      ctx.fillStyle = isStunned ? "#ef4444" : "#c1ef73";
      ctx.fillRect(-20, -20, 40, 40);
      ctx.restore();
    }

    for (const fl of this.floaters) {
      const alpha = Math.max(0, 1 - fl.life / fl.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 14px "Cascadia Mono", "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x * W, fl.y * H);
      ctx.restore();
    }

    ctx.restore();
  }
}
