import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { HorseMode } from "../../types";

export interface StationPod {
  rank: number;
  anchorWorld: THREE.Vector3;
  group: THREE.Group;
  character: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftScreenMat: THREE.MeshStandardMaterial;
  rightScreenMat: THREE.MeshStandardMaterial;
  deskStripMat: THREE.MeshBasicMaterial;
  baseRingMat: THREE.MeshBasicMaterial;
  selectRing: THREE.Mesh;
  coffeeCup: THREE.Group;
  coffeeUntil: number;
  occupied: boolean;
  mode: HorseMode;
}

export interface BossBot {
  group: THREE.Group;
  body: THREE.Group;
  beaconMat: THREE.MeshBasicMaterial;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  anchorWorld: THREE.Vector3;
  hitUntil: number;
}

export interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface ForgeSceneObjects {
  root: THREE.Group;
  pods: StationPod[];
  boss: BossBot;
  particles: Particle[];
  spawnBurst: (origin: THREE.Vector3, colorHex: number, count?: number) => void;
  racks: THREE.MeshBasicMaterial[];
}

const MODE_VISUALS: Record<
  HorseMode | "standby",
  { screenColor: number; emissive: number; intensity: number; strip: number }
> = {
  working: { screenColor: 0x164e3f, emissive: 0x10b981, intensity: 1.15, strip: 0x34d399 },
  overdrive: { screenColor: 0x5c370b, emissive: 0xf59e0b, intensity: 1.55, strip: 0xfbbf24 },
  gaming: { screenColor: 0x26246e, emissive: 0x38bdf8, intensity: 1.35, strip: 0xa855f7 },
  sleep: { screenColor: 0x132238, emissive: 0x1d4ed8, intensity: 0.48, strip: 0x3b82f6 },
  standby: { screenColor: 0x111927, emissive: 0x1e293b, intensity: 0.25, strip: 0x334155 },
};

const POD_COORDS: Array<{ x: number; z: number; yaw: number }> = [
  // Back row (Ranks 1 - 5)
  { x: -5.4, z: -1.15, yaw: 0.14 },
  { x: -2.7, z: -1.35, yaw: 0.07 },
  { x: 0.0, z: -1.45, yaw: 0.0 },
  { x: 2.7, z: -1.35, yaw: -0.07 },
  { x: 5.4, z: -1.15, yaw: -0.14 },
  // Front row (Ranks 6 - 10)
  { x: -5.4, z: 2.1, yaw: 0.14 },
  { x: -2.7, z: 1.95, yaw: 0.07 },
  { x: 0.0, z: 1.88, yaw: 0.0 },
  { x: 2.7, z: 1.95, yaw: -0.07 },
  { x: 5.4, z: 2.1, yaw: -0.14 },
];

function createFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0b111d";
  ctx.fillRect(0, 0, size, size);

  // Subtle tile grid
  ctx.strokeStyle = "rgba(56, 189, 248, 0.09)";
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Accent circuit crosses
  ctx.fillStyle = "rgba(220, 192, 128, 0.24)";
  for (let y = step; y < size; y += step * 2) {
    for (let x = step; x < size; x += step * 2) {
      ctx.fillRect(x - 3, y - 1, 6, 2);
      ctx.fillRect(x - 1, y - 3, 2, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 7);
  tex.anisotropy = 4;
  return tex;
}

function createMarqueeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0d1422";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.strokeStyle = "#d99b26";
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '900 54px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillStyle = "#f8e2b0";
  ctx.fillText("OH! 薅乐马 · 赛博算力工坊", canvas.width / 2, 78);

  ctx.font = '700 22px "Cascadia Mono", Consolas, monospace';
  ctx.fillStyle = "#38bdf8";
  ctx.fillText("LIVE COMPUTE TELEMETRY  ·  NODE CLUSTER X10", canvas.width / 2, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function tagPick(root: THREE.Object3D, pickTarget: { kind: "station"; rank: number } | { kind: "boss" }): void {
  root.traverse((obj) => {
    obj.userData.pickTarget = pickTarget;
  });
}

function createStationPod(rank: number, pos: { x: number; z: number; yaw: number }): StationPod {
  const group = new THREE.Group();
  group.position.set(pos.x, 0, pos.z);
  group.rotation.y = pos.yaw;

  const deskMat = new THREE.MeshStandardMaterial({ color: 0x202938, metalness: 0.35, roughness: 0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.3 });
  const chairMat = new THREE.MeshStandardMaterial({ color: 0x161e2b, metalness: 0.2, roughness: 0.55 });
  const stripColor = rank === 1 ? 0xf59e0b : rank === 2 ? 0x94a3b8 : rank === 3 ? 0xd97706 : 0x38bdf8;
  const deskStripMat = new THREE.MeshBasicMaterial({ color: stripColor });

  // Base platform ring
  const baseColor = rank === 1 ? 0xd99b26 : rank === 2 ? 0x94a3b8 : rank === 3 ? 0xb86b35 : 0x1e3a5f;
  const baseRingMat = new THREE.MeshBasicMaterial({
    color: baseColor,
    transparent: true,
    opacity: rank <= 3 ? 0.85 : 0.45,
  });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.06, 36), baseRingMat);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.015;
  group.add(baseRing);

  const padDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.92, 0.96, 0.05, 32),
    new THREE.MeshStandardMaterial({ color: 0x131b29, metalness: 0.4, roughness: 0.5 }),
  );
  padDisc.position.y = 0.025;
  group.add(padDisc);

  // Selection pulse ring
  const selectRing = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.24, 36),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
  );
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.position.y = 0.02;
  selectRing.visible = false;
  group.add(selectRing);

  // Desk
  const deskTop = new THREE.Mesh(new RoundedBoxGeometry(1.48, 0.09, 0.78, 2, 0.03), deskMat);
  deskTop.position.set(0, 0.68, -0.18);
  group.add(deskTop);

  const deskEdge = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.025, 0.03), deskStripMat);
  deskEdge.position.set(0, 0.68, 0.21);
  group.add(deskEdge);

  for (const lx of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.65, 0.58, 1, 0.02), trimMat);
    leg.position.set(lx, 0.34, -0.18);
    group.add(leg);
  }

  // Dual monitors (angled V shape facing the rider/camera slightly visible)
  const leftScreenMat = new THREE.MeshStandardMaterial({
    color: 0x111927,
    emissive: 0x10b981,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.15,
  });
  const rightScreenMat = leftScreenMat.clone();

  const buildMonitor = (mx: number, yaw: number, mat: THREE.MeshStandardMaterial) => {
    const monGroup = new THREE.Group();
    monGroup.position.set(mx, 1.0, -0.36);
    monGroup.rotation.y = yaw;
    const frame = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.39, 0.045, 2, 0.02), trimMat);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.33), mat);
    panel.position.z = 0.024;
    const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.24), deskStripMat);
    backGlow.rotation.y = Math.PI;
    backGlow.position.z = -0.024;
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.26, 8), trimMat);
    stand.position.set(0, -0.22, -0.01);
    monGroup.add(frame, panel, backGlow, stand);
    group.add(monGroup);
  };
  buildMonitor(-0.34, 0.18, leftScreenMat);
  buildMonitor(0.34, -0.18, rightScreenMat);

  // Glowing PC Tower on desk right
  const pcTower = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.36, 0.34, 2, 0.02), trimMat);
  pcTower.position.set(0.64, 0.9, -0.18);
  const pcLed = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.03), deskStripMat);
  pcLed.position.set(0.54, 0.9, -0.02);
  group.add(pcTower, pcLed);

  // Chair
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.08, 0.44, 2, 0.03), chairMat);
  seat.position.set(0, 0.42, 0.42);
  const chairBack = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.56, 0.08, 2, 0.03), chairMat);
  chairBack.position.set(0, 0.72, 0.63);
  const chairStem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.18, 0.38, 10), trimMat);
  chairStem.position.set(0, 0.2, 0.42);
  group.add(seat, chairBack, chairStem);

  // Cute Cyber Horse Character
  const character = new THREE.Group();
  character.position.set(0, 0.46, 0.36);

  const furMat = new THREE.MeshStandardMaterial({ color: 0xb97a4b, roughness: 0.55, metalness: 0.05 });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: rank === 1 ? 0xf59e0b : rank <= 3 ? 0x38bdf8 : 0xf1f5f9,
    roughness: 0.45,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.4 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.3,
  });

  const torso = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.34, 0.24, 2, 0.06), shirtMat);
  torso.position.set(0, 0.2, 0.02);
  character.add(torso);

  const head = new THREE.Group();
  head.position.set(0, 0.49, 0.01);
  const cranium = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.26, 0.28, 2, 0.08), furMat);
  const snout = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.13, 0.15, 2, 0.05), new THREE.MeshStandardMaterial({ color: 0xd9a87e, roughness: 0.6 }));
  snout.position.set(0, -0.05, -0.15);
  const visor = new THREE.Mesh(new RoundedBoxGeometry(0.25, 0.08, 0.08, 2, 0.02), visorMat);
  visor.position.set(0, 0.02, -0.13);
  for (const ex of [-0.09, 0.09]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 8), furMat);
    ear.position.set(ex, 0.16, 0.02);
    head.add(ear);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), darkMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(ex > 0 ? 0.15 : -0.15, 0.02, 0.01);
    head.add(cup);
  }
  head.add(cranium, snout, visor);
  character.add(head);

  const armGeo = new RoundedBoxGeometry(0.085, 0.09, 0.28, 2, 0.03);
  const leftArm = new THREE.Mesh(armGeo, furMat);
  leftArm.position.set(-0.19, 0.23, -0.15);
  const rightArm = new THREE.Mesh(armGeo, furMat);
  rightArm.position.set(0.19, 0.23, -0.15);
  character.add(leftArm, rightArm);

  group.add(character);

  // Delivered coffee cup (hidden until kudos celebrated)
  const coffeeCup = new THREE.Group();
  coffeeCup.position.set(-0.46, 0.8, 0.02);
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.058, 0.14, 14),
    new THREE.MeshStandardMaterial({ color: 0xfffdf9, roughness: 0.25 }),
  );
  const brew = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.01, 14),
    new THREE.MeshStandardMaterial({ color: 0x78350f, emissive: 0xf59e0b, emissiveIntensity: 0.35 }),
  );
  brew.position.y = 0.068;
  coffeeCup.add(mug, brew);
  coffeeCup.visible = false;
  group.add(coffeeCup);

  tagPick(group, { kind: "station", rank });

  return {
    rank,
    anchorWorld: new THREE.Vector3(pos.x, 0.08, pos.z + 1.02),
    group,
    character,
    head,
    leftArm,
    rightArm,
    leftScreenMat,
    rightScreenMat,
    deskStripMat,
    baseRingMat,
    selectRing,
    coffeeCup,
    coffeeUntil: 0,
    occupied: false,
    mode: "sleep",
  };
}

function createServerRack(x: number, z: number, racks: THREE.MeshBasicMaterial[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const chassis = new THREE.Mesh(
    new RoundedBoxGeometry(1.1, 2.5, 0.9, 2, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x161d2b, metalness: 0.65, roughness: 0.32 }),
  );
  chassis.position.y = 1.25;
  g.add(chassis);

  for (let row = 0; row < 5; row += 1) {
    const ledMat = new THREE.MeshBasicMaterial({
      color: row % 2 === 0 ? 0x38bdf8 : 0xf59e0b,
      transparent: true,
      opacity: 0.85,
    });
    racks.push(ledMat);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.055, 0.04), ledMat);
    bar.position.set(0, 0.45 + row * 0.42, 0.46);
    g.add(bar);
  }
  return g;
}

function createBossBot(): BossBot {
  const group = new THREE.Group();
  group.position.set(0, 0, -3.55);

  const body = new THREE.Group();
  group.add(body);

  const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, metalness: 0.4, roughness: 0.4 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4eee6, roughness: 0.55 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, metalness: 0.8, roughness: 0.2 });
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0x090d16, metalness: 0.85, roughness: 0.15 });

  // Pedestal hover ring
  const hoverRing = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.66, 28),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.7, side: THREE.DoubleSide }),
  );
  hoverRing.rotation.x = -Math.PI / 2;
  hoverRing.position.y = 0.03;
  group.add(hoverRing);

  const torso = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.84, 0.56, 2, 0.1), suitMat);
  torso.position.y = 0.64;
  body.add(torso);

  // Gold chain
  const chain = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.038, 8, 22, Math.PI), hornMat);
  chain.rotation.z = Math.PI;
  chain.position.set(0, 0.94, 0.28);
  body.add(chain);

  const head = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.62, 0.6, 2, 0.1), skinMat);
  head.position.set(0, 1.38, 0.02);
  body.add(head);

  const glasses = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.16, 0.12, 2, 0.03), shadeMat);
  glasses.position.set(0, 1.44, 0.31);
  body.add(glasses);

  for (const hx of [-0.36, 0.36]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 10), hornMat);
    horn.position.set(hx, 1.78, 0);
    horn.rotation.z = hx < 0 ? 0.55 : -0.55;
    body.add(horn);
  }

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), beaconMat);
  beacon.position.set(0, 1.82, 0);
  body.add(beacon);

  const armGeo = new RoundedBoxGeometry(0.2, 0.54, 0.2, 2, 0.05);
  const leftArm = new THREE.Mesh(armGeo, suitMat);
  leftArm.position.set(-0.56, 0.66, 0.04);
  const rightArm = new THREE.Mesh(armGeo, suitMat);
  rightArm.position.set(0.56, 0.66, 0.04);
  body.add(leftArm, rightArm);

  tagPick(group, { kind: "boss" });

  return {
    group,
    body,
    beaconMat,
    leftArm,
    rightArm,
    anchorWorld: new THREE.Vector3(0, 2.35, -3.55),
    hitUntil: 0,
  };
}

export function buildCyberForgeScene(): ForgeSceneObjects {
  const root = new THREE.Group();
  const racks: THREE.MeshBasicMaterial[] = [];

  // Endless dark cyber grid deck (prevents any black borders on ultrawide monitors)
  const floorTex = createFloorTexture();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 42),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.78,
      metalness: 0.18,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -1.0);
  root.add(floor);

  // Subtle glowing aisle guide strips
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 });
  for (const az of [-3.0, 0.65, 3.85]) {
    const aisle = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 0.05), stripMat);
    aisle.rotation.x = -Math.PI / 2;
    aisle.position.set(0, 0.01, az);
    root.add(aisle);
  }

  // Back wall command marquee
  const portalMat = new THREE.MeshStandardMaterial({ color: 0x141b29, metalness: 0.55, roughness: 0.35 });
  for (const px of [-3.5, 3.5]) {
    const pillar = new THREE.Mesh(new RoundedBoxGeometry(0.32, 3.2, 0.32, 2, 0.04), portalMat);
    pillar.position.set(px, 1.6, -5.6);
    root.add(pillar);
  }
  const marqueeFrame = new THREE.Mesh(new RoundedBoxGeometry(7.2, 1.78, 0.24, 2, 0.06), portalMat);
  marqueeFrame.position.set(0, 2.95, -5.6);
  const marqueeFace = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 1.5),
    new THREE.MeshBasicMaterial({ map: createMarqueeTexture() }),
  );
  marqueeFace.position.set(0, 2.95, -5.47);
  root.add(marqueeFrame, marqueeFace);

  // Side server racks
  for (const rx of [-6.8, -5.2, 5.2, 6.8]) {
    root.add(createServerRack(rx, -5.35, racks));
  }

  // 10 Workstation Pods
  const pods = POD_COORDS.map((coord, idx) => {
    const pod = createStationPod(idx + 1, coord);
    root.add(pod.group);
    return pod;
  });

  // Patrolling Boss Bot
  const boss = createBossBot();
  root.add(boss.group);

  // Particle burst system
  const particles: Particle[] = [];
  const pGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const spawnBurst = (origin: THREE.Vector3, colorHex: number, count = 16) => {
    for (let i = 0; i < count; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(pGeo, mat);
      mesh.position.copy(origin);
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const speed = 1.6 + Math.random() * 2.4;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        2.2 + Math.random() * 2.5,
        Math.sin(angle) * speed,
      );
      root.add(mesh);
      particles.push({ mesh, vel, life: 0, maxLife: 0.75 + Math.random() * 0.35 });
    }
  };

  return { root, pods, boss, particles, spawnBurst, racks };
}

export function applyPodModeVisuals(pod: StationPod, occupied: boolean, mode: HorseMode): void {
  pod.occupied = occupied;
  pod.mode = mode;
  pod.character.visible = occupied;
  const spec = occupied ? MODE_VISUALS[mode] : MODE_VISUALS.standby;
  pod.leftScreenMat.color.setHex(spec.screenColor);
  pod.leftScreenMat.emissive.setHex(spec.emissive);
  pod.leftScreenMat.emissiveIntensity = spec.intensity;
  pod.rightScreenMat.color.setHex(spec.screenColor);
  pod.rightScreenMat.emissive.setHex(spec.emissive);
  pod.rightScreenMat.emissiveIntensity = spec.intensity * 0.9;
  pod.deskStripMat.color.setHex(spec.strip);
}
