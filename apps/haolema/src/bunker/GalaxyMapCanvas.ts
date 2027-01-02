import type { GalaxyPlanetId, GalaxyState, PlanetState } from "./types";

interface StarParticle {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  color: string;
}

interface PlanetHitRect {
  planetId: GalaxyPlanetId;
  cx: number;
  cy: number;
  radius: number;
}

export interface GalaxyMapCanvasOptions {
  canvas: HTMLCanvasElement;
  resolveAssetUrl: (rel: string) => string;
  onSelectPlanet: (planetId: GalaxyPlanetId) => void;
  onEnterPlanet: (planetId: GalaxyPlanetId) => void;
}

/**
 * Interactive 6-Planet Deep-Space Strategic Star Map Canvas ("星域星图").
 * Renders 3A planetary spheres, glowing warp corridors, fog-of-war sonar clouds,
 * active vanguard conquest progress rings, and click/double-click navigation.
 */
export class GalaxyMapCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly resolveAssetUrl: (rel: string) => string;
  private readonly onSelectPlanet: (planetId: GalaxyPlanetId) => void;
  private readonly onEnterPlanet: (planetId: GalaxyPlanetId) => void;

  private galaxy: GalaxyState | null = null;
  private selectedPlanetId: GalaxyPlanetId = "p1_crimson";
  private hoveredPlanetId: GalaxyPlanetId | null = null;
  private isEn = false;

  private width = 1;
  private height = 1;
  private dpr = 1;
  private rafId = 0;
  private lastRenderNow = 0;
  private paused = false;
  private destroyed = false;
  private ro: ResizeObserver | null = null;
  private stars: StarParticle[] = [];
  private hitRects: PlanetHitRect[] = [];
  private imgCache = new Map<string, HTMLImageElement>();
  private lastClickId: GalaxyPlanetId | null = null;
  private lastClickAt = 0;

  constructor(opts: GalaxyMapCanvasOptions) {
    this.canvas = opts.canvas;
    const ctx = opts.canvas.getContext("2d", { alpha: false }) ?? opts.canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
    this.resolveAssetUrl = opts.resolveAssetUrl;
    this.onSelectPlanet = opts.onSelectPlanet;
    this.onEnterPlanet = opts.onEnterPlanet;

    this.initStars();
    this.attachEvents();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    this.syncLoopState();
  }

  private initStars(): void {
    const palette = ["#ffffff", "#dbeafe", "#fde68a", "#c4b5fd", "#a7f3d0"];
    this.stars = Array.from({ length: 135 }, (_, i) => ({
      x: ((i * 73.137) % 100) / 100,
      y: ((i * 41.789 + 13.7) % 100) / 100,
      r: 0.6 + ((i * 19) % 10) * 0.14,
      phase: i * 0.61,
      speed: 0.6 + (i % 5) * 0.25,
      color: palette[i % palette.length],
    }));
  }

  private getImage(file: string): HTMLImageElement | null {
    const key = file;
    let img = this.imgCache.get(key);
    if (!img) {
      img = new Image();
      img.decoding = "async";
      img.src = this.resolveAssetUrl(`bunker-aaa/${file}`);
      this.imgCache.set(key, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  setState(galaxy: GalaxyState | null, selectedPlanetId: GalaxyPlanetId, isEn = false): void {
    this.galaxy = galaxy;
    this.selectedPlanetId = selectedPlanetId;
    this.isEn = isEn;
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(this.width * this.dpr);
    const h = Math.round(this.height * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private hitTest(clientX: number, clientY: number): GalaxyPlanetId | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (let i = this.hitRects.length - 1; i >= 0; i--) {
      const hr = this.hitRects[i];
      const dx = x - hr.cx;
      const dy = y - hr.cy;
      if (dx * dx + dy * dy <= (hr.radius + 14) * (hr.radius + 14)) {
        return hr.planetId;
      }
    }
    return null;
  }

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const hit = this.hitTest(e.clientX, e.clientY);
    this.hoveredPlanetId = hit;
    this.canvas.style.cursor = hit ? "pointer" : "default";
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    const hit = this.hitTest(e.clientX, e.clientY);
    if (!hit) return;
    const now = performance.now();
    const planet = this.galaxy?.planets.find((p) => p.id === hit);
    if (this.lastClickId === hit && now - this.lastClickAt < 420 && planet?.conquered) {
      this.onEnterPlanet(hit);
      this.lastClickId = null;
      return;
    }
    this.lastClickId = hit;
    this.lastClickAt = now;
    this.onSelectPlanet(hit);
  };

  private readonly handleVisibility = (): void => {
    this.syncLoopState();
  };

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.resize();
    this.syncLoopState();
  }

  private shouldRun(): boolean {
    return !this.destroyed && !this.paused && !document.hidden;
  }

  private syncLoopState(): void {
    if (this.shouldRun()) {
      this.lastRenderNow = 0;
      if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
    } else if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private attachEvents(): void {
    this.canvas.addEventListener("pointermove", this.handlePointerMove);
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    document.addEventListener("visibilitychange", this.handleVisibility);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.ro?.disconnect();
    this.canvas.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    document.removeEventListener("visibilitychange", this.handleVisibility);
  }

  private loop = (now: number): void => {
    if (!this.shouldRun()) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    const minFrameMs = this.hoveredPlanetId || this.galaxy?.activeConquest ? 24 : 36;
    if (this.lastRenderNow > 0 && now - this.lastRenderNow < minFrameMs) return;
    this.lastRenderNow = now;
    this.render(Date.now());
  };

  private planetPosition(p: PlanetState): { cx: number; cy: number; radius: number } {
    const isNarrow = this.width < 760;
    const topSafe = isNarrow ? 214 : 204;
    const botSafe = isNarrow ? 286 : 206;
    const sidePad = isNarrow ? 44 : 84;
    const usableW = Math.max(200, this.width - sidePad * 2);
    const usableH = Math.max(180, this.height - topSafe - botSafe);

    if (isNarrow) {
      // Clean 3-row x 2-column grid with generous vertical breathing room for planet + 36px label pill
      const idx = this.galaxy?.planets.findIndex((x) => x.id === p.id) ?? 0;
      const col = idx % 2 === 0 ? 0.27 : 0.73;
      const row = Math.floor(idx / 2); // 0, 1, 2
      const rowTop = 278;
      const rowBot = Math.max(rowTop + 210, this.height - 294);
      const rowSpan = (rowBot - rowTop) / 2;
      return {
        cx: sidePad + usableW * col,
        cy: rowTop + row * rowSpan + (idx % 2 === 1 ? 10 : 0),
        radius: Math.max(21, Math.min(25, usableW * 0.082)),
      };
    }
    const cx = sidePad + (p.mapX / 100) * usableW;
    const cy = topSafe + (p.mapY / 100) * usableH;
    const radius = Math.max(32, Math.min(48, Math.min(usableW / 15, usableH / 5.4)));
    return { cx, cy, radius };
  }

  private render(nowMs: number): void {
    const ctx = this.ctx;
    const t = nowMs * 0.001;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Deep-space starfield & cosmic nebula backdrop
    const bg = ctx.createRadialGradient(
      this.width * 0.52,
      this.height * 0.42,
      20,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.82,
    );
    bg.addColorStop(0, "#101a2e");
    bg.addColorStop(0.5, "#090f1d");
    bg.addColorStop(1, "#04070e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle cosmic nebula clouds
    const drawNebula = (nx: number, ny: number, nr: number, color: string) => {
      const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(nx, ny, nr, 0, Math.PI * 2);
      ctx.fill();
    };
    drawNebula(this.width * 0.18, this.height * 0.32, this.width * 0.28, "rgba(245, 158, 11, 0.07)");
    drawNebula(this.width * 0.52, this.height * 0.56, this.width * 0.30, "rgba(56, 189, 248, 0.06)");
    drawNebula(this.width * 0.84, this.height * 0.30, this.width * 0.28, "rgba(167, 139, 250, 0.08)");

    // Subtle tactical star-chart grid rings
    ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
    ctx.lineWidth = 1;
    const cxCenter = this.width * 0.5;
    const cyCenter = this.height * 0.44;
    for (let ring = 1; ring <= 4; ring++) {
      ctx.beginPath();
      ctx.ellipse(cxCenter, cyCenter, ring * this.width * 0.15, ring * this.height * 0.11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Animated stars
    for (const s of this.stars) {
      const alpha = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x * this.width, s.y * this.height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const galaxy = this.galaxy;
    if (!galaxy || galaxy.planets.length === 0) {
      ctx.restore();
      return;
    }

    const posMap = new Map<GalaxyPlanetId, { cx: number; cy: number; radius: number }>();
    for (const p of galaxy.planets) {
      posMap.set(p.id, this.planetPosition(p));
    }

    // 2. Curved Warp Lanes between consecutive planets
    for (const p of galaxy.planets) {
      if (!p.prevPlanetId) continue;
      const from = posMap.get(p.prevPlanetId);
      const to = posMap.get(p.id);
      if (!from || !to) continue;
      const prevPlanet = galaxy.planets.find((x) => x.id === p.prevPlanetId);
      const activeLane = Boolean(prevPlanet?.conquered && (p.surveyed || p.conquered));
      const conqueredLane = Boolean(prevPlanet?.conquered && p.conquered);

      const mx = (from.cx + to.cx) * 0.5;
      const my = (from.cy + to.cy) * 0.5 - 24;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(from.cx, from.cy);
      ctx.quadraticCurveTo(mx, my, to.cx, to.cy);
      if (conqueredLane) {
        ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
        ctx.lineWidth = 2.6;
      } else if (activeLane) {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -t * 18;
      } else {
        ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 7]);
      }
      ctx.stroke();

      // Animated warp packet along conquered or active lanes (zero-blur halo)
      if (conqueredLane || activeLane) {
        const u = (t * 0.28 + (p.mapX % 10) * 0.1) % 1;
        const px = (1 - u) * (1 - u) * from.cx + 2 * (1 - u) * u * mx + u * u * to.cx;
        const py = (1 - u) * (1 - u) * from.cy + 2 * (1 - u) * u * my + u * u * to.cy;
        ctx.fillStyle = conqueredLane ? "rgba(253, 224, 71, 0.26)" : "rgba(56, 189, 248, 0.28)";
        ctx.beginPath();
        ctx.arc(px, py, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = conqueredLane ? "#fde047" : "#38bdf8";
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Render 6 3A Planet Nodes
    this.hitRects = [];
    const activeConq = galaxy.activeConquest;
    for (const p of galaxy.planets) {
      const pos = posMap.get(p.id)!;
      const { cx, cy, radius } = pos;
      this.hitRects.push({ planetId: p.id, cx, cy, radius });

      const isSelected = p.id === this.selectedPlanetId;
      const isHovered = p.id === this.hoveredPlanetId;
      const isConqTarget = activeConq?.planetId === p.id;
      const isFogged = !p.surveyed && !p.conquered;
      const rDraw = radius * (isSelected ? 1.1 : isHovered ? 1.05 : 1.0);

      // Ambient atmospheric glow
      const glow = ctx.createRadialGradient(cx, cy, rDraw * 0.55, cx, cy, rDraw * 1.65);
      glow.addColorStop(0, isFogged ? "rgba(148, 163, 184, 0.16)" : `${p.accentColor}44`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, rDraw * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Rotating orbital ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.28 + Math.sin(t * 0.5 + p.mapX) * 0.04);
      ctx.strokeStyle = isSelected
        ? "#fde047"
        : p.conquered
          ? `${p.accentColor}99`
          : "rgba(148, 163, 184, 0.28)";
      ctx.lineWidth = isSelected ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, rDraw * 1.32, rDraw * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Circular clipped 3A Planet Sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rDraw, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const img = this.getImage(p.artFile);
      if (img) {
        // Center-crop square so every planet fills 100% of its circular rim cleanly without black gaps
        const cropScale = p.id === "p1_crimson" ? 0.72 : 0.88;
        const sSide = Math.min(img.naturalWidth, img.naturalHeight) * cropScale;
        const sx = (img.naturalWidth - sSide) * 0.5;
        const sy = (img.naturalHeight - sSide) * 0.5;
        ctx.drawImage(img, sx, sy, sSide, sSide, cx - rDraw, cy - rDraw, rDraw * 2, rDraw * 2);
      } else {
        const fb = ctx.createRadialGradient(cx - rDraw * 0.3, cy - rDraw * 0.3, 4, cx, cy, rDraw);
        fb.addColorStop(0, p.accentColor);
        fb.addColorStop(1, "#0f172a");
        ctx.fillStyle = fb;
        ctx.fillRect(cx - rDraw, cy - rDraw, rDraw * 2, rDraw * 2);
      }

      // Fog-of-war shroud for unsurveyed planets (soft pulsing sonar ring instead of harsh needle spoke)
      if (isFogged) {
        ctx.fillStyle = "rgba(6, 10, 20, 0.72)";
        ctx.fillRect(cx - rDraw, cy - rDraw, rDraw * 2, rDraw * 2);
        const pulseR = rDraw * (0.3 + ((t * 0.35 + p.mapX * 0.03) % 0.7));
        ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Inner atmospheric terminator shadow for 3D depth
      const shade = ctx.createRadialGradient(
        cx - rDraw * 0.35,
        cy - rDraw * 0.35,
        rDraw * 0.1,
        cx,
        cy,
        rDraw,
      );
      shade.addColorStop(0, "rgba(255,255,255,0.08)");
      shade.addColorStop(0.7, "rgba(0,0,0,0)");
      shade.addColorStop(1, "rgba(0,0,0,0.48)");
      ctx.fillStyle = shade;
      ctx.fillRect(cx - rDraw, cy - rDraw, rDraw * 2, rDraw * 2);
      ctx.restore();

      // Crisp planet rim ring
      ctx.strokeStyle = isSelected ? "#fde047" : p.conquered ? p.accentColor : "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = isSelected ? 2.6 : 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, rDraw, 0, Math.PI * 2);
      ctx.stroke();

      // Active Conquest Laser Progress Arc + Orbiting Vanguard Shuttle
      if (isConqTarget && activeConq) {
        const remMs = Math.max(0, activeConq.endsAt - nowMs);
        const totalMs = Math.max(1000, activeConq.totalSec * 1000);
        const prog = remMs === 0 ? 1 : Math.min(1, Math.max(0.03, 1 - remMs / totalMs));
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = activeConq.ready ? "rgba(52, 211, 153, 0.28)" : "rgba(56, 189, 248, 0.28)";
        ctx.lineWidth = 8.5;
        ctx.beginPath();
        ctx.arc(cx, cy, rDraw + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
        ctx.stroke();
        ctx.strokeStyle = activeConq.ready ? "#34d399" : "#38bdf8";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(cx, cy, rDraw + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
        ctx.stroke();

        // Orbiting fleet vanguard dot
        const orbA = t * 1.8;
        const fx = cx + Math.cos(orbA) * (rDraw + 15);
        const fy = cy + Math.sin(orbA) * (rDraw + 15);
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.arc(fx, fy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Status Pill below planet
      const titleText = `${p.code} ${this.isEn ? p.nameEn : p.name}`;
      let statusBadge = "";
      let badgeColor = "#94a3b8";
      if (p.conquered) {
        statusBadge = p.pendingHe3 > 0 || p.pendingSpec > 0 ? "★ 可收菜" : `S${p.ecoStage} 已占领`;
        badgeColor = p.pendingHe3 > 0 || p.pendingSpec > 0 ? "#fbbf24" : "#34d399";
      } else if (isConqTarget) {
        statusBadge = activeConq?.ready ? "⚑ 待插旗" : `⚔ 攻占 ${activeConq?.progressPct ?? 0}%`;
        badgeColor = activeConq?.ready ? "#34d399" : "#38bdf8";
      } else if (p.surveyed) {
        statusBadge = `可远征 · ${p.reqPowerGrade}`;
        badgeColor = "#38bdf8";
      } else if (p.canSurvey) {
        statusBadge = "可勘探";
        badgeColor = "#fbbf24";
      } else {
        statusBadge = "迷雾星域";
      }

      ctx.save();
      ctx.font = "700 12px Inter, system-ui, sans-serif";
      const tw = Math.max(ctx.measureText(titleText).width, ctx.measureText(statusBadge).width) + 22;
      const pillX = cx - tw / 2;
      const pillY = cy + rDraw + 10;
      ctx.fillStyle = isSelected ? "rgba(24, 30, 44, 0.94)" : "rgba(10, 15, 26, 0.86)";
      ctx.strokeStyle = isSelected ? "rgba(253, 224, 71, 0.72)" : "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, tw, 36, 9);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(titleText, cx, pillY + 12);
      ctx.font = "600 10.5px Inter, system-ui, sans-serif";
      ctx.fillStyle = badgeColor;
      ctx.fillText(statusBadge, cx, pillY + 26);
      ctx.restore();
    }

    ctx.restore();
  }
}
