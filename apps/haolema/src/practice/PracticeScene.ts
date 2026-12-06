import {
  Application,
  Container,
  Graphics,
  SCALE_MODES,
  Sprite,
  Texture,
} from "pixi.js";
import "@pixi/unsafe-eval";
import { LayeredScreen } from "../engine/netbar/entities";
import {
  type CharacterAsset,
  loadStationManifest,
  pixelText,
  preloadManifestAssets,
  texturesFromHorizontalSheet,
} from "../engine/netbar/manifest";
import type { RoundSnapshot } from "./rules";

interface BonusOrb {
  x: number;
  y: number;
  pts: number;
  expiresAt: number;
}

interface FloatingNotice {
  sprite: ReturnType<typeof pixelText>;
  expiresAt: number;
  startY: number;
}

const SLACK_SCREENS = ["moba", "shooter", "video", "fishing"] as const;

export class PracticeScene {
  private readonly app: Application<HTMLCanvasElement>;
  private readonly world = new Container();
  private readonly desk = new Container();
  private readonly bossGroup = new Container();
  private readonly orbContainer = new Container();
  private readonly orbBg = new Graphics();
  private readonly orbLabel = pixelText("+55", 20, 0x201506);
  private readonly bossTagBg = new Graphics();
  private readonly bossTagText = pixelText("", 16, 0xfff8e7);
  private readonly statusTagBg = new Graphics();
  private readonly statusTagText = pixelText("", 38, 0xffe086);
  private readonly alertFrame = new Graphics();
  private readonly backdropDim = new Graphics();
  private readonly fxLayer = new Container();
  private readonly observer?: ResizeObserver;

  private background?: Sprite;
  private workingSprite?: Sprite;
  private gamingSprite?: Sprite;
  private sleepSprite?: Sprite;
  private bossSprite?: Sprite;
  private workingFrames: Texture[] = [];
  private gamingFrames: Texture[] = [];
  private sleepFrames: Texture[] = [];
  private bossFrames: Texture[] = [];
  private screens: LayeredScreen[] = [];
  private slackScreenIndex = 0;

  private disposed = false;
  private ready = false;
  private loading = false;
  private loadPromise?: Promise<void>;
  private lastScreenSwitchAt = 0;

  private activeOrb: BonusOrb | null = null;
  private nextOrbAt = 0;
  private floaters: FloatingNotice[] = [];
  private orbCallback?: (pts: number) => void;

  constructor(
    private readonly mount: HTMLElement,
    options?: { onOrbClaim?: (pts: number) => void },
  ) {
    this.orbCallback = options?.onOrbClaim;
    this.app = new Application<HTMLCanvasElement>({
      width: 1000,
      height: 620,
      backgroundColor: 0x161c1e,
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      autoStart: false,
      preserveDrawingBuffer: true,
    });
    const view = this.app.view;
    view.className = "practice-pixi-canvas";
    view.setAttribute("aria-label", "我的工位：工作、摸鱼与老板巡场");
    view.setAttribute("role", "img");
    this.mount.append(view);

    this.orbContainer.visible = false;
    this.orbContainer.eventMode = "static";
    this.orbContainer.cursor = "pointer";
    this.orbLabel.anchor.set(0.5);
    this.orbContainer.addChild(this.orbBg, this.orbLabel);
    this.orbContainer.on("pointerdown", (e) => {
      e.stopPropagation();
      const pts = this.hitOrb();
      if (pts > 0) this.orbCallback?.(pts);
    });

    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(this.mount);
    }
  }

  get view(): HTMLCanvasElement {
    return this.app.view;
  }

  isReady(): boolean {
    return this.ready;
  }

  getActiveOrb(): boolean {
    return Boolean(this.activeOrb && performance.now() < this.activeOrb.expiresAt);
  }

  resetRound(): void {
    const now = performance.now();
    this.activeOrb = null;
    this.orbContainer.visible = false;
    this.nextOrbAt = 0;
    this.slackScreenIndex = Math.floor(Math.random() * SLACK_SCREENS.length);
    this.lastScreenSwitchAt = now;
    this.floaters.splice(0).forEach((f) => f.sprite.destroy());
  }

  hitOrb(): number {
    if (!this.activeOrb) return 0;
    const now = performance.now();
    if (now >= this.activeOrb.expiresAt) {
      this.activeOrb = null;
      this.orbContainer.visible = false;
      return 0;
    }
    const { pts, x, y } = this.activeOrb;
    this.activeOrb = null;
    this.orbContainer.visible = false;
    this.nextOrbAt = now + 6_500 + Math.random() * 4_500;
    this.spawnFloater(`+${pts} 灵感暴击!`, x, y - 16, 0xffe066);
    return pts;
  }

  async load(): Promise<void> {
    if (this.ready) return;
    if (this.loadPromise) return this.loadPromise;
    this.loading = true;
    this.loadPromise = (async () => {
      try {
        const manifest = await loadStationManifest();
        if (this.disposed) return;
        await preloadManifestAssets(manifest);
        if (this.disposed) return;

        this.background = Sprite.from(manifest.background);
        this.background.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
        this.background.alpha = 0.84;

        this.app.stage.addChild(
          this.background,
          this.backdropDim,
          this.world,
          this.alertFrame,
        );

        // 特写个人工位桌（1254x1254 -> 缩放 0.56，居中偏左为右侧牛老板留出出场通道）
        this.world.addChild(this.desk);
        this.desk.position.set(170, -14);
        this.desk.scale.set(0.56);

        const screenQuad = manifest.workstation.screenQuad;
        const slackTheme = SLACK_SCREENS[this.slackScreenIndex] ?? "moba";
        this.screens = [
          new LayeredScreen(this.app.renderer, "api", screenQuad, 0),
          new LayeredScreen(this.app.renderer, slackTheme, screenQuad, 1),
          new LayeredScreen(this.app.renderer, "dashboard", screenQuad, 2),
        ];

        const deskFrame = Sprite.from(manifest.workstation.image);
        deskFrame.texture.baseTexture.scaleMode = SCALE_MODES.NEAREST;
        deskFrame.width = manifest.workstation.size[0];
        deskFrame.height = manifest.workstation.size[1];

        this.desk.addChild(
          this.screens[0].view,
          this.screens[1].view,
          this.screens[2].view,
          deskFrame,
        );

        const workingAsset = manifest.horses.working ?? manifest.horse;
        const gamingAsset = manifest.horses.gaming ?? workingAsset;
        const sleepAsset = manifest.horses.sleep ?? workingAsset;

        this.workingFrames = this.loadFrames(workingAsset);
        this.gamingFrames = this.loadFrames(gamingAsset);
        this.sleepFrames = this.loadFrames(sleepAsset);

        this.workingSprite = new Sprite(this.workingFrames[0]);
        this.gamingSprite = new Sprite(this.gamingFrames[0]);
        this.sleepSprite = new Sprite(this.sleepFrames[0]);
        for (const sp of [this.workingSprite, this.gamingSprite, this.sleepSprite]) {
          sp.position.set(-205, 40);
          sp.scale.set(2.05);
          this.desk.addChild(sp);
        }

        // 工位状态小标牌（置于电脑桌底座前）
        this.statusTagText.anchor.set(0.5);
        this.desk.addChild(this.statusTagBg, this.statusTagText);

        // 像素墨镜牛老板巡视层（从右侧走进工位旁盯屏）
        if (manifest.boss) {
          this.bossFrames = this.loadFrames(manifest.boss);
          this.bossSprite = new Sprite(this.bossFrames[0]);
          this.bossSprite.scale.set(0.84);
          this.bossTagText.anchor.set(0.5);
          this.bossGroup.addChild(this.bossSprite, this.bossTagBg, this.bossTagText);
          this.bossGroup.position.set(670, 56);
          this.bossGroup.visible = false;
          this.world.addChild(this.bossGroup);
        }

        this.world.addChild(this.orbContainer, this.fxLayer);

        this.ready = true;
        this.resize();
        this.render(performance.now());
      } finally {
        this.loading = false;
      }
    })();
    return this.loadPromise;
  }

  render(now: number, state?: RoundSnapshot, reducedMotion = false): void {
    if (!this.ready || this.disposed) return;

    const rect = this.mount.getBoundingClientRect();
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      (Math.abs(Math.round(rect.width) - this.app.screen.width) > 2 ||
        Math.abs(Math.round(rect.height) - this.app.screen.height) > 2)
    ) {
      this.resize();
    }

    const time = reducedMotion ? 0 : now;
    const playing = state?.phase === "playing";
    const recovery = Boolean(state && state.recovery > 0);
    const gaming = Boolean(playing && state?.slacking && !recovery);
    const frame = reducedMotion ? 0 : Math.floor(now / 135);

    if (this.workingSprite && this.gamingSprite && this.sleepSprite) {
      this.workingSprite.visible = !gaming && !recovery;
      this.gamingSprite.visible = gaming;
      this.sleepSprite.visible = recovery;

      this.workingSprite.texture = this.workingFrames[frame % this.workingFrames.length];
      this.gamingSprite.texture = this.gamingFrames[frame % this.gamingFrames.length];
      this.sleepSprite.texture = this.sleepFrames[frame % this.sleepFrames.length];

      const bob = reducedMotion ? 0 : Math.round(Math.sin(time / (gaming ? 120 : 180)) * (gaming ? 7 : 3));
      this.workingSprite.y = 40 + bob;
      this.gamingSprite.y = 40 + bob;
      this.sleepSprite.y = 44;
    }

    if (this.screens.length >= 3) {
      this.screens[0].view.visible = !gaming && !recovery;
      this.screens[1].view.visible = gaming;
      this.screens[2].view.visible = recovery;
      const activeIdx = recovery ? 2 : gaming ? 1 : 0;
      this.screens[activeIdx].update(time, reducedMotion);
    }

    // 工位铭牌实时反馈当前姿态
    this.updateDeskBadge(playing, gaming, recovery, state);

    // 牛老板巡场动画
    if (this.bossSprite) {
      const showBoss = Boolean(playing && state && state.boss !== "away");
      this.bossGroup.visible = showBoss;
      if (showBoss && state) {
        this.bossSprite.texture = this.bossFrames[frame % this.bossFrames.length];
        const isWarn = state.boss === "warning";
        const progress = isWarn ? 1 - Math.min(1, state.warningRemaining / 2_200) : 1;
        const targetX = isWarn ? 790 - progress * 110 : 665;
        this.bossGroup.x = Math.round(targetX);
        this.bossGroup.y = 56 + (reducedMotion ? 0 : Math.round(Math.sin(time / 140) * 3));
        this.drawBossTag(
          isWarn ? `⚠ 老板走近中 ${(state.warningRemaining / 1000).toFixed(1)}s` : "👀 牛老板正在查岗!",
          isWarn ? 0xf59e0b : 0xef4444,
        );
      }
    }

    // 暴击灵感咖啡球生命周期
    if (playing && state && state.recovery <= 0) {
      if (!this.activeOrb && this.nextOrbAt === 0) {
        this.nextOrbAt = now + 1_200;
      }
      if (!this.activeOrb && now >= this.nextOrbAt) {
        this.activeOrb = {
          x: 240 + Math.random() * 520,
          y: 120 + Math.random() * 250,
          pts: 55,
          expiresAt: now + 5_400,
        };
      }
      if (this.activeOrb) {
        if (now >= this.activeOrb.expiresAt) {
          this.activeOrb = null;
          this.orbContainer.visible = false;
          this.nextOrbAt = now + 5_500 + Math.random() * 4_000;
        } else {
          this.drawActiveOrb(now);
        }
      }
    } else {
      this.activeOrb = null;
      this.orbContainer.visible = false;
      this.nextOrbAt = 0;
    }

    // 飘字动画更新
    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const f = this.floaters[i];
      if (now >= f.expiresAt) {
        f.sprite.destroy();
        this.floaters.splice(i, 1);
      } else {
        const t = 1 - (f.expiresAt - now) / 1100;
        f.sprite.y = f.startY - t * 42;
        f.sprite.alpha = Math.max(0, 1 - t);
      }
    }

    // 画布边缘警报红框（预警/查岗/抓包时反馈）
    this.drawAlertBorder(now, state, reducedMotion);

    this.app.renderer.render(this.app.stage);
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.observer?.disconnect();
    this.screens.forEach((s) => s.destroy());
    this.floaters.splice(0).forEach((f) => f.sprite.destroy());
    this.app.destroy(true, { children: true, texture: false, baseTexture: false });
    [...this.workingFrames, ...this.gamingFrames, ...this.sleepFrames, ...this.bossFrames].forEach(
      (tex) => tex.destroy(false),
    );
  }

  private resize(): void {
    if (this.disposed || this.loading) return;
    const rect = this.mount.getBoundingClientRect();
    const width = Math.max(320, Math.round(rect.width));
    const height = Math.max(220, Math.round(rect.height));
    this.app.renderer.resize(width, height);

    if (this.background) {
      const cover = Math.max(
        width / this.background.texture.width,
        height / this.background.texture.height,
      );
      this.background.scale.set(cover);
      this.background.position.set(
        (width - this.background.width) / 2,
        (height - this.background.height) / 2,
      );
    }

    this.backdropDim.clear();
    this.backdropDim.beginFill(0x0b1116, 0.36).drawRect(0, 0, width, height).endFill();

    const baseW = 1040;
    const baseH = 620;
    const scale = Math.min(width / baseW, height / baseH);
    this.world.scale.set(scale);
    this.world.position.set((width - baseW * scale) / 2, (height - baseH * scale) / 2);
  }

  private loadFrames(asset: CharacterAsset): Texture[] {
    return texturesFromHorizontalSheet(
      asset.image,
      asset.frameSize[0],
      asset.frameSize[1],
      asset.frames,
    );
  }

  private updateDeskBadge(
    playing: boolean | undefined,
    gaming: boolean,
    recovery: boolean,
    state?: RoundSnapshot,
  ): void {
    let text = "个人工位待命中 · 点击开局";
    let color = 0xffe086;
    if (state?.phase === "countdown") {
      text = `准备倒计时 ${Math.ceil(state.countdown / 1000)}s`;
      color = 0x93c5fd;
    } else if (playing) {
      if (recovery) {
        text = `被抓整顿 ${(state!.recovery / 1000).toFixed(1)}s`;
        color = 0xff9a86;
      } else if (gaming) {
        text = `疯狂摸鱼中 x${state!.multiplier.toFixed(1)} (+${Math.floor(state!.pending)})`;
        color = 0xc1ef73;
      } else if ((state?.pending ?? 0) > 0) {
        text = `切换工作 · 保分 ${Math.round((state?.bankProgress ?? 0) * 100)}%`;
        color = 0x83deca;
      } else {
        text = "认真搬砖中 · 安全状态";
        color = 0xdbe7de;
      }
    }
    this.statusTagText.text = text;
    this.statusTagText.style.fill = color;
    this.statusTagText.position.set(610, 998);
    this.statusTagBg.clear();
    this.statusTagBg.beginFill(0x16120c, 0.92).drawRoundedRect(300, 952, 620, 92, 16).endFill();
    this.statusTagBg.lineStyle(6, color, 0.85).drawRoundedRect(300, 952, 620, 92, 16);
  }

  private drawBossTag(label: string, accent: number): void {
    this.bossTagText.text = label;
    this.bossTagText.style.fill = 0x1e140c;
    this.bossTagText.position.set(170, 8);
    this.bossTagBg.clear();
    this.bossTagBg.beginFill(accent, 0.96).drawRoundedRect(46, -12, 248, 40, 10).endFill();
    this.bossTagBg.lineStyle(3, 0x1e140c, 0.9).drawRoundedRect(46, -12, 248, 40, 10);
  }

  private drawActiveOrb(now: number): void {
    if (!this.activeOrb) return;
    this.orbContainer.visible = true;
    const pulse = 1 + Math.sin(now / 120) * 0.08;
    const floatY = Math.sin(now / 260) * 7;
    this.orbContainer.position.set(this.activeOrb.x, this.activeOrb.y + floatY);
    this.orbContainer.scale.set(pulse);

    const remainRatio = Math.max(0, (this.activeOrb.expiresAt - now) / 5_400);
    this.orbBg.clear();
    this.orbBg.beginFill(0xfbbf24, 0.24).drawCircle(0, 0, 44).endFill();
    this.orbBg.lineStyle(3, 0xffe58f, 0.95).beginFill(0xf59e0b, 0.96).drawCircle(0, 0, 29).endFill();
    // 剩余消失倒计时弧
    this.orbBg
      .lineStyle(4, 0xfef08a, 0.95)
      .arc(0, 0, 37, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remainRatio);
  }

  private spawnFloater(text: string, x: number, y: number, color: number): void {
    const sp = pixelText(text, 22, color);
    sp.anchor.set(0.5);
    sp.position.set(x, y);
    this.fxLayer.addChild(sp);
    this.floaters.push({ sprite: sp, startY: y, expiresAt: performance.now() + 1100 });
  }

  private drawAlertBorder(now: number, state?: RoundSnapshot, reducedMotion = false): void {
    const { width, height } = this.app.screen;
    this.alertFrame.clear();
    if (!state || state.phase !== "playing") return;
    if (state.recovery > 0) {
      this.alertFrame.lineStyle(8, 0xef4444, 0.85).drawRect(4, 4, width - 8, height - 8);
    } else if (state.boss === "inspecting") {
      const alpha = reducedMotion ? 0.7 : 0.45 + Math.sin(now / 90) * 0.35;
      this.alertFrame.lineStyle(6, 0xef4444, alpha).drawRect(3, 3, width - 6, height - 6);
    } else if (state.boss === "warning") {
      const alpha = reducedMotion ? 0.55 : 0.35 + Math.sin(now / 130) * 0.25;
      this.alertFrame.lineStyle(5, 0xf59e0b, alpha).drawRect(3, 3, width - 6, height - 6);
    }
  }
}
