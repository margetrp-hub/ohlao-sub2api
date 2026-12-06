import { AlertTriangle, Award, Coffee, Play, RotateCcw, ShieldCheck, Trophy } from "lucide";
import { soundEngine } from "../core/sound";
import type { AppState } from "../core/store";
import { escapeHTML, icon } from "../components/icons";
import { SlackRound, type RoundSnapshot } from "../practice/rules";

export class WorkstationView {
  private round: SlackRound | null = null;
  private timer: number | undefined;
  private bestScore = 0;
  private mounted = false;
  private reportedCurrentRound = false;
  private lastBossState = "";
  private lastBoardSig = "";

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onRoundFinish: (score: number) => void;
    },
  ) {}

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
          <div>${icon(Trophy, 15)} <strong>本周摸鱼手速榜（本站隔离）</strong></div>
          <span class="ws-quest-pill ${clearedToday ? "is-done" : ""}">
            ${icon(Award, 13)} ${clearedToday ? "今日 500 分达标奖励 +8 积分已领取" : "单局安全入账满 500 分即领 +8 积分"}
          </span>
        </div>
        ${
          list.length === 0
            ? `<div class="ws-board-empty-card">
                <strong>本周摸鱼手速榜暂虚席以待</strong>
                <p>按住空格或绿键开始 60 秒隐蔽摸鱼挑战，单局安全入账满 <b>500</b> 分即可领取 <b>+8</b> 积分并登榜留名。</p>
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
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.round = null;
    this.mounted = false;
    this.mount.innerHTML = "";
  }

  private renderShell(): void {
    this.mount.innerHTML = `
      <section class="workstation-view">
        <div class="ws-card">
          <div class="ws-head">
            <div>
              <h2>摸鱼手速练兵场</h2>
              <p>演练规则：按住「开始摸鱼」攒分，老板预警闪烁时立刻松手切回工作即可安全入账！本场成绩仅作趣味练兵，不改写真实积分账本。</p>
            </div>
            <div class="ws-best">历史最高分：<strong data-ws-best>${Math.round(this.bestScore)}</strong></div>
          </div>

          <div class="ws-tactical-bay">
            <div class="ws-boss-banner" data-ws-boss data-state="away">
              <span class="ws-radar-ring" aria-hidden="true"></span>
              <span class="ws-boss-copy" data-ws-boss-text>${icon(ShieldCheck, 17)} <span>准备就绪，点击下方按钮开始 60 秒挑战</span></span>
              <span class="ws-hotkey-hint">快捷键 <kbd>Space</kbd> 按住攒分 / 松手切屏</span>
            </div>

            <div class="ws-metrics">
              <div class="ws-metric"><span>已安全入账</span><strong data-ws-banked>0</strong></div>
              <div class="ws-metric"><span>当前悬浮分</span><strong data-ws-pending>0</strong></div>
              <div class="ws-metric"><span>连击倍率</span><strong data-ws-mult>x1.0</strong></div>
              <div class="ws-metric"><span>剩余时间</span><strong data-ws-time>60.0s</strong></div>
            </div>

            <div class="ws-buffer-row">
              <div class="ws-bank-bar-wrap">
                <div class="ws-bank-bar" data-ws-bankbar style="width:0%"></div>
              </div>
              <div class="ws-submeta" data-ws-submeta>切屏缓冲 1.0 秒即可安全锁定分数</div>
            </div>

            <div class="ws-controls">
              <button type="button" class="btn-primary ws-btn-start" data-ws-start>
                ${icon(Play, 16)} <span>开始新一轮</span>
              </button>
              <button type="button" class="btn-slack" data-ws-slack disabled>
                ${icon(Coffee, 16)} <span>按住摸鱼（或按住空格）</span>
              </button>
              <button type="button" class="btn-secondary" data-ws-reset disabled>
                ${icon(RotateCcw, 16)} <span>中止</span>
              </button>
            </div>
          </div>
          <div class="ws-board" data-ws-board></div>
        </div>
      </section>
    `;

    this.mount.querySelector("[data-ws-start]")?.addEventListener("click", () => this.startRound());
    this.mount.querySelector("[data-ws-reset]")?.addEventListener("click", () => this.abortRound());

    const slackBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-slack]");
    slackBtn?.addEventListener("pointerdown", () => this.setSlacking(true));
    slackBtn?.addEventListener("pointerup", () => this.setSlacking(false));
    slackBtn?.addEventListener("pointerleave", () => this.setSlacking(false));
    slackBtn?.addEventListener("pointercancel", () => this.setSlacking(false));
    slackBtn?.addEventListener("contextmenu", (e) => e.preventDefault());

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.code !== "Space" || !this.round) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "BUTTON" || tag === "INPUT" || tag === "TEXTAREA") return;
    e.preventDefault();
    this.setSlacking(true);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (e.code !== "Space" || !this.round) return;
    this.setSlacking(false);
  };

  private startRound(): void {
    if (this.timer) window.clearInterval(this.timer);
    soundEngine.playClick();
    this.reportedCurrentRound = false;
    this.lastBossState = "";
    this.round = new SlackRound(performance.now());
    this.timer = window.setInterval(() => {
      if (!this.round) return;
      const snap = this.round.advance(performance.now());
      this.paint(snap);
      if (snap.phase === "finished" || snap.phase === "aborted") {
        window.clearInterval(this.timer);
        this.timer = undefined;
        if (snap.phase === "finished" && !this.reportedCurrentRound) {
          this.reportedCurrentRound = true;
          const finalScore = Math.round(snap.banked);
          if (finalScore >= 500) soundEngine.playWin("rare");
          this.handlers.onRoundFinish(finalScore);
        }
      }
    }, 50);
    this.paint(this.round.snapshot());
  }

  private setSlacking(active: boolean): void {
    if (!this.round) return;
    this.paint(this.round.setSlacking(active, performance.now()));
  }

  private abortRound(): void {
    if (!this.round) return;
    const snap = this.round.abort(performance.now());
    if (this.timer) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
    this.paint(snap);
  }

  private paint(snap: RoundSnapshot): void {
    if (!this.mounted) return;
    if (snap.banked > this.bestScore) {
      this.bestScore = snap.banked;
      const bestEl = this.mount.querySelector("[data-ws-best]");
      if (bestEl) bestEl.textContent = String(Math.round(this.bestScore));
    }

    const q = (sel: string) => this.mount.querySelector<HTMLElement>(sel);
    const startBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-start]");
    const slackBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-slack]");
    const resetBtn = this.mount.querySelector<HTMLButtonElement>("[data-ws-reset]");

    if (q("[data-ws-banked]")) q("[data-ws-banked]")!.textContent = String(Math.round(snap.banked));
    if (q("[data-ws-pending]")) q("[data-ws-pending]")!.textContent = String(Math.round(snap.pending));
    if (q("[data-ws-mult]")) q("[data-ws-mult]")!.textContent = `x${snap.multiplier.toFixed(1)}`;
    if (q("[data-ws-time]")) {
      q("[data-ws-time]")!.textContent =
        snap.phase === "countdown"
          ? `准备 ${(snap.countdown / 1000).toFixed(1)}s`
          : `${(snap.remaining / 1000).toFixed(1)}s`;
    }
    if (q("[data-ws-bankbar]")) {
      q("[data-ws-bankbar]")!.style.width = `${Math.round(snap.bankProgress * 100)}%`;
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
        bossText.innerHTML = `${icon(ShieldCheck, 16)} <span>倒计时中，马上开始…</span>`;
      } else if (snap.phase === "finished") {
        bossText.innerHTML = `${icon(ShieldCheck, 16)} <span>本轮结束！安全得分 ${Math.round(snap.banked)}（被抓 ${snap.catches} 次）</span>`;
      } else if (snap.phase === "aborted") {
        bossText.innerHTML = `<span>已中止本轮演练，最终安全入账 ${Math.round(snap.banked)} 分</span>`;
      } else if (snap.recovery > 0) {
        bossText.innerHTML = `${icon(AlertTriangle, 16)} <span>被牛老板抓个正着！停工整顿 ${(snap.recovery / 1000).toFixed(1)}s</span>`;
      } else if (snap.boss === "warning") {
        bossText.innerHTML = `${icon(AlertTriangle, 16)} <span>注意！老板脚步声接近 (${(snap.warningRemaining / 1000).toFixed(1)}s 后巡视)</span>`;
      } else if (snap.boss === "inspecting") {
        bossText.innerHTML = `${icon(AlertTriangle, 16)} <span>老板正在身后巡场！千万别松懈工作！</span>`;
      } else {
        bossText.innerHTML = `${icon(ShieldCheck, 16)} <span>老板在喝茶，安全！</span>`;
      }
    }

    if (startBtn) startBtn.disabled = snap.phase === "countdown" || snap.phase === "playing";
    if (slackBtn) {
      slackBtn.disabled = snap.phase !== "playing" || snap.recovery > 0;
      slackBtn.classList.toggle("is-slacking", snap.slacking);
    }
    if (resetBtn) resetBtn.disabled = snap.phase !== "countdown" && snap.phase !== "playing";

    if (q("[data-ws-submeta]")) {
      q("[data-ws-submeta]")!.textContent = `已入账 ${snap.banks} 次 · 被抓损失 ${Math.round(snap.lost)} 分`;
    }
  }
}
