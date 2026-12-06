import {
  AlertTriangle,
  Award,
  Coffee,
  Gamepad2,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  Zap,
} from "lucide";
import { escapeHTML, icon } from "../components/icons";
import { soundEngine } from "../core/sound";
import type { AppState } from "../core/store";
import { SlackRound, type RoundSnapshot } from "../practice/rules";
import { RunnerCanvasRenderer } from "../practice/runnerRenderer";
import { TokenRunnerRound, type RunnerSnapshot } from "../practice/runnerRules";
import { StealthCanvasRenderer } from "../practice/stealthRenderer";

type ArcadeMode = "stealth" | "runner";

export class WorkstationView {
  private mode: ArcadeMode = "stealth";
  private stealthRound: SlackRound | null = null;
  private runnerRound: TokenRunnerRound | null = null;
  private stealthRenderer: StealthCanvasRenderer | null = null;
  private runnerRenderer: RunnerCanvasRenderer | null = null;

  private raf = 0;
  private lastTick = 0;
  private active = true;
  private mounted = false;
  private bestScore = 0;
  private reportedCurrentRound = false;
  private lastBossState = "";
  private lastBanksCount = 0;
  private lastBoardSig = "";
  private pointerDownSlacking = false;
  private keysPressed = { left: false, right: false };
  private pointerNormX: number | null = null;

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onRoundFinish: (score: number) => void;
    },
  ) {}

  setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.keysPressed.left = false;
      this.keysPressed.right = false;
      this.pointerNormX = null;
      if (this.pointerDownSlacking) {
        this.pointerDownSlacking = false;
        this.setSlacking(false);
      }
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
    } else if (this.mounted && !this.raf) {
      this.lastTick = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  render(state: Readonly<AppState>): void {
    if (!this.mounted) {
      this.mounted = true;
      this.renderShell();
    }
    const eng = state.engagement;
    if (eng && eng.myPracticeBest > this.bestScore) {
      this.bestScore = eng.myPracticeBest;
      const bestEl = this.mount.querySelector("[data-ws-best]");
      if (bestEl) bestEl.textContent = String(Math.round(this.bestScore));
    }

    const sig = JSON.stringify([
      eng?.myPracticeBest,
      eng?.myPracticeWeekBest,
      eng?.quests.find((q) => q.key === "practice_clear")?.done,
      eng?.practiceLeaderboard.map((r) => `${r.userId}:${r.score}`),
    ]);
    const boardEl = this.mount.querySelector<HTMLElement>("[data-ws-board]");
    if (boardEl && sig !== this.lastBoardSig) {
      this.lastBoardSig = sig;
      const clearedToday = eng?.quests.find((q) => q.key === "practice_clear")?.done ?? false;
      const list = eng?.practiceLeaderboard ?? [];
      boardEl.innerHTML = `
        <div class="ws-board-head">
          <div>${icon(Trophy, 15)} <strong>本周极客街机手速榜（双模式互通 · 本站隔离）</strong></div>
          <span class="ws-quest-pill ${clearedToday ? "is-done" : ""}">
            ${icon(Award, 13)} ${clearedToday ? "今日 500 分达标奖励 +8 积分已领取" : "任意模式单局满 500 分即领 +8 积分"}
          </span>
        </div>
        ${
          list.length === 0
            ? `<div class="ws-board-empty-card is-compact">
                <strong>本周极客街机榜暂虚席以待</strong>
                <p>任选「潜行摸鱼王」或「算力狂飙赛」，单局达成 <b>500</b> 分即可领取每日 <b>+8</b> 积分奖励并登榜！</p>
              </div>`
            : `<div class="ws-board-grid">
                ${list
                  .map(
                    (row) => `<div class="ws-board-row ${row.self ? "is-self" : ""}">
                      <span class="rank-badge rank-${row.rank <= 3 ? row.rank : "other"}">${row.rank}</span>
                      <span class="ws-board-name">${escapeHTML(row.name)}${row.self ? " (我)" : ""}</span>
                      <strong class="ws-board-score">${row.score}</strong>
                    </div>`,
                  )
                  .join("")}
              </div>`
        }
      `;
    }
  }

  destroy(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.stealthRound = null;
    this.runnerRound = null;
    this.stealthRenderer = null;
    this.runnerRenderer = null;
    this.mounted = false;
    this.mount.innerHTML = "";
  }

  private renderShell(): void {
    this.mount.innerHTML = `
      <section class="workstation-view">
        <div class="ws-card">
          <div class="ws-arcade-topbar">
            <div class="ws-mode-switch" role="tablist" aria-label="街机玩法模式">
              <button type="button" class="ws-mode-btn is-active" data-arcade-mode="stealth">
                ${icon(Coffee, 14)} <span>潜行摸鱼王</span>
              </button>
              <button type="button" class="ws-mode-btn" data-arcade-mode="runner">
                ${icon(Zap, 14)} <span>算力狂飙赛</span>
              </button>
            </div>

            <div class="ws-metrics-strip">
              <div class="ws-metric-chip"><span>安全分</span><strong data-ws-banked>0</strong></div>
              <div class="ws-metric-chip"><span data-ws-aux-label>悬浮分</span><strong data-ws-pending>0</strong></div>
              <div class="ws-metric-chip"><span>倍率</span><strong data-ws-mult>x1.0</strong></div>
              <div class="ws-metric-chip"><span>倒计时</span><strong data-ws-time>60.0s</strong></div>
              <div class="ws-metric-chip"><span>最高</span><strong data-ws-best>${Math.round(this.bestScore)}</strong></div>
            </div>

            <div class="ws-top-controls">
              <button type="button" class="btn-primary btn-sm" data-ws-start>
                ${icon(Play, 14)} <span>开始挑战</span>
              </button>
              <button type="button" class="btn-secondary btn-sm" data-ws-reset disabled>
                ${icon(RotateCcw, 14)} <span>中止</span>
              </button>
            </div>
          </div>

          <div class="arcade-stage-card">
            <div class="arcade-hud-bar" data-ws-boss data-state="away">
              <span class="ws-radar-ring" aria-hidden="true"></span>
              <span class="ws-boss-copy" data-ws-boss-text>${icon(ShieldCheck, 15)} <span>潜行摸鱼王：按住屏幕或 <kbd>Space</kbd> 摸鱼攒分，老板巡逻前松手锁分！</span></span>
              <span class="ws-submeta" data-ws-submeta>单局满 500 分即领 +8 积分</span>
            </div>

            <div class="arcade-canvas-box">
              <canvas class="arcade-canvas" data-arcade-canvas></canvas>
              <div class="arcade-start-overlay" data-arcade-overlay>
                <div class="arcade-overlay-card">
                  <div class="overlay-badge">${icon(Gamepad2, 16)} <span data-overlay-title>模式 A · 潜行摸鱼王</span></div>
                  <p data-overlay-desc>按住空格或画布切换至游戏屏叠倍率，及时点破金色暴击球；发现牛老板红灯靠近立刻松手，缓冲 1.0 秒安全锁入金库！</p>
                  <button type="button" class="btn-primary" data-overlay-start>
                    ${icon(Play, 16)} <span>开始 60 秒挑战</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="arcade-footer-controls" data-arcade-footer>
              <button type="button" class="btn-slack" data-ws-slack disabled>
                ${icon(Coffee, 15)} <span>按住摸鱼（或按住 Space）</span>
              </button>
              <button type="button" class="btn-secondary" data-ws-orb disabled>
                ${icon(Sparkles, 15)} <span>击破暴击球 (<kbd>E</kbd>)</span>
              </button>
              <span class="arcade-control-tip" data-arcade-tip>提示：直接点击画布内出现的金色暴击球也可 +55 分</span>
            </div>
          </div>

          <div class="ws-board" data-ws-board></div>
        </div>
      </section>
    `;

    const canvas = this.mount.querySelector<HTMLCanvasElement>("[data-arcade-canvas]")!;
    this.stealthRenderer = new StealthCanvasRenderer(canvas);
    this.runnerRenderer = new RunnerCanvasRenderer(canvas);

    this.mount.querySelectorAll<HTMLButtonElement>("[data-arcade-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.arcadeMode as ArcadeMode;
        if (next && next !== this.mode) this.switchMode(next);
      });
    });

    this.mount.querySelector("[data-ws-start]")?.addEventListener("click", () => this.startRound());
    this.mount.querySelector("[data-overlay-start]")?.addEventListener("click", () => this.startRound());
    this.mount.querySelector("[data-ws-reset]")?.addEventListener("click", () => this.abortRound());
    this.mount.querySelector("[data-ws-orb]")?.addEventListener("click", () => this.triggerOrbHit());

    const slackBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-slack]");
    slackBtn?.addEventListener("pointerdown", () => {
      this.pointerDownSlacking = true;
      this.setSlacking(true);
    });
    const endSlack = () => {
      if (!this.pointerDownSlacking) return;
      this.pointerDownSlacking = false;
      this.setSlacking(false);
    };
    slackBtn?.addEventListener("pointerup", endSlack);
    slackBtn?.addEventListener("pointerleave", endSlack);
    slackBtn?.addEventListener("pointercancel", endSlack);

    // Direct canvas interaction for both modes
    canvas.addEventListener("pointerdown", (e) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;

      if (this.mode === "runner") {
        this.pointerNormX = nx;
        return;
      }
      if (this.stealthRound && this.stealthRenderer) {
        const orbPts = this.stealthRenderer.hitOrb(nx, ny);
        if (orbPts > 0) {
          soundEngine.playPickup(2);
          this.stealthRound.claimBonus(orbPts, performance.now());
          return;
        }
        this.pointerDownSlacking = true;
        this.setSlacking(true);
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.mode !== "runner" || !this.runnerRound) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) {
        this.pointerNormX = (e.clientX - rect.left) / rect.width;
      }
    });
    canvas.addEventListener("pointerleave", () => {
      this.pointerNormX = null;
      endSlack();
    });
    canvas.addEventListener("pointerup", endSlack);
    canvas.addEventListener("pointercancel", endSlack);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);

    this.syncModeUI();
    this.lastTick = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private switchMode(next: ArcadeMode): void {
    soundEngine.playClick();
    if (this.isPlaying()) {
      this.abortRound();
    }
    this.mode = next;
    this.stealthRound = null;
    this.runnerRound = null;
    this.keysPressed.left = false;
    this.keysPressed.right = false;
    this.pointerNormX = null;
    this.syncModeUI();
    this.setOverlayVisible(true);
  }

  private syncModeUI(): void {
    this.mount.querySelectorAll<HTMLButtonElement>("[data-arcade-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.arcadeMode === this.mode);
    });
    const auxLabel = this.mount.querySelector<HTMLElement>("[data-ws-aux-label]");
    const overlayTitle = this.mount.querySelector<HTMLElement>("[data-overlay-title]");
    const overlayDesc = this.mount.querySelector<HTMLElement>("[data-overlay-desc]");
    const slackBtn = this.mount.querySelector<HTMLElement>("[data-ws-slack]");
    const orbBtn = this.mount.querySelector<HTMLElement>("[data-ws-orb]");
    const tip = this.mount.querySelector<HTMLElement>("[data-arcade-tip]");
    const bossText = this.mount.querySelector<HTMLElement>("[data-ws-boss-text]");

    if (this.mode === "stealth") {
      if (auxLabel) auxLabel.textContent = "悬浮分";
      if (overlayTitle) overlayTitle.textContent = "模式 A · 潜行摸鱼王";
      if (overlayDesc) {
        overlayDesc.textContent =
          "按住空格或画布切换游戏屏叠倍率，点破金色暴击球额外暴涨；牛老板红灯靠近立刻松手，缓冲 1 秒安全锁入金库！";
      }
      if (slackBtn) slackBtn.hidden = false;
      if (orbBtn) orbBtn.hidden = false;
      if (tip) tip.textContent = "快捷键：按住 Space 摸鱼 · 点击画布暴击球或按 E 抢 +55 分";
      if (bossText && !this.isPlaying()) {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>准备就绪：点击开始 60 秒隐蔽摸鱼挑战</span>`;
      }
    } else {
      if (auxLabel) auxLabel.textContent = "护盾 / 连击";
      if (overlayTitle) overlayTitle.textContent = "模式 B · Token 算力狂飙赛";
      if (overlayDesc) {
        overlayDesc.textContent =
          "左右滑动穿梭车接住青色 Token、金色 SSR 核心与续命咖啡磁吸护盾，灵活走位躲避 429 限流炸弹与老板红线激光！";
      }
      if (slackBtn) slackBtn.hidden = true;
      if (orbBtn) orbBtn.hidden = true;
      if (tip) tip.textContent = "操作：键盘 A/D 或 ←/→，或者直接在跑道区域移动鼠标 / 滑动触屏";
      if (bossText && !this.isPlaying()) {
        bossText.innerHTML = `${icon(Zap, 15)} <span>准备就绪：点击开始 60 秒算力狂飙挑战</span>`;
      }
    }
  }

  private setOverlayVisible(show: boolean): void {
    const overlay = this.mount.querySelector<HTMLElement>("[data-arcade-overlay]");
    if (overlay) overlay.hidden = !show;
  }

  private isPlaying(): boolean {
    if (this.mode === "stealth") {
      return Boolean(
        this.stealthRound &&
          (this.stealthRound.snapshot().phase === "countdown" ||
            this.stealthRound.snapshot().phase === "playing"),
      );
    }
    return Boolean(this.runnerRound && this.runnerRound.snapshot().phase === "playing");
  }

  private startRound(): void {
    soundEngine.playClick();
    this.reportedCurrentRound = false;
    this.lastBossState = "";
    this.lastBanksCount = 0;
    this.setOverlayVisible(false);

    const now = performance.now();
    if (this.mode === "stealth") {
      this.runnerRound = null;
      this.stealthRenderer?.reset();
      this.stealthRound = new SlackRound(now);
      this.paintStealth(this.stealthRound.snapshot());
    } else {
      this.stealthRound = null;
      this.runnerRenderer?.reset();
      this.runnerRound = new TokenRunnerRound(now);
      this.paintRunner(this.runnerRound.snapshot());
    }
  }

  private abortRound(): void {
    const now = performance.now();
    if (this.mode === "stealth" && this.stealthRound) {
      const snap = this.stealthRound.abort(now);
      this.paintStealth(snap);
    } else if (this.mode === "runner" && this.runnerRound) {
      const snap = this.runnerRound.abort(now);
      this.paintRunner(snap);
    }
    this.setOverlayVisible(true);
  }

  private setSlacking(active: boolean): void {
    if (this.mode !== "stealth" || !this.stealthRound) return;
    const snap = this.stealthRound.setSlacking(active, performance.now());
    this.paintStealth(snap);
  }

  private triggerOrbHit(): void {
    if (this.mode !== "stealth" || !this.stealthRound || !this.stealthRenderer) return;
    const pts = this.stealthRenderer.hitOrb();
    if (pts > 0) {
      soundEngine.playPickup(2);
      const snap = this.stealthRound.claimBonus(pts, performance.now());
      this.paintStealth(snap);
    }
  }

  private readonly loop = (now: number): void => {
    this.raf = 0;
    if (!this.mounted || !this.active) return;
    const dtMs = Math.min(60, Math.max(8, now - this.lastTick));
    this.lastTick = now;

    if (this.mode === "stealth") {
      const idleSnap: RoundSnapshot = this.stealthRound
        ? this.stealthRound.advance(now)
        : {
            phase: "finished",
            remaining: 60_000,
            countdown: 0,
            slacking: false,
            multiplier: 1,
            pending: 0,
            banked: 0,
            bankProgress: 0,
            banks: 0,
            largestBank: 0,
            catches: 0,
            lost: 0,
            expired: 0,
            slackMs: 0,
            recovery: 0,
            boss: "away",
            warningRemaining: 0,
            valid: false,
          };
      if (this.stealthRound) {
        this.paintStealth(idleSnap);
        if (idleSnap.phase === "finished" && !this.reportedCurrentRound) {
          this.finishWithScore(idleSnap.banked);
        }
      }
      this.stealthRenderer?.render(idleSnap, dtMs, now);
    } else {
      let snap: RunnerSnapshot;
      if (this.runnerRound) {
        this.runnerRound.setInput({
          left: this.keysPressed.left,
          right: this.keysPressed.right,
          pointerX: this.pointerNormX,
        });
        snap = this.runnerRound.advance(now);
        this.paintRunner(snap);
        if (snap.phase === "finished" && !this.reportedCurrentRound) {
          this.finishWithScore(snap.score);
        }
      } else {
        snap = {
          phase: "finished",
          elapsedMs: 0,
          remaining: 60_000,
          playerX: 0.5,
          score: 0,
          combo: 0,
          maxCombo: 0,
          multiplier: 1,
          shieldMs: 0,
          stunMs: 0,
          pickups: 0,
          hits: 0,
          items: [],
          lasers: [],
          events: [],
        };
      }
      this.runnerRenderer?.render(snap, dtMs, now);
    }

    this.raf = requestAnimationFrame(this.loop);
  };

  private finishWithScore(rawScore: number): void {
    this.reportedCurrentRound = true;
    const finalScore = Math.min(50_000, Math.max(0, Math.round(rawScore)));
    if (finalScore >= 500) soundEngine.playWin("rare");
    this.setOverlayVisible(true);
    this.handlers.onRoundFinish(finalScore);
  }

  private paintStealth(snap: RoundSnapshot): void {
    const q = (sel: string) => this.mount.querySelector<HTMLElement>(sel);
    if (snap.banked > this.bestScore) {
      this.bestScore = snap.banked;
      if (q("[data-ws-best]")) q("[data-ws-best]")!.textContent = String(Math.round(this.bestScore));
    }
    if (snap.banks > this.lastBanksCount) {
      this.lastBanksCount = snap.banks;
      soundEngine.playBank();
    }
    if (snap.recovery > 1800) {
      soundEngine.playHit();
    }

    if (q("[data-ws-banked]")) q("[data-ws-banked]")!.textContent = String(Math.round(snap.banked));
    if (q("[data-ws-pending]")) q("[data-ws-pending]")!.textContent = String(Math.round(snap.pending));
    if (q("[data-ws-mult]")) q("[data-ws-mult]")!.textContent = `x${snap.multiplier.toFixed(1)}`;
    if (q("[data-ws-time]")) {
      q("[data-ws-time]")!.textContent =
        snap.phase === "countdown"
          ? `准备 ${(snap.countdown / 1000).toFixed(1)}s`
          : `${(snap.remaining / 1000).toFixed(1)}s`;
    }

    const bossEl = q("[data-ws-boss]");
    const bossText = q("[data-ws-boss-text]");
    if (bossEl && bossText) {
      bossEl.dataset.state = snap.boss;
      if (snap.boss === "warning" && this.lastBossState !== "warning") {
        soundEngine.playWarning();
      }
      this.lastBossState = snap.boss;
      if (snap.phase === "countdown") {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>准备倒计时中，马上开始…</span>`;
      } else if (snap.phase === "finished") {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>本轮结束！安全得分 ${Math.round(snap.banked)}（被抓 ${snap.catches} 次）</span>`;
      } else if (snap.phase === "aborted") {
        bossText.innerHTML = `<span>已中止本轮挑战，最终得分 ${Math.round(snap.banked)} 分</span>`;
      } else if (snap.recovery > 0) {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>被牛老板抓个正着！停工整顿 ${(snap.recovery / 1000).toFixed(1)}s</span>`;
      } else if (snap.boss === "warning") {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>脚步声靠近！${(snap.warningRemaining / 1000).toFixed(1)}s 后老板巡视</span>`;
      } else if (snap.boss === "inspecting") {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>老板正在玻璃窗前巡视，保持工作姿态！</span>`;
      } else {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>走廊安全！按住空格摸鱼，留心屏幕金色暴击球</span>`;
      }
    }

    const startBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-start]");
    const slackBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-slack]");
    const orbBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-orb]");
    const resetBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-reset]");

    if (startBtn) startBtn.disabled = snap.phase === "countdown" || snap.phase === "playing";
    if (slackBtn) {
      slackBtn.disabled = snap.phase !== "playing" || snap.recovery > 0;
      slackBtn.classList.toggle("is-slacking", snap.slacking);
    }
    if (orbBtn) {
      orbBtn.disabled = !this.stealthRenderer?.getActiveOrb();
    }
    if (resetBtn) resetBtn.disabled = snap.phase !== "countdown" && snap.phase !== "playing";

    if (q("[data-ws-submeta]")) {
      q("[data-ws-submeta]")!.textContent = `已安全入账 ${snap.banks} 次 · 损失 ${Math.round(snap.lost)} 分`;
    }
  }

  private paintRunner(snap: RunnerSnapshot): void {
    const q = (sel: string) => this.mount.querySelector<HTMLElement>(sel);
    if (snap.score > this.bestScore) {
      this.bestScore = snap.score;
      if (q("[data-ws-best]")) q("[data-ws-best]")!.textContent = String(Math.round(this.bestScore));
    }

    for (const ev of snap.events) {
      if (ev.type === "pickup") soundEngine.playPickup(snap.combo);
      else if (ev.type === "powerup" || ev.type === "shield_block") soundEngine.playPowerup();
      else if (ev.type === "hit") soundEngine.playHit();
    }

    if (q("[data-ws-banked]")) q("[data-ws-banked]")!.textContent = String(snap.score);
    if (q("[data-ws-pending]")) {
      q("[data-ws-pending]")!.textContent =
        snap.shieldMs > 0 ? `护盾 ${(snap.shieldMs / 1000).toFixed(1)}s` : `${snap.combo} 连击`;
    }
    if (q("[data-ws-mult]")) q("[data-ws-mult]")!.textContent = `x${snap.multiplier.toFixed(1)}`;
    if (q("[data-ws-time]")) q("[data-ws-time]")!.textContent = `${(snap.remaining / 1000).toFixed(1)}s`;

    const bossEl = q("[data-ws-boss]");
    const bossText = q("[data-ws-boss-text]");
    if (bossEl && bossText) {
      bossEl.dataset.state =
        snap.stunMs > 0 ? "inspecting" : snap.shieldMs > 0 ? "warning" : "away";
      if (snap.phase === "finished") {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>狂飙赛结束！最终得分 ${snap.score}（最高 ${snap.maxCombo} 连击）</span>`;
      } else if (snap.phase === "aborted") {
        bossText.innerHTML = `<span>已中止狂飙赛，本局得分 ${snap.score} 分</span>`;
      } else if (snap.shieldMs > 0) {
        bossText.innerHTML = `${icon(Coffee, 15)} <span>☕ 咖啡超频磁吸护盾激活！自动吸取周围算力并抵消一次撞击</span>`;
      } else if (snap.stunMs > 0) {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>触发 429 限流减速！快速避开红雷与红色激光！</span>`;
      } else {
        bossText.innerHTML = `${icon(Zap, 15)} <span>接入 Token 与金色 SSR 冲刺连击 · 避开 429 炸弹与红牌激光</span>`;
      }
    }

    const startBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-start]");
    const resetBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-reset]");
    if (startBtn) startBtn.disabled = snap.phase === "playing";
    if (resetBtn) resetBtn.disabled = snap.phase !== "playing";

    if (q("[data-ws-submeta]")) {
      q("[data-ws-submeta]")!.textContent = `已收集 ${snap.pickups} · 最高连击 ${snap.maxCombo} · 失误 ${snap.hits} 次`;
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (this.mode === "stealth") {
      if (e.code === "Space" && this.stealthRound && tag !== "BUTTON") {
        e.preventDefault();
        this.setSlacking(true);
      } else if (e.code === "KeyE" && this.stealthRound) {
        e.preventDefault();
        this.triggerOrbHit();
      }
      return;
    }

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      this.keysPressed.left = true;
      this.pointerNormX = null;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      this.keysPressed.right = true;
      this.pointerNormX = null;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (this.mode === "stealth") {
      if (e.code === "Space" && this.stealthRound) {
        this.setSlacking(false);
      }
      return;
    }

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      this.keysPressed.left = false;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      this.keysPressed.right = false;
    }
  };
}
