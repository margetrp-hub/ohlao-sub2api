import { Application, Container, type IRenderer, SCALE_MODES, Sprite } from "pixi.js";
import { soundEngine } from "../../core/sound";
import { stationSlots } from "../../data/stations";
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
import { loadStationManifest, type StationManifest, WORLD } from "./manifest";

class NetbarScene extends Container {
  private readonly stations: LayeredWorkstation[] = [];
  private readonly backLayer = new Container();
  private readonly frontLayer = new Container();
  private readonly popups: WorkerPhrasePopup[] = [];
  private readonly previousPhrases = new Map<number, string>();
  private readonly ambient = new AmbientEffects();
  private readonly officeEvents = new OfficeEventLayer();
  private readonly boss?: CowBoss;
  private chatterCursor = 0;
  private nextChatterAt = 0;
  private activeOfficeEvent: OfficeEventType | null = null;
  private readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(
    private readonly options: {
      renderer: IRenderer;
      manifest: StationManifest;
      popupMount: HTMLElement;
      players: Player[];
      onPlayerSelect: (player: Player) => void;
      onBossHit: (hits: number) => void;
    },
  ) {
    super();
    const bg = Sprite.from(options.manifest.background);
    bg.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
    bg.width = WORLD.width;
    bg.height = WORLD.height;
    this.addChild(bg, this.ambient);
    if (options.manifest.boss) {
      this.boss = new CowBoss(
        options.manifest.boss,
        (hits) => {
          soundEngine.playClick();
          options.onBossHit(hits);
        },
        (text) => this.showPhrase(text, 850, 145),
      );
      this.addChild(this.boss);
    }
    this.addChild(this.backLayer, this.frontLayer, this.officeEvents);
    this.createStations();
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
    this.stations.forEach((s) => s.setSelected(s.player.rank === rank));
  }

  celebrateStation(rank: number, message: string): void {
    const station = this.stations.find((s) => s.player.rank === rank);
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

  private createStations(): void {
    this.options.players.slice(0, 10).forEach((player, index) => {
      const slot = stationSlots[index];
      if (!slot) return;
      const station = new LayeredWorkstation({
        renderer: this.options.renderer,
        manifest: this.options.manifest,
        player,
        slot,
        index,
        scale: slot.row === "back" ? 0.2 : 0.23,
        onSelect: (selected) => {
          this.selectRank(selected.rank);
          this.options.onPlayerSelect(selected);
          this.showPlayerPhrase(selected);
        },
      });
      this.stations.push(station);
      (slot.row === "back" ? this.backLayer : this.frontLayer).addChild(station);
    });
  }

  private showAmbientChatter(elapsedMs: number): void {
    if (this.stations.length === 0) return;
    if (this.nextChatterAt === 0) {
      this.nextChatterAt = elapsedMs + 7000;
      return;
    }
    if (elapsedMs < this.nextChatterAt) return;
    const station = this.stations[this.chatterCursor % this.stations.length];
    this.chatterCursor += 1;
    this.nextChatterAt = elapsedMs + 11000;
    if (this.popups.length === 0) this.showPlayerPhrase(station.player);
  }

  private showPlayerPhrase(player: Player): void {
    const station = this.stations.find((s) => s.player.rank === player.rank);
    if (!station) return;
    const anchor = station.popupAnchor();
    const phrase = randomWorkerPhrase(player.mode, this.previousPhrases.get(player.rank));
    this.previousPhrases.set(player.rank, phrase);
    this.showPhrase(phrase, anchor.x, anchor.y);
  }

  private showPhrase(text: string, x: number, y: number): void {
    this.popups.splice(0).forEach((p) => p.destroy());
    this.popups.push(new WorkerPhrasePopup(text, x, y, this.options.popupMount));
    this.nextChatterAt = performance.now() + 11000;
  }
}

export class NetbarCanvas {
  private app?: Application;
  private scene?: NetbarScene;
  private destroyed = false;
  private paused = false;
  private visible = true;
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
      if (this.destroyed) return;
      const app = new Application({
        width: WORLD.width,
        height: WORLD.height,
        backgroundColor: 0x101417,
        antialias: false,
        powerPreference: "low-power",
        resolution: Math.min(window.devicePixelRatio || 1, 1.5),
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
        onPlayerSelect: this.callbacks.onPlayerSelect,
        onBossHit: this.callbacks.onBossHit,
      });
      scene.selectRank(this.selectedRank);
      this.scene = scene;
      app.stage.addChild(scene);
      app.ticker.add(() => {
        if (!this.destroyed) scene.update(performance.now());
      });
      this.syncTicker();
    } catch (err) {
      this.callbacks.onError(err instanceof Error ? err.message : "网吧画布加载失败");
    }
  }

  setPlayers(players: Player[]): void {
    this.players = players;
    this.scene?.setPlayers(players);
    this.scene?.selectRank(this.selectedRank);
  }

  selectRank(rank: number): void {
    this.selectedRank = rank;
    this.scene?.selectRank(rank);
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
