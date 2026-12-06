import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { formatTokens } from "../../core/runtime";
import { soundEngine } from "../../core/sound";
import { randomWorkerPhrase } from "../../data/workerPhrases";
import type { Player } from "../../types";
import {
  applyPodModeVisuals,
  buildCyberForgeScene,
  type ForgeSceneObjects,
  type StationPod,
} from "./forgeModel";

const TARGET = new THREE.Vector3(0, 0.78, -0.45);
const DEFAULT_CAMERA = new THREE.Vector3(0, 7.6, 11.4);
const BOSS_PHRASES = [
  "本周算力冲起来，谁先上榜一？",
  "少摸鱼，GPU 风扇都在盯着你们！",
  "谁把老板当解压玩具点个不停？",
  "继续卷 Token，今晚准时派发幸运扭蛋！",
];
const BOSS_HIT_PHRASES = [
  "哎哟！别戳我墨镜！",
  "老板也有护盾值的好吧！",
  "扣你工位咖啡...好吧多戳几下有彩蛋！",
  "算力监控正常工作，请继续搬砖！",
];

class FloatingBubble {
  readonly el: HTMLDivElement;
  readonly startMs = performance.now();
  readonly durationMs = 3800;

  constructor(
    readonly anchor: THREE.Vector3,
    text: string,
    mount: HTMLElement,
  ) {
    this.el = document.createElement("div");
    this.el.className = "worker-phrase forge-bubble";
    this.el.setAttribute("role", "status");
    this.el.textContent = text;
    mount.append(this.el);
  }

  update(now: number, x: number, y: number): boolean {
    const elapsed = now - this.startMs;
    this.el.classList.toggle("is-leaving", elapsed > this.durationMs - 220);
    this.el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -115%)`;
    return elapsed < this.durationMs;
  }

  destroy(): void {
    this.el.remove();
  }
}

export class CyberForgeStage {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 90);
  private renderer?: THREE.WebGLRenderer;
  private controls?: OrbitControls;
  private environment?: THREE.WebGLRenderTarget;
  private forge?: ForgeSceneObjects;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly tmpVec = new THREE.Vector3();

  private overlayMount?: HTMLDivElement;
  private labelEls: HTMLButtonElement[] = [];
  private activeBubbles: FloatingBubble[] = [];
  private previousPhrases = new Map<number, string>();

  private players: Player[] = [];
  private selectedRank = 1;
  private bossHits = 0;
  private chatterCursor = 0;
  private nextChatterAt = 6500;

  private pointerDownPos = { x: 0, y: 0 };
  private hoveredKind: string | null = null;
  private paused = false;
  private visible = true;
  private destroyed = false;
  private raf = 0;
  private lastTick = 0;
  private resizeObserver?: ResizeObserver;
  private visibilityObserver?: IntersectionObserver;
  private readonly motion = window.matchMedia("(prefers-reduced-motion: reduce)");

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
    if (this.destroyed) return;

    this.host.innerHTML = `<div class="forge-stage-root"><div class="forge-overlay" aria-hidden="false"></div></div>`;
    const rootEl = this.host.querySelector<HTMLDivElement>(".forge-stage-root")!;
    this.overlayMount = rootEl.querySelector<HTMLDivElement>(".forge-overlay")!;

    try {
      this.renderer = new THREE.WebGLRenderer({
        alpha: false,
        antialias: true,
        powerPreference: "low-power",
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      this.renderer.setClearColor(0x0b101b, 1);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;

      const canvas = this.renderer.domElement;
      canvas.className = "forge-canvas-el";
      canvas.setAttribute("aria-label", "赛博算力工坊三维场景");
      rootEl.prepend(canvas);

      this.setupScene();
      this.controls = new OrbitControls(this.camera, canvas);
      this.controls.target.copy(TARGET);
      this.controls.enablePan = false;
      this.controls.enableZoom = false;
      this.controls.enableDamping = !this.motion.matches;
      this.controls.dampingFactor = 0.08;
      this.controls.minPolarAngle = Math.PI * 0.21;
      this.controls.maxPolarAngle = Math.PI * 0.41;
      this.controls.minAzimuthAngle = -Math.PI * 0.22;
      this.controls.maxAzimuthAngle = Math.PI * 0.22;
      this.controls.update();

      canvas.addEventListener("pointerdown", this.onPointerDown);
      canvas.addEventListener("pointerup", this.onPointerUp);
      canvas.addEventListener("pointermove", this.onPointerMove);
      canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        this.callbacks.onError("当前设备 WebGL 上下文异常，请刷新页面重试");
      });

      this.resizeObserver = new ResizeObserver(() => this.resize(rootEl));
      this.resizeObserver.observe(rootEl);
      if (typeof IntersectionObserver !== "undefined") {
        this.visibilityObserver = new IntersectionObserver(([entry]) => {
          this.visible = Boolean(entry?.isIntersecting);
          this.syncLoop();
        });
        this.visibilityObserver.observe(rootEl);
      }
      document.addEventListener("visibilitychange", this.syncLoop);

      this.createLabelElements();
      this.syncPlayersToScene();
      this.resize(rootEl);
      this.syncLoop();
    } catch (err) {
      this.callbacks.onError(err instanceof Error ? err.message : "3D 算力工坊初始化失败");
    }
  }

  setPlayers(players: Player[]): void {
    this.players = players;
    this.syncPlayersToScene();
  }

  selectRank(rank: number): void {
    this.selectedRank = rank;
    this.forge?.pods.forEach((pod) => {
      pod.selectRing.visible = pod.rank === rank;
    });
    this.labelEls.forEach((el, idx) => {
      el.classList.toggle("is-selected", idx + 1 === rank);
    });
  }

  celebrateStation(rank: number, message: string): void {
    const pod = this.forge?.pods.find((p) => p.rank === rank);
    if (!pod || !this.overlayMount) return;
    pod.coffeeCup.visible = true;
    pod.coffeeUntil = performance.now() + 9000;
    const burstOrigin = pod.group.position.clone().add(new THREE.Vector3(-0.46, 0.95, 0.02));
    this.forge?.spawnBurst(burstOrigin, 0xf59e0b, 18);
    this.spawnBubble(pod.anchorWorld, message);
  }

  resetView(): void {
    this.camera.position.copy(DEFAULT_CAMERA);
    this.controls?.target.copy(TARGET);
    this.controls?.update();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncLoop();
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.resizeObserver?.disconnect();
    this.visibilityObserver?.disconnect();
    document.removeEventListener("visibilitychange", this.syncLoop);
    const canvas = this.renderer?.domElement;
    if (canvas) {
      canvas.removeEventListener("pointerdown", this.onPointerDown);
      canvas.removeEventListener("pointerup", this.onPointerUp);
      canvas.removeEventListener("pointermove", this.onPointerMove);
    }
    this.controls?.dispose();
    this.activeBubbles.splice(0).forEach((b) => b.destroy());
    this.labelEls = [];

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      geometries.add(obj.geometry);
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        materials.add(m);
        for (const v of Object.values(m)) {
          if (v instanceof THREE.Texture) textures.add(v);
        }
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    this.environment?.dispose();
    this.renderer?.dispose();
    this.host.replaceChildren();
  }

  private setupScene(): void {
    const renderer = this.renderer!;
    this.scene.background = new THREE.Color(0x0b101b);
    this.scene.fog = new THREE.FogExp2(0x0b101b, 0.024);

    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.72;
    room.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xcbe2ff, 0x1e293b, 1.15);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.85);
    keyLight.position.set(5, 11, 7);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-7, 6, -6);
    this.scene.add(rimLight);

    this.forge = buildCyberForgeScene();
    this.scene.add(this.forge.root);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.camera.lookAt(TARGET);
  }

  private createLabelElements(): void {
    if (!this.overlayMount) return;
    this.labelEls = Array.from({ length: 10 }, (_, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "forge-label";
      btn.hidden = true;
      btn.addEventListener("click", () => {
        const player = this.players.find((p) => p.rank === idx + 1) ?? this.players[idx];
        if (player) {
          this.selectRank(player.rank);
          this.callbacks.onPlayerSelect(player);
          const pod = this.forge?.pods[idx];
          if (pod) this.speakForPlayer(player, pod);
        }
      });
      this.overlayMount!.append(btn);
      return btn;
    });
  }

  private syncPlayersToScene(): void {
    if (!this.forge) return;
    this.forge.pods.forEach((pod, idx) => {
      const player = this.players.find((p) => p.rank === idx + 1) ?? this.players[idx];
      const labelBtn = this.labelEls[idx];
      if (player) {
        applyPodModeVisuals(pod, true, player.mode);
        pod.selectRing.visible = player.rank === this.selectedRank;
        if (labelBtn) {
          labelBtn.hidden = false;
          labelBtn.classList.toggle("is-selected", player.rank === this.selectedRank);
          labelBtn.classList.toggle("is-self", Boolean(player.self));
          labelBtn.dataset.mode = player.mode;
          labelBtn.innerHTML = `<span class="fl-rank">#${player.rank}</span><span class="fl-name">${this.escape(player.name)}</span><span class="fl-tok">${formatTokens(player.tokens)}</span>`;
        }
      } else {
        applyPodModeVisuals(pod, false, "sleep");
        pod.selectRing.visible = false;
        if (labelBtn) {
          labelBtn.hidden = true;
        }
      }
    });
  }

  private resize(el: HTMLElement): void {
    if (!this.renderer) return;
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    this.camera.aspect = aspect;

    // Fit full 10-pod matrix cleanly horizontally & vertically with zero black bars
    const dist = DEFAULT_CAMERA.distanceTo(TARGET);
    const halfH = 4.45;
    const halfW = 7.45;
    const vFovForHeight = 2 * Math.atan(halfH / dist);
    const vFovForWidth = 2 * Math.atan(halfW / (dist * Math.max(0.65, aspect)));
    const nextFov = THREE.MathUtils.clamp(
      THREE.MathUtils.radToDeg(Math.max(vFovForHeight, vFovForWidth)),
      34,
      54,
    );
    this.camera.fov = nextFov;
    this.camera.updateProjectionMatrix();
  }

  private readonly syncLoop = (): void => {
    const active = !this.destroyed && !this.paused && this.visible && !document.hidden;
    if (active && !this.raf) {
      this.lastTick = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    } else if (!active && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  };

  private readonly tick = (now: number): void => {
    this.raf = 0;
    if (this.destroyed || this.paused || !this.renderer || !this.visible || document.hidden) return;
    const elapsed = now - this.lastTick;
    if (elapsed < 1000 / 32) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    const dt = Math.min(elapsed / 1000, 0.06);
    this.lastTick = now;

    this.controls?.update();
    this.animateForge(now, dt);
    this.renderer.render(this.scene, this.camera);
    this.projectOverlays(now);

    this.raf = requestAnimationFrame(this.tick);
  };

  private animateForge(now: number, dt: number): void {
    if (!this.forge) return;
    const reduced = this.motion.matches;

    // Animate pods
    this.forge.pods.forEach((pod, idx) => {
      if (pod.coffeeCup.visible && now > pod.coffeeUntil) {
        pod.coffeeCup.visible = false;
      }
      if (pod.selectRing.visible && !reduced) {
        const pulse = 1 + Math.sin(now / 260) * 0.05;
        pod.selectRing.scale.set(pulse, pulse, 1);
      }
      if (!pod.occupied || reduced) return;

      const phase = now / 1000 + idx * 1.1;
      if (pod.mode === "sleep") {
        pod.head.rotation.x = 0.28 + Math.sin(phase * 1.4) * 0.07;
        pod.leftArm.rotation.x = 0;
        pod.rightArm.rotation.x = 0;
      } else if (pod.mode === "overdrive") {
        pod.head.rotation.x = Math.sin(phase * 9) * 0.06;
        pod.leftArm.rotation.x = -0.25 + Math.sin(phase * 18) * 0.22;
        pod.rightArm.rotation.x = -0.25 - Math.sin(phase * 18) * 0.22;
        pod.character.position.y = 0.46 + Math.abs(Math.sin(phase * 7)) * 0.035;
      } else if (pod.mode === "gaming") {
        pod.head.rotation.y = Math.sin(phase * 4.5) * 0.14;
        pod.head.rotation.x = Math.sin(phase * 6) * 0.06;
        pod.leftArm.rotation.x = -0.18 + Math.sin(phase * 11) * 0.14;
        pod.rightArm.rotation.x = -0.18 - Math.sin(phase * 11) * 0.14;
        pod.character.position.y = 0.46;
      } else {
        pod.head.rotation.y = Math.sin(phase * 2.1) * 0.08;
        pod.head.rotation.x = Math.sin(phase * 3.5) * 0.03;
        pod.leftArm.rotation.x = -0.14 + Math.sin(phase * 8.5) * 0.1;
        pod.rightArm.rotation.x = -0.14 - Math.sin(phase * 8.5) * 0.1;
        pod.character.position.y = 0.46;
      }
    });

    // Animate Boss Bot patrol & hit reaction
    const boss = this.forge.boss;
    const isHit = now < boss.hitUntil;
    if (!reduced) {
      const patrolX = Math.sin(now / 3200) * 3.4;
      boss.group.position.x = patrolX;
      boss.anchorWorld.x = patrolX;
      boss.beaconMat.color.setHex(isHit ? 0xfbbf24 : Math.floor(now / 450) % 2 === 0 ? 0xef4444 : 0x7f1d1d);
      if (isHit) {
        const bounce = Math.abs(Math.sin((boss.hitUntil - now) / 90)) * 0.35;
        boss.body.position.y = bounce;
        boss.body.rotation.y += dt * 9;
      } else {
        boss.body.position.y = Math.sin(now / 360) * 0.04;
        boss.body.rotation.y = Math.cos(now / 3200) * 0.35;
        boss.leftArm.rotation.x = Math.sin(now / 450) * 0.18;
        boss.rightArm.rotation.x = -Math.sin(now / 450) * 0.18;
      }
      if (now >= this.nextChatterAt && this.activeBubbles.length === 0) {
        this.nextChatterAt = now + 9500;
        if (this.players.length > 0 && this.chatterCursor % 4 !== 3) {
          const p = this.players[this.chatterCursor % this.players.length];
          const pod = this.forge.pods.find((item) => item.rank === p.rank) ?? this.forge.pods[0];
          this.speakForPlayer(p, pod);
        } else {
          this.spawnBubble(boss.anchorWorld, BOSS_PHRASES[this.chatterCursor % BOSS_PHRASES.length]);
        }
        this.chatterCursor += 1;
      }
    }

    // Subtle server rack blink
    this.forge.racks.forEach((mat, idx) => {
      if (!reduced) {
        mat.opacity = 0.45 + 0.45 * Math.sin(now / 380 + idx * 0.9);
      }
    });

    // Update burst particles
    for (let i = this.forge.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.forge.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        pt.mesh.removeFromParent();
        (pt.mesh.material as THREE.Material).dispose();
        this.forge.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= 8.5 * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      const ratio = 1 - pt.life / pt.maxLife;
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
      pt.mesh.scale.setScalar(0.5 + ratio * 0.6);
    }
  }

  private projectOverlays(now: number): void {
    if (!this.renderer || !this.forge || !this.overlayMount) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    this.forge.pods.forEach((pod, idx) => {
      const btn = this.labelEls[idx];
      if (!btn || btn.hidden) return;
      this.tmpVec.copy(pod.anchorWorld).project(this.camera);
      if (this.tmpVec.z > 1) {
        btn.style.opacity = "0";
        return;
      }
      const x = (this.tmpVec.x * 0.5 + 0.5) * rect.width;
      const y = (-this.tmpVec.y * 0.5 + 0.5) * rect.height;
      btn.style.opacity = "1";
      btn.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -50%)`;
    });

    for (let i = this.activeBubbles.length - 1; i >= 0; i -= 1) {
      const b = this.activeBubbles[i];
      this.tmpVec.copy(b.anchor).project(this.camera);
      const x = THREE.MathUtils.clamp((this.tmpVec.x * 0.5 + 0.5) * rect.width, 96, rect.width - 96);
      const y = THREE.MathUtils.clamp((-this.tmpVec.y * 0.5 + 0.5) * rect.height - 22, 42, rect.height - 40);
      if (!b.update(now, x, y)) {
        b.destroy();
        this.activeBubbles.splice(i, 1);
      }
    }
  }

  private pickAtClientPoint(clientX: number, clientY: number) {
    if (!this.renderer || !this.forge) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.forge.root.children, true);
    for (const hit of hits) {
      const target = hit.object.userData.pickTarget as
        | { kind: "station"; rank: number }
        | { kind: "boss" }
        | undefined;
      if (target) return target;
    }
    return null;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const target = this.pickAtClientPoint(e.clientX, e.clientY);
    const kind = target ? (target.kind === "boss" ? "boss" : `s${target.rank}`) : null;
    if (kind !== this.hoveredKind) {
      this.hoveredKind = kind;
      if (this.renderer) {
        this.renderer.domElement.style.cursor = kind ? "pointer" : "grab";
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    const target = this.pickAtClientPoint(e.clientX, e.clientY);
    if (!target || !this.forge) return;

    if (target.kind === "boss") {
      this.bossHits += 1;
      this.forge.boss.hitUntil = performance.now() + 950;
      this.forge.spawnBurst(this.forge.boss.anchorWorld.clone(), 0xfbbf24, 18);
      soundEngine.playClick();
      this.callbacks.onBossHit(this.bossHits);
      this.spawnBubble(
        this.forge.boss.anchorWorld,
        BOSS_HIT_PHRASES[this.bossHits % BOSS_HIT_PHRASES.length],
      );
      return;
    }

    const player = this.players.find((p) => p.rank === target.rank) ?? this.players[target.rank - 1];
    const pod = this.forge.pods[target.rank - 1];
    if (player && pod) {
      this.selectRank(player.rank);
      this.callbacks.onPlayerSelect(player);
      this.speakForPlayer(player, pod);
    }
  };

  private speakForPlayer(player: Player, pod: StationPod): void {
    const phrase = randomWorkerPhrase(player.mode, this.previousPhrases.get(player.rank));
    this.previousPhrases.set(player.rank, phrase);
    this.spawnBubble(pod.anchorWorld, phrase);
  }

  private spawnBubble(anchor: THREE.Vector3, text: string): void {
    if (!this.overlayMount) return;
    this.activeBubbles.splice(0).forEach((b) => b.destroy());
    this.activeBubbles.push(new FloatingBubble(anchor, text, this.overlayMount));
    this.nextChatterAt = performance.now() + 10000;
  }

  private escape(raw: string): string {
    return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}
