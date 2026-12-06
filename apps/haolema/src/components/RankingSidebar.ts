import { Coins, Gift, Trophy, User } from "lucide";
import { formatTokens } from "../core/runtime";
import type { AppState } from "../core/store";
import type { RankingPeriod } from "../types";
import { escapeHTML, icon } from "./icons";

const PERIODS: Array<{ id: RankingPeriod; label: string }> = [
  { id: "today", label: "今日" },
  { id: "week", label: "本周" },
  { id: "month", label: "本月" },
];

export class RankingSidebar {
  private lastKey = "";

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onPeriodChange: (period: RankingPeriod) => void;
      onSelectRank: (rank: number) => void;
      onGoLottery: () => void;
      onOpenPoints: () => void;
    },
  ) {}

  render(state: Readonly<AppState>): void {
    const snap = state.ranking;
    const renderKey = JSON.stringify([
      state.activeTab,
      state.period,
      state.selectedRank,
      state.rankingLoading,
      state.rankingError,
      state.points?.balance,
      state.points?.checkedIn,
      snap?.generatedAt,
      snap?.players.map((p) => `${p.rank}:${p.tokens}:${p.mode}`),
      snap?.currentUser?.rank,
      snap?.currentUser?.tokens,
    ]);
    if (renderKey === this.lastKey) return;
    this.lastKey = renderKey;

    const players = snap?.players ?? [];
    const cur = snap?.currentUser ?? null;

    const isLotteryTab = state.activeTab === "lottery";
    const ctaHtml = isLotteryTab
      ? `<button type="button" class="go-lottery-cta is-secondary" data-open-points-cta>
          ${icon(Coins, 16)}
          <span>积分账本 / 每日签到</span>
        </button>`
      : `<button type="button" class="go-lottery-cta" data-go-lottery>
          ${icon(Gift, 16)}
          <span>前往幸运扭蛋机抽奖</span>
        </button>`;

    this.mount.innerHTML = `
      <aside class="ranking-sidebar">
        <div class="sidebar-header">
          <div class="sidebar-title">${icon(Trophy, 16)} <span>算力风云榜</span></div>
          <div class="period-pills" role="group" aria-label="统计周期">
            ${PERIODS.map(
              (p) => `<button type="button" class="period-pill ${
                state.period === p.id ? "is-active" : ""
              }" data-period="${p.id}">${p.label}</button>`,
            ).join("")}
          </div>
        </div>

        <div class="sidebar-summary">
          <div><span>全站总耗量</span><strong>${formatTokens(snap?.totalTokens ?? 0)}</strong></div>
          <div><span>上榜席位</span><strong>${snap?.activeUsers ?? 0} / 10</strong></div>
        </div>

        ${
          state.rankingError
            ? `<div class="sidebar-notice is-warn">${escapeHTML(state.rankingError)}</div>`
            : ""
        }

        <div class="ranking-list">
          ${
            players.length === 0
              ? `<div class="ranking-empty">${
                  state.rankingLoading ? "榜单同步中…" : "暂无符合周期的用量排行"
                }</div>`
              : players
                  .map(
                    (player) => `<button type="button" class="ranking-row ${
                      state.selectedRank === player.rank ? "is-selected" : ""
                    } ${player.self ? "is-self" : ""}" data-rank="${player.rank}">
                      <span class="rank-badge rank-${player.rank <= 3 ? player.rank : "other"}">${player.rank}</span>
                      <div class="rank-info">
                        <div class="rank-name">${escapeHTML(player.name)} ${
                          player.self ? '<em class="self-tag">我</em>' : ""
                        }</div>
                        <div class="rank-sub">${escapeHTML(player.title)} · ${escapeHTML(
                          player.state,
                        )}</div>
                      </div>
                      <div class="rank-tokens">${formatTokens(player.tokens)}</div>
                    </button>`,
                  )
                  .join("")
          }
        </div>

        <div class="sidebar-footer">
          <div class="self-card">
            <div class="self-card-head">${icon(User, 15)} <span>我的排位</span></div>
            ${
              cur
                ? `<div class="self-card-body">
                    <span>${cur.rank ? `第 ${cur.rank} 名` : "暂未入榜"}</span>
                    <strong>${formatTokens(cur.tokens)} Tokens</strong>
                  </div>`
                : `<div class="self-card-body"><span>登录后实时同步本站排位</span></div>`
            }
          </div>
          ${ctaHtml}
        </div>
      </aside>
    `;

    this.mount.querySelectorAll<HTMLButtonElement>("[data-period]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.handlers.onPeriodChange(btn.dataset.period as RankingPeriod);
      });
    });
    this.mount.querySelectorAll<HTMLButtonElement>("[data-rank]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.handlers.onSelectRank(Number(btn.dataset.rank));
      });
    });
    this.mount.querySelector("[data-go-lottery]")?.addEventListener("click", () => {
      this.handlers.onGoLottery();
    });
    this.mount.querySelector("[data-open-points-cta]")?.addEventListener("click", () => {
      this.handlers.onOpenPoints();
    });
  }
}
