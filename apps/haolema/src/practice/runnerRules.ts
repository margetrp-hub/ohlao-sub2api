export const RUNNER_ROUND_MS = 60_000;
export const RUNNER_MAX_SCORE = 50_000;
export const SHIELD_DURATION_MS = 5_000;
export const STUN_DURATION_MS = 850;

export type RunnerItemKind = "token" | "ssr" | "coffee" | "bomb429";
export type RunnerPhase = "playing" | "finished" | "aborted";

export interface RunnerItem {
  id: number;
  kind: RunnerItemKind;
  x: number;
  y: number;
  vy: number;
  radius: number;
}

export interface RunnerLaser {
  id: number;
  x: number;
  warnMs: number;
  activeMs: number;
  hitChecked: boolean;
}

export interface RunnerEvent {
  type: "pickup" | "powerup" | "hit" | "shield_block" | "finish";
  x: number;
  y: number;
  label: string;
  delta?: number;
}

export interface RunnerSnapshot {
  phase: RunnerPhase;
  elapsedMs: number;
  remaining: number;
  playerX: number;
  score: number;
  combo: number;
  maxCombo: number;
  multiplier: number;
  shieldMs: number;
  stunMs: number;
  pickups: number;
  hits: number;
  items: RunnerItem[];
  lasers: RunnerLaser[];
  events: RunnerEvent[];
}

export interface RunnerInput {
  left?: boolean;
  right?: boolean;
  pointerX?: number | null;
}

export class TokenRunnerRound {
  private readonly startsAt: number;
  private now: number;
  private phase: RunnerPhase = "playing";
  private playerX = 0.5;
  private input: RunnerInput = {};
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private shieldMs = 0;
  private stunMs = 0;
  private pickups = 0;
  private hits = 0;
  private nextId = 1;
  private nextSpawnAt = 350;
  private nextLaserAt = 9500;
  private readonly items: RunnerItem[] = [];
  private readonly lasers: RunnerLaser[] = [];
  private readonly pendingEvents: RunnerEvent[] = [];
  private readonly random: () => number;
  private readonly autoSpawn: boolean;

  constructor(
    now: number,
    options: { random?: () => number; autoSpawn?: boolean } = {},
  ) {
    this.startsAt = now;
    this.now = now;
    this.random = options.random ?? Math.random;
    this.autoSpawn = options.autoSpawn ?? true;
  }

  setInput(input: RunnerInput): void {
    this.input = { ...input };
  }

  spawnItem(partial: Partial<RunnerItem> & { kind: RunnerItemKind }): RunnerItem {
    const item: RunnerItem = {
      id: this.nextId++,
      kind: partial.kind,
      x: partial.x ?? 0.1 + this.random() * 0.8,
      y: partial.y ?? -0.04,
      vy:
        partial.vy ??
        (partial.kind === "ssr"
          ? 0.44
          : partial.kind === "bomb429"
            ? 0.42
            : partial.kind === "coffee"
              ? 0.36
              : 0.37),
      radius: partial.radius ?? (partial.kind === "bomb429" ? 0.042 : 0.045),
    };
    this.items.push(item);
    return item;
  }

  spawnLaser(x: number): RunnerLaser {
    const laser: RunnerLaser = {
      id: this.nextId++,
      x: Math.max(0.12, Math.min(0.88, x)),
      warnMs: 950,
      activeMs: 420,
      hitChecked: false,
    };
    this.lasers.push(laser);
    return laser;
  }

  advance(now: number): RunnerSnapshot {
    if (!Number.isFinite(now) || now <= this.now || this.phase !== "playing") {
      return this.consumeSnapshot();
    }

    const cappedNow = Math.min(now, this.startsAt + RUNNER_ROUND_MS);
    let cursor = this.now;
    // Step in <= 35ms increments so collision & magnet physics stay frame-independent
    while (cursor < cappedNow && this.phase === "playing") {
      const dtMs = Math.min(35, cappedNow - cursor);
      cursor += dtMs;
      this.step(dtMs / 1000, dtMs, cursor - this.startsAt);
    }
    this.now = cappedNow;

    if (this.now >= this.startsAt + RUNNER_ROUND_MS && this.phase === "playing") {
      this.phase = "finished";
      this.score = Math.min(RUNNER_MAX_SCORE, Math.max(0, Math.round(this.score)));
      this.pendingEvents.push({
        type: "finish",
        x: this.playerX,
        y: 0.84,
        label: `完成挑战 · ${this.score} 分`,
      });
    }

    return this.consumeSnapshot();
  }

  abort(now: number): RunnerSnapshot {
    this.advance(now);
    if (this.phase === "playing") {
      this.phase = "aborted";
    }
    return this.consumeSnapshot();
  }

  snapshot(): RunnerSnapshot {
    return this.buildSnapshot(false);
  }

  multiplier(): number {
    if (this.combo >= 22) return 2.5;
    if (this.combo >= 12) return 2.0;
    if (this.combo >= 5) return 1.5;
    return 1.0;
  }

  private consumeSnapshot(): RunnerSnapshot {
    return this.buildSnapshot(true);
  }

  private buildSnapshot(drainEvents: boolean): RunnerSnapshot {
    const events = drainEvents ? this.pendingEvents.splice(0) : [...this.pendingEvents];
    const elapsedMs = Math.max(0, this.now - this.startsAt);
    return {
      phase: this.phase,
      elapsedMs,
      remaining: Math.max(0, RUNNER_ROUND_MS - elapsedMs),
      playerX: this.playerX,
      score: Math.min(RUNNER_MAX_SCORE, Math.max(0, Math.round(this.score))),
      combo: this.combo,
      maxCombo: this.maxCombo,
      multiplier: this.multiplier(),
      shieldMs: Math.max(0, this.shieldMs),
      stunMs: Math.max(0, this.stunMs),
      pickups: this.pickups,
      hits: this.hits,
      items: this.items.map((it) => ({ ...it })),
      lasers: this.lasers.map((ls) => ({ ...ls })),
      events,
    };
  }

  private step(dtSec: number, dtMs: number, elapsedMs: number): void {
    if (this.shieldMs > 0) this.shieldMs = Math.max(0, this.shieldMs - dtMs);
    if (this.stunMs > 0) this.stunMs = Math.max(0, this.stunMs - dtMs);

    const speedFactor = this.stunMs > 0 ? 0.55 : 1.0;
    if (typeof this.input.pointerX === "number" && Number.isFinite(this.input.pointerX)) {
      const target = Math.max(0.08, Math.min(0.92, this.input.pointerX));
      const diff = target - this.playerX;
      const maxStep = 1.65 * speedFactor * dtSec;
      this.playerX += Math.abs(diff) <= maxStep ? diff : Math.sign(diff) * maxStep;
    } else {
      const dir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      this.playerX = Math.max(0.08, Math.min(0.92, this.playerX + dir * 0.92 * speedFactor * dtSec));
    }

    if (this.autoSpawn) {
      if (elapsedMs >= this.nextSpawnAt) {
        const pace = Math.max(240, 470 - elapsedMs * 0.0034);
        this.nextSpawnAt = elapsedMs + pace * (0.78 + this.random() * 0.44);
        const roll = this.random();
        const kind: RunnerItemKind =
          roll < 0.56 ? "token" : roll < 0.72 ? "ssr" : roll < 0.79 ? "coffee" : "bomb429";
        const speedBoost = 1 + (elapsedMs / RUNNER_ROUND_MS) * 0.42;
        this.spawnItem({
          kind,
          x: 0.09 + this.random() * 0.82,
          vy:
            (kind === "ssr" ? 0.44 : kind === "bomb429" ? 0.42 : kind === "coffee" ? 0.36 : 0.37) *
            speedBoost,
        });
      }
      if (elapsedMs >= this.nextLaserAt && elapsedMs < RUNNER_ROUND_MS - 2500) {
        this.nextLaserAt = elapsedMs + 7200 + this.random() * 3200;
        const aimBias = this.random() < 0.6 ? this.playerX : 0.14 + this.random() * 0.72;
        this.spawnLaser(aimBias);
      }
    }

    const playerY = 0.86;
    const hitHalfW = 0.068;
    const hitHalfH = 0.055;

    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const item = this.items[i];
      item.y += item.vy * dtSec;

      // Shield magnet pulls friendly items toward player
      if (this.shieldMs > 0 && item.kind !== "bomb429") {
        const dx = this.playerX - item.x;
        const dy = playerY - item.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.28 && dist > 0.001) {
          item.x += (dx / dist) * 0.68 * dtSec;
          item.y += (dy / dist) * 0.45 * dtSec;
        }
      }

      const overlaps =
        Math.abs(item.x - this.playerX) <= hitHalfW + item.radius * 0.5 &&
        Math.abs(item.y - playerY) <= hitHalfH + item.radius * 0.5;

      if (overlaps) {
        this.items.splice(i, 1);
        this.applyItemCollision(item);
        continue;
      }

      if (item.y > 1.08) {
        this.items.splice(i, 1);
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i -= 1) {
      const laser = this.lasers[i];
      if (laser.warnMs > 0) {
        laser.warnMs = Math.max(0, laser.warnMs - dtMs);
        continue;
      }
      if (!laser.hitChecked) {
        laser.hitChecked = true;
        if (Math.abs(this.playerX - laser.x) <= 0.065) {
          this.applyDangerHit(laser.x, playerY, "老板查岗激光!");
        }
      }
      laser.activeMs = Math.max(0, laser.activeMs - dtMs);
      if (laser.activeMs <= 0) {
        this.lasers.splice(i, 1);
      }
    }
  }

  private applyItemCollision(item: RunnerItem): void {
    if (item.kind === "bomb429") {
      this.applyDangerHit(item.x, item.y, "429 限流雷!");
      return;
    }

    if (item.kind === "coffee") {
      this.shieldMs = SHIELD_DURATION_MS;
      this.pickups += 1;
      this.score = Math.min(RUNNER_MAX_SCORE, this.score + 35);
      this.pendingEvents.push({
        type: "powerup",
        x: item.x,
        y: item.y,
        label: "☕ 超频磁吸护盾 5s",
        delta: 35,
      });
      return;
    }

    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.pickups += 1;
    const base = item.kind === "ssr" ? 70 : 20;
    const gain = Math.round(base * this.multiplier());
    this.score = Math.min(RUNNER_MAX_SCORE, this.score + gain);
    this.pendingEvents.push({
      type: "pickup",
      x: item.x,
      y: item.y,
      label: item.kind === "ssr" ? `SSR +${gain}` : `+${gain}`,
      delta: gain,
    });
  }

  private applyDangerHit(x: number, y: number, reason: string): void {
    if (this.shieldMs > 0) {
      this.shieldMs = 0;
      this.pendingEvents.push({
        type: "shield_block",
        x,
        y,
        label: "护盾抵消!",
      });
      return;
    }
    this.hits += 1;
    this.combo = 0;
    this.stunMs = STUN_DURATION_MS;
    const loss = Math.min(this.score, 60);
    this.score = Math.max(0, this.score - loss);
    this.pendingEvents.push({
      type: "hit",
      x,
      y,
      label: `${reason} -${loss}`,
      delta: -loss,
    });
  }
}
