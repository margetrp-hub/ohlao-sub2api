import {
  AlertTriangle,
  ArrowLeft,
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
import { PracticeScene } from "../practice/PracticeScene";
import { SlackRound, type RoundSnapshot } from "../practice/rules";
import { RunnerCanvasRenderer } from "../practice/runnerRenderer";
import { TokenRunnerRound, type RunnerSnapshot } from "../practice/runnerRules";

type ArcadeMode = "stealth" | "runner";
type InputMode = "hold" | "toggle";

export class WorkstationView {
  private mode: ArcadeMode = "stealth";
  private inputMode: InputMode = "hold";
  private stealthRound: SlackRound | null = null;
  private runnerRound: TokenRunnerRound | null = null;
  private practiceScene: PracticeScene | null = null;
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
  private modalOpen = false;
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
    const nextModalOpen = Boolean(
      state.pointsDrawerOpen || state.wheelOpen || state.lotteryModalOpen,
    );
    if (nextModalOpen && !this.modalOpen) {
      this.keysPressed.left = false;
      this.keysPressed.right = false;
      if (this.pointerDownSlacking) {
        this.pointerDownSlacking = false;
        this.setSlacking(false);
      }
    }
    this.modalOpen = nextModalOpen;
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
      (eng?.quests ?? []).find((q) => q.key === "practice_clear")?.done,
      (eng?.practiceLeaderboard ?? []).map((r) => `${r.userId}:${r.score}`),
    ]);
    const boardEl = this.mount.querySelector<HTMLElement>("[data-ws-board]");
    if (boardEl && sig !== this.lastBoardSig) {
      this.lastBoardSig = sig;
      const clearedToday = (eng?.quests ?? []).find((q) => q.key === "practice_clear")?.done ?? false;
      const list = eng?.practiceLeaderboard ?? [];
      boardEl.innerHTML = `
        <div class="ws-board-head">
          <div>${icon(Trophy, 15)} <strong>本周摸鱼手速榜（双模式互通 · 本站隔离）</strong></div>
          <span class="ws-quest-pill ${clearedToday ? "is-done" : ""}">
            ${icon(Award, 13)} ${clearedToday ? "今日 500 分达标奖励 +8 积分已领取" : "任意模式单局满 500 分即领 +8 积分"}
          </span>
        </div>
        ${
          list.length === 0
            ? `<div class="ws-board-empty-card is-compact">
                <strong>本周摸鱼手速榜暂虚席以待</strong>
                <p>在像素工位练兵场完成 60 秒挑战，单局安全入账满 <b>500</b> 分即可领取每日 <b>+8</b> 积分并登榜！</p>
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
    this.practiceScene?.destroy();
    this.practiceScene = null;
    this.runnerRenderer = null;
    this.mounted = false;
    this.mount.innerHTML = "";
  }

  private renderShell(): void {
    this.mount.innerHTML = `
      <section class="workstation-view">
        <div class="ws-card">
          <div class="ws-arcade-topbar">
            <div class="ws-mode-switch" role="tablist" aria-label="练兵场玩法">
              <button type="button" role="tab" aria-selected="true" class="ws-mode-btn is-active" data-arcade-mode="stealth">
                ${icon(Coffee, 14)} <span>个人工位摸鱼</span>
              </button>
              <button type="button" role="tab" aria-selected="false" class="ws-mode-btn" data-arcade-mode="runner">
                ${icon(Zap, 14)} <span>马仔接币冲刺</span>
              </button>
            </div>

            <div class="ws-metrics-strip">
              <div class="ws-metric-chip"><span>保住分</span><strong data-ws-banked>0</strong></div>
              <div class="ws-metric-chip"><span data-ws-aux-label>暂存分</span><strong data-ws-pending>0</strong></div>
              <div class="ws-metric-chip"><span>倍率</span><strong data-ws-mult>x1.0</strong></div>
              <div class="ws-metric-chip"><span>剩余时间</span><strong data-ws-time>60.0s</strong></div>
              <div class="ws-metric-chip"><span>最高</span><strong data-ws-best>${Math.round(this.bestScore)}</strong></div>
            </div>

            <div class="ws-top-controls">
              <button type="button" class="btn-primary btn-sm" data-ws-start>
                ${icon(Play, 14)} <span>摸鱼一局</span>
              </button>
              <button type="button" class="btn-secondary btn-sm" data-ws-reset disabled>
                ${icon(RotateCcw, 14)} <span>结束本局</span>
              </button>
            </div>
          </div>

          <div class="arcade-stage-card">
            <div class="arcade-hud-bar" data-ws-boss data-state="away">
              <span class="ws-radar-ring" aria-hidden="true"></span>
              <span class="ws-boss-copy" data-ws-boss-text>${icon(ShieldCheck, 15)} <span>像素个人工位已就绪：按住屏幕或 <kbd>Space</kbd> 切游戏屏摸鱼，牛老板巡场前松手保分！</span></span>
              <span class="ws-submeta" data-ws-submeta>单局满 500 分即领 +8 积分</span>
            </div>

            <div class="arcade-canvas-box">
              <div class="practice-pixi-host" data-practice-stage></div>
              <canvas class="arcade-canvas" data-runner-canvas hidden></canvas>

              <div class="practice-loading-mask" data-practice-loading>像素工位开机中…</div>

              <div class="arcade-start-overlay" data-arcade-overlay>
                <div class="arcade-overlay-card">
                  <div class="overlay-badge">${icon(Gamepad2, 16)} <span data-overlay-title>个人工位摸鱼 · 60 秒</span></div>
                  <p data-overlay-desc>在复古像素电脑桌前按住空格或画面切换成摸鱼游戏，记得抢点金色 +55 灵感球；听到牛老板脚步声立刻松手回代码屏保住分数！</p>
                  <button type="button" class="btn-primary" data-overlay-start>
                    ${icon(Play, 16)} <span>开始 60 秒挑战</span>
                  </button>
                </div>
              </div>

              <div class="practice-receipt-backdrop" data-receipt-modal hidden>
                <div class="practice-receipt">
                  <div class="practice-receipt-top">
                    <span>OH! 薅乐马</span>
                    <span>下班小票 / 60s</span>
                  </div>
                  <h3>打卡下班</h3>
                  <span class="practice-receipt-caption">本局保住总分</span>
                  <strong data-receipt-score>0</strong>
                  <div class="practice-receipt-verdict" data-receipt-verdict></div>
                  <dl>
                    <div><dt>最高单次保分</dt><dd data-receipt-largest>0</dd></div>
                    <div><dt>成功保分</dt><dd data-receipt-banks>0 次</dd></div>
                    <div><dt>被老板抓到</dt><dd data-receipt-catches>0 次</dd></div>
                  </dl>
                  <div class="practice-receipt-barcode" aria-hidden="true"></div>
                  <div class="practice-receipt-actions">
                    <button type="button" class="btn-primary btn-sm" data-receipt-retry>
                      ${icon(RotateCcw, 14)} <span>再来一局</span>
                    </button>
                    <button type="button" class="btn-secondary btn-sm" data-receipt-close>
                      ${icon(ArrowLeft, 14)} <span>回工位</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div class="arcade-footer-controls" data-arcade-footer>
              <fieldset class="ws-input-mode" data-input-mode-group aria-label="摸鱼操作方式">
                <label><input type="radio" name="ws-input-mode" value="hold" checked><span>按住</span></label>
                <label><input type="radio" name="ws-input-mode" value="toggle"><span>切换</span></label>
              </fieldset>
              <button type="button" class="btn-slack" data-ws-slack disabled>
                ${icon(Coffee, 15)} <span data-slack-label>按住摸鱼（或 Space）</span>
              </button>
              <button type="button" class="btn-secondary" data-ws-orb disabled>
                ${icon(Sparkles, 15)} <span>灵感暴击 (<kbd>E</kbd>)</span>
              </button>
              <span class="arcade-control-tip" data-arcade-tip>提示：直接点击画布上的金色灵感球也可抢 +55 分</span>
            </div>
          </div>

          <div class="ws-board" data-ws-board></div>
        </div>
      </section>
    `;

    const practiceHost = this.mount.querySelector<HTMLElement>("[data-practice-stage]")!;
    const runnerCanvas = this.mount.querySelector<HTMLCanvasElement>("[data-runner-canvas]")!;
    const loadingMask = this.mount.querySelector<HTMLElement>("[data-practice-loading]")!;

    this.practiceScene = new PracticeScene(practiceHost, {
      onOrbClaim: (pts) => {
        if (!this.stealthRound) return;
        soundEngine.playPickup(2);
        const snap = this.stealthRound.claimBonus(pts, performance.now());
        this.paintStealth(snap);
      },
    });
    void this.practiceScene
      .load()
      .then(() => {
        loadingMask.hidden = true;
      })
      .catch(() => {
        loadingMask.textContent = "像素工位素材加载失败，请刷新重试";
      });

    this.runnerRenderer = new RunnerCanvasRenderer(runnerCanvas);

    this.mount.querySelectorAll<HTMLButtonElement>("[data-arcade-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.arcadeMode as ArcadeMode;
        if (next && next !== this.mode) this.switchMode(next);
      });
    });

    this.mount
      .querySelector("[data-input-mode-group]")
      ?.addEventListener("change", (e) => {
        const val = (e.target as HTMLInputElement).value as InputMode;
        if (val !== "hold" && val !== "toggle") return;
        this.pointerDownSlacking = false;
        this.inputMode = val;
        if (this.stealthRound) this.setSlacking(false);
        this.syncSlackBtnLabel();
      });

    this.mount.querySelector("[data-ws-start]")?.addEventListener("click", () => this.startRound());
    this.mount.querySelector("[data-overlay-start]")?.addEventListener("click", () => this.startRound());
    this.mount.querySelector("[data-ws-reset]")?.addEventListener("click", () => this.abortRound());
    this.mount.querySelector("[data-ws-orb]")?.addEventListener("click", () => this.triggerOrbHit());
    this.mount.querySelector("[data-receipt-retry]")?.addEventListener("click", () => {
      this.hideReceipt();
      this.startRound();
    });
    this.mount.querySelector("[data-receipt-close]")?.addEventListener("click", () => {
      this.hideReceipt();
      this.setOverlayVisible(true);
    });

    const slackBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-slack]");
    slackBtn?.addEventListener("pointerdown", () => {
      if (this.inputMode !== "hold") return;
      this.pointerDownSlacking = true;
      this.setSlacking(true);
    });
    const endSlack = () => {
      if (this.inputMode !== "hold" || !this.pointerDownSlacking) return;
      this.pointerDownSlacking = false;
      this.setSlacking(false);
    };
    slackBtn?.addEventListener("pointerup", endSlack);
    slackBtn?.addEventListener("pointerleave", endSlack);
    slackBtn?.addEventListener("pointercancel", endSlack);
    slackBtn?.addEventListener("click", () => {
      if (this.inputMode !== "toggle" || !this.stealthRound) return;
      this.setSlacking(!this.stealthRound.snapshot().slacking);
    });

    // 允许直接在像素工位画布上按住/切换摸鱼
    practiceHost.addEventListener("pointerdown", () => {
      if (this.mode !== "stealth" || !this.stealthRound) return;
      if (this.inputMode === "toggle") {
        this.setSlacking(!this.stealthRound.snapshot().slacking);
      } else {
        this.pointerDownSlacking = true;
        this.setSlacking(true);
      }
    });
    practiceHost.addEventListener("pointerup", endSlack);
    practiceHost.addEventListener("pointerleave", endSlack);
    practiceHost.addEventListener("pointercancel", endSlack);

    // 跑酷模式直接点击/滑动跑道
    runnerCanvas.addEventListener("pointerdown", (e) => {
      if (this.mode !== "runner") return;
      const rect = runnerCanvas.getBoundingClientRect();
      if (rect.width > 0) this.pointerNormX = (e.clientX - rect.left) / rect.width;
    });
    runnerCanvas.addEventListener("pointermove", (e) => {
      if (this.mode !== "runner" || !this.runnerRound) return;
      const rect = runnerCanvas.getBoundingClientRect();
      if (rect.width > 0) this.pointerNormX = (e.clientX - rect.left) / rect.width;
    });
    runnerCanvas.addEventListener("pointerleave", () => {
      this.pointerNormX = null;
    });

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);

    this.syncModeUI();
    this.lastTick = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private switchMode(next: ArcadeMode): void {
    soundEngine.playClick();
    if (this.isPlaying()) this.abortRound();
    this.hideReceipt();
    this.mode = next;
    this.stealthRound = null;
    this.runnerRound = null;
    this.keysPressed.left = false;
    this.keysPressed.right = false;
    this.pointerNormX = null;
    this.syncModeUI();
    this.setOverlayVisible(true);
  }

  private syncSlackBtnLabel(): void {
    const label = this.mount.querySelector<HTMLElement>("[data-slack-label]");
    if (!label) return;
    const snap = this.stealthRound?.snapshot();
    if (snap && snap.recovery > 0) {
      label.textContent = "整理工位中…";
      return;
    }
    if (this.inputMode === "toggle") {
      label.textContent = snap?.slacking ? "切换回代码屏" : "点击开始摸鱼";
    } else {
      label.textContent = snap?.slacking ? "松开回代码屏" : "按住摸鱼（或 Space）";
    }
  }

  private syncModeUI(): void {
    this.mount.querySelectorAll<HTMLButtonElement>("[data-arcade-mode]").forEach((btn) => {
      const selected = btn.dataset.arcadeMode === this.mode;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-selected", selected ? "true" : "false");
    });
    const practiceHost = this.mount.querySelector<HTMLElement>("[data-practice-stage]");
    const runnerCanvas = this.mount.querySelector<HTMLCanvasElement>("[data-runner-canvas]");
    const auxLabel = this.mount.querySelector<HTMLElement>("[data-ws-aux-label]");
    const overlayTitle = this.mount.querySelector<HTMLElement>("[data-overlay-title]");
    const overlayDesc = this.mount.querySelector<HTMLElement>("[data-overlay-desc]");
    const inputModeGroup = this.mount.querySelector<HTMLElement>("[data-input-mode-group]");
    const slackBtn = this.mount.querySelector<HTMLElement>("[data-ws-slack]");
    const orbBtn = this.mount.querySelector<HTMLElement>("[data-ws-orb]");
    const tip = this.mount.querySelector<HTMLElement>("[data-arcade-tip]");
    const bossText = this.mount.querySelector<HTMLElement>("[data-ws-boss-text]");
    const loadingMask = this.mount.querySelector<HTMLElement>("[data-practice-loading]");

    if (this.mode === "stealth") {
      if (practiceHost) practiceHost.hidden = false;
      if (runnerCanvas) runnerCanvas.hidden = true;
      if (loadingMask && this.practiceScene?.isReady()) loadingMask.hidden = true;
      if (auxLabel) auxLabel.textContent = "暂存分";
      if (overlayTitle) overlayTitle.textContent = "个人工位摸鱼 · 60 秒";
      if (overlayDesc) {
        overlayDesc.textContent =
          "按住空格或点击画布让像素马仔切换娱乐屏狂攒暂存分，看到金色灵感球点破抢 +55！听到牛老板走近立刻松手切回代码，1 秒后安全保分！";
      }
      if (inputModeGroup) inputModeGroup.hidden = false;
      if (slackBtn) slackBtn.hidden = false;
      if (orbBtn) orbBtn.hidden = false;
      if (tip) tip.textContent = "提示：点击画布金色灵感球或按 E 抢 +55 分 · 满 500 分领 +8 积分";
      if (bossText && !this.isPlaying()) {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>像素工位已就绪：点击开局开启 60 秒摸鱼挑战</span>`;
      }
      this.syncSlackBtnLabel();
    } else {
      if (practiceHost) practiceHost.hidden = true;
      if (runnerCanvas) runnerCanvas.hidden = false;
      if (loadingMask) loadingMask.hidden = true;
      if (auxLabel) auxLabel.textContent = "护盾 / 连击";
      if (overlayTitle) overlayTitle.textContent = "马仔接币冲刺 · 60 秒";
      if (overlayDesc) {
        overlayDesc.textContent =
          "控制像素马仔左右穿梭接住算力钻石、金色 SSR 核心与续命咖啡护盾，灵巧躲开 429 限流炸弹与牛老板查岗红线！";
      }
      if (inputModeGroup) inputModeGroup.hidden = true;
      if (slackBtn) slackBtn.hidden = true;
      if (orbBtn) orbBtn.hidden = true;
      if (tip) tip.textContent = "操作：键盘 A/D 或 ←/→，或在赛道区域移动鼠标 / 滑动触屏";
      if (bossText && !this.isPlaying()) {
        bossText.innerHTML = `${icon(Zap, 15)} <span>像素跑道已就绪：点击开始 60 秒接币挑战</span>`;
      }
    }
  }

  private setOverlayVisible(show: boolean): void {
    const overlay = this.mount.querySelector<HTMLElement>("[data-arcade-overlay]");
    if (overlay) overlay.hidden = !show;
  }

  private hideReceipt(): void {
    const modal = this.mount.querySelector<HTMLElement>("[data-receipt-modal]");
    if (modal) modal.hidden = true;
  }

  private showReceipt(snap: RoundSnapshot): void {
    const modal = this.mount.querySelector<HTMLElement>("[data-receipt-modal]");
    if (!modal) return;
    const score = Math.floor(snap.banked);
    const q = (sel: string) => modal.querySelector<HTMLElement>(sel);
    if (q("[data-receipt-score]")) q("[data-receipt-score]")!.textContent = String(score);
    if (q("[data-receipt-largest]")) q("[data-receipt-largest]")!.textContent = String(Math.floor(snap.largestBank));
    if (q("[data-receipt-banks]")) q("[data-receipt-banks]")!.textContent = `${snap.banks} 次`;
    if (q("[data-receipt-catches]")) q("[data-receipt-catches]")!.textContent = `${snap.catches} 次`;
    if (q("[data-receipt-verdict]")) {
      q("[data-receipt-verdict]")!.textContent =
        score >= 500
          ? "单局满 500 分达成！已上报并触发今日 +8 积分"
          : snap.catches > 0
            ? "被老板抓包了几回，下把盯紧走廊红光预警"
            : "稳健打工马仔 · 再冲一把上 500 分领积分";
    }
    modal.hidden = false;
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
    this.hideReceipt();
    this.setOverlayVisible(false);

    const now = performance.now();
    if (this.mode === "stealth") {
      this.runnerRound = null;
      this.practiceScene?.resetRound();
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
    if (this.mode !== "stealth" || !this.stealthRound || !this.practiceScene) return;
    const pts = this.practiceScene.hitOrb();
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
      const snap = this.stealthRound?.advance(now);
      if (snap) {
        this.paintStealth(snap);
        if (snap.phase === "finished" && !this.reportedCurrentRound) {
          this.finishStealthRound(snap);
        }
      }
      this.practiceScene?.render(now, snap);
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
          this.finishRunnerRound(snap.score);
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

  private finishStealthRound(snap: RoundSnapshot): void {
    this.reportedCurrentRound = true;
    const finalScore = Math.min(50_000, Math.max(0, Math.round(snap.banked)));
    if (finalScore >= 500) soundEngine.playWin("rare");
    this.showReceipt(snap);
    this.handlers.onRoundFinish(finalScore);
  }

  private finishRunnerRound(rawScore: number): void {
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
          ? `准备 ${Math.ceil(snap.countdown / 1000)}s`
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
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>准备倒计时中，像素工位马上上线…</span>`;
      } else if (snap.phase === "finished") {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>本局下班！保住分 ${Math.round(snap.banked)}（被抓 ${snap.catches} 次）</span>`;
      } else if (snap.phase === "aborted") {
        bossText.innerHTML = `<span>已结束本局挑战，最终得分 ${Math.round(snap.banked)} 分</span>`;
      } else if (snap.recovery > 0) {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>被牛老板抓个正着！停工整理工位 ${(snap.recovery / 1000).toFixed(1)}s</span>`;
      } else if (snap.boss === "warning") {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>脚步近了！${(snap.warningRemaining / 1000).toFixed(1)}s 后牛老板查岗</span>`;
      } else if (snap.boss === "inspecting") {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>牛老板就在工位旁！保持敲代码安全态！</span>`;
      } else {
        bossText.innerHTML = `${icon(ShieldCheck, 15)} <span>安全时段！切摸鱼屏叠倍率，记得点画布灵感球 +55 分</span>`;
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
    this.syncSlackBtnLabel();
    if (orbBtn) {
      orbBtn.disabled = !this.practiceScene?.getActiveOrb();
    }
    if (resetBtn) resetBtn.disabled = snap.phase !== "countdown" && snap.phase !== "playing";

    if (q("[data-ws-submeta]")) {
      q("[data-ws-submeta]")!.textContent = `已保分 ${snap.banks} 次 · 被抓损失 ${Math.round(snap.lost)} 分`;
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
        bossText.innerHTML = `${icon(Coffee, 15)} <span>咖啡超频磁吸护盾激活！自动吸取周围算力并抵消一次撞击</span>`;
      } else if (snap.stunMs > 0) {
        bossText.innerHTML = `${icon(AlertTriangle, 15)} <span>触发 429 限流减速！快避开红雷与牛老板红线！</span>`;
      } else {
        bossText.innerHTML = `${icon(Zap, 15)} <span>操纵像素马仔接钻石与金色 SSR 冲刺连击 · 避开 429 炸弹</span>`;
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

  private isOverlayModalOpen(): boolean {
    if (this.modalOpen) return true;
    if (typeof document === "undefined") return false;
    return Boolean(document.querySelector(".points-drawer, dialog[open]"));
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active || this.isOverlayModalOpen()) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (this.mode === "stealth") {
      if (e.code === "Space" && this.stealthRound && tag !== "BUTTON") {
        e.preventDefault();
        if (e.repeat) return;
        if (this.inputMode === "toggle") {
          this.setSlacking(!this.stealthRound.snapshot().slacking);
        } else {
          this.setSlacking(true);
        }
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
    if (this.isOverlayModalOpen()) {
      this.keysPressed.left = false;
      this.keysPressed.right = false;
      return;
    }
    if (this.mode === "stealth") {
      if (e.code === "Space" && this.stealthRound && this.inputMode === "hold") {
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
