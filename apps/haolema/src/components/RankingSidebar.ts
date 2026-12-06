import { ArrowRight, CheckCircle2, Coins, Disc3, RefreshCw, Trophy, User } from "lucide";
import { formatTokens } from "../core/runtime";
import type { AppState } from "../core/store";
import type { RankingPeriod } from "../types";
import { escapeHTML, icon } from "./icons";

const PERIODS: Array<{ id: RankingPeriod; label: string; title: string }> = [
  { id: "today", label: "日", title: "今日排行" },
  { id: "week", label: "周", title: "本周排行" },
  { id: "month", label: "月", title: "本月排行" },
];

export class RankingSidebar {
  private lastKey = "";

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onPeriodChange: (period: RankingPeriod) => void;
      onSelectRank: (rank: number) => void;
      onOpenWheel: () => void;
      onOpenPoints: () => void;
      onQuickCheckin: () => void;
      onRefresh: () => void;
    },
  ) {}

  render(state: Readonly<AppState>): void {
    const snap = state.ranking;
    const p = state.points;
    const ls = state.lotteryState;
    const renderKey = JSON.stringify([
      state.period,
      state.selectedRank,
      state.rankingLoading,
      state.rankingError,
      state.pointsLoading,
      state.bossHits,
      p?.balance,
      p?.checkedIn,
      p?.checkInEnabled,
      p?.checkInPoints,
      p?.needsActivation,
      ls?.remainingDraws,
      ls?.enabled,
      ls?.available,
      snap?.generatedAt,
      snap?.players.map((pl) => `${pl.rank}:${pl.tokens}:${pl.mode}`),
      snap?.currentUser?.rank,
      snap?.currentUser?.tokens,
    ]);
    if (renderKey === this.lastKey) return;
    this.lastKey = renderKey;

    const players = snap?.players ?? [];
    const cur = snap?.currentUser ?? null;
    const periodObj = PERIODS.find((x) => x.id === state.period) ?? PERIODS[1];

    const listRowsHtml =
      players.length === 0
        ? `<li class="ranking-empty">${
            state.rankingLoading ? "榜单同步中…" : "暂无符合周期的用量排行"
          }</li>`
        : players
            .map((player) => {
              const seat = String(player.rank).padStart(2, "0");
              return `
                <li class="rank-card ${state.selectedRank === player.rank ? "is-selected" : ""} ${
                  player.self ? "is-self" : ""
                }" data-rank="${player.rank}">
                  <button type="button" class="rank-select" aria-pressed="${
                    state.selectedRank === player.rank
                  }">
                    <span class="rank-medal">${seat}</span>
                    <span class="board-player">
                      <strong>${escapeHTML(player.name)}${
                        player.self ? '<small class="current-mark">我</small>' : ""
                      }</strong>
                      <span>${escapeHTML(player.state)} · ${escapeHTML(player.title)}</span>
                    </span>
                    <span class="board-tokens">${formatTokens(player.tokens)}</span>
                  </button>
                </li>
              `;
            })
            .join("");

    const canQuickCheckin = Boolean(p && !p.needsActivation && p.checkInEnabled && !p.checkedIn);
    const checkinLabel = !p || p.needsActivation
      ? "开通积分"
      : !p.checkInEnabled
        ? "积分账本"
        : p.checkedIn
          ? "已签到"
          : `签到 +${p.checkInPoints}`;

    const wheelSub =
      ls && ls.enabled && ls.available
        ? `余 ${ls.remainingDraws} 次`
        : "试玩 / 兑换";

    this.mount.innerHTML = `
      <aside class="side-panel" aria-label="算力排行榜">
        <header class="board-header">
          <div>
            <span class="board-eyebrow">${icon(Trophy, 13)} <span>${periodObj.title}</span></span>
            <h2>TOP <b>10</b></h2>
          </div>

          <div class="board-head-actions">
            <div class="period-pills" role="group" aria-label="统计周期">
              ${PERIODS.map(
                (item) => `<button type="button" class="period-pill ${
                  state.period === item.id ? "is-active" : ""
                }" data-period="${item.id}">${item.label}</button>`,
              ).join("")}
            </div>
            <button type="button" class="board-refresh ${
              state.rankingLoading ? "is-spinning" : ""
            }" data-refresh-board aria-label="刷新排行榜" title="刷新排行榜">
              ${icon(RefreshCw, 14)}
            </button>
          </div>

          <em class="source-loaded"><i aria-hidden="true"></i>Sub2API · ${
            state.rankingError ? "同步异常" : "已同步"
          }</em>
          <span class="board-sync">${snap?.activeUsers ?? 0} / 10 在榜</span>
        </header>

        <div class="board-summary">
          <span>全榜消耗<strong>${formatTokens(snap?.totalTokens ?? 0)}<small>Token</small></strong></span>
          <span>上榜门槛<strong>${formatTokens(snap?.top10ThresholdTokens ?? 0)}<small>Token</small></strong></span>
        </div>

        ${
          state.rankingError
            ? `<div class="sidebar-notice is-warn">${escapeHTML(state.rankingError)}</div>`
            : ""
        }

        <ol class="ranking board-list" aria-label="${periodObj.title} TOP 10">
          ${listRowsHtml}
        </ol>

        <section class="board-personal" aria-label="我的排名与积分">
          <div class="board-identity">
            ${icon(User, 15)}
            <div>
              <strong>${cur ? escapeHTML(cur.name) : "未登录"}</strong>
              <span>${
                cur
                  ? cur.rank
                    ? `当前第 ${cur.rank} 名${cur.inTop ? " · TOP 10" : ""}`
                    : "暂未进入 TOP 10"
                  : "登录后实时同步排位"
              }</span>
            </div>
            <b>${cur ? formatTokens(cur.tokens) : "-"}</b>
          </div>

          <div class="points-account points-compact">
            <div class="points-heading">
              <button type="button" class="points-heading-link" data-open-points>
                ${icon(Coins, 14)}
                <span>我的积分</span>
              </button>
              <span class="points-pats">摸老板 <b>${state.bossHits}</b> 次</span>
            </div>
            <div class="points-summary">
              <strong><span>${(p?.balance ?? 0).toLocaleString("zh-CN")}</span><small>PTS</small></strong>
              <button type="button" class="checkin-btn ${p?.checkedIn ? "is-done" : ""}" data-sidebar-checkin ${
                state.pointsLoading ? "disabled" : ""
              }>
                ${icon(CheckCircle2, 14)}
                <span>${checkinLabel}</span>
              </button>
            </div>
          </div>

          <div class="wheel-launcher-bar">
            <span class="wheel-entry-info">
              ${icon(Disc3, 15)}
              <span>幸运转盘<small>${escapeHTML(wheelSub)}</small></span>
            </span>
            <button type="button" class="wheel-open-btn" data-open-wheel>
              <span>开启</span>
              ${icon(ArrowRight, 13)}
            </button>
          </div>
        </section>
      </aside>
    `;

    this.mount.querySelectorAll<HTMLButtonElement>("[data-period]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.handlers.onPeriodChange(btn.dataset.period as RankingPeriod);
      });
    });
    this.mount.querySelector("[data-refresh-board]")?.addEventListener("click", () => {
      this.handlers.onRefresh();
    });
    this.mount.querySelectorAll<HTMLElement>("[data-rank]").forEach((row) => {
      row.addEventListener("click", () => {
        this.handlers.onSelectRank(Number(row.dataset.rank));
      });
    });
    this.mount.querySelector("[data-open-points]")?.addEventListener("click", () => {
      this.handlers.onOpenPoints();
    });
    this.mount.querySelector("[data-sidebar-checkin]")?.addEventListener("click", () => {
      if (canQuickCheckin) {
        this.handlers.onQuickCheckin();
      } else {
        this.handlers.onOpenPoints();
      }
    });
    this.mount.querySelector("[data-open-wheel]")?.addEventListener("click", () => {
      this.handlers.onOpenWheel();
    });
  }
}
