import {
  Application,
  Container,
  type IRenderer,
  Rectangle,
  SCALE_MODES,
  Sprite,
  Texture,
  TilingSprite,
} from "pixi.js";
import "@pixi/unsafe-eval";
import { soundEngine } from "../../core/sound";
import { randomWorkerPhrase } from "../../data/workerPhrases";
import type { Player } from "../../types";
import {
  AmbientEffects,
  CowBoss,
  LayeredWorkstation,
  OfficeEventLayer,
  type OfficeEventType,
  WorkerPhrasePopup,
} from "./entities";
import {
  computeNetbarLayout,
  loadStationManifest,
  type NetbarViewportLayout,
  preloadManifestAssets,
  type StationManifest,
  WORLD,
} from "./manifest";

class NetbarScene extends Container {
  private readonly wingLayer = new Container();
  private readonly stageRoot = new Container();
  private readonly stations: LayeredWorkstation[] = [];
  private readonly backLayer = new Container();
  private readonly frontLayer = new Container();
  private readonly popups: WorkerPhrasePopup[] = [];
  private readonly previousPhrases = new Map<number, string>();
  private readonly ambient = new AmbientEffects();
  private readonly officeEvents = new OfficeEventLayer();
  private readonly boss?: CowBoss;
  private readonly bgSprite: Sprite;
  private chatterCursor = 0;
  private nextChatterAt = 0;
  private activeOfficeEvent: OfficeEventType | null = null;
  private layout: NetbarViewportLayout;
  private readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(
    private readonly options: {
      renderer: IRenderer;
      manifest: StationManifest;
      popupMount: HTMLElement;
      players: Player[];
      initialLayout: NetbarViewportLayout;
      onPlayerSelect: (player: Player) => void;
      onBossHit: (hits: number) => void;
    },
  ) {
    super();
    this.layout = options.initialLayout;

    this.bgSprite = Sprite.from(options.manifest.background);
    this.bgSprite.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
    this.bgSprite.width = WORLD.width;
    this.bgSprite.height = WORLD.height;

    this.stageRoot.addChild(this.bgSprite, this.ambient);
    if (options.manifest.boss) {
      this.boss = new CowBoss(
        options.manifest.boss,
        (hits) => {
          soundEngine.playClick();
          options.onBossHit(hits);
        },
        (text) => this.showPhrase(text, 850, 145),
      );
      this.stageRoot.addChild(this.boss);
    }
    this.stageRoot.addChild(this.backLayer, this.frontLayer, this.officeEvents);
    this.addChild(this.wingLayer, this.stageRoot);

    this.createStations();
    this.applyLayout(this.layout);
  }

  applyLayout(layout: NetbarViewportLayout): void {
    this.layout = layout;
    this.scale.set(layout.scaleX, layout.scaleY);
    this.stageRoot.position.set(layout.offsetX, 0);

    this.stations.forEach((station, idx) => {
      const slot = layout.slots[idx];
      if (slot) station.setLayout(slot);
    });
    this.officeEvents.setCompact(layout.compactT, layout.viewH);

    this.rebuildWings(layout);
  }

  setPlayers(players: Player[]): void {
    this.options.players = players;
    this.popups.splice(0).forEach((p) => p.destroy());
    this.backLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.frontLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.stations.length = 0;
    this.createStations();
    this.stations.forEach((s) => s.setOfficeEvent(this.activeOfficeEvent));
  }

  selectRank(rank: number): void {
    this.stations.forEach((s) => s.setSelected(Boolean(s.player && s.player.rank === rank)));
  }

  celebrateStation(rank: number, message: string): void {
    const station = this.stations.find((s) => s.player?.rank === rank);
    if (!station) return;
    const anchor = station.popupAnchor();
    this.showPhrase(message, anchor.x, anchor.y);
  }

  update(elapsedMs: number): void {
    const evt = this.reducedMotion.matches ? null : this.officeEvents.update(elapsedMs);
    this.officeEvents.visible = Boolean(evt);
    if (evt !== this.activeOfficeEvent) {
      this.activeOfficeEvent = evt;
      this.stations.forEach((s) => s.setOfficeEvent(evt));
    }
    this.stations.forEach((s) => s.update(elapsedMs, this.reducedMotion.matches));
    this.ambient.update(this.reducedMotion.matches ? 0 : elapsedMs);
    this.boss?.update(elapsedMs, this.reducedMotion.matches);
    if (!this.reducedMotion.matches) this.showAmbientChatter(elapsedMs);
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      if (!this.popups[i].update(elapsedMs)) {
        this.popups[i].destroy();
        this.popups.splice(i, 1);
      }
    }
  }

  destroy(options?: boolean | { children?: boolean; texture?: boolean; baseTexture?: boolean }): void {
    this.popups.splice(0).forEach((p) => p.destroy());
    super.destroy(options);
  }

  private rebuildWings(layout: NetbarViewportLayout): void {
    this.wingLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (layout.offsetX <= 0) return;

    const baseTex = this.bgSprite.texture.baseTexture;
    if (!baseTex.valid || baseTex.width <= 0 || baseTex.height <= 0) return;

    const rw = baseTex.width / WORLD.width;
    const rh = baseTex.height / WORLD.height;

    const wallTex = new Texture(
      baseTex,
      new Rectangle(Math.round(560 * rw), 0, Math.round(110 * rw), Math.round(256 * rh)),
    );
    const floorTex = new Texture(
      baseTex,
      new Rectangle(Math.round(560 * rw), Math.round(620 * rh), Math.round(160 * rw), Math.round(160 * rh)),
    );

    const sideW = layout.offsetX + 4;
    const rightX = layout.offsetX + WORLD.width - 4;

    for (const startX of [0, rightX]) {
      const wall = new TilingSprite(wallTex, sideW, 256);
      wall.position.set(startX, 0);
      wall.tileScale.set(1 / rw, 1 / rh);
      const floor = new TilingSprite(floorTex, sideW, Math.max(120, layout.viewH - 256));
      floor.position.set(startX, 256);
      floor.tileScale.set(1 / rw, 1 / rh);
      this.wingLayer.addChild(wall, floor);
    }
  }

  private createStations(): void {
    for (let index = 0; index < 10; index += 1) {
      const slot = this.layout.slots[index];
      if (!slot) continue;
      const player = this.options.players[index] ?? null;
      const station = new LayeredWorkstation({
        renderer: this.options.renderer,
        manifest: this.options.manifest,
        player,
        slot,
        index,
        onSelect: (selected) => {
          this.selectRank(selected.rank);
          this.options.onPlayerSelect(selected);
          this.showPlayerPhrase(selected);
        },
      });
      this.stations.push(station);
      (slot.row === "back" ? this.backLayer : this.frontLayer).addChild(station);
    }
  }

  private showAmbientChatter(elapsedMs: number): void {
    const activeStations = this.stations.filter((s) => s.player !== null);
    if (activeStations.length === 0) return;
    if (this.nextChatterAt === 0) {
      this.nextChatterAt = elapsedMs + 6500;
      return;
    }
    if (elapsedMs < this.nextChatterAt) return;
    const station = activeStations[this.chatterCursor % activeStations.length];
    this.chatterCursor += 1;
    this.nextChatterAt = elapsedMs + 11000;
    if (this.popups.length === 0 && station.player) {
      this.showPlayerPhrase(station.player);
    }
  }

  private showPlayerPhrase(player: Player): void {
    const station = this.stations.find((s) => s.player?.rank === player.rank);
    if (!station) return;
    const anchor = station.popupAnchor();
    const phrase = randomWorkerPhrase(player.mode, this.previousPhrases.get(player.rank));
    this.previousPhrases.set(player.rank, phrase);
    this.showPhrase(phrase, anchor.x, anchor.y);
  }

  private showPhrase(text: string, worldX: number, worldY: number): void {
    this.popups.splice(0).forEach((p) => p.destroy());
    this.popups.push(
      new WorkerPhrasePopup(text, worldX, worldY, this.options.popupMount, (wx, wy) => ({
        x: (wx + this.layout.offsetX) * this.layout.scaleX,
        y: wy * this.layout.scaleY,
      })),
    );
    this.nextChatterAt = performance.now() + 11000;
  }
}

export class NetbarCanvas {
  private app?: Application;
  private scene?: NetbarScene;
  private destroyed = false;
  private paused = false;
  private visible = true;
  private resizeObserver?: ResizeObserver;
  private visibilityObserver?: IntersectionObserver;
  private readonly onVisibilityChange = (): void => {
    this.syncTicker();
  };
  private players: Player[] = [];
  private selectedRank = 1;

  constructor(
    private readonly host: HTMLElement,
    private readonly callbacks: {
      onPlayerSelect: (player: Player) => void;
      onBossHit: (hits: number) => void;
      onError: (message: string) => void;
    },
  ) {}

  async init(initialPlayers: Player[], selectedRank: number): Promise<void> {
    this.players = initialPlayers;
    this.selectedRank = selectedRank;
    try {
      const manifest = await loadStationManifest();
      await preloadManifestAssets(manifest);
      if (this.destroyed) return;

      const rect = this.host.getBoundingClientRect();
      const initialLayout = computeNetbarLayout(rect.width || WORLD.width, rect.height || WORLD.height);

      const app = new Application({
        width: initialLayout.hostW,
        height: initialLayout.hostH,
        backgroundColor: 0x12161f,
        antialias: false,
        powerPreference: "low-power",
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        preserveDrawingBuffer: true,
      });
      app.ticker.maxFPS = 24;
      const view = app.view as HTMLCanvasElement;
      view.className = "netbar-canvas-el";
      this.host.prepend(view);
      this.app = app;

      if (typeof IntersectionObserver !== "undefined") {
        this.visibilityObserver = new IntersectionObserver(([entry]) => {
          this.visible = Boolean(entry?.isIntersecting);
          this.syncTicker();
        });
        this.visibilityObserver.observe(this.host);
      }
      document.addEventListener("visibilitychange", this.onVisibilityChange);

      const scene = new NetbarScene({
        renderer: app.renderer,
        manifest,
        popupMount: this.host,
        players: this.players,
        initialLayout,
        onPlayerSelect: this.callbacks.onPlayerSelect,
        onBossHit: this.callbacks.onBossHit,
      });
      scene.selectRank(this.selectedRank);
      this.scene = scene;
      app.stage.addChild(scene);

      scene.update(performance.now());
      app.renderer.render(app.stage);

      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(this.host);
      }

      app.ticker.add(() => {
        if (this.destroyed) return;
        const r = this.host.getBoundingClientRect();
        if (
          r.width > 0 &&
          r.height > 0 &&
          (Math.abs(Math.round(r.width) - app.screen.width) > 2 ||
            Math.abs(Math.round(r.height) - app.screen.height) > 2)
        ) {
          this.handleResize();
        }
        scene.update(performance.now());
      });
      this.syncTicker();
    } catch (err) {
      this.callbacks.onError(err instanceof Error ? err.message : "网吧画布加载失败");
    }
  }

  private handleResize(): void {
    if (!this.app || !this.scene || this.destroyed) return;
    const rect = this.host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nextLayout = computeNetbarLayout(rect.width, rect.height);
    this.app.renderer.resize(nextLayout.hostW, nextLayout.hostH);
    this.scene.applyLayout(nextLayout);
    this.app.renderer.render(this.app.stage);
  }

  setPlayers(players: Player[]): void {
    this.players = players;
    this.scene?.setPlayers(players);
    this.scene?.selectRank(this.selectedRank);
    if (this.app && this.scene && !this.destroyed) {
      this.scene.update(performance.now());
      this.app.renderer.render(this.app.stage);
    }
  }

  selectRank(rank: number): void {
    this.selectedRank = rank;
    this.scene?.selectRank(rank);
    if (this.app && this.scene && !this.destroyed) {
      this.app.renderer.render(this.app.stage);
    }
  }

  celebrateStation(rank: number, message: string): void {
    this.scene?.celebrateStation(rank, message);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncTicker();
  }

  private syncTicker(): void {
    if (!this.app) return;
    if (!this.destroyed && !this.paused && this.visible && !document.hidden) {
      this.app.ticker.start();
    } else {
      this.app.ticker.stop();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.visibilityObserver?.disconnect();
    this.visibilityObserver = undefined;
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.scene?.destroy({ children: true });
    this.scene = undefined;
    if (this.app) {
      this.app.destroy(true, { children: true, texture: false, baseTexture: false });
      this.app = undefined;
    }
  }
}
