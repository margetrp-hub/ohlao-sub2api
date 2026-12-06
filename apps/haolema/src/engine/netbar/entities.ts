import {
  AnimatedSprite,
  BaseTexture,
  Container,
  Graphics,
  type IRenderer,
  Rectangle,
  RenderTexture,
  SCALE_MODES,
  SimplePlane,
  Sprite,
  Texture,
} from "pixi.js";
import { formatTokens } from "../../core/runtime";
import type { Player, ScreenTheme } from "../../types";
import {
  AMBIENT_ASSETS,
  type CharacterAsset,
  type NetbarSlotLayout,
  pixelText,
  type Point,
  SCREEN_ART,
  type StationManifest,
  texturesFromHorizontalSheet,
  WORLD,
} from "./manifest";

export type OfficeEventType = "inspection" | "outage" | "delivery";

const SCREEN = { width: 320, height: 240 };
const FRAME_ORDER = [0, 4, 1, 5, 2, 6, 3, 7, 3, 6, 2, 5, 1, 4];

export class LayeredScreen {
  readonly view: SimplePlane;
  private readonly texture: RenderTexture;
  private readonly scene = new Container();
  private readonly pixels = new Graphics();
  private readonly scanlines = new Graphics();
  private lastRender = -Infinity;
  private lastMotionTime = -Infinity;
  private officeEvent: OfficeEventType | null = null;

  constructor(
    private readonly renderer: IRenderer,
    private readonly theme: ScreenTheme,
    quad: [Point, Point, Point, Point],
    private readonly stationIndex: number,
  ) {
    this.texture = RenderTexture.create({ ...SCREEN, resolution: 1 });
    this.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
    const artwork = Sprite.from(SCREEN_ART[theme]);
    artwork.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
    artwork.width = SCREEN.width;
    artwork.height = SCREEN.height;
    this.scanlines.lineStyle(0).beginFill(0x000000, 0.07);
    for (let y = 0; y < SCREEN.height; y += 4) {
      this.scanlines.drawRect(0, y, SCREEN.width, 1);
    }
    this.scanlines.endFill();
    this.scene.addChild(artwork, this.pixels, this.scanlines);
    this.view = this.warpScreen(quad);
  }

  update(elapsedMs: number, reducedMotion = false): void {
    const time = reducedMotion ? 0 : elapsedMs;
    if (time === this.lastMotionTime) return;
    if (!reducedMotion && elapsedMs >= this.lastRender && elapsedMs - this.lastRender < 240) return;
    this.lastRender =
      this.lastRender === -Infinity
        ? elapsedMs - (this.stationIndex % 6) * 40
        : elapsedMs;
    this.lastMotionTime = time;
    this.view.alpha = this.officeEvent === "outage" ? 0.6 : 1;
    this.pixels.clear();
    this.drawActivity(time);
    this.renderer.render(this.scene, { renderTexture: this.texture, clear: true });
  }

  setOfficeEvent(event: OfficeEventType | null): void {
    this.officeEvent = event;
    this.lastMotionTime = -Infinity;
  }

  destroy(): void {
    this.scene.destroy({ children: true });
    this.texture.destroy(true);
  }

  private drawActivity(time: number): void {
    const phase = Math.floor(time / 120) + this.stationIndex * 7;
    const cycle = (time % 2400) / 2400;
    switch (this.theme) {
      case "dashboard": {
        const x = 18 + (phase * 3) % 133;
        this.rect(x, 69, 2, 40, 0x75f5e5, 0.55);
        this.rect(x - 2, 84 + Math.sin(time / 700) * 8, 5, 5, 0xf3b43f);
        this.rect(258, 137 + (phase % 4) * 11, 6, 4, 0x63e990, 0.8);
        break;
      }
      case "api": {
        const y = 34 + (Math.floor(time / 600) % 10) * 12;
        this.rect(94, y, 113, 10, 0x38d985, 0.14);
        this.rect(118 + (phase % 9) * 8, y + 1, 2, 7, 0xe8f8de, phase % 4 < 2 ? 1 : 0.25);
        break;
      }
      case "moba": {
        const x = 126 + cycle * 104;
        const y = 91 + cycle * 46;
        this.pixels.lineStyle(2, 0x8de9ff, 0.85);
        this.pixels.moveTo(x - 15, y - 7).lineTo(x, y);
        this.pixels.beginFill(0xe3fcff).drawCircle(x, y, 3).endFill();
        break;
      }
      case "shooter": {
        const spread = 4 + Math.sin(time / 340) * 2;
        this.pixels.lineStyle(1, 0xa8fb82, 0.9);
        this.pixels.moveTo(160 - spread - 4, 119).lineTo(160 - spread, 119);
        this.pixels.moveTo(160 + spread, 119).lineTo(160 + spread + 4, 119);
        break;
      }
      case "video": {
        this.rect(208, 8, 4, 4, 0xef4d4d, phase % 8 < 4 ? 1 : 0.4);
        this.rect(60, 208, (phase * 2) % 142, 2, 0xf3b43f, 0.8);
        break;
      }
      case "download": {
        this.rect(107, 171, 166, 10, 0x071316);
        const progress = (time % 16000) / 16000;
        for (let i = 0; i < 30; i += 1) {
          this.rect(109 + i * 5.3, 173, 4, 6, i / 30 < progress ? 0x8fdf3e : 0x213a3f);
        }
        break;
      }
      case "rank": {
        const y = 66 + (Math.floor(time / 1100) % 10) * 15.2;
        this.rect(45, y, 263, 13, 0xf3b43f, 0.15);
        this.rect(146, y + 5, 72 * cycle, 3, 0xffdd62, 0.75);
        break;
      }
      case "card": {
        const column = Math.floor(time / 1400) % 7;
        this.pixels.lineStyle(2, 0xffe066, 0.65 + Math.sin(time / 280) * 0.3);
        this.pixels.drawRoundedRect(10 + column * 43, 106 + (column % 3) * 7, 35, 63, 2);
        break;
      }
      case "afk": {
        for (let i = 0; i < 9; i += 1) {
          const x = 18 + (phase * 2 + i * 37) % 288;
          const y = 35 + (i * 41) % 152;
          this.rect(x, y, 2, 2, i % 3 ? 0x7fe3ff : 0xf3b43f, 0.45);
        }
        break;
      }
      case "fishing": {
        const y = 132 + Math.sin(time / 400) * 2;
        this.pixels.lineStyle(1, 0xdff7ff, 1 - cycle);
        this.pixels.drawEllipse(160, y, 3 + cycle * 13, 1 + cycle * 4);
        this.rect(158, y - 5, 3, 6, 0xef5d45);
        break;
      }
    }
  }

  private rect(x: number, y: number, w: number, h: number, color: number, alpha = 1): void {
    this.pixels.lineStyle(0).beginFill(color, alpha);
    this.pixels.drawRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).endFill();
  }

  private warpScreen(quad: [Point, Point, Point, Point]): SimplePlane {
    const columns = 9;
    const rows = 7;
    const plane = new SimplePlane(this.texture, columns, rows);
    plane.autoResize = false;
    const vertices = plane.verticesBuffer.data as unknown as Float32Array;
    const [topLeft, topRight, bottomRight, bottomLeft] = quad;
    for (let row = 0; row < rows; row += 1) {
      const vertical = row / (rows - 1);
      for (let column = 0; column < columns; column += 1) {
        const horizontal = column / (columns - 1);
        const topX = topLeft[0] + (topRight[0] - topLeft[0]) * horizontal;
        const topY = topLeft[1] + (topRight[1] - topLeft[1]) * horizontal;
        const bottomX = bottomLeft[0] + (bottomRight[0] - bottomLeft[0]) * horizontal;
        const bottomY = bottomLeft[1] + (bottomRight[1] - bottomLeft[1]) * horizontal;
        const idx = (row * columns + column) * 2;
        vertices[idx] = topX + (bottomX - topX) * vertical;
        vertices[idx + 1] = topY + (bottomY - topY) * vertical;
      }
    }
    plane.verticesBuffer.update();
    return plane;
  }
}

export class LayeredWorkstation extends Container {
  private readonly screen: LayeredScreen;
  private readonly horse?: AnimatedSprite;
  private readonly selection = new Graphics();
  private readonly podium = new Graphics();
  private readonly badge = new Graphics();
  private readonly horseBaseY: number = 80;
  private currentScale: number;
  private hovered = false;
  private selected = false;
  private officeEvent: OfficeEventType | null = null;
  readonly player: Player | null;

  constructor(
    private readonly options: {
      renderer: IRenderer;
      manifest: StationManifest;
      player: Player | null;
      slot: NetbarSlotLayout;
      index: number;
      onSelect: (player: Player) => void;
    },
  ) {
    super();
    this.player = options.player;
    this.currentScale = options.slot.scale;
    this.position.set(options.slot.x, options.slot.y);
    this.scale.set(options.slot.scale);

    const screenTheme: ScreenTheme = options.player ? options.player.screen : "afk";
    this.screen = new LayeredScreen(
      options.renderer,
      screenTheme,
      options.manifest.workstation.screenQuad,
      options.index,
    );

    const frame = Sprite.from(options.manifest.workstation.image);
    frame.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
    frame.width = options.manifest.workstation.size[0];
    frame.height = options.manifest.workstation.size[1];

    const rankText = String(options.index + 1).padStart(2, "0");
    if (options.player) {
      this.eventMode = "static";
      this.cursor = "pointer";
      this.hitArea = new Rectangle(110, 90, 1110, 1060);

      const asset = options.manifest.horses[options.player.mode] ?? options.manifest.horse;
      this.horse = new AnimatedSprite(this.horseTextures(asset));
      this.horse.animationSpeed = this.horseFps() / 60;
      this.horse.position.set(-220, 80);
      this.horse.scale.set(1.75);
      this.horse.autoUpdate = false;
      this.horse.gotoAndStop(options.index % this.horse.totalFrames);
      this.horseBaseY = this.horse.y;

      const rankLabel = pixelText(rankText, 64, 0xffe086);
      rankLabel.position.set(677, 952);
      const tokenLabel = pixelText(formatTokens(options.player.tokens), 58, 0xffe086);
      tokenLabel.position.set(790, 955);
      this.drawBadge(false);
      this.drawPodium();

      this.addChild(
        this.podium,
        this.selection,
        this.screen.view,
        frame,
        this.horse,
        this.badge,
        rankLabel,
        tokenLabel,
      );

      this.on("pointertap", () => {
        if (this.player) options.onSelect(this.player);
      });
      this.on("pointerover", () => {
        this.hovered = true;
        this.drawSelection();
      });
      this.on("pointerout", () => {
        this.hovered = false;
        this.drawSelection();
      });
    } else {
      // 上榜人数不足 10 人时渲染待机像素工位桌，确保网吧地板饱满不出现大块空白
      this.eventMode = "none";
      this.alpha = 0.88;
      const rankLabel = pixelText(rankText, 64, 0xb8ab8e);
      rankLabel.position.set(677, 952);
      const vacantLabel = pixelText("虚位以待", 46, 0x9e957d);
      vacantLabel.position.set(784, 962);
      this.drawBadge(true);
      this.addChild(this.screen.view, frame, this.badge, rankLabel, vacantLabel);
    }
  }

  setLayout(slot: NetbarSlotLayout): void {
    this.currentScale = slot.scale;
    this.position.set(slot.x, slot.y);
    this.scale.set(slot.scale);
  }

  setSelected(selected: boolean): void {
    if (!this.player) return;
    this.selected = selected;
    this.drawSelection();
  }

  setOfficeEvent(event: OfficeEventType | null): void {
    this.officeEvent = event;
    this.screen.setOfficeEvent(event);
  }

  update(elapsedMs: number, reducedMotion = false): void {
    this.screen.update(elapsedMs, reducedMotion);
    if (!this.player || !this.horse) return;

    const time = reducedMotion ? 0 : elapsedMs;
    this.horse.gotoAndStop(
      Math.floor((time * this.horseFps()) / 1000 + this.options.index) % this.horse.totalFrames,
    );
    const speed = this.player.mode === "sleep" ? 430 : this.player.mode === "gaming" ? 125 : 165;
    const amp = this.player.mode === "gaming" ? 2 : 1;
    const evtAmp =
      this.officeEvent === "inspection" ? 2 : this.officeEvent === "delivery" ? 3 : 0;
    const evtSpeed = this.officeEvent === "inspection" ? 52 : 90;
    this.horse.y =
      this.horseBaseY +
      Math.round(
        Math.sin(time / speed + this.options.index) * amp +
          Math.sin(time / evtSpeed + this.options.index * 2) * evtAmp,
      );
    if (this.player.rank <= 3) {
      this.podium.alpha = 0.55 + Math.sin(time / 260 + this.options.index) * 0.18;
    }
    this.selection.alpha = this.selected ? 0.72 + Math.sin(time / 240 + this.options.index) * 0.2 : 1;
  }

  popupAnchor(): { x: number; y: number } {
    return {
      x: this.x + 380 * this.currentScale,
      y: this.y + 300 * this.currentScale,
    };
  }

  destroy(options?: boolean | { children?: boolean; texture?: boolean; baseTexture?: boolean }): void {
    this.screen.destroy();
    super.destroy(options);
  }

  private horseTextures(asset: CharacterAsset): Texture[] {
    const [frameWidth, frameHeight] = asset.frameSize;
    const base = BaseTexture.from(asset.image);
    base.scaleMode = SCALE_MODES.NEAREST;
    const source = Array.from({ length: asset.frames }, (_, index) => {
      return new Texture(base, new Rectangle(index * frameWidth, 0, frameWidth, frameHeight));
    });
    return FRAME_ORDER.map((index) => source[index % source.length]);
  }

  private horseFps(): number {
    if (!this.player) return 3;
    if (this.player.mode === "sleep") return 1.4;
    if (this.player.mode === "gaming") return 7;
    if (this.player.mode === "overdrive") return 9;
    return 5;
  }

  private drawBadge(vacant: boolean): void {
    this.badge.beginFill(0x171109, vacant ? 0.8 : 0.92).drawRect(645, 936, 350, 105).endFill();
    this.badge.lineStyle(10, vacant ? 0x453020 : 0x5b3218, 1).drawRect(645, 936, 350, 105);
  }

  private drawPodium(): void {
    this.podium.clear();
    if (!this.player || this.player.rank > 3) {
      this.podium.visible = false;
      return;
    }
    this.podium.visible = true;
    const color =
      this.player.rank === 1 ? 0xf3b43f : this.player.rank === 2 ? 0xcbd2d2 : 0xc77c3d;
    this.podium.lineStyle(12, color, 0.72).moveTo(226, 1128).lineTo(1086, 1128);
    this.podium.lineStyle(4, color, 0.95).moveTo(310, 1112).lineTo(1004, 1112);
    // 前 3 名专属皇冠徽标（悬于主机上方居中）
    this.podium
      .beginFill(color, 0.95)
      .drawPolygon([560, 148, 578, 92, 616, 128, 646, 78, 676, 128, 714, 92, 732, 148])
      .endFill();
    this.podium.lineStyle(4, 0x171109, 0.85).drawRect(560, 148, 172, 16);
  }

  private drawSelection(): void {
    this.selection.clear();
    if (!this.player || (!this.selected && !this.hovered)) return;
    this.selection
      .lineStyle(12, this.selected ? 0x63e990 : 0xffe086, 0.9)
      .drawPolygon([128, 934, 452, 1125, 1110, 1068, 1202, 884, 830, 740, 224, 790]);
  }
}

export class CowBoss extends Container {
  private readonly sprite: AnimatedSprite;
  private readonly idleTextures: Texture[];
  private readonly hitTexture: Texture;
  private hitUntil = 0;
  private hits = 0;
  private hitting = false;
  private lastHitAt = -Infinity;
  private nextPhraseAt = 0;

  private static readonly IDLE_ORDER = [0, 1, 0, 3, 0, 2, 4, 6, 1, 0];
  private static readonly PHRASES = [
    "本周 token 冲起来!",
    "别摸鱼，排行榜看着呢!",
    "谁把日报写成段子了?",
    "服务器没睡，你们也别睡!",
    "工位都给我亮起来!",
  ];
  private static readonly HIT_PHRASES = [
    "谁动我墨镜了?!",
    "老板也是有血条的!",
    "扣你绩效...算了!",
    "继续干活，当没发生!",
  ];

  constructor(
    asset: CharacterAsset,
    private readonly onHit: (hits: number) => void,
    private readonly onSpeak: (text: string) => void,
  ) {
    super();
    this.position.set(686, 62);
    const source = texturesFromHorizontalSheet(
      asset.image,
      asset.frameSize[0],
      asset.frameSize[1],
      asset.frames,
    );
    this.idleTextures = CowBoss.IDLE_ORDER.map((i) => source[i % source.length]);
    this.hitTexture = source[7 % source.length];
    this.sprite = new AnimatedSprite(this.idleTextures);
    this.sprite.scale.set(0.58);
    this.sprite.animationSpeed = 3.2 / 60;
    this.sprite.autoUpdate = false;
    this.sprite.gotoAndStop(0);
    this.sprite.eventMode = "static";
    this.sprite.cursor = "pointer";
    this.sprite.hitArea = new Rectangle(60, 55, 330, 370);
    this.sprite.on("pointertap", () => this.hit());
    this.addChild(this.sprite);
  }

  update(elapsedMs: number, reducedMotion = false): void {
    const isHit = elapsedMs < this.hitUntil;
    if (isHit !== this.hitting) {
      this.hitting = isHit;
      if (isHit) {
        this.sprite.stop();
        this.sprite.texture = this.hitTexture;
      } else {
        this.sprite.textures = this.idleTextures;
        this.sprite.gotoAndStop(0);
      }
    }
    this.sprite.x = isHit && !reducedMotion ? Math.round(Math.sin(elapsedMs / 35) * 4) : 0;
    if (!isHit) {
      this.sprite.gotoAndStop(
        reducedMotion ? 0 : Math.floor(elapsedMs / 320) % this.idleTextures.length,
      );
    }
    if (!this.nextPhraseAt) this.nextPhraseAt = elapsedMs + 18000;
    if (!reducedMotion && elapsedMs >= this.nextPhraseAt) {
      this.nextPhraseAt = elapsedMs + 24000;
      this.onSpeak(CowBoss.PHRASES[Math.floor(elapsedMs / 24000) % CowBoss.PHRASES.length]);
    }
  }

  private hit(): void {
    const now = performance.now();
    if (now - this.lastHitAt < 260) return;
    this.lastHitAt = now;
    this.hits += 1;
    this.hitUntil = now + 1400;
    this.onSpeak(CowBoss.HIT_PHRASES[this.hits % CowBoss.HIT_PHRASES.length]);
    this.onHit(this.hits);
  }
}

export class AmbientEffects extends Container {
  private readonly dust: AnimatedSprite[] = [];

  constructor() {
    super();
    const makeSheet = (src: string, w: number, h: number, speed: number) => {
      const sp = new AnimatedSprite(texturesFromHorizontalSheet(src, w, h, 12));
      sp.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
      sp.animationSpeed = speed;
      sp.autoUpdate = false;
      sp.gotoAndStop(0);
      return sp;
    };

    const sign = makeSheet(AMBIENT_ASSETS.signGlint, 520, 112, 0.12);
    sign.position.set(86, 42);
    sign.width = 402;
    sign.height = 106;
    sign.alpha = 0.72;

    const fan = makeSheet(AMBIENT_ASSETS.fanMotion, 176, 176, 0.16);
    fan.position.set(408, 20);
    fan.width = 138;
    fan.height = 138;
    fan.alpha = 0.8;

    const dustLeft = makeSheet(AMBIENT_ASSETS.roomDust, 512, 288, 0.08);
    dustLeft.position.set(10, 244);
    dustLeft.width = 640;
    dustLeft.height = 360;
    dustLeft.alpha = 0.16;

    const dustRight = makeSheet(AMBIENT_ASSETS.roomDust, 512, 288, 0.08);
    dustRight.position.set(632, 330);
    dustRight.width = 640;
    dustRight.height = 360;
    dustRight.alpha = 0.16;
    dustRight.gotoAndStop(5);

    this.dust.push(dustLeft, dustRight);
    this.addChild(sign, fan, dustLeft, dustRight);
  }

  update(elapsedMs: number): void {
    for (const child of this.children) {
      const sp = child as AnimatedSprite;
      sp.gotoAndStop(Math.floor((elapsedMs * sp.animationSpeed * 60) / 1000) % sp.totalFrames);
    }
    this.dust.forEach((sp, index) => {
      sp.alpha = 0.16 + Math.sin(elapsedMs / 1300 + index * 1.7) * 0.04;
      sp.x = (index === 0 ? 10 : 632) + Math.sin(elapsedMs / 1700 + index) * 2;
    });
  }
}

export class OfficeEventLayer extends Container {
  private readonly pixels = new Graphics();
  private readonly label = pixelText("", 18, 0x21150b);
  private active: OfficeEventType | null = null;
  private activeUntil = 0;
  private nextEventAt = 16000;
  private eventCursor = 0;
  private bannerY = 250;
  private worldH = WORLD.height;

  private static readonly ORDER: OfficeEventType[] = ["inspection", "outage", "delivery"];
  private static readonly COPY: Record<OfficeEventType, string> = {
    inspection: "老板巡场 · 切屏！",
    outage: "网吧断电 · 重新连线",
    delivery: "外卖到了 · 休息 3 秒",
  };

  constructor() {
    super();
    this.label.anchor.set(0.5);
    this.addChild(this.pixels, this.label);
    this.visible = false;
  }

  setCompact(compactT: number, viewH: number): void {
    this.bannerY = Math.round(230 + (1 - compactT) * 76);
    this.worldH = viewH;
  }

  update(elapsedMs: number): OfficeEventType | null {
    if (!this.active && elapsedMs >= this.nextEventAt) {
      this.active = OfficeEventLayer.ORDER[this.eventCursor % OfficeEventLayer.ORDER.length];
      this.eventCursor += 1;
      this.activeUntil = elapsedMs + 3600;
      this.visible = true;
    }
    if (this.active && elapsedMs >= this.activeUntil) {
      this.active = null;
      this.visible = false;
      this.nextEventAt = elapsedMs + 25000 + (this.eventCursor % 3) * 3500;
      this.pixels.clear();
      return null;
    }
    if (!this.active) return null;

    const age = elapsedMs - (this.activeUntil - 3600);
    const pulse = 0.7 + Math.sin(age / 90) * 0.18;
    const accent =
      this.active === "inspection" ? 0xf3b43f : this.active === "outage" ? 0x8fa8bc : 0x63e990;
    this.pixels.clear();
    if (this.active === "outage") {
      this.pixels.beginFill(0x020407, 0.27).drawRect(0, 260, WORLD.width, this.worldH - 260).endFill();
    } else if (this.active === "inspection") {
      const span = Math.max(120, this.worldH - 270);
      const scanY = 260 + (Math.floor(age / 10) % span);
      this.pixels.beginFill(accent, 0.12).drawRect(14, scanY - 12, WORLD.width - 28, 26).endFill();
      this.pixels.beginFill(accent, pulse).drawRect(14, scanY, WORLD.width - 28, 4).endFill();
    }
    const w = 310;
    const h = 42;
    const x = (WORLD.width - w) / 2;
    const y = this.bannerY;
    this.pixels.beginFill(0x17120d, 0.96).drawRect(x, y, w, h).endFill();
    this.pixels.lineStyle(4, accent, pulse).drawRect(x, y, w, h);
    this.label.text = OfficeEventLayer.COPY[this.active];
    this.label.style.fill = accent;
    this.label.position.set(WORLD.width / 2, y + h / 2);
    return this.active;
  }
}

export class WorkerPhrasePopup {
  private readonly element = document.createElement("div");
  private readonly observer: ResizeObserver;
  private readonly startMs = performance.now();
  private readonly durationMs = 4200;

  constructor(
    text: string,
    private readonly worldX: number,
    private readonly worldY: number,
    private readonly mount: HTMLElement,
    private readonly projectPoint: (x: number, y: number) => { x: number; y: number },
  ) {
    this.element.className = "worker-phrase";
    this.element.textContent = text;
    this.element.setAttribute("role", "status");
    mount.append(this.element);
    this.observer = new ResizeObserver(() => this.place());
    this.observer.observe(mount);
    this.place();
  }

  update(elapsedMs: number): boolean {
    const age = elapsedMs - this.startMs;
    this.element.classList.toggle("is-leaving", age > this.durationMs - 180);
    return age < this.durationMs;
  }

  destroy(): void {
    this.observer.disconnect();
    this.element.remove();
  }

  private place(): void {
    const { width, height } = this.mount.getBoundingClientRect();
    if (!width || !height) return;
    const pt = this.projectPoint(this.worldX, this.worldY);
    const bw = this.element.offsetWidth;
    const bh = this.element.offsetHeight;
    const left = Math.max(12, Math.min(width - bw - 12, pt.x - bw / 2));
    const above = pt.y - bh - 14 >= 12;
    const top = above ? pt.y - bh - 14 : Math.min(height - bh - 12, pt.y + 14);
    this.element.style.left = `${left}px`;
    this.element.style.top = `${Math.max(12, top)}px`;
    this.element.dataset.side = above ? "above" : "below";
    this.element.style.setProperty(
      "--phrase-tail",
      `${Math.max(14, Math.min(bw - 14, pt.x - left))}px`,
    );
  }
}
