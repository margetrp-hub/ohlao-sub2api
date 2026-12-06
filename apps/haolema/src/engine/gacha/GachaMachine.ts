import * as CANNON from "cannon-es";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { assetPath } from "../../core/runtime";
import { soundEngine } from "../../core/sound";
import { buildGachaMachineModel, CAPSULE_RADIUS } from "./model";

const DURATION = 3200;
const TARGET_Y = 2.16;
const CAMERA = new THREE.Vector3(4.85, 3.18, 10.35);
const ease = (x: number): number => 1 - (1 - THREE.MathUtils.clamp(x, 0, 1)) ** 3;

export class GachaMachine {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  private renderer?: THREE.WebGLRenderer;
  private controls?: OrbitControls;
  private model?: ReturnType<typeof buildGachaMachineModel>;
  private environment?: THREE.WebGLRenderTarget;
  private readonly world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -9.82, 0),
    allowSleep: true,
  });
  private readonly bodies: CANNON.Body[] = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly visibilityObserver: IntersectionObserver;
  private readonly motion = matchMedia("(prefers-reduced-motion: reduce)");
  private animationFrame = 0;
  private lastTime = 0;
  private startedAt = 0;
  private impulseAt = 0;
  private interactUntil = 0;
  private mode: "idle" | "demo" | "draw" = "idle";
  private visible = true;
  private paused = false;
  private destroyed = false;
  private dirty = true;
  private timer: number | undefined;

  constructor(
    private readonly mount: HTMLElement,
    private readonly onComplete: () => void,
  ) {
    this.mount.innerHTML = `<div class="gacha-stage"></div><div class="gacha-status-badge"></div>`;
    const stage = this.mount.querySelector<HTMLDivElement>(".gacha-stage")!;
    this.resizeObserver = new ResizeObserver(() => this.resize(stage));
    this.visibilityObserver = new IntersectionObserver(([entry]) => {
      this.visible = Boolean(entry?.isIntersecting);
      this.wake();
    });

    try {
      this.renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.shadowMap.enabled = false;
      const canvas = this.renderer.domElement;
      canvas.className = "gacha-canvas";
      canvas.setAttribute("aria-label", "幸运扭蛋机三维视图");
      stage.appendChild(canvas);

      this.setupScene();
      this.controls = new OrbitControls(this.camera, canvas);
      this.controls.target.set(0, TARGET_Y, 0);
      this.controls.enablePan = false;
      this.controls.enableZoom = false;
      this.controls.enableDamping = !this.motion.matches;
      this.controls.minPolarAngle = Math.PI * 0.31;
      this.controls.maxPolarAngle = Math.PI * 0.53;
      this.controls.update();
      const bumpInteraction = (): void => {
        this.interactUntil = performance.now() + 450;
        this.dirty = true;
        this.wake();
      };
      this.controls.addEventListener("start", bumpInteraction);
      this.controls.addEventListener("change", bumpInteraction);
      this.controls.addEventListener("end", bumpInteraction);
      canvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        this.fallback(stage);
      });
      this.resizeObserver.observe(stage);
      this.visibilityObserver.observe(stage);
      document.addEventListener("visibilitychange", this.wake);
      this.resize(stage);
      this.animationFrame = requestAnimationFrame(this.tick);
    } catch {
      this.fallback(stage);
    }
  }

  playDemo(): void {
    if (this.mode !== "idle") return;
    soundEngine.playSpin();
    this.start("demo");
  }

  playDraw(): void {
    soundEngine.playSpin();
    this.start("draw");
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.wake();
    } else if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = 0;
    }
  }

  resetView(): void {
    this.controls?.reset();
    this.camera.position.copy(CAMERA);
    this.controls?.target.set(0, TARGET_Y, 0);
    this.controls?.update();
    if (this.model) this.model.group.rotation.y = 0;
    this.interactUntil = performance.now() + 200;
    this.dirty = true;
    this.wake();
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.animationFrame);
    clearTimeout(this.timer);
    this.resizeObserver.disconnect();
    this.visibilityObserver.disconnect();
    document.removeEventListener("visibilitychange", this.wake);
    this.controls?.dispose();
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
    this.mount.replaceChildren();
  }

  private start(mode: "demo" | "draw"): void {
    clearTimeout(this.timer);
    this.mode = mode;
    this.startedAt = performance.now();
    this.impulseAt = -1;
    const badge = this.mount.querySelector<HTMLElement>(".gacha-status-badge");
    if (badge) badge.textContent = mode === "demo" ? "试玩转动 · 不扣积分" : "正在摇奖…";
    if (this.model) this.model.delivery.visible = false;
    if (!this.renderer || this.motion.matches) {
      this.timer = window.setTimeout(() => this.complete(), 180);
      return;
    }
    this.timer = window.setTimeout(() => this.complete(), DURATION + 80);
    this.wake();
  }

  private complete(): void {
    if (this.destroyed || this.mode === "idle") return;
    const wasDraw = this.mode === "draw";
    this.mode = "idle";
    clearTimeout(this.timer);
    const badge = this.mount.querySelector<HTMLElement>(".gacha-status-badge");
    if (badge) badge.textContent = "";
    this.dirty = true;
    if (wasDraw) this.onComplete();
  }

  private setupScene(): void {
    const renderer = this.renderer!;
    this.model = buildGachaMachineModel();
    this.scene.add(this.model.group);
    this.camera.position.copy(CAMERA);
    this.camera.lookAt(0, TARGET_Y, 0);
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.65;
    room.dispose();
    pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight(0xf7f5ed, 0x778e83, 1.25));
    const key = new THREE.DirectionalLight(0xfff2dc, 1.9);
    key.position.set(-3, 7, 5);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xdcebff, 0.65);
    fill.position.set(4, 3, -4);
    this.scene.add(fill);

    this.world.defaultContactMaterial.friction = 0.3;
    this.world.defaultContactMaterial.restitution = 0.3;
    this.world.addBody(
      new CANNON.Body({
        mass: 0,
        shape: new CANNON.Box(new CANNON.Vec3(1.2, 0.05, 1.2)),
        position: new CANNON.Vec3(0, 2.2, 0),
      }),
    );
    this.world.addBody(
      new CANNON.Body({
        mass: 0,
        shape: new CANNON.Box(new CANNON.Vec3(1.2, 0.05, 1.2)),
        position: new CANNON.Vec3(0, 3.94, 0),
      }),
    );
    for (let i = 0; i < 24; i += 1) {
      const a = (i * Math.PI * 2) / 24;
      const wall = new CANNON.Body({
        mass: 0,
        shape: new CANNON.Box(new CANNON.Vec3(0.06, 0.88, 0.15)),
      });
      wall.position.set(Math.cos(a) * 1.02, 3.06, Math.sin(a) * 1.02);
      wall.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), -a);
      this.world.addBody(wall);
    }
    this.model.capsules.forEach((_, i) => {
      const slot = i % 9;
      const layer = Math.floor(i / 9);
      const angle = (slot * Math.PI * 2) / 8 + layer * 0.19;
      const radius = slot === 8 ? 0.06 : 0.68;
      const body = new CANNON.Body({
        mass: 0.12,
        shape: new CANNON.Sphere(CAPSULE_RADIUS),
        position: new CANNON.Vec3(
          Math.cos(angle) * radius,
          2.46 + layer * 0.41,
          Math.sin(angle) * radius,
        ),
        linearDamping: 0.15,
        angularDamping: 0.22,
      });
      this.bodies.push(body);
      this.world.addBody(body);
    });
    for (let i = 0; i < 48; i += 1) this.world.step(1 / 60);
    this.syncCapsules();
  }

  private syncCapsules(): void {
    this.bodies.forEach((b, i) => {
      this.model!.capsules[i].position.copy(b.position as unknown as THREE.Vector3);
      this.model!.capsules[i].quaternion.copy(b.quaternion as unknown as THREE.Quaternion);
    });
  }

  private resize(stage: HTMLElement): void {
    if (!this.renderer) return;
    const { width, height } = stage.getBoundingClientRect();
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const dist = CAMERA.distanceTo(new THREE.Vector3(0, TARGET_Y, 0));
    const vFovHeight = 2 * Math.atan(2.58 / dist);
    const vFovWidth = 2 * Math.atan(1.74 / (dist * Math.max(0.45, this.camera.aspect)));
    this.camera.fov = THREE.MathUtils.radToDeg(Math.max(vFovHeight, vFovWidth));
    this.camera.updateProjectionMatrix();
    this.dirty = true;
    this.wake();
  }

  private readonly wake = (): void => {
    this.lastTime = 0;
    this.dirty = true;
    if (!this.animationFrame && !this.destroyed && !this.paused && this.renderer && this.visible && !document.hidden) {
      this.animationFrame = requestAnimationFrame(this.tick);
    }
  };

  private readonly tick = (now: number): void => {
    this.animationFrame = 0;
    if (this.destroyed || this.paused || !this.renderer || !this.visible || document.hidden) return;
    const isInteracting = now < this.interactUntil;
    if (this.lastTime && now - this.lastTime < 1000 / 30) {
      if (this.mode !== "idle" || isInteracting) {
        this.animationFrame = requestAnimationFrame(this.tick);
      }
      return;
    }
    const dt = this.lastTime ? Math.min((now - this.lastTime) / 1000, 0.05) : 1 / 30;
    this.lastTime = now;
    if (this.mode !== "idle" || isInteracting) {
      this.controls?.update();
    }
    const model = this.model!;
    if (this.mode !== "idle") {
      const elapsed = now - this.startedAt;
      model.crank.rotation.z = -Math.PI * 2 * ease(elapsed / 1400);
      model.paddle.rotation.y = elapsed * 0.012;
      if (elapsed < 2200 && elapsed - this.impulseAt > 180) {
        this.impulseAt = elapsed;
        this.bodies.forEach((b, i) => {
          b.wakeUp();
          b.applyImpulse(
            new CANNON.Vec3(-b.position.z * 0.08, 0.1 + (i % 3) * 0.015, b.position.x * 0.08),
          );
        });
      }
      this.world.step(1 / 60, dt, 3);
      this.syncCapsules();
      const drop = THREE.MathUtils.clamp((elapsed - 2000) / 800, 0, 1);
      if (drop > 0 && !model.delivery.visible) {
        soundEngine.playDrop();
      }
      model.delivery.visible = drop > 0;
      model.delivery.position.set(
        0,
        0.705 + Math.sin(drop * Math.PI) * 0.09,
        0.98 + ease(drop) * 0.39,
      );
      this.dirty = true;
      if (elapsed >= DURATION) this.complete();
    } else if (isInteracting) {
      this.dirty = true;
    }
    if (this.dirty) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
    if (this.mode !== "idle" || now < this.interactUntil) {
      this.animationFrame = requestAnimationFrame(this.tick);
    }
  };

  private fallback(stage: HTMLElement): void {
    cancelAnimationFrame(this.animationFrame);
    this.controls?.dispose();
    this.renderer?.dispose();
    this.renderer = undefined;
    stage.innerHTML = `<img class="gacha-fallback-img" src="${assetPath(
      "lottery-capsule-machine.webp",
    )}" alt="幸运扭蛋机" /><span class="gacha-fallback-note">当前设备已切换高清静态扭蛋机</span>`;
    if (this.mode === "draw") this.complete();
  }
}
