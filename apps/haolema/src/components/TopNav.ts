import { Coins, Gamepad2, Gift, Monitor, RefreshCw, Sparkles, Volume2, VolumeX } from "lucide";
import { formatTokens } from "../core/runtime";
import type { AppState } from "../core/store";
import type { AppTab } from "../types";
import { escapeHTML, icon } from "./icons";

export class TopNav {
  private lastKey = "";

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onTabChange: (tab: AppTab) => void;
      onTogglePoints: () => void;
      onToggleMute: () => void;
      onRefresh: () => void;
    },
  ) {}

  render(state: Readonly<AppState>): void {
    const p = state.points;
    const rewardPct =
      p && p.consumptionRewardEnabled
        ? Math.min(100, Math.round((p.pendingConsumptionMicros / 1_000_000) * 100))
        : -1;
    const costPerSpin = state.lotteryState?.costPoints ?? 100;
    const ptsBal = p?.balance ?? 0;
    const spinGap = Math.max(0, costPerSpin - ptsBal);
    const hasCheckinDot = Boolean(p && !p.needsActivation && p.checkInEnabled && !p.checkedIn);
    const completedQuests = state.engagement?.completedQuestCount ?? 0;
    const totalQuests = state.engagement?.totalQuestCount ?? 0;
    const totalTokens = state.ranking?.totalTokens ?? 0;
    const selfRank = state.ranking?.currentUser?.rank ?? 0;
    const renderKey = [
      state.activeTab,
      state.embedded ? "e1" : "e0",
      state.rankingLoading ? "1" : "0",
      ptsBal,
      p?.needsActivation ? "na" : "ok",
      hasCheckinDot ? "dot" : "nd",
      rewardPct,
      spinGap,
      state.soundMuted ? "m1" : "m0",
      state.lotteryState?.enabled ? "le" : "ld",
      completedQuests,
      totalQuests,
      totalTokens,
      selfRank,
    ].join("|");
    if (renderKey === this.lastKey) return;
    this.lastKey = renderKey;

    const tabs: Array<{ id: AppTab; label: string; glyph: string }> = [
      { id: "office", label: "赛博工位大厅", glyph: icon(Monitor, 16) },
      { id: "workstation", label: "摸鱼练兵场", glyph: icon(Gamepad2, 16) },
      { id: "lottery", label: "幸运扭蛋机", glyph: icon(Gift, 16) },
    ];

    const pointsLabel = p?.needsActivation
      ? "开通积分账户"
      : `${ptsBal} 积分`;

    const rebateBadge =
      p && p.consumptionRewardEnabled
        ? `<div class="nav-rebate-pill" title="API / 生图视频消费满 1 积分自动进账，零头微积分累计不丢失">
            ${icon(Sparkles, 14)}
            <span>消费返 ${p.consumptionPointsPerUsd}/$</span>
            <span class="nav-rebate-pct">${rewardPct}%</span>
          </div>`
        : "";

    const spinPill = !p?.needsActivation
      ? `<button type="button" class="nav-spin-pill ${spinGap === 0 ? "is-ready" : ""}" data-nav-tab="lottery" title="${spinGap === 0 ? "积分已够一抽，立即开扭！" : `距下一抽还差 ${spinGap} 积分`}">
          ${spinGap === 0 ? "可抽扭蛋!" : `差 ${spinGap} 分抽`}
        </button>`
      : "";

    const liveStrip = `
      <div class="nav-live-strip" aria-label="实时互动概览">
        <span class="nav-live-chip">
          <i class="nav-live-dot" aria-hidden="true"></i>
          <span>全站算力 <b>${formatTokens(totalTokens)}</b></span>
        </span>
        <span class="nav-live-chip">
          <span>我的排位 <b>${selfRank > 0 ? `#${selfRank}` : "待冲榜"}</b></span>
        </span>
        ${
          totalQuests > 0
            ? `<button type="button" class="nav-live-chip is-interactive" data-nav-tab="office" title="查看今日轻任务进度">
                <span>今日任务 <b>${completedQuests}/${totalQuests}</b></span>
              </button>`
            : ""
        }
      </div>
    `;

    this.mount.innerHTML = `
      <header class="top-nav ${state.embedded ? "is-embedded" : ""}">
        ${
          state.embedded
            ? ""
            : `<div class="nav-brand">
                <span class="nav-logo">OH!</span>
                <div class="nav-brand-text">
                  <strong>薅乐马 · 工位互动中心</strong>
                  <small>消费返利 · 每日任务 · 幸运扭蛋</small>
                </div>
              </div>`
        }
        <nav class="nav-tabs" aria-label="功能分区">
          ${tabs
            .map(
              (t) => `<button type="button" class="nav-tab ${
                state.activeTab === t.id ? "is-active" : ""
              }" data-nav-tab="${t.id}">
                ${t.glyph}<span>${escapeHTML(t.label)}</span>
              </button>`,
            )
            .join("")}
        </nav>
        ${liveStrip}
        <div class="nav-actions">
          ${rebateBadge}
          ${spinPill}
          <button type="button" class="nav-points-btn" data-toggle-points>
            ${icon(Coins, 16)}
            <span>${escapeHTML(pointsLabel)}</span>
            ${hasCheckinDot ? '<i class="nav-unread-dot" aria-label="今日待签到"></i>' : ""}
          </button>
          <button type="button" class="nav-refresh-btn" data-toggle-mute title="${state.soundMuted ? "开启音效" : "静音"}" aria-label="${state.soundMuted ? "开启音效" : "静音"}">
            ${state.soundMuted ? icon(VolumeX, 16) : icon(Volume2, 16)}
          </button>
          <button type="button" class="nav-refresh-btn ${
            state.rankingLoading ? "is-spinning" : ""
          }" data-refresh-all title="刷新榜单与积分" aria-label="刷新榜单与积分">
            ${icon(RefreshCw, 16)}
          </button>
        </div>
      </header>
    `;

    this.mount.querySelectorAll<HTMLButtonElement>("[data-nav-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.navTab as AppTab;
        this.handlers.onTabChange(target);
      });
    });
    this.mount.querySelector("[data-toggle-points]")?.addEventListener("click", () => {
      this.handlers.onTogglePoints();
    });
    this.mount.querySelector("[data-toggle-mute]")?.addEventListener("click", () => {
      this.handlers.onToggleMute();
    });
    this.mount.querySelector("[data-refresh-all]")?.addEventListener("click", () => {
      this.handlers.onRefresh();
    });
  }
}
