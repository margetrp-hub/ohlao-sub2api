import {
  BIOME_PALETTES,
  PLANET_GRID_COLS,
  PLANET_GRID_ROWS,
  planetBuildingDefById,
  planetCanPlaceFootprint,
  previewPlacementSynergies,
} from "./galaxyCatalog";
import type { PlanetBuildingId, PlanetPlacementState, PlanetState, PlanetTileState } from "./types";

export interface PlanetGridCanvasOptions {
  canvas: HTMLCanvasElement;
  resolveAssetUrl: (rel: string) => string;
  onTileClick: (x: number, y: number, placement: PlanetPlacementState | null) => void;
}

export interface PlanetGridRenderState {
  planet: PlanetState | null;
  selectedTile: { x: number; y: number } | null;
  selectedInstanceId: string | null;
  placingBuildingId: PlanetBuildingId | null;
  layoutMode: boolean;
  movingInstanceId: string | null;
  isEn: boolean;
}

const SYNERGY_COLORS: Record<string, string> = {
  power: "#38bdf8",
  oasis: "#34d399",
  logistics: "#fb923c",
  wonder: "#fde047",
};

/**
 * Interactive 7x5 (35-Tile) 2.5D Isometric Diamond Planetary City-Builder Canvas ("星球城建沙盘").
 * Supports rich-vein terrain tiles, clearable obstacles, 3A building sprites (including 2x2 Wonder),
 * 4 glowing adjacency synergy link beams, construction scaffolding, lossless layout mode, and pan/zoom.
 */
export class PlanetGridCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly resolveAssetUrl: (rel: string) => string;
  private readonly onTileClick: (x: number, y: number, placement: PlanetPlacementState | null) => void;

  private state: PlanetGridRenderState = {
    planet: null,
    selectedTile: null,
    selectedInstanceId: null,
    placingBuildingId: null,
    layoutMode: false,
    movingInstanceId: null,
    isEn: false,
  };

  private width = 1;
  private height = 1;
  private dpr = 1;
  private rafId = 0;
  private lastRenderNow = 0;
  private paused = false;
  private destroyed = false;
  private ro: ResizeObserver | null = null;
  private imgCache = new Map<string, HTMLImageElement>();

  // Camera pan/zoom offset
  private panX = 0;
  private panY = 0;
  private zoom = 1;
  private hoveredTile: { x: number; y: number } | null = null;

  // Pointer drag tracking
  private dragging = false;
  private dragMoved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private panStartX = 0;
  private panStartY = 0;

  constructor(opts: PlanetGridCanvasOptions) {
    this.canvas = opts.canvas;
    const ctx = opts.canvas.getContext("2d", { alpha: false }) ?? opts.canvas.getContext("2d");
    if (!ctx) throw new Error("2D context unavailable");
    this.ctx = ctx;
    this.resolveAssetUrl = opts.resolveAssetUrl;
    this.onTileClick = opts.onTileClick;

    this.attachEvents();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    this.syncLoopState();
  }

  setState(next: PlanetGridRenderState): void {
    const prevId = this.state.planet?.id;
    this.state = next;
    if (prevId && next.planet?.id && prevId !== next.planet.id) {
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1;
    }
  }

  resetCamera(): void {
    this.panX = 0;
    this.panY = 0;
    this.zoom = 1;
  }

  private getImage(file: string): HTMLImageElement | null {
    let img = this.imgCache.get(file);
    if (!img) {
      img = new Image();
      img.decoding = "async";
      img.src = this.resolveAssetUrl(`bunker-aaa/${file}`);
      this.imgCache.set(file, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  /** Compute isometric tile geometry anchored safely between top HUD bars and bottom build palette */
  private gridMetrics(): { tileW: number; tileH: number; originX: number; originY: number } {
    const isNarrow = this.width < 760;
    const safeTop = isNarrow ? 316 : 278; // clears top HUD + wrapped Galaxy Subbar + Planet City Bar + top-row roof height
    const safeBot = isNarrow ? 114 : 124; // clears bottom build palette cleanly
    const sidePad = isNarrow ? 14 : 48;
    const availW = Math.max(220, this.width - sidePad * 2);
    const availH = Math.max(180, this.height - safeTop - safeBot);

    // 7x5 isometric diamond spans 6*tileW horizontally and 3*tileW (+ ~0.85*tileW roof headroom) vertically
    const maxByW = availW / 6.18;
    const maxByH = availH / 3.92;
    const tileW = Math.max(44, Math.min(112, maxByW, maxByH)) * this.zoom;
    const tileH = tileW * 0.5;

    // Horizontal center: x in [0..6], y in [0..4] => left corner (-2*tileW), right corner (+3*tileW), midpoint = +0.5*tileW
    const centerX = isNarrow ? this.width * 0.5 : this.width * 0.47;
    const originX = centerX - tileW * 0.5 + this.panX;

    // Vertical positioning: top corner (0,0) sits safely below safeTop + roof headroom, centered in remaining open band
    const boardTotalH = 3.0 * tileW;
    const roofHeadroom = tileW * 0.72;
    const extraY = Math.max(0, (availH - (boardTotalH + roofHeadroom)) * 0.42);
    const originY = safeTop + roofHeadroom + extraY + this.panY;
    return { tileW, tileH, originX, originY };
  }

  private gridToScreen(gx: number, gy: number): { sx: number; sy: number } {
    const { tileW, tileH, originX, originY } = this.gridMetrics();
    return {
      sx: originX + (gx - gy) * (tileW * 0.5),
      sy: originY + (gx + gy) * (tileH * 0.5),
    };
  }

  private screenToGrid(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const { tileW, tileH, originX, originY } = this.gridMetrics();
    const dx = (px - originX) / (tileW * 0.5);
    const dy = (py - originY) / (tileH * 0.5);
    const gx = Math.round((dx + dy) * 0.5);
    const gy = Math.round((dy - dx) * 0.5);
    if (gx >= 0 && gx < PLANET_GRID_COLS && gy >= 0 && gy < PLANET_GRID_ROWS) {
      return { x: gx, y: gy };
    }
    return null;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragMoved = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.panStartX = this.panX;
    this.panStartY = this.panY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.dragging) {
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        this.dragMoved = true;
        this.panX = Math.max(-280, Math.min(280, this.panStartX + dx));
        this.panY = Math.max(-200, Math.min(200, this.panStartY + dy));
      }
    }
    this.hoveredTile = this.screenToGrid(e.clientX, e.clientY);
    this.canvas.style.cursor = this.dragging && this.dragMoved
      ? "grabbing"
      : this.hoveredTile
        ? "pointer"
        : "grab";
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const wasMoved = this.dragMoved;
    this.dragging = false;
    this.dragMoved = false;
    if (wasMoved) return;
    const hit = this.screenToGrid(e.clientX, e.clientY);
    if (!hit || !this.state.planet) return;
    const tile = this.state.planet.tiles.find((t) => t.x === hit.x && t.y === hit.y);
    const placement = tile?.occupiedBy
      ? this.state.planet.placements.find((p) => p.instanceId === tile.occupiedBy) ?? null
      : null;
    this.onTileClick(hit.x, hit.y, placement);
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    this.zoom = Math.max(0.72, Math.min(1.45, this.zoom + delta));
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
    this.canvas.addEventListener("pointerdown", this.handlePointerDown);
    window.addEventListener("pointermove", this.handlePointerMove);
    window.addEventListener("pointerup", this.handlePointerUp);
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    document.addEventListener("visibilitychange", this.handleVisibility);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.ro?.disconnect();
    this.canvas.removeEventListener("pointerdown", this.handlePointerDown);
    window.removeEventListener("pointermove", this.handlePointerMove);
    window.removeEventListener("pointerup", this.handlePointerUp);
    this.canvas.removeEventListener("wheel", this.handleWheel);
    document.removeEventListener("visibilitychange", this.handleVisibility);
  }

  private loop = (now: number): void => {
    if (!this.shouldRun()) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    const highMotion = this.dragging || Boolean(this.state.placingBuildingId || this.state.movingInstanceId);
    const minFrameMs = highMotion ? 16 : 36;
    if (this.lastRenderNow > 0 && now - this.lastRenderNow < minFrameMs) return;
    this.lastRenderNow = now;
    this.render(Date.now());
  };

  private drawDiamond(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    tw: number,
    th: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(cx, cy - th * 0.5);
    ctx.lineTo(cx + tw * 0.5, cy);
    ctx.lineTo(cx, cy + th * 0.5);
    ctx.lineTo(cx - tw * 0.5, cy);
    ctx.closePath();
  }

  private drawFootprintDiamond(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    w: number,
    h: number,
    tw: number,
    th: number,
  ): void {
    // Vertices of isometric diamond spanning [gx..gx+w-1] x [gy..gy+h-1]
    const top = this.gridToScreen(gx, gy);
    const right = this.gridToScreen(gx + w - 1, gy);
    const bot = this.gridToScreen(gx + w - 1, gy + h - 1);
    const left = this.gridToScreen(gx, gy + h - 1);
    ctx.beginPath();
    ctx.moveTo(top.sx, top.sy - th * 0.5);
    ctx.lineTo(right.sx + tw * 0.5, right.sy);
    ctx.lineTo(bot.sx, bot.sy + th * 0.5);
    ctx.lineTo(left.sx - tw * 0.5, left.sy);
    ctx.closePath();
  }

  private renderRichVein(
    ctx: CanvasRenderingContext2D,
    tile: PlanetTileState,
    cx: number,
    cy: number,
    tw: number,
    th: number,
    t: number,
  ): void {
    if (tile.terrain === "plain") return;
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.2 + tile.x * 1.3 + tile.y);
    ctx.save();
    const colorMap = {
      he3_vein: { core: "#fde68a", mid: "#f59e0b", glow: `rgba(245, 158, 11, ${(0.36 * pulse).toFixed(2)})`, rim: "rgba(253, 224, 71, 0.55)" },
      geo_rift: { core: "#bae6fd", mid: "#0ea5e9", glow: `rgba(56, 189, 248, ${(0.38 * pulse).toFixed(2)})`, rim: "rgba(125, 211, 252, 0.60)" },
      spec_vein: { core: "#f3e8ff", mid: "#a855f7", glow: `rgba(168, 85, 247, ${(0.38 * pulse).toFixed(2)})`, rim: "rgba(216, 180, 254, 0.60)" },
    };
    const cfg = colorMap[tile.terrain];

    // Recessed glowing mineral basin rim
    ctx.fillStyle = "rgba(8, 12, 20, 0.45)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, tw * 0.27, th * 0.27, 0, 0, Math.PI * 2);
    ctx.fill();

    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, tw * 0.30);
    g.addColorStop(0, cfg.glow);
    g.addColorStop(0.65, "rgba(0,0,0,0.08)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, tw * 0.30, th * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle glowing fissure ring + luminous core nodes (painterly, non-cartoony)
    ctx.strokeStyle = cfg.rim;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(cx, cy, tw * 0.19, th * 0.19, 0, 0, Math.PI * 2);
    ctx.stroke();

    const spots: Array<[number, number, number]> = [
      [-tw * 0.08, -th * 0.03, 2.6],
      [tw * 0.07, th * 0.04, 2.2],
      [0, -th * 0.06, 3.1],
    ];
    for (const [ox, oy, rad] of spots) {
      const sg = ctx.createRadialGradient(cx + ox, cy + oy, 0.4, cx + ox, cy + oy, rad * 1.9);
      sg.addColorStop(0, cfg.core);
      sg.addColorStop(0.5, cfg.mid);
      sg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, rad * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderObstacle(
    ctx: CanvasRenderingContext2D,
    tile: PlanetTileState,
    cx: number,
    cy: number,
    tw: number,
    th: number,
    nowMs: number,
  ): void {
    if (!tile.obstacle) return;
    ctx.save();
    // Soft ambient occlusion ground shadow
    const sh = ctx.createRadialGradient(cx, cy + 2, 2, cx, cy + 2, tw * 0.28);
    sh.addColorStop(0, "rgba(0, 0, 0, 0.52)");
    sh.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, tw * 0.28, th * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();

    if (tile.obstacle === "rock") {
      // Painterly shaded basalt crater boulder
      const rg = ctx.createLinearGradient(cx - tw * 0.16, cy - th * 0.44, cx + tw * 0.16, cy + 6);
      rg.addColorStop(0, "#7c8594");
      rg.addColorStop(0.45, "#4a5262");
      rg.addColorStop(1, "#1e2430");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.18, cy + 2);
      ctx.quadraticCurveTo(cx - tw * 0.16, cy - th * 0.34, cx - tw * 0.02, cy - th * 0.46);
      ctx.quadraticCurveTo(cx + tw * 0.15, cy - th * 0.30, cx + tw * 0.18, cy + 1);
      ctx.quadraticCurveTo(cx, cy + th * 0.22, cx - tw * 0.18, cy + 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(226, 232, 240, 0.20)";
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (tile.obstacle === "crystal") {
      // Soft glowing mineral spire cluster
      const cg = ctx.createLinearGradient(cx - 8, cy - th * 0.56, cx + 10, cy + 4);
      cg.addColorStop(0, "#bae6fd");
      cg.addColorStop(0.5, "#0284c7");
      cg.addColorStop(1, "#0c4a6e");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.02, cy - th * 0.56);
      ctx.lineTo(cx + tw * 0.09, cy - th * 0.08);
      ctx.lineTo(cx + tw * 0.02, cy + 4);
      ctx.lineTo(cx - tw * 0.10, cy - th * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(186, 230, 253, 0.45)";
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.02, cy - th * 0.56);
      ctx.lineTo(cx + tw * 0.01, cy + 3);
      ctx.lineTo(cx - tw * 0.10, cy - th * 0.06);
      ctx.closePath();
      ctx.fill();
    } else {
      // Ancient weathered brass-stone monolith
      const ag = ctx.createLinearGradient(cx - 8, cy - th * 0.52, cx + 10, cy + 4);
      ag.addColorStop(0, "#a8987e");
      ag.addColorStop(0.5, "#5c5346");
      ag.addColorStop(1, "#26211c");
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.roundRect(cx - tw * 0.09, cy - th * 0.50, tw * 0.18, th * 0.58, [4, 4, 2, 2]);
      ctx.fill();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.52)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - th * 0.36);
      ctx.lineTo(cx, cy - 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private render(nowMs: number): void {
    const ctx = this.ctx;
    const t = nowMs * 0.001;
    const { planet, selectedTile, selectedInstanceId, placingBuildingId, layoutMode, movingInstanceId } = this.state;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const palette = BIOME_PALETTES[planet?.biome ?? "crimson"];
    const bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, palette.bgTop);
    bg.addColorStop(1, palette.bgBot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Atmospheric radial planet glow behind the 7x5 island
    const { tileW, tileH } = this.gridMetrics();
    const centerPt = this.gridToScreen(3, 2);
    const aura = ctx.createRadialGradient(
      centerPt.sx,
      centerPt.sy,
      tileW * 0.8,
      centerPt.sx,
      centerPt.sy,
      tileW * 4.8,
    );
    aura.addColorStop(0, palette.rimGlow);
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle floating ambient dust motes
    ctx.fillStyle = planet?.accentColor ?? "#f59e0b";
    for (let i = 0; i < 28; i++) {
      const mx = (((i * 97.3 + t * (6 + (i % 4) * 2)) % this.width) + this.width) % this.width;
      const my = (((i * 63.7 + Math.sin(t + i) * 14) % this.height) + this.height) % this.height;
      ctx.globalAlpha = 0.14 + 0.18 * Math.sin(t * 1.5 + i);
      ctx.beginPath();
      ctx.arc(mx, my, 1.3 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (!planet) {
      ctx.restore();
      return;
    }

    const tileMap = new Map<string, PlanetTileState>();
    for (const tile of planet.tiles) tileMap.set(`${tile.x},${tile.y}`, tile);

    // 1. Render 7x5 Isometric Tiles + 3D Side Skirt + Rich Veins
    const slabDepth = Math.max(8, Math.round(tileH * 0.22));
    for (let sum = 0; sum <= PLANET_GRID_COLS + PLANET_GRID_ROWS - 2; sum++) {
      for (let gx = 0; gx < PLANET_GRID_COLS; gx++) {
        const gy = sum - gx;
        if (gy < 0 || gy >= PLANET_GRID_ROWS) continue;
        const tile = tileMap.get(`${gx},${gy}`);
        if (!tile) continue;
        const { sx, sy } = this.gridToScreen(gx, gy);

        // 3D beveled side skirt on front edges (gx == cols-1 or gy == rows-1)
        if (gy === PLANET_GRID_ROWS - 1) {
          ctx.fillStyle = "rgba(8, 12, 22, 0.72)";
          ctx.beginPath();
          ctx.moveTo(sx - tileW * 0.5, sy);
          ctx.lineTo(sx, sy + tileH * 0.5);
          ctx.lineTo(sx, sy + tileH * 0.5 + slabDepth);
          ctx.lineTo(sx - tileW * 0.5, sy + slabDepth);
          ctx.closePath();
          ctx.fill();
        }
        if (gx === PLANET_GRID_COLS - 1) {
          ctx.fillStyle = "rgba(18, 26, 40, 0.76)";
          ctx.beginPath();
          ctx.moveTo(sx + tileW * 0.5, sy);
          ctx.lineTo(sx, sy + tileH * 0.5);
          ctx.lineTo(sx, sy + tileH * 0.5 + slabDepth);
          ctx.lineTo(sx + tileW * 0.5, sy + slabDepth);
          ctx.closePath();
          ctx.fill();
        }

        // Top tile surface
        this.drawDiamond(ctx, sx, sy, tileW - 1.5, tileH - 1.5);
        ctx.fillStyle = (gx + gy) % 2 === 0 ? palette.tileFill : palette.tileAlt;
        ctx.fill();
        ctx.strokeStyle = palette.tileStroke;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Rich Vein highlight
        this.renderRichVein(ctx, tile, sx, sy, tileW, tileH, t);

        // Selected or hovered empty tile highlight
        const isSel = selectedTile?.x === gx && selectedTile?.y === gy;
        const isHov = this.hoveredTile?.x === gx && this.hoveredTile?.y === gy;
        if (isSel || isHov) {
          this.drawDiamond(ctx, sx, sy, tileW - 3, tileH - 3);
          ctx.fillStyle = isSel ? "rgba(253, 224, 71, 0.16)" : "rgba(255, 255, 255, 0.08)";
          ctx.fill();
          ctx.strokeStyle = isSel ? "#fde047" : "rgba(255, 255, 255, 0.45)";
          ctx.lineWidth = isSel ? 2.2 : 1.2;
          ctx.stroke();
        }
      }
    }

    // 2. Ghost Placement or Lossless Relocate Preview Footprint
    const activeGhostBldId: PlanetBuildingId | null =
      placingBuildingId ??
      (layoutMode && movingInstanceId
        ? planet.placements.find((p) => p.instanceId === movingInstanceId)?.buildingId ?? null
        : null);

    let ghostPreviewBadge: { sx: number; sy: number; text: string; color: string } | null = null;
    if (activeGhostBldId && this.hoveredTile) {
      const bdef = planetBuildingDefById(activeGhostBldId);
      if (bdef) {
        const gx = this.hoveredTile.x;
        const gy = this.hoveredTile.y;
        const ignoreId = movingInstanceId ?? "";
        const err = planetCanPlaceFootprint(planet, gx, gy, bdef.footprintW, bdef.footprintH, ignoreId);
        // Check if 1x1 lossless swap in layout mode
        const destTile = tileMap.get(`${gx},${gy}`);
        const isSwap = Boolean(
          layoutMode &&
            movingInstanceId &&
            bdef.footprintW === 1 &&
            bdef.footprintH === 1 &&
            destTile?.occupiedBy &&
            destTile.occupiedBy !== movingInstanceId &&
            (() => {
              const other = planet.placements.find((p) => p.instanceId === destTile.occupiedBy);
              return other && other.w === 1 && other.h === 1;
            })(),
        );
        const valid = !err || isSwap;
        this.drawFootprintDiamond(ctx, gx, gy, bdef.footprintW, bdef.footprintH, tileW, tileH);
        ctx.fillStyle = isSwap
          ? "rgba(251, 191, 36, 0.28)"
          : valid
            ? "rgba(52, 211, 153, 0.28)"
            : "rgba(248, 113, 113, 0.30)";
        ctx.fill();
        ctx.strokeStyle = isSwap ? "#fbbf24" : valid ? "#34d399" : "#f87171";
        ctx.lineWidth = 2.4;
        ctx.stroke();

        const anchor = this.gridToScreen(gx + (bdef.footprintW - 1) * 0.5, gy + (bdef.footprintH - 1) * 0.5);
        if (valid) {
          const syn = previewPlacementSynergies(planet, activeGhostBldId, gx, gy, ignoreId);
          const lbl = isSwap
            ? "⇄ 无损互换位置"
            : syn.tags.length > 0
              ? syn.tags.join(" · ")
              : `${bdef.name} · 点击落位`;
          ghostPreviewBadge = { sx: anchor.sx, sy: anchor.sy - tileH * 0.9, text: lbl, color: isSwap ? "#fbbf24" : "#34d399" };
        } else {
          ghostPreviewBadge = { sx: anchor.sx, sy: anchor.sy - tileH * 0.9, text: err, color: "#fca5a5" };
        }
      }
    }

    // Precompute building screen centers for both sprites and elevated synergy arcs
    const instCenter = new Map<string, { sx: number; sy: number }>();
    for (const pl of planet.placements) {
      const pt = this.gridToScreen(pl.x + (pl.w - 1) * 0.5, pl.y + (pl.h - 1) * 0.5);
      instCenter.set(pl.instanceId, pt);
    }

    // 3. Depth-sorted Obstacles & 3A Building Sprites
    type RenderItem =
      | { kind: "obs"; depth: number; tile: PlanetTileState }
      | { kind: "bld"; depth: number; pl: PlanetPlacementState };

    const items: RenderItem[] = [];
    for (const tile of planet.tiles) {
      if (tile.obstacle) items.push({ kind: "obs", depth: tile.x + tile.y, tile });
    }
    for (const pl of planet.placements) {
      items.push({ kind: "bld", depth: pl.x + pl.w - 1 + (pl.y + pl.h - 1) + 0.05, pl });
    }
    items.sort((a, b) => a.depth - b.depth);

    for (const it of items) {
      if (it.kind === "obs") {
        const { sx, sy } = this.gridToScreen(it.tile.x, it.tile.y);
        this.renderObstacle(ctx, it.tile, sx, sy, tileW, tileH, nowMs);
        continue;
      }

      const pl = it.pl;
      const bdef = planetBuildingDefById(pl.buildingId);
      if (!bdef) continue;
      const center = instCenter.get(pl.instanceId)!;
      const isSelected = pl.instanceId === selectedInstanceId;
      const isMoving = layoutMode && pl.instanceId === movingInstanceId;
      const spanScale = pl.w > 1 || pl.h > 1 ? 1.82 : 1.0;

      // Selected / Moving ground halo
      if (isSelected || isMoving) {
        this.drawFootprintDiamond(ctx, pl.x, pl.y, pl.w, pl.h, tileW, tileH);
        ctx.fillStyle = isMoving ? "rgba(251, 191, 36, 0.25)" : "rgba(253, 224, 71, 0.16)";
        ctx.fill();
        ctx.strokeStyle = isMoving ? "#fbbf24" : "#fde047";
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }

      // Soft isometric drop shadow
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.46)";
      ctx.beginPath();
      ctx.ellipse(center.sx, center.sy + tileH * 0.1, tileW * 0.36 * spanScale, tileH * 0.34 * spanScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 3A Building Sprite
      const spriteSize = tileW * 0.96 * spanScale;
      const drawY = center.sy + tileH * 0.36 * spanScale - spriteSize;
      const img = this.getImage(bdef.spriteFile);

      ctx.save();
      if (isMoving) {
        ctx.translate(0, -6 - Math.sin(t * 5) * 3);
        ctx.globalAlpha = 0.88;
      } else if (pl.underBuild) {
        ctx.globalAlpha = 0.72;
      }
      if (img) {
        if (pl.flipped) {
          ctx.translate(center.sx, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(img, -spriteSize * 0.5, drawY, spriteSize, spriteSize);
        } else {
          ctx.drawImage(img, center.sx - spriteSize * 0.5, drawY, spriteSize, spriteSize);
        }
      } else {
        ctx.fillStyle = bdef.accentColor;
        ctx.fillRect(center.sx - spriteSize * 0.28, center.sy - spriteSize * 0.48, spriteSize * 0.56, spriteSize * 0.48);
      }
      ctx.restore();
    }

    // 4. Elevated Luminous Adjacency Synergy Conduits (drawn OVER building roofs so all 4 synergy beams shine clearly!)
    for (let li = 0; li < planet.synergyLinks.length; li++) {
      const lk = planet.synergyLinks[li];
      const a = instCenter.get(lk.fromInstId);
      const b = instCenter.get(lk.toInstId);
      if (!a || !b) continue;
      const color = SYNERGY_COLORS[lk.kind] ?? "#38bdf8";
      const liftY = Math.max(12, tileH * 0.34);
      const ax = a.sx;
      const ay = a.sy - liftY;
      const bx = b.sx;
      const by = b.sy - liftY;
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5 - Math.max(18, tileH * 0.42);

      ctx.save();
      // Soft outer energy bloom
      ctx.strokeStyle = `${color}55`;
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx, my, bx, by);
      ctx.stroke();

      // Crisp animated inner conduit beam (zero-blur GPU-friendly)
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -t * 22;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx, my, bx, by);
      ctx.stroke();
      ctx.setLineDash([]);

      // Traveling luminous energy orb
      const u = (t * 0.55 + li * 0.21) % 1;
      const px = (1 - u) * (1 - u) * ax + 2 * (1 - u) * u * mx + u * u * bx;
      const py = (1 - u) * (1 - u) * ay + 2 * (1 - u) * u * my + u * u * by;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Crisp Front-Plinth Anchored Level + Synergy Badges (centered directly on each building's front base)
    for (const pl of planet.placements) {
      const bdef = planetBuildingDefById(pl.buildingId);
      if (!bdef) continue;
      const center = instCenter.get(pl.instanceId)!;
      const isCompact = tileW < 64;
      ctx.save();
      const lvText = `Lv.${pl.level}`;
      const bonusText = !isCompact && pl.adjacencyPct > 0 ? ` +${pl.adjacencyPct}%` : "";
      const fullTag = `${lvText}${bonusText}`;
      ctx.font = `700 ${isCompact ? 9 : 10}px Inter, system-ui, sans-serif`;
      const bw = ctx.measureText(fullTag).width + (isCompact ? 8 : 11);
      const bh = isCompact ? 14 : 16;
      const bx = center.sx - bw * 0.5;
      const by = center.sy + tileH * (pl.w > 1 ? 0.42 : 0.16);
      ctx.fillStyle = "rgba(8, 13, 24, 0.90)";
      ctx.strokeStyle = pl.adjacencyPct > 0 ? "rgba(52, 211, 153, 0.78)" : `${bdef.accentColor}99`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 5);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pl.adjacencyPct > 0 ? "#6ee7b7" : "#f8fafc";
      ctx.fillText(fullTag, center.sx, by + bh * 0.52);
      ctx.restore();
    }

    // 5. Floating Ghost Preview Tooltip (drawn on top of all buildings)
    if (ghostPreviewBadge) {
      ctx.save();
      ctx.font = "700 11.5px Inter, system-ui, sans-serif";
      const bw = ctx.measureText(ghostPreviewBadge.text).width + 20;
      const bx = Math.max(12, Math.min(this.width - bw - 12, ghostPreviewBadge.sx - bw * 0.5));
      const by = Math.max(76, ghostPreviewBadge.sy - 14);
      ctx.fillStyle = "rgba(9, 14, 24, 0.94)";
      ctx.strokeStyle = ghostPreviewBadge.color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 26, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ghostPreviewBadge.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ghostPreviewBadge.text, bx + bw * 0.5, by + 13.5);
      ctx.restore();
    }

    ctx.restore();
  }
}
