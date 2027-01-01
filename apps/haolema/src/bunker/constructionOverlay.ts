import type { BuildJobState } from "./types";

/**
 * Renders an architectural empty steel-keel & blueprint truss bulkhead inside
 * locked Starship decks or Space Station modules so unlocking feels like genuine construction.
 */
export function drawEmptyKeelBay(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  accentRgb = "103, 232, 249",
  elapsed = 0,
): void {
  ctx.save();
  const bg = ctx.createLinearGradient(bx, by, bx, by + bh);
  bg.addColorStop(0, "rgba(6, 11, 20, 0.88)");
  bg.addColorStop(0.5, "rgba(10, 17, 29, 0.82)");
  bg.addColorStop(1, "rgba(5, 9, 16, 0.92)");
  ctx.fillStyle = bg;
  ctx.fillRect(bx, by, bw, bh);

  // Subtle architectural blueprint grid
  ctx.strokeStyle = `rgba(${accentRgb}, 0.08)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = bx + 16; gx < bx + bw; gx += 18) {
    ctx.moveTo(gx, by);
    ctx.lineTo(gx, by + bh);
  }
  for (let gy = by + 16; gy < by + bh; gy += 18) {
    ctx.moveTo(bx, gy);
    ctx.lineTo(bx + bw, gy);
  }
  ctx.stroke();

  // Heavy steel I-beam keel ribs + diagonal structural truss bracing
  const cols = 3;
  const colW = bw / cols;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i <= cols; i++) {
    const x = bx + i * colW;
    ctx.moveTo(x, by + 4);
    ctx.lineTo(x, by + bh - 4);
  }
  for (let i = 0; i < cols; i++) {
    const x1 = bx + i * colW + 4;
    const x2 = bx + (i + 1) * colW - 4;
    ctx.moveTo(x1, by + 6);
    ctx.lineTo(x2, by + bh - 6);
    ctx.moveTo(x2, by + 6);
    ctx.lineTo(x1, by + bh - 6);
  }
  ctx.stroke();

  // Upper & lower riveted horizontal keel girders
  ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
  ctx.fillRect(bx, by, bw, 7);
  ctx.fillRect(bx, by + bh - 7, bw, 7);

  // Corner pulsing construction marker dots
  const pulse = 0.4 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 3.1));
  ctx.fillStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
  for (const [dx, dy] of [[9, 10], [bw - 9, 10], [9, bh - 10], [bw - 9, bh - 10]]) {
    ctx.beginPath();
    ctx.arc(bx + dx, by + dy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function fmtShortTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/**
 * Renders animated 3A construction scaffolding, steel cross-bracing, hazard trim,
 * plasma welding laser sparks, and a live countdown progress pill over any
 * actively building/upgrading room, deck, module, or outpost.
 */
export function drawConstructionScaffolding(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  job: BuildJobState,
  nowMs: number,
  isEn = false,
): void {
  const { x, y, w, h } = rect;
  if (w < 40 || h < 36) return;

  const remMs = Math.max(0, job.endsAt - nowMs);
  const remSec = Math.ceil(remMs / 1000);
  const totalSec = Math.max(1, job.totalSec);
  const progress = remSec === 0 ? 1 : Math.min(1, Math.max(0.03, (totalSec - remSec) / totalSec));
  const freeReady = remSec > 0 && remSec <= 300;
  const t = nowMs * 0.001;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // 1. Subtle blueprint tint wash (keeps 3A art visible underneath)
  const wash = ctx.createLinearGradient(x, y, x, y + h);
  wash.addColorStop(0, "rgba(10, 16, 26, 0.42)");
  wash.addColorStop(0.55, "rgba(14, 24, 38, 0.24)");
  wash.addColorStop(1, "rgba(10, 14, 22, 0.56)");
  ctx.fillStyle = wash;
  ctx.fillRect(x, y, w, h);

  // 2. Vertical & diagonal industrial scaffolding trusses along left/right edges
  const sideW = Math.min(28, Math.max(16, w * 0.075));
  const drawTruss = (tx: number) => {
    ctx.strokeStyle = "rgba(218, 178, 98, 0.52)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tx, y + 8);
    ctx.lineTo(tx, y + h - 8);
    ctx.moveTo(tx + sideW, y + 8);
    ctx.lineTo(tx + sideW, y + h - 8);
    const step = 22;
    for (let yy = y + 10; yy < y + h - 12; yy += step) {
      const y2 = Math.min(y + h - 10, yy + step);
      ctx.moveTo(tx, yy);
      ctx.lineTo(tx + sideW, y2);
      ctx.moveTo(tx + sideW, yy);
      ctx.lineTo(tx, y2);
      ctx.moveTo(tx, yy);
      ctx.lineTo(tx + sideW, yy);
    }
    ctx.stroke();
  };
  drawTruss(x + 8);
  drawTruss(x + w - sideW - 8);

  // Horizontal upper gantry rail
  const gantryY = y + Math.max(18, h * 0.16);
  ctx.strokeStyle = "rgba(245, 206, 125, 0.36)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x + 8, gantryY);
  ctx.lineTo(x + w - 8, gantryY);
  ctx.stroke();

  // 3. Moving laser-welding trolley + plasma arc sparks
  const trolleyX = x + sideW + 18 + (0.5 + 0.45 * Math.sin(t * 1.15)) * Math.max(10, w - (sideW + 18) * 2);
  const weldY = y + h * (0.48 + 0.18 * Math.sin(t * 2.3));

  // Faint cyan laser guidance beam from gantry to welding point
  const beamGrad = ctx.createLinearGradient(trolleyX, gantryY, trolleyX, weldY);
  beamGrad.addColorStop(0, "rgba(78, 226, 255, 0.18)");
  beamGrad.addColorStop(1, "rgba(78, 226, 255, 0.72)");
  ctx.strokeStyle = beamGrad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(trolleyX, gantryY);
  ctx.lineTo(trolleyX, weldY);
  ctx.stroke();

  // Glowing weld core
  const flare = 0.72 + 0.28 * Math.sin(t * 19.5);
  const glowR = 14 * flare;
  const glow = ctx.createRadialGradient(trolleyX, weldY, 1, trolleyX, weldY, glowR);
  glow.addColorStop(0, "rgba(255, 252, 232, 0.96)");
  glow.addColorStop(0.35, "rgba(96, 228, 255, 0.72)");
  glow.addColorStop(1, "rgba(96, 228, 255, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(trolleyX, weldY, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Animated ballistic amber sparks flying from the weld point
  for (let i = 0; i < 7; i += 1) {
    const phase = (t * 2.4 + i * 0.37) % 1;
    const ang = -Math.PI * 0.85 + (i / 6) * Math.PI * 0.72 + Math.sin(t * 4 + i) * 0.18;
    const spd = 22 + (i % 3) * 14;
    const sx = trolleyX + Math.cos(ang) * spd * phase;
    const sy = weldY + Math.sin(ang) * spd * phase + 28 * phase * phase;
    const alpha = Math.max(0, 1 - phase);
    ctx.fillStyle = i % 2 === 0 ? `rgba(255, 214, 118, ${alpha.toFixed(2)})` : `rgba(110, 234, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.8 * (1 - phase * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Bottom caution stripe trim (thin 4px hairline industrial bar)
  const stripeH = 4;
  const stripeY = y + h - stripeH;
  ctx.fillStyle = "rgba(18, 20, 24, 0.88)";
  ctx.fillRect(x, stripeY, w, stripeH);
  ctx.fillStyle = freeReady ? "rgba(74, 222, 128, 0.85)" : "rgba(245, 184, 72, 0.85)";
  const shift = (t * 22) % 16;
  for (let sx = x - 16 + shift; sx < x + w + 16; sx += 16) {
    ctx.beginPath();
    ctx.moveTo(sx, stripeY + stripeH);
    ctx.lineTo(sx + 6, stripeY);
    ctx.lineTo(sx + 12, stripeY);
    ctx.lineTo(sx + 6, stripeY + stripeH);
    ctx.closePath();
    ctx.fill();
  }

  // 5. Sleek centered construction HUD pill
  const pillW = Math.min(w - 28, Math.max(146, w * 0.56));
  const pillH = h >= 130 ? 34 : 28;
  const px = x + (w - pillW) * 0.5;
  const py = y + h - pillH - 10;

  roundedRect(ctx, px, py, pillW, pillH, 9);
  ctx.fillStyle = "rgba(10, 15, 22, 0.86)";
  ctx.fill();
  ctx.strokeStyle = freeReady ? "rgba(74, 222, 128, 0.78)" : "rgba(245, 198, 108, 0.68)";
  ctx.lineWidth = 1.1;
  ctx.stroke();

  const label =
    remSec === 0
      ? isEn
        ? "Finishing..."
        : "即将竣工"
      : freeReady
        ? isEn
          ? `FREE FINISH · ${fmtShortTimer(remSec)}`
          : `免费秒完 · ${fmtShortTimer(remSec)}`
        : isEn
          ? `Building Lv.${job.targetLevel} · ${fmtShortTimer(remSec)}`
          : `施工 Lv.${job.targetLevel} · ${fmtShortTimer(remSec)}`;

  ctx.font = `600 ${h >= 130 ? 11.5 : 10.5}px 'PingFang SC', 'Microsoft YaHei UI', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = freeReady ? "#86efac" : "#fde6aa";
  ctx.fillText(label, px + pillW * 0.5, py + pillH * 0.39);

  // Inner progress bar
  const barX = px + 10;
  const barY = py + pillH - 8;
  const barW = pillW - 20;
  const barH = 3.5;
  roundedRect(ctx, barX, barY, barW, barH, 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  ctx.fill();

  const fillW = Math.max(4, barW * progress);
  roundedRect(ctx, barX, barY, fillW, barH, 2);
  const fillGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  if (freeReady) {
    fillGrad.addColorStop(0, "#34d399");
    fillGrad.addColorStop(1, "#6ee7b7");
  } else {
    fillGrad.addColorStop(0, "#38bdf8");
    fillGrad.addColorStop(1, "#f5b848");
  }
  ctx.fillStyle = fillGrad;
  ctx.fill();

  ctx.restore();
}
