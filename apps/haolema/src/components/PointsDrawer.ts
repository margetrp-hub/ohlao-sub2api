import { CalendarCheck2, Coins, Sparkles, WandSparkles, X } from "lucide";
import { navigateHost } from "../core/runtime";
import type { AppState } from "../core/store";
import { escapeHTML, icon } from "./icons";

const ENTRY_TYPE_LABELS: Record<string, string> = {
  register: "开户奖励",
  check_in: "每日签到",
  checkin: "每日签到",
  invite: "邀请奖励",
  consumption_reward: "消费自动返积分",
  quest_reward: "每日任务 / 彩蛋奖励",
  points_redeem: "积分兑换",
  redemption: "积分兑换",
  lottery: "幸运转盘消耗",
  lottery_draw: "幸运转盘消耗",
  lottery_reward: "转盘返积分奖励",
  adjustment: "系统调账",
  manual: "系统调账",
  refund: "退款返还",
};

export class PointsDrawer {
  private lastKey = "";
  private isOpen = false;
  private opener: HTMLElement | null = null;
  private keydownHandler: ((evt: KeyboardEvent) => void) | null = null;

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onClose: () => void;
      onActivate: () => void;
      onCheckin: () => void;
    },
  ) {}

  private detachKeydown(): void {
    if (this.keydownHandler) {
      window.removeEventListener("keydown", this.keydownHandler);
      this.keydownHandler = null;
    }
  }

  destroy(): void {
    this.detachKeydown();
    this.opener = null;
    this.isOpen = false;
    this.lastKey = "";
    this.mount.innerHTML = "";
  }

  render(state: Readonly<AppState>): void {
    const p = state.points;
    const renderKey = JSON.stringify([
      state.pointsDrawerOpen,
      state.pointsLoading,
      state.pointsError,
      p?.balance,
      p?.checkedIn,
      p?.needsActivation,
      p?.consumptionRewardEnabled,
      p?.consumptionPointsPerUsd,
      p?.pendingConsumptionMicros,
      p?.entries.slice(0, 12).map((e) => `${e.id}:${e.points}`),
    ]);
    if (renderKey === this.lastKey) return;
    this.lastKey = renderKey;

    if (!state.pointsDrawerOpen) {
      this.detachKeydown();
      this.isOpen = false;
      this.opener = null;
      this.mount.innerHTML = "";
      return;
    }

    const justOpened = !this.isOpen;
    if (justOpened) {
      this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.isOpen = true;
    }

    const pendingMicros = p?.pendingConsumptionMicros ?? 0;
    const pct = Math.min(100, Math.round((pendingMicros / 1_000_000) * 100));
    const costPerDraw = state.lotteryState?.costPoints ?? 100;
    const bal = p?.balance ?? 0;
    const nextSpinPct = Math.min(100, Math.round((bal / Math.max(1, costPerDraw)) * 100));
    const nextSpinGap = Math.max(0, costPerDraw - bal);
    const estSpendUsd =
      p && p.consumptionRewardEnabled && p.consumptionPointsPerUsd > 0 && nextSpinGap > 0
        ? (nextSpinGap / p.consumptionPointsPerUsd).toFixed(2)
        : "";

    this.mount.innerHTML = `
      <div class="drawer-backdrop" data-close-drawer>
        <div class="points-drawer" role="dialog" aria-modal="true" aria-label="我的积分账本">
          <div class="drawer-header">
            <div class="drawer-title">${icon(Coins, 18)} <span>我的积分账户</span></div>
            <button type="button" class="drawer-close" data-close-drawer aria-label="关闭">${icon(
              X,
              18,
            )}</button>
          </div>

          <div class="drawer-body">
            ${
              state.pointsError
                ? `<div class="drawer-alert is-error">${escapeHTML(state.pointsError)}</div>`
                : ""
            }
            ${
              !p || p.needsActivation
                ? `<div class="activation-card">
                    <h4>尚未开通积分账户</h4>
                    <p>一键开通即可参与每日签到、消费自动返积分及幸运转盘。</p>
                    <button type="button" class="btn-primary" data-activate-points ${
                      state.pointsLoading ? "disabled" : ""
                    }>
                      ${state.pointsLoading ? "开通中…" : "立即免费开通积分账户"}
                    </button>
                  </div>`
                : `
                  <div class="balance-hero">
                    <div>
                      <span class="hero-label">可用积分余额</span>
                      <div class="hero-value">${p.balance}</div>
                    </div>
                    <button type="button" class="btn-checkin" data-checkin-points ${
                      p.checkedIn || !p.checkInEnabled || state.pointsLoading ? "disabled" : ""
                    }>
                      ${icon(CalendarCheck2, 16)}
                      <span>${
                        !p.checkInEnabled
                          ? "签到已关闭"
                          : p.checkedIn
                            ? "今日已签到"
                            : `签到领 +${p.checkInPoints} 分`
                      }</span>
                    </button>
                  </div>

                  <div class="rebate-card">
                    <div class="rebate-head">
                      <span>${icon(Sparkles, 15)} API / 生图消费返积分</span>
                      <strong class="${
                        p.consumptionRewardEnabled ? "is-on" : "is-off"
                      }">${p.consumptionRewardEnabled ? "已启用" : "未启用"}</strong>
                    </div>
                    ${
                      p.consumptionRewardEnabled
                        ? `<p class="rebate-desc">每消费 <b>$1.00</b> 自动累积 <b>${p.consumptionPointsPerUsd}</b> 积分，未满 1 分零头将持久保留。</p>
                           <div class="rebate-meter">
                             <div class="rebate-meter-bar" style="width:${pct}%"></div>
                           </div>
                           <div class="rebate-meta">
                             <span>待入账微积分：${pendingMicros.toLocaleString()} / 1,000,000</span>
                             <span>${pct}%</span>
                           </div>`
                        : `<p class="rebate-desc">当前站点尚未开启消费自动返积分，可通过每日签到与互动任务累积积分。</p>`
                    }
                    <div class="next-spin-box">
                      <div class="rebate-meta">
                        <span>${nextSpinGap === 0 ? "积分已满足单抽条件" : `距下一抽还差 ${nextSpinGap} 分${estSpendUsd ? `（约消费 $${estSpendUsd}）` : ""}`}</span>
                        <span>${nextSpinPct}%</span>
                      </div>
                      <div class="rebate-meter">
                        <div class="rebate-meter-bar is-accent" style="width:${nextSpinPct}%"></div>
                      </div>
                      <div class="drawer-cta-row">
                        <button type="button" class="btn-secondary btn-sm" data-go-studio>${icon(WandSparkles, 14)} 去 AI 创作台赚分</button>
                        <button type="button" class="btn-secondary btn-sm" data-go-purchase>去充值余额</button>
                      </div>
                    </div>
                  </div>

                  <div class="ledger-section">
                    <h4>近期积分流水</h4>
                    ${
                      p.entries.length === 0
                        ? `<div class="ledger-empty">暂无积分变更记录</div>`
                        : `<ul class="ledger-list">
                            ${p.entries
                              .map(
                                (e) => `<li class="ledger-item">
                                  <div class="ledger-main">
                                    <strong>${escapeHTML(
                                      ENTRY_TYPE_LABELS[e.type] ?? "积分变动",
                                    )}</strong>
                                    <small>${escapeHTML(e.note || e.referenceKey)}</small>
                                  </div>
                                  <div class="ledger-right">
                                    <span class="ledger-pts ${
                                      e.points >= 0 ? "is-plus" : "is-minus"
                                    }">${e.points >= 0 ? "+" : ""}${e.points}</span>
                                    <time>${escapeHTML(
                                      e.createdAt ? e.createdAt.slice(0, 16).replace("T", " ") : "",
                                    )}</time>
                                  </div>
                                </li>`,
                              )
                              .join("")}
                          </ul>`
                    }
                  </div>
                `
            }
          </div>
        </div>
      </div>
    `;

    this.detachKeydown();
    const closeAndRestore = () => {
      this.detachKeydown();
      this.isOpen = false;
      const opener = this.opener;
      this.opener = null;
      this.handlers.onClose();
      if (opener && opener.isConnected) opener.focus();
    };
    const onKeyDown = (evt: KeyboardEvent) => {
      if (evt.isComposing || evt.keyCode === 229) return;
      if (evt.key === "Escape") {
        evt.preventDefault();
        closeAndRestore();
      }
    };
    this.keydownHandler = onKeyDown;
    window.addEventListener("keydown", onKeyDown);

    this.mount.querySelectorAll<HTMLElement>("[data-close-drawer]").forEach((el) => {
      el.addEventListener("click", (evt) => {
        if (evt.target === el || el.tagName === "BUTTON") {
          closeAndRestore();
        }
      });
    });
    if (justOpened) {
      const firstFocusable = this.mount.querySelector<HTMLElement>('button[data-close-drawer], button, [tabindex]:not([tabindex="-1"])');
      firstFocusable?.focus();
    }
    this.mount.querySelector("[data-activate-points]")?.addEventListener("click", () => {
      this.handlers.onActivate();
    });
    this.mount.querySelector("[data-checkin-points]")?.addEventListener("click", () => {
      this.handlers.onCheckin();
    });
    this.mount.querySelector("[data-go-studio]")?.addEventListener("click", () => {
      navigateHost("/studio");
    });
    this.mount.querySelector("[data-go-purchase]")?.addEventListener("click", () => {
      navigateHost("/purchase");
    });
  }
}
