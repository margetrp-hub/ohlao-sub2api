import { ArrowUpRight, Coins, Gift, History, Megaphone, Rotate3d, RotateCcw, ShieldAlert, Sparkles, X } from "lucide";
import { escapeHTML, icon } from "../components/icons";
import { navigateHost } from "../core/runtime";
import { soundEngine } from "../core/sound";
import type { AppState } from "../core/store";
import type { GachaMachine } from "../engine/gacha/GachaMachine";

const LOTTERY_REASON_MESSAGES: Record<string, string> = {
  lottery_disabled: "当前奖池处于试玩休眠期，您可点击左侧「试玩转动」零消耗体验扭蛋手感",
  daily_limit_reached: "今日抽奖次数已达上限，请明日再来",
  daily_budget_exhausted: "今日全站奖池额度已派发完毕，明日自动恢复",
  insufficient_points: "当前可用积分不足，可通过每日签到、互动任务或 AI 创作累积积分",
  account_not_activated: "尚未开通积分账户，请先点击右上角免费开通",
};

/**
 * 将后端返回的扭蛋状态标识码转换为中文提示语；已含中文的提示原样保留。
 */
export function formatLotteryReason(reason?: string | null): string {
  const raw = String(reason ?? "").trim();
  if (!raw) {
    return "当前奖池暂处于试玩休眠模式，您可点击左侧「试玩转动」零消耗体验机器手感";
  }
  const normalized = raw.toLowerCase();
  if (LOTTERY_REASON_MESSAGES[normalized]) {
    return LOTTERY_REASON_MESSAGES[normalized];
  }
  if (/^[a-z0-9_.:-]+$/i.test(raw)) {
    return "当前奖池暂处于试玩休眠模式，您可点击左侧「试玩转动」零消耗体验机器手感";
  }
  return raw;
}

export class LotteryView {
  private machine: GachaMachine | null = null;
  private mounted = false;
  private drawing = false;
  private lastPanelKey = "";
  private lastWinnerKey = "";
  private lastModalKey = "";
  private revealedIndices = new Set<number>();
  private lastDrawModalId = "";
  private pendingResolve: (() => void) | null = null;

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onDraw: (count: 1 | 5) => Promise<void>;
      onOpenPoints: () => void;
      onCloseModal: () => void;
      onRedeem: (itemId: string) => Promise<void>;
    },
  ) {}

  setActive(active: boolean): void {
    this.machine?.setPaused(!active);
  }

  render(state: Readonly<AppState>): void {
    if (!this.mounted) {
      this.mounted = true;
      this.mount.innerHTML = `
        <section class="lottery-shell">
          <div class="winner-marquee" data-winner-marquee hidden></div>
          <div class="lottery-view">
            <div class="lottery-machine-panel">
              <div class="lottery-canvas-mount" data-gacha-mount>
                <div class="gacha-loading">三维扭蛋机加载中…</div>
              </div>
              <div class="lottery-machine-tools">
                <button type="button" class="btn-secondary" data-gacha-demo title="免费试玩转动（不扣积分）">
                  ${icon(Rotate3d, 15)} <span>免费试玩</span>
                </button>
                <button type="button" class="btn-secondary" data-gacha-reset>
                  ${icon(RotateCcw, 15)} <span>重置视角</span>
                </button>
              </div>
            </div>
            <div class="lottery-control-panel" data-lottery-panel></div>
          </div>
          <div data-lottery-modal-host></div>
        </section>
      `;
      this.mount.querySelector("[data-gacha-demo]")?.addEventListener("click", () => {
        this.machine?.playDemo();
      });
      this.mount.querySelector("[data-gacha-reset]")?.addEventListener("click", () => {
        this.machine?.resetView();
      });
      void this.bootMachine();
    }

    this.renderWinners(state);
    this.renderPanel(state);
    this.renderResultModal(state);
  }

  async playDrawAnimation(): Promise<void> {
    if (!this.machine) return;
    await new Promise<void>((resolve) => {
      this.pendingResolve = resolve;
      this.machine!.playDraw();
      window.setTimeout(() => {
        if (this.pendingResolve === resolve) {
          this.pendingResolve = null;
          resolve();
        }
      }, 3600);
    });
  }

  destroy(): void {
    this.machine?.destroy();
    this.machine = null;
    this.pendingResolve = null;
    this.mounted = false;
    this.lastPanelKey = "";
    this.lastWinnerKey = "";
    this.lastModalKey = "";
    this.revealedIndices.clear();
    this.mount.innerHTML = "";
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
          ${isUsd ? "🎉" : "✨"} <b>${escapeHTML(w.playerName)}</b> 抽中 <strong>${escapeHTML(w.prizeLabel)}</strong>
        </span>`;
      })
      .join("");
    el.innerHTML = `
      <div class="winner-label">${icon(Megaphone, 14)} <span>欧皇喜报</span></div>
      <div class="winner-track">
        <div class="winner-marquee-inner">${chips}${chips}</div>
      </div>
    `;
  }

  private async bootMachine(): Promise<void> {
    const mountEl = this.mount.querySelector<HTMLElement>("[data-gacha-mount]");
    if (!mountEl) return;
    const { GachaMachine } = await import("../engine/gacha/GachaMachine");
    if (!this.mounted) return;
    this.machine = new GachaMachine(mountEl, () => {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve?.();
    });
  }

  private renderPanel(state: Readonly<AppState>): void {
    const ls = state.lotteryState;
    const eng = state.engagement;
    const pts = state.points?.balance ?? ls?.points ?? 0;
    const panelKey = JSON.stringify([
      this.drawing,
      state.lotteryLoading,
      state.lotteryError,
      state.redeemBusyId,
      pts,
      state.points?.needsActivation,
      ls?.enabled,
      ls?.available,
      ls?.reason,
      ls?.todayDraws,
      ls?.remainingDraws,
      ls?.missStreak,
      ls?.costPoints,
      ls?.fiveDrawCostPoints,
      state.lastDraw?.drawId,
      state.lotteryHistory.slice(0, 6).map((h) => h.id),
      eng?.redeemEnabled,
      eng?.redeemAvailable,
      eng?.redeemRemainingToday,
      eng?.redeemItems?.length,
    ]);
    if (panelKey === this.lastPanelKey) return;
    this.lastPanelKey = panelKey;

    const panel = this.mount.querySelector<HTMLElement>("[data-lottery-panel]");
    if (!panel) return;

    const available = Boolean(ls?.enabled && ls?.available);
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

    panel.innerHTML = `
      <div class="lottery-header-card">
        <div class="lottery-title-row">
          <h2>${icon(Gift, 20)} 幸运扭蛋池</h2>
          <span class="lottery-badge ${available ? "is-open" : "is-closed"}">
            ${available ? "真实额度奖池开启中" : "试玩模式 / 奖池休眠"}
          </span>
        </div>

        <div class="lottery-stat-grid">
          <div class="stat-box">
            <span>可用积分</span>
            <strong>${pts}</strong>
          </div>
          <div class="stat-box">
            <span>今日剩余次数</span>
            <strong>${ls ? `${ls.remainingDraws} / ${ls.dailyLimit}` : "-"}</strong>
          </div>
          <div class="stat-box">
            <span>连续未中保底</span>
            <strong>${ls ? (ls.pityThreshold > 0 ? `${ls.missStreak} / ${ls.pityThreshold}` : "未开启") : "-"}</strong>
          </div>
        </div>

        ${
          state.points?.needsActivation
            ? `<div class="lottery-notice is-warn">
                ${icon(Coins, 16)}
                <span>您尚未开通积分账户，请先点右上角免费开通积分账户再参与抽奖。</span>
                <button type="button" class="link-btn" data-open-pts>立即开通</button>
              </div>`
              : !available
                ? `<div class="lottery-notice is-info">
                    ${icon(ShieldAlert, 16)}
                    <span>${escapeHTML(formatLotteryReason(ls?.reason))}</span>
                  </div>`
                : ""
        }

        ${
          state.lotteryError
            ? `<div class="lottery-notice is-warn">${icon(ShieldAlert, 16)} <span>${escapeHTML(
                state.lotteryError,
              )}</span></div>`
            : ""
        }

        <div class="lottery-actions">
          <button type="button" class="btn-primary draw-btn" data-draw="1" ${
            singleDisabled ? "disabled" : ""
          }>
            <span class="draw-title">${this.drawing ? "抽取结算中…" : "单抽一次"}</span>
            <small>消耗 ${ls?.costPoints ?? "-"} 积分</small>
          </button>
          <button type="button" class="btn-five-draw draw-btn" data-draw="5" ${
            fiveDisabled ? "disabled" : ""
          }>
            <span class="draw-title">${this.drawing ? "抽取结算中…" : "五连豪抽"}</span>
            <small>消耗 ${ls?.fiveDrawCostPoints ?? "-"} 积分</small>
          </button>
        </div>

        ${
          ls && pts < ls.costPoints && !state.points?.needsActivation
            ? `<div class="next-spin-inline">
                <div class="rebate-meta">
                  <span>还差 <b>${ls.costPoints - pts}</b> 积分即可再抽一次</span>
                  <button type="button" class="link-btn" data-go-studio-inline>去 AI 创作台赚分 →</button>
                </div>
                <div class="rebate-meter">
                  <div class="rebate-meter-bar is-accent" style="width:${Math.min(100, Math.round((pts / Math.max(1, ls.costPoints)) * 100))}%"></div>
                </div>
              </div>`
            : ""
        }
      </div>

      ${
        eng && eng.redeemEnabled && eng.redeemItems?.length
          ? `<div class="lottery-redeem-card">
              <div class="redeem-head">
                <div>
                  <h3>${icon(Coins, 16)} 确定性积分直兑余额</h3>
                  <small>今日已兑 ${eng.redeemTodayCount} / ${eng.redeemDailyLimit} 次 · 与奖池共用全站预算</small>
                </div>
                ${
                  !eng.redeemAvailable
                    ? `<span class="lottery-badge is-closed">当前分站未开放</span>`
                    : ""
                }
              </div>
              <div class="redeem-grid">
                ${eng.redeemItems
                  .map((item) => {
                    const disabled =
                      !eng.redeemAvailable ||
                      Boolean(state.points?.needsActivation) ||
                      eng.redeemRemainingToday <= 0 ||
                      pts < item.cost_points ||
                      Boolean(state.redeemBusyId);
                    const busy = state.redeemBusyId === item.id;
                    return `<div class="redeem-item">
                      <div>
                        <strong>${escapeHTML(item.label)}</strong>
                        <small>${escapeHTML(item.detail || `+$${Number(item.reward_usd ?? 0).toFixed(2)} 账户余额`)}</small>
                      </div>
                      <button type="button" class="btn-secondary btn-sm" data-redeem-id="${escapeHTML(item.id)}" ${disabled ? "disabled" : ""}>
                        ${busy ? "兑换中…" : `${item.cost_points} 积分兑换`}
                      </button>
                    </div>`;
                  })
                  .join("")}
              </div>
            </div>`
          : ""
      }

      ${
        lastDraw
          ? `<div class="lottery-result-card">
              <div class="result-head">
                ${icon(Sparkles, 16)}
                <strong>本次开盒结果（${lastDraw.drawCount} 连抽）</strong>
                ${
                  lastDraw.rewardUsd > 0
                    ? `<span class="result-usd">+$${lastDraw.rewardUsd.toFixed(2)} 已实时到账</span>`
                    : ""
                }
                ${
                  lastDraw.rewardPoints > 0
                    ? `<span class="result-pts">+${lastDraw.rewardPoints} 积分</span>`
                    : ""
                }
              </div>
              <div class="result-chips">
                ${lastDraw.results
                  .map(
                    (r) => `<div class="result-chip kind-${escapeHTML(r.kind)}">
                      <strong>${escapeHTML(r.label)}</strong>
                      <small>${escapeHTML(r.detail || "")}</small>
                    </div>`,
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

      ${
        ls && ls.prizes.length > 0
          ? `<div class="lottery-pool-card">
              <h3>奖池与公开概率</h3>
              <div class="pool-grid">
                ${ls.prizes
                  .map(
                    (pz) => `<div class="pool-item kind-${escapeHTML(pz.kind)}">
                      <div class="pool-top">
                        <strong>${escapeHTML(pz.label)}</strong>
                        <span>${Number(pz.probabilityPercent ?? 0).toFixed(1)}%</span>
                      </div>
                      <small>${escapeHTML(pz.detail || "")} ${
                        pz.dailyStock > 0 ? `· 日限 ${pz.dailyStock} 份` : ""
                      }</small>
                    </div>`,
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }

      <div class="lottery-history-card">
        <h3>${icon(History, 16)} 我的近期开盒记录</h3>
        ${
          state.lotteryHistory.length === 0
            ? `<div class="history-empty">暂无抽奖记录，快去拧动扭蛋吧！</div>`
            : `<ul class="history-list">
                ${state.lotteryHistory
                  .map(
                    (h) => `<li>
                      <div>
                        <strong>${h.drawCount} 抽</strong>
                        <small>${escapeHTML(
                          h.results.map((r) => r.label).join(" / "),
                        )}</small>
                      </div>
                      <div class="history-meta">
                        <span>-${h.costPoints} 分</span>
                        ${h.rewardUsd > 0 ? `<b class="win-usd">+$${h.rewardUsd.toFixed(2)}</b>` : ""}
                        ${h.rewardPoints > 0 ? `<b class="win-pts">+${h.rewardPoints} 分</b>` : ""}
                      </div>
                    </li>`,
                  )
                  .join("")}
              </ul>`
        }
      </div>
    `;

    panel.querySelectorAll<HTMLButtonElement>("[data-draw]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (this.drawing) return;
        const count = Number(btn.dataset.draw) === 5 ? 5 : 1;
        this.drawing = true;
        this.renderPanel(state);
        try {
          await Promise.all([this.handlers.onDraw(count), this.playDrawAnimation()]);
        } finally {
          this.drawing = false;
          this.renderPanel(state);
        }
      });
    });

    panel.querySelector("[data-open-pts]")?.addEventListener("click", () => {
      this.handlers.onOpenPoints();
    });
    panel.querySelector("[data-go-studio-inline]")?.addEventListener("click", () => {
      navigateHost("/studio");
    });
    panel.querySelectorAll<HTMLButtonElement>("[data-redeem-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.redeemId;
        if (id) void this.handlers.onRedeem(id);
      });
    });
  }

  private renderResultModal(state: Readonly<AppState>): void {
    const host = this.mount.querySelector<HTMLElement>("[data-lottery-modal-host]");
    if (!host) return;
    const draw = state.lastDraw;
    if (!state.lotteryModalOpen || !draw) {
      if (this.lastModalKey !== "") {
        this.lastModalKey = "";
        host.innerHTML = "";
      }
      return;
    }

    if (draw.drawId !== this.lastDrawModalId) {
      this.lastDrawModalId = draw.drawId;
      this.revealedIndices.clear();
      if (draw.drawCount === 1) {
        this.revealedIndices.add(0);
      }
      const tier = draw.rewardUsd >= 1 ? "ssr" : draw.rewardUsd > 0 || draw.rewardPoints > 0 ? "rare" : "common";
      soundEngine.playWin(tier);
    }

    const modalKey = `${draw.drawId}|${Array.from(this.revealedIndices).sort().join(",")}`;
    if (modalKey === this.lastModalKey) return;
    this.lastModalKey = modalKey;

    const isSSR = draw.rewardUsd >= 1;
    const hasBalance = draw.rewardUsd > 0;
    const allRevealed = this.revealedIndices.size >= draw.results.length;

    host.innerHTML = `
      <div class="lottery-modal-backdrop" data-close-lottery-modal>
        <div class="lottery-modal ${isSSR ? "is-ssr" : hasBalance ? "is-rare" : ""}" role="dialog" aria-modal="true" aria-label="扭蛋开奖结果">
          <div class="lottery-modal-head">
            <div>
              <span class="modal-eyebrow">${isSSR ? "✨ SSR 欧皇爆发" : hasBalance ? "🎉 恭喜出金" : "🎁 开盒完成"}</span>
              <h3>${draw.drawCount === 5 ? "五连豪抽开盒结算" : "幸运扭蛋结果"}</h3>
            </div>
            <button type="button" class="drawer-close" data-close-lottery-modal aria-label="关闭">${icon(X, 18)}</button>
          </div>

          ${
            hasBalance
              ? `<div class="modal-balance-banner">
                  <strong>已实时入账账户余额 +$${draw.rewardUsd.toFixed(2)}</strong>
                  <span>可直接用于 AI 生图、视频创作或任意 API 模型调用</span>
                </div>`
              : ""
          }

          <div class="modal-cards-grid ${draw.results.length === 1 ? "is-single" : ""}">
            ${draw.results
              .map((r, idx) => {
                const open = this.revealedIndices.has(idx);
                const tierCls = r.kind === "balance" ? (r.value >= 1 ? "tier-ssr" : "tier-rare") : r.kind === "points" ? "tier-pts" : "tier-empty";
                return `<button type="button" class="reveal-card ${open ? "is-open" : "is-sealed"} ${tierCls}" data-reveal-idx="${idx}">
                  ${
                    open
                      ? `<span class="reveal-kind">${r.kind === "balance" ? "真实余额" : r.kind === "points" ? "积分回血" : "谢谢参与"}</span>
                         <strong>${escapeHTML(r.label)}</strong>
                         <small>${escapeHTML(r.detail || "")}</small>`
                      : `<span class="reveal-seal">?</span>
                         <strong>点击翻开扭蛋 #${idx + 1}</strong>`
                  }
                </button>`;
              })
              .join("")}
          </div>

          <div class="lottery-modal-foot">
            ${
              !allRevealed
                ? `<button type="button" class="btn-accent" data-reveal-all>一键全部翻开</button>`
                : ""
            }
            ${
              hasBalance
                ? `<button type="button" class="btn-primary" data-modal-studio>立即去 AI 创作台 →</button>`
                : ""
            }
            <button type="button" class="btn-secondary" data-close-lottery-modal>收起</button>
          </div>
        </div>
      </div>
    `;

    host.querySelectorAll<HTMLElement>("[data-close-lottery-modal]").forEach((el) => {
      el.addEventListener("click", (evt) => {
        if (evt.target === el || el.tagName === "BUTTON") {
          this.handlers.onCloseModal();
        }
      });
    });
    host.querySelectorAll<HTMLButtonElement>("[data-reveal-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.revealIdx);
        if (!this.revealedIndices.has(idx)) {
          this.revealedIndices.add(idx);
          const item = draw.results[idx];
          soundEngine.playWin(item?.kind === "balance" ? (item.value >= 1 ? "ssr" : "rare") : "common");
          this.renderResultModal(state);
        }
      });
    });
    host.querySelector("[data-reveal-all]")?.addEventListener("click", () => {
      draw.results.forEach((_, idx) => this.revealedIndices.add(idx));
      soundEngine.playWin(isSSR ? "ssr" : hasBalance ? "rare" : "common");
      this.renderResultModal(state);
    });
    host.querySelector("[data-modal-studio]")?.addEventListener("click", () => {
      this.handlers.onCloseModal();
      navigateHost("/studio");
    });
  }
}
