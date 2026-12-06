import type { RunnerSnapshot } from "./runnerRules";

interface RunnerFloater {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export class RunnerCanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private floaters: RunnerFloater[] = [];
  private trackOffset = 0;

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
          ? "#f87171"
          : ev.type === "powerup" || ev.type === "shield_block"
            ? "#fbbf24"
            : "#38bdf8";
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
    const W = rect.width;
    const H = rect.height;

    // Deep space cyber track backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#080d18");
    bgGrad.addColorStop(0.6, "#0d1628");
    bgGrad.addColorStop(1, "#121f36");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Perspective vertical lane lines
    ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 1;
    const topSpread = W * 0.42;
    const botSpread = W * 0.96;
    for (let i = -3; i <= 3; i += 1) {
      const t = i / 3;
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + (topSpread / 2) * t, 0);
      ctx.lineTo(W * 0.5 + (botSpread / 2) * t, H);
      ctx.stroke();
    }

    // Horizontal scrolling track lines
    for (let row = 0; row < 8; row += 1) {
      const p = ((row / 8 + this.trackOffset / 8) % 1) ** 1.45;
      const y = p * H;
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.06 + p * 0.14})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Lasers (warning beam then active red beam)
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
        ctx.fillStyle = "#fde68a";
        ctx.font = 'bold 11px "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("⚠ 老板查岗激光", lx, 26);
      } else {
        ctx.fillStyle = "rgba(239, 68, 68, 0.45)";
        ctx.fillRect(lx - 26, 0, 52, H);
        ctx.fillStyle = "#fca5a5";
        ctx.fillRect(lx - 8, 0, 16, H);
      }
    }

    // Falling entities
    for (const item of snap.items) {
      const ix = item.x * W;
      const iy = item.y * H;
      if (item.kind === "token") {
        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(now / 420);
        ctx.fillStyle = "#0ea5e9";
        ctx.strokeStyle = "#bae6fd";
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
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const ang = (Math.PI / 3) * k + now / 550;
          const vx = Math.cos(ang) * 14;
          const vy = Math.sin(ang) * 14;
          if (k === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#1c1204";
        ctx.font = '900 9px "Segoe UI", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("SSR", 0, 3.5);
        ctx.restore();
      } else if (item.kind === "coffee") {
        ctx.save();
        ctx.translate(ix, iy);
        ctx.fillStyle = "rgba(52, 211, 153, 0.22)";
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fffdf9";
        ctx.beginPath();
        ctx.roundRect(-10, -8, 20, 17, 4);
        ctx.fill();
        ctx.fillStyle = "#78350f";
        ctx.fillRect(-8, -8, 16, 5);
        ctx.restore();
      } else {
        // Bomb 429
        ctx.save();
        ctx.translate(ix, iy);
        ctx.fillStyle = "rgba(239, 68, 68, 0.25)";
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#b91c1c";
        ctx.strokeStyle = "#fecaca";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = '800 10px "Cascadia Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText("429", 0, 3.5);
        ctx.restore();
      }
    }

    // Player Shuttle
    const px = snap.playerX * W;
    const py = H * 0.86;
    const isStunned = snap.stunMs > 0;
    const hasShield = snap.shieldMs > 0;

    if (hasShield) {
      const pulse = 36 + Math.sin(now / 80) * 3;
      ctx.strokeStyle = "#fbbf24";
      ctx.fillStyle = "rgba(251, 191, 36, 0.14)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(px + (isStunned ? Math.sin(now / 28) * 5 : 0), py);
    // Thruster flame
    ctx.fillStyle = hasShield ? "#fbbf24" : "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(-10, 12);
    ctx.lineTo(0, 24 + Math.sin(now / 40) * 5);
    ctx.lineTo(10, 12);
    ctx.closePath();
    ctx.fill();

    // Shuttle body
    ctx.fillStyle = isStunned ? "#ef4444" : "#e2e8f0";
    ctx.strokeStyle = isStunned ? "#fecaca" : "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(26, 12);
    ctx.lineTo(-26, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(0, -2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Floating event texts
    for (const fl of this.floaters) {
      ctx.fillStyle = fl.color;
      ctx.globalAlpha = Math.max(0, 1 - fl.life / fl.maxLife);
      ctx.font = '800 13px "Segoe UI", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(fl.text, fl.x * W, fl.y * H);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}
