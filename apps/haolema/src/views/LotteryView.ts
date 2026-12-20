import { Coins, History, Megaphone, RotateCw, ShieldAlert, Sparkles, X } from "lucide";
import {
  attachCraftDitherBackdrop,
  bindDualSpringSegmented,
  bindSpotlightSurface,
  renderSlotCounterHtml,
  syncSlotCounter,
} from "../components/craftPrimitives";
import { escapeHTML, icon } from "../components/icons";
import { navigateHost } from "../core/runtime";
import { soundEngine } from "../core/sound";
import type { AppState } from "../core/store";
import {
  buildWheelSegments,
  FALLBACK_WHEEL_SEGMENTS,
  LuckyWheelCanvas,
  resolveTargetSegmentIndex,
} from "../engine/wheel/LuckyWheelCanvas";
import type { LotteryDrawResponse } from "../types";

const LOTTERY_REASON_MESSAGES: Record<string, string> = {
  lottery_disabled: "当前奖池处于试玩休眠期，您可点击「免费试玩」零消耗体验转盘手感",
  daily_limit_reached: "今日抽奖次数已达上限，请明日再来",
  daily_budget_exhausted: "今日全站奖池额度已派发完毕，明日自动恢复",
  insufficient_points: "当前可用积分不足，可通过每日签到、互动任务或 AI 创作累积积分",
  account_not_activated: "尚未开通积分账户，请先开通积分账户再参与抽奖",
};

/**
 * 将后端返回的抽奖状态标识码转换为中文提示语；已含中文的提示原样保留。
 */
export function formatLotteryReason(reason?: string | null): string {
  const raw = String(reason ?? "").trim();
  if (!raw) {
    return "当前奖池暂处于试玩休眠模式，您可点击「免费试玩」零消耗体验转盘手感";
  }
  const normalized = raw.toLowerCase();
  if (LOTTERY_REASON_MESSAGES[normalized]) {
    return LOTTERY_REASON_MESSAGES[normalized];
  }
  if (/^[a-z0-9_.:-]+$/i.test(raw)) {
    return "当前奖池暂处于试玩休眠模式，您可点击「免费试玩」零消耗体验转盘手感";
  }
  return raw;
}

type WheelSubTab = "pool" | "redeem" | "history";

export class LotteryView {
  private wheel: LuckyWheelCanvas | null = null;
  private dialogEl: HTMLDialogElement | null = null;
  private subTab: WheelSubTab = "pool";
  private mounted = false;
  private drawing = false;
  private demoMode = false;
  private demoResultText = "";
  private lastThemeRev = -1;
  private lastWinnerKey = "";
  private lastRailKey = "";
  private lastPrizesSig = "";
  private latestState: Readonly<AppState> | null = null;
  private ditherHandle: { destroy: () => void } | null = null;
  private stopSpotlight: (() => void) | null = null;
  private stopSubTabs: (() => void) | null = null;

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onDraw: (count: 1 | 5) => Promise<LotteryDrawResponse | null>;
      onOpenPoints: () => void;
      onClose: () => void;
      onRedeem: (itemId: string) => Promise<void>;
    },
  ) {}

  setSubTab(tab: WheelSubTab): void {
    if (this.subTab === tab) return;
    this.subTab = tab;
    this.lastRailKey = "";
    if (this.mounted && this.latestState) {
      this.renderRail(this.latestState);
    }
  }

  render(state: Readonly<AppState>): void {
    this.latestState = state;
    if (!this.mounted) {
      this.mounted = true;
      this.mount.innerHTML = `
        <dialog class="pearl-wheel-dialog" data-wheel-dialog aria-labelledby="wheel-modal-title">
          <div class="wheel-modal-shell ui-spotlight" data-wheel-shell>
            <div class="wheel-dither-bg" data-wheel-dither aria-hidden="true"></div>
            <header class="wheel-modal-header">
              <div class="wheel-header-title">
                <span class="wheel-eyebrow">OH! / LUCKY WHEEL</span>
                <div class="wheel-title-row">
                  <h2 id="wheel-modal-title">幸运转盘</h2>
                  <span class="lottery-badge" data-wheel-badge>奖池同步中</span>
                </div>
              </div>
              <button type="button" class="wheel-close-btn" data-wheel-close aria-label="关闭幸运转盘">
                ${icon(X, 16)}
              </button>
            </header>

            <div class="winner-marquee" data-winner-marquee hidden></div>

            <div class="wheel-modal-body">
              <div class="wheel-left-col">
                <div class="wheel-stage">
                  <canvas data-wheel-canvas width="800" height="800"></canvas>
                </div>
                <button type="button" class="wheel-demo-btn" data-wheel-demo>
                  ${icon(RotateCw, 14)}
                  <span>免费试玩转动（零消耗）</span>
                </button>
              </div>

              <div class="wheel-rail" data-wheel-rail></div>
            </div>
          </div>
        </dialog>
      `;

      this.dialogEl = this.mount.querySelector<HTMLDialogElement>("[data-wheel-dialog]");
      const shellEl = this.mount.querySelector<HTMLElement>("[data-wheel-shell]");
      const ditherHost = this.mount.querySelector<HTMLElement>("[data-wheel-dither]");
      if (shellEl) {
        this.stopSpotlight = bindSpotlightSurface(shellEl);
      }
      if (ditherHost) {
        this.ditherHandle = attachCraftDitherBackdrop(ditherHost, {
          mode: "halftone",
          intensity: 0.24,
          paused: true,
          pointerTarget: shellEl,
        });
      }
      const canvas = this.mount.querySelector<HTMLCanvasElement>("[data-wheel-canvas]");
      if (canvas) {
        this.wheel = new LuckyWheelCanvas(canvas, () => {
          void this.triggerCenterAction();
        });
      }

      this.mount.querySelector("[data-wheel-close]")?.addEventListener("click", () => {
        if (!this.drawing && !this.wheel?.isSpinning()) {
          this.handlers.onClose();
        }
      });
      this.dialogEl?.addEventListener("click", (e) => {
        if (e.target === this.dialogEl && !this.drawing && !this.wheel?.isSpinning()) {
          this.handlers.onClose();
        }
      });
      this.dialogEl?.addEventListener("cancel", (e) => {
        e.preventDefault();
        if (!this.drawing && !this.wheel?.isSpinning()) {
          this.handlers.onClose();
        }
      });
      this.mount.querySelector("[data-wheel-demo]")?.addEventListener("click", () => {
        void this.playDemoSpin();
      });
    }

    if (this.dialogEl) {
      if (state.wheelOpen && !this.dialogEl.open) {
        this.dialogEl.showModal();
        this.wheel?.redraw();
      } else if (!state.wheelOpen && this.dialogEl.open && !this.drawing) {
        this.dialogEl.close();
      }
    }

    if (state.themeRevision !== this.lastThemeRev) {
      this.lastThemeRev = state.themeRevision;
      this.wheel?.redraw();
    }

    const prizes = state.lotteryState?.prizes ?? [];
    const prizesSig = JSON.stringify(
      prizes.map((p) => `${p.id}:${p.kind}:${p.label}:${p.value}:${p.durationHours ?? 0}`),
    );
    if (this.wheel && prizesSig !== this.lastPrizesSig) {
      this.lastPrizesSig = prizesSig;
      this.wheel.setSegments(buildWheelSegments(prizes));
    }

    this.renderWinners(state);
    this.renderRail(state);
  }

  destroy(): void {
    this.stopSubTabs?.();
    this.stopSubTabs = null;
    this.stopSpotlight?.();
    this.stopSpotlight = null;
    this.ditherHandle?.destroy();
    this.ditherHandle = null;
    this.wheel?.destroy();
    this.wheel = null;
    if (this.dialogEl?.open) this.dialogEl.close();
    this.dialogEl = null;
    this.mounted = false;
    this.lastWinnerKey = "";
    this.lastRailKey = "";
    this.lastPrizesSig = "";
    this.mount.innerHTML = "";
  }

  private async triggerCenterAction(): Promise<void> {
    if (this.drawing || this.wheel?.isSpinning()) return;
    const singleBtn = this.mount.querySelector<HTMLButtonElement>('[data-draw="1"]');
    if (singleBtn && !singleBtn.disabled) {
      singleBtn.click();
    } else {
      await this.playDemoSpin();
    }
  }

  private async playDemoSpin(): Promise<void> {
    if (!this.wheel || this.drawing || this.wheel.isSpinning()) return;
    const segs = this.wheel.getSegments();
    const targetIdx = Math.floor(Math.random() * segs.length);
    this.demoMode = true;
    this.demoResultText = "转盘试玩旋转中…";
    this.lastRailKey = "";
    this.updateDemoRailOnly();

    await this.wheel.spinToSegment(targetIdx, 4, 1750);
    const landed = segs[targetIdx] ?? FALLBACK_WHEEL_SEGMENTS[0];
    soundEngine.playWin(landed.kind === "empty" ? "common" : "rare");
    this.demoMode = false;
    this.demoResultText = `试玩落点：${landed.main}（${landed.sub} · 零积分消耗）`;
    this.lastRailKey = "";
    this.updateDemoRailOnly();
  }

  private updateDemoRailOnly(): void {
    const box = this.mount.querySelector<HTMLElement>("[data-wheel-result-box]");
    if (!box) return;
    box.innerHTML = `
      <span class="wheel-result-kicker">试玩预览</span>
      <strong class="${this.demoMode ? "" : "is-win"}">${escapeHTML(this.demoResultText)}</strong>
      <small>不扣减真实积分 · 点击「单抽」或「五连抽」即可真实结算</small>
    `;
  }

  private renderWinners(state: Readonly<AppState>): void {
    const el = this.mount.querySelector<HTMLElement>("[data-winner-marquee]");
    if (!el) return;
    const winners = state.winners ?? [];
    const wKey = winners.map((w) => w.id).join(",");
    if (wKey === this.lastWinnerKey) return;
    this.lastWinnerKey = wKey;
    if (winners.length === 0) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    const chips = winners
      .map((w) => {
        const isUsd = w.rewardUsd > 0;
        return `<span class="winner-chip ${isUsd ? "is-usd" : ""}">
          ${icon(Sparkles, 12)} <b>${escapeHTML(w.playerName)}</b> 抽中 <strong>${escapeHTML(w.prizeLabel)}</strong>
        </span>`;
      })
      .join("");
    el.innerHTML = `
      <div class="winner-label">${icon(Megaphone, 13)} <span>欧皇喜报</span></div>
      <div class="winner-track">
        <div class="winner-marquee-inner">${chips}${chips}</div>
      </div>
    `;
  }

  private renderRail(state: Readonly<AppState>): void {
    const ls = state.lotteryState;
    const eng = state.engagement;
    const pts = state.points?.balance ?? ls?.points ?? 0;
    const available = Boolean(ls?.enabled && ls?.available);

    const badge = this.mount.querySelector<HTMLElement>("[data-wheel-badge]");
    if (badge) {
      if (state.authRequired) {
        badge.className = "lottery-badge is-auth";
        badge.textContent = "未登录 · 试玩预览";
      } else if (state.featureDisabled) {
        badge.className = "lottery-badge is-closed";
        badge.textContent = "当前站点未开启";
      } else {
        badge.className = `lottery-badge ${available ? "is-open" : "is-closed"}`;
        badge.textContent = available ? "真实额度奖池开启中" : "试玩模式 / 奖池休眠";
      }
    }

    const demoBtn = this.mount.querySelector<HTMLButtonElement>("[data-wheel-demo]");
    if (demoBtn) {
      demoBtn.disabled = this.drawing || Boolean(this.wheel?.isSpinning());
      demoBtn.classList.toggle("is-featured", !available);
    }

    const railKey = JSON.stringify([
      this.drawing,
      this.demoMode,
      this.demoResultText,
      this.subTab,
      state.authRequired,
      state.featureDisabled,
      state.featureDisabledMessage,
      state.lotteryLoading,
      state.lotteryError,
      state.redeemBusyId,
      pts,
      state.points?.needsActivation,
      ls?.enabled,
      ls?.available,
      ls?.reason,
      ls?.remainingDraws,
      ls?.dailyLimit,
      ls?.missStreak,
      ls?.pityThreshold,
      ls?.costPoints,
      ls?.fiveDrawCostPoints,
      state.lastDraw?.drawId,
      state.lotteryHistory.slice(0, 6).map((h) => h.id),
      eng?.redeemEnabled,
      eng?.redeemAvailable,
      eng?.redeemTodayCount,
      eng?.redeemDailyLimit,
      eng?.redeemRemainingToday,
      eng?.redeemItems?.length,
    ]);
    if (railKey === this.lastRailKey) return;
    this.lastRailKey = railKey;

    const rail = this.mount.querySelector<HTMLElement>("[data-wheel-rail]");
    if (!rail) return;

    const singleDisabled =
      this.drawing ||
      !available ||
      Boolean(state.points?.needsActivation) ||
      pts < (ls?.costPoints ?? 999999) ||
      (ls?.remainingDraws ?? 0) < 1;
    const fiveDisabled =
      this.drawing ||
      !available ||
      Boolean(state.points?.needsActivation) ||
      pts < (ls?.fiveDrawCostPoints ?? 999999) ||
      (ls?.remainingDraws ?? 0) < 5;

    const lastDraw = state.lastDraw;
    let resultBoxHtml = `
      <span class="wheel-result-kicker">奖池说明</span>
      <strong>${available ? "转动转盘或点击中心轴盖开始" : "可先免费试玩体验转盘手感"}</strong>
      <small>${
        ls && ls.pityThreshold > 0
          ? `连续 ${ls.missStreak} / ${ls.pityThreshold} 次未中触发保底必中`
          : "中奖额度实时入账，可直接用于 API 与创作台"
      }</small>
    `;

    if (this.drawing) {
      resultBoxHtml = `
        <span class="wheel-result-kicker">运行状态</span>
        <strong>转盘旋转结算中…</strong>
        <small>等待指针落定揭示本次奖项</small>
      `;
    } else if (this.demoResultText) {
      resultBoxHtml = `
        <span class="wheel-result-kicker">试玩预览</span>
        <strong class="is-win">${escapeHTML(this.demoResultText)}</strong>
        <small>零积分消耗 · 正式抽奖将实时结算奖品</small>
      `;
    } else if (lastDraw) {
      const chips = lastDraw.results
        .map(
          (r) => `<span class="wheel-chip ${r.kind === "empty" ? "is-muted" : "is-win"}">${escapeHTML(
            r.label,
          )}</span>`,
        )
        .join("");
      const passWins = lastDraw.results.filter((r) => r.kind === "subscription_pass");
      const rewardParts: string[] = [];
      if (passWins.length > 0) {
        const totalHours = passWins.reduce((acc, p) => acc + (p.durationHours || 0), 0);
        const gName = passWins[0].groupName || "专属分组";
        rewardParts.push(`已解锁「${gName}」+${totalHours} 小时`);
      }
      if (lastDraw.rewardUsd > 0) {
        rewardParts.push(`+$${lastDraw.rewardUsd.toFixed(2)} 已实时到账账户余额`);
      }
      if (lastDraw.rewardPoints > 0) {
        rewardParts.push(`已返还 +${lastDraw.rewardPoints} 积分`);
      }
      const rewardLine = rewardParts.length > 0 ? rewardParts.join(" · ") : "再接再厉，保底进度已累计";
      resultBoxHtml = `
        <div class="wheel-res-head">
          <span class="wheel-result-kicker">${lastDraw.drawCount === 5 ? "五连开奖结果" : "本次结果"}</span>
          ${
            lastDraw.rewardUsd > 0
              ? `<button type="button" class="link-btn" data-modal-studio>去创作台 →</button>`
              : ""
          }
        </div>
        <div class="wheel-chips">${chips}</div>
        <small>${escapeHTML(rewardLine)}</small>
      `;
    }

    const redeemAvailable = Boolean(eng?.redeemEnabled && eng.redeemItems?.length);

    let subBodyHtml = "";
    if (this.subTab === "pool") {
      subBodyHtml =
        ls && ls.prizes.length > 0
          ? `<div class="wheel-pool-grid">
              ${ls.prizes
                .map(
                  (pz) => `<div class="wheel-pool-item kind-${escapeHTML(pz.kind)}">
                    <div>
                      <strong>${escapeHTML(pz.label)}</strong>
                      <small>${escapeHTML(pz.detail || "")}</small>
                    </div>
                    <span>${Number(pz.probabilityPercent ?? 0).toFixed(1)}%</span>
                  </div>`,
                )
                .join("")}
            </div>`
          : `<div class="wheel-sub-empty">奖池概率配置同步中</div>`;
    } else if (this.subTab === "redeem") {
      subBodyHtml = redeemAvailable
        ? `<div class="wheel-redeem-list">
            ${eng!.redeemItems
              .map((item) => {
                const disabled =
                  !eng!.redeemAvailable ||
                  Boolean(state.points?.needsActivation) ||
                  eng!.redeemRemainingToday <= 0 ||
                  pts < item.cost_points ||
                  Boolean(state.redeemBusyId);
                const busy = state.redeemBusyId === item.id;
                const isPass = item.kind === "subscription_pass";
                const fallbackDesc = isPass
                  ? `+${item.duration_hours || 0} 小时 · ${item.group_name || "专属分组"}（免余额畅用）`
                  : `+$${Number(item.reward_usd ?? 0).toFixed(2)} 账户余额`;
                return `<div class="wheel-redeem-row">
                  <div>
                    <strong>${escapeHTML(item.label)}</strong>
                    <small>${escapeHTML(item.detail || fallbackDesc)}</small>
                  </div>
                  <button type="button" class="wheel-exchange-btn" data-redeem-id="${escapeHTML(item.id)}" ${disabled ? "disabled" : ""}>
                    ${busy ? "兑换中…" : `${item.cost_points} 积分`}
                  </button>
                </div>`;
              })
              .join("")}
          </div>`
        : `<div class="wheel-sub-empty">当前站点暂未开放积分直兑礼包</div>`;
    } else {
      subBodyHtml =
        state.lotteryHistory.length > 0
          ? `<ul class="wheel-history-list">
              ${state.lotteryHistory
                .slice(0, 8)
                .map(
                  (h) => `<li>
                    <div>
                      <strong>${h.drawCount} 抽</strong>
                      <small>${escapeHTML(h.results.map((r) => r.label).join(" / "))}</small>
                    </div>
                    <div class="wheel-hist-right">
                      <span>-${h.costPoints}分</span>
                      ${h.rewardUsd > 0 ? `<b class="is-usd">+$${h.rewardUsd.toFixed(2)}</b>` : ""}
                      ${h.rewardPoints > 0 ? `<b class="is-pts">+${h.rewardPoints}分</b>` : ""}
                      ${
                        h.results.some((r) => r.kind === "subscription_pass")
                          ? `<b class="is-usd">+${h.results
                              .filter((r) => r.kind === "subscription_pass")
                              .reduce((a, b) => a + (b.durationHours || 0), 0)}h 专属</b>`
                          : ""
                      }
                    </div>
                  </li>`,
                )
                .join("")}
            </ul>`
          : `<div class="wheel-sub-empty">暂无抽奖记录</div>`;
    }

    this.stopSubTabs?.();
    this.stopSubTabs = null;

    rail.innerHTML = `
      <div class="wheel-balances">
        <div class="wheel-bal-card">
          <span>可用积分</span>
          <strong>${renderSlotCounterHtml("wheel-pts", pts)}<small>PTS</small></strong>
        </div>
        <div class="wheel-bal-card">
          <span>今日剩余</span>
          <strong>${
            ls
              ? `${renderSlotCounterHtml("wheel-rem", ls.remainingDraws)}<small>/ ${ls.dailyLimit} 次</small>`
              : `<b>-</b><small>/ - 次</small>`
          }</strong>
        </div>
        <div class="wheel-bal-card">
          <span>未中保底</span>
          <strong>${
            ls
              ? `${renderSlotCounterHtml("wheel-miss", ls.missStreak)}<small>/ ${ls.pityThreshold > 0 ? ls.pityThreshold : "-"}</small>`
              : `<b>-</b><small>/ -</small>`
          }</strong>
        </div>
      </div>

      ${
        state.authRequired
          ? `<div class="lottery-notice is-info">
              ${icon(Coins, 15)}
              <span>当前未登录，可先免费试玩；登录后即可使用积分抽奖与直兑。</span>
              <button type="button" class="link-btn" data-go-login>前往登录</button>
            </div>`
          : state.featureDisabled
            ? `<div class="lottery-notice is-info">
                ${icon(ShieldAlert, 15)}
                <span>${escapeHTML(state.featureDisabledMessage || "当前站点未开启幸运转盘与积分直兑功能。")}</span>
              </div>`
            : !state.authRequired && state.points?.needsActivation === true
              ? `<div class="lottery-notice is-warn">
                  ${icon(Coins, 15)}
                  <span>尚未开通积分账户，开通后即可每日签到与抽奖。</span>
                  <button type="button" class="link-btn" data-open-pts>立即开通</button>
                </div>`
              : !available
                ? `<div class="lottery-notice is-info">
                    ${icon(ShieldAlert, 15)}
                    <span>${escapeHTML(formatLotteryReason(ls?.reason))}</span>
                  </div>`
                : ""
      }

      ${
        state.lotteryError && !state.authRequired && !state.featureDisabled
          ? `<div class="lottery-notice is-warn">${icon(ShieldAlert, 15)} <span>${escapeHTML(
              state.lotteryError,
            )}</span></div>`
          : ""
      }

      <div class="wheel-actions ${!available ? "is-dormant" : ""}">
        <button type="button" class="wheel-spin-primary" data-draw="1" ${singleDisabled ? "disabled" : ""}>
          <span>${this.drawing ? "结算中…" : "单抽一次"}</span>
          <small>消耗 ${ls?.costPoints ?? "-"} 积分</small>
        </button>
        <button type="button" class="wheel-spin-secondary" data-draw="5" ${fiveDisabled ? "disabled" : ""}>
          <span>${this.drawing ? "结算中…" : "五连抽"}</span>
          <small>消耗 ${ls?.fiveDrawCostPoints ?? "-"} 积分</small>
        </button>
      </div>

      <div class="wheel-result-box" data-wheel-result-box aria-live="polite">
        ${resultBoxHtml}
      </div>

      <div class="wheel-sub-section">
        <div class="wheel-sub-tabs" role="tablist" aria-label="奖池与积分直兑">
          <button type="button" role="tab" aria-selected="${this.subTab === "pool" ? "true" : "false"}" class="wheel-sub-tab ${this.subTab === "pool" ? "is-active" : ""}" data-wheel-sub="pool">奖池概率</button>
          <button type="button" role="tab" aria-selected="${this.subTab === "redeem" ? "true" : "false"}" class="wheel-sub-tab ${this.subTab === "redeem" ? "is-active" : ""}" data-wheel-sub="redeem">
            ${icon(Coins, 12)} 积分直兑
          </button>
          <button type="button" role="tab" aria-selected="${this.subTab === "history" ? "true" : "false"}" class="wheel-sub-tab ${this.subTab === "history" ? "is-active" : ""}" data-wheel-sub="history">
            ${icon(History, 12)} 近期记录
          </button>
        </div>
        <div class="wheel-sub-body" role="tabpanel">${subBodyHtml}</div>
      </div>
    `;

    const subTabsEl = rail.querySelector<HTMLElement>(".wheel-sub-tabs");
    if (subTabsEl) {
      this.stopSubTabs = bindDualSpringSegmented(subTabsEl, ".wheel-sub-tab.is-active");
    }
    syncSlotCounter(rail.querySelector<HTMLElement>('[data-slot-id="wheel-pts"]'), pts);
    if (ls) {
      syncSlotCounter(rail.querySelector<HTMLElement>('[data-slot-id="wheel-rem"]'), ls.remainingDraws);
      syncSlotCounter(rail.querySelector<HTMLElement>('[data-slot-id="wheel-miss"]'), ls.missStreak);
    }

    rail.querySelectorAll<HTMLButtonElement>("[data-draw]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const count = Number(btn.dataset.draw) === 5 ? 5 : 1;
        void this.handleRealDraw(count, state);
      });
    });

    rail.querySelectorAll<HTMLButtonElement>("[data-wheel-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.subTab = btn.dataset.wheelSub as WheelSubTab;
        this.lastRailKey = "";
        this.renderRail(this.latestState ?? state);
      });
    });

    rail.querySelector("[data-open-pts]")?.addEventListener("click", () => {
      this.handlers.onOpenPoints();
    });

    rail.querySelector("[data-go-login]")?.addEventListener("click", () => {
      this.handlers.onClose();
      navigateHost("/login");
    });

    rail.querySelector("[data-modal-studio]")?.addEventListener("click", () => {
      this.handlers.onClose();
      navigateHost("/studio");
    });

    rail.querySelectorAll<HTMLButtonElement>("[data-redeem-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.redeemId;
        if (id) void this.handlers.onRedeem(id);
      });
    });
  }

  private async handleRealDraw(count: 1 | 5, state: Readonly<AppState>): Promise<void> {
    if (this.drawing || this.wheel?.isSpinning()) return;
    this.drawing = true;
    this.demoMode = false;
    this.demoResultText = "";
    this.lastRailKey = "";
    this.renderRail(state);

    try {
      const resp = await this.handlers.onDraw(count);
      if (resp && this.wheel) {
        const segs = buildWheelSegments(resp.state?.prizes ?? state.lotteryState?.prizes);
        this.wheel.setSegments(segs);
        const targetIdx = resolveTargetSegmentIndex(segs, resp.results);
        await this.wheel.spinToSegment(targetIdx, count === 1 ? 5 : 4, count === 1 ? 2100 : 1750);
        const tier =
          resp.rewardUsd >= 1
            ? "ssr"
            : resp.rewardUsd > 0 || resp.rewardPoints > 0
              ? "rare"
              : "common";
        soundEngine.playWin(tier);
      }
    } finally {
      this.drawing = false;
      this.lastRailKey = "";
      this.renderRail(this.latestState ?? state);
    }
  }
}
