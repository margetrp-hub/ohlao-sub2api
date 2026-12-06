import type { RoundSnapshot } from "./rules";

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface BonusOrb {
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  points: number;
}

export class StealthCanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private orb: BonusOrb | null = null;
  private nextOrbIn = 2200;
  private floaters: FloatingText[] = [];
  private patrolX = 0.16;
  private patrolDir = 1;
  private lastBankCount = 0;
  private lastCatches = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.ctx = ctx;
  }

  reset(): void {
    this.orb = null;
    this.nextOrbIn = 2000;
    this.floaters = [];
    this.lastBankCount = 0;
    this.lastCatches = 0;
  }

  getActiveOrb(): BonusOrb | null {
    return this.orb;
  }

  hitOrb(normX?: number, normY?: number): number {
    if (!this.orb) return 0;
    if (normX !== undefined && normY !== undefined) {
      const dist = Math.hypot(normX - this.orb.x, normY - this.orb.y);
      if (dist > this.orb.radius * 1.9) return 0;
    }
    const pts = this.orb.points;
    this.floaters.push({
      x: this.orb.x,
      y: this.orb.y,
      text: `⚡ 灵感暴击 +${pts}`,
      color: "#fbbf24",
      life: 0,
      maxLife: 950,
    });
    this.orb = null;
    this.nextOrbIn = 2600 + Math.random() * 1800;
    return pts;
  }

  render(snap: RoundSnapshot, dtMs: number, now: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    if (snap.banks > this.lastBankCount) {
      this.lastBankCount = snap.banks;
      this.floaters.push({
        x: 0.74,
        y: 0.56,
        text: "🔒 安全入账!",
        color: "#34d399",
        life: 0,
        maxLife: 1050,
      });
    }
    if (snap.catches > this.lastCatches) {
      this.lastCatches = snap.catches;
      this.orb = null;
      this.floaters.push({
        x: 0.5,
        y: 0.48,
        text: "🚨 被抓个正着!",
        color: "#f87171",
        life: 0,
        maxLife: 1200,
      });
    }

    // Update boss patrol & orb lifecycle
    if (snap.phase === "playing") {
      if (snap.boss === "away") {
        this.patrolX += this.patrolDir * (dtMs / 1000) * 0.14;
        if (this.patrolX > 0.86) {
          this.patrolX = 0.86;
          this.patrolDir = -1;
        } else if (this.patrolX < 0.14) {
          this.patrolX = 0.14;
          this.patrolDir = 1;
        }
      } else if (snap.boss === "warning") {
        this.patrolX += (0.5 - this.patrolX) * Math.min(1, dtMs / 450);
      } else {
        this.patrolX = 0.5;
      }

      if (this.orb) {
        this.orb.ttl -= dtMs;
        if (this.orb.ttl <= 0) this.orb = null;
      } else if (snap.slacking && snap.recovery <= 0) {
        this.nextOrbIn -= dtMs;
        if (this.nextOrbIn <= 0) {
          this.orb = {
            x: 0.25 + Math.random() * 0.5,
            y: 0.44 + Math.random() * 0.22,
            radius: 0.055,
            ttl: 2000,
            maxTtl: 2000,
            points: 55,
          };
          this.nextOrbIn = 3000 + Math.random() * 1800;
        }
      }
    }

    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const fl = this.floaters[i];
      fl.life += dtMs;
      fl.y -= (dtMs / 1000) * 0.09;
      if (fl.life >= fl.maxLife) this.floaters.splice(i, 1);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    const W = rect.width;
    const H = rect.height;

    // 1. Background room & corridor split
    const splitY = H * 0.34;
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#0b1220");
    bgGrad.addColorStop(0.35, "#111a2d");
    bgGrad.addColorStop(1, "#090e18");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle corridor glass panes
    ctx.fillStyle = snap.boss === "inspecting" ? "rgba(239, 68, 68, 0.1)" : snap.boss === "warning" ? "rgba(245, 158, 11, 0.08)" : "rgba(56, 189, 248, 0.05)";
    ctx.fillRect(16, 12, W - 32, splitY - 22);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 12, W - 32, splitY - 22);

    // Vertical glass mullions
    ctx.beginPath();
    for (let x = W * 0.25; x < W - 24; x += W * 0.25) {
      ctx.moveTo(x, 12);
      ctx.lineTo(x, splitY - 10);
    }
    ctx.stroke();

    // Boss patrol figure + sight cone
    const bx = this.patrolX * W;
    const by = splitY * 0.56;
    if (snap.boss === "inspecting") {
      const coneGrad = ctx.createLinearGradient(bx, by, bx, H * 0.82);
      coneGrad.addColorStop(0, "rgba(239, 68, 68, 0.42)");
      coneGrad.addColorStop(1, "rgba(239, 68, 68, 0.02)");
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(bx, by + 10);
      ctx.lineTo(bx - W * 0.26, H * 0.85);
      ctx.lineTo(bx + W * 0.26, H * 0.85);
      ctx.closePath();
      ctx.fill();
    } else if (snap.boss === "warning") {
      const pulse = 0.4 + 0.35 * Math.sin(now / 110);
      ctx.strokeStyle = `rgba(245, 158, 11, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, 26 + ((now / 15) % 24), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw Cow Boss silhouette
    ctx.fillStyle = "#1f2937";
    ctx.beginPath();
    ctx.roundRect(bx - 16, by - 4, 32, 28, 6);
    ctx.fill();
    ctx.fillStyle = "#f3efe6";
    ctx.beginPath();
    ctx.roundRect(bx - 13, by - 24, 26, 22, 6);
    ctx.fill();
    // Sunglasses & horns
    ctx.fillStyle = "#090d16";
    ctx.fillRect(bx - 11, by - 17, 22, 6);
    ctx.fillStyle = snap.boss === "inspecting" ? "#ef4444" : snap.boss === "warning" ? "#fbbf24" : "#34d399";
    ctx.beginPath();
    ctx.arc(bx, by - 28, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Desk & Dual Monitors in bottom zone
    const deskY = H * 0.82;
    ctx.fillStyle = "#182234";
    ctx.fillRect(28, deskY, W - 56, H - deskY);
    ctx.fillStyle = snap.slacking ? "#a855f7" : "#10b981";
    ctx.fillRect(28, deskY, W - 56, 3);

    const monW = Math.min(W * 0.34, 250);
    const monH = Math.min(H * 0.36, 158);
    const monY = deskY - monH - 12;
    const gap = 16;
    const leftX = W * 0.5 - monW - gap / 2;
    const rightX = W * 0.5 + gap / 2;

    const drawMonitor = (mx: number, isLeft: boolean) => {
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = snap.recovery > 0 ? "#ef4444" : snap.slacking ? "#c084fc" : "#334155";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(mx, monY, monW, monH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(mx + 6, monY + 6, monW - 12, monH - 12, 5);
      ctx.clip();

      if (snap.recovery > 0) {
        ctx.fillStyle = "rgba(127, 29, 29, 0.72)";
        ctx.fillRect(mx, monY, monW, monH);
        ctx.fillStyle = "#fecaca";
        ctx.font = 'bold 14px "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("停工整顿中!", mx + monW / 2, monY + monH / 2 + 4);
      } else if (snap.slacking) {
        const gameBg = ctx.createLinearGradient(mx, monY, mx + monW, monY + monH);
        gameBg.addColorStop(0, isLeft ? "#31105f" : "#0b3b5c");
        gameBg.addColorStop(1, "#1e1b4b");
        ctx.fillStyle = gameBg;
        ctx.fillRect(mx, monY, monW, monH);

        // Arcade bars / animation on screen
        ctx.fillStyle = isLeft ? "#fbbf24" : "#38bdf8";
        for (let b = 0; b < 5; b += 1) {
          const barH = 14 + Math.abs(Math.sin(now / 150 + b)) * 36;
          ctx.fillRect(mx + 18 + b * ((monW - 36) / 5), monY + monH - 22 - barH, 16, barH);
        }
        ctx.fillStyle = "#fef08a";
        ctx.font = 'bold 12px "Cascadia Mono", monospace';
        ctx.textAlign = "left";
        ctx.fillText(isLeft ? `SLACKING  x${snap.multiplier.toFixed(1)}` : `+${Math.round(snap.pending)} PENDING`, mx + 14, monY + 26);
      } else {
        ctx.fillStyle = "#081410";
        ctx.fillRect(mx, monY, monW, monH);
        ctx.fillStyle = "rgba(52, 211, 153, 0.72)";
        ctx.font = '11px "Cascadia Mono", monospace';
        const scroll = Math.floor(now / 160) % 6;
        for (let row = 0; row < 6; row += 1) {
          const wBar = 45 + ((row + scroll) * 29) % (monW - 72);
          ctx.fillRect(mx + 14, monY + 18 + row * 19, wBar, 6);
        }
        ctx.fillStyle = "#6ee7b7";
        ctx.textAlign = "left";
        ctx.fillText(isLeft ? "$ go test ./..." : "STATUS: WORKING", mx + 14, monY + monH - 16);
      }
      ctx.restore();
    };

    drawMonitor(leftX, true);
    drawMonitor(rightX, false);

    // Safe lock gauge pill
    if (snap.pending > 0 && !snap.slacking && snap.phase === "playing") {
      const gx = W * 0.5;
      const gy = monY - 18;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.beginPath();
      ctx.roundRect(gx - 85, gy - 13, 170, 26, 999);
      ctx.fill();
      ctx.fillStyle = "#34d399";
      ctx.beginPath();
      ctx.roundRect(gx - 81, gy - 9, 162 * snap.bankProgress, 18, 999);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`正在安全锁分 ${Math.round(snap.bankProgress * 100)}%`, gx, gy + 4);
    }

    // Interactive Inspiration Bonus Orb
    if (this.orb) {
      const ox = this.orb.x * W;
      const oy = this.orb.y * H;
      const r = Math.min(W, H) * this.orb.radius;
      const pulse = 1 + Math.sin(now / 90) * 0.1;
      const ratio = this.orb.ttl / this.orb.maxTtl;

      ctx.save();
      ctx.beginPath();
      ctx.arc(ox, oy, r * pulse * 1.45, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ox, oy, r * pulse, 0, Math.PI * 2);
      ctx.fillStyle = "#f59e0b";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#fef3c7";
      ctx.stroke();

      // Countdown ring
      ctx.beginPath();
      ctx.arc(ox, oy, r * 1.25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = "#1c1204";
      ctx.font = '800 12px "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`+${this.orb.points}`, ox, oy + 4);
      ctx.restore();
    }

    // Floaters
    for (const fl of this.floaters) {
      const alpha = Math.max(0, 1 - fl.life / fl.maxLife);
      ctx.fillStyle = fl.color;
      ctx.globalAlpha = alpha;
      ctx.font = '800 14px "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(fl.text, fl.x * W, fl.y * H);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}
