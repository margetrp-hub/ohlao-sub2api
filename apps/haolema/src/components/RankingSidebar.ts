import { ArrowRight, CheckCircle2, Coins, Disc3, RefreshCw, Trophy, User } from "lucide";
import { formatTokens, navigateHost, resolveCanvasThemePalette } from "../core/runtime";
import type { AppState } from "../core/store";
import type { RankingPeriod } from "../types";
import {
  attachCraftDitherBackdrop,
  bindDualSpringSegmented,
  bindSpotlightSurface,
  renderSlotCounterHtml,
  syncSlotCounter,
} from "./craftPrimitives";
import { escapeHTML, icon } from "./icons";

const PERIODS: Array<{ id: RankingPeriod; label: string; title: string }> = [
  { id: "today", label: "日", title: "今日排行" },
  { id: "week", label: "周", title: "本周排行" },
  { id: "month", label: "月", title: "本月排行" },
];

export class RankingSidebar {
  private lastKey = "";
  private mounted = false;
  private disposeSpring: (() => void) | null = null;
  private disposeHeroSpot: (() => void) | null = null;
  private ditherHandle: ReturnType<typeof attachCraftDitherBackdrop> = null;
  private latestState: Readonly<AppState> | null = null;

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
    this.latestState = state;
    const snap = state.ranking;
    const p = state.points;
    const ls = state.lotteryState;
    const renderKey = JSON.stringify([
      state.period,
      state.selectedRank,
      state.rankingLoading,
      state.rankingError,
      state.authRequired,
      state.featureDisabled,
      state.featureDisabledMessage,
      state.pointsLoading,
      state.bossHits,
      state.palette,
      state.theme,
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

    if (!this.mounted) {
      this.mounted = true;
      this.mount.innerHTML = `
        <aside class="side-panel" aria-label="算力排行榜">
          <span class="ui-lens hlm-panel-lens" aria-hidden="true"></span>
          <header class="board-header">
            <div>
              <span class="board-eyebrow">${icon(Trophy, 13)} <span data-period-title>本周排行</span></span>
              <h2>TOP <b>10</b></h2>
            </div>

            <div class="board-head-actions">
              <div class="period-pills" role="group" aria-label="统计周期" data-period-group>
                ${PERIODS.map(
                  (item) => `<button type="button" class="period-pill" data-period="${item.id}" aria-pressed="${
                    state.period === item.id ? "true" : "false"
                  }">${item.label}</button>`,
                ).join("")}
              </div>
              <button type="button" class="board-refresh" data-refresh-board aria-label="刷新排行榜" title="刷新排行榜">
                ${icon(RefreshCw, 14)}
              </button>
            </div>

            <em class="source-loaded"><i aria-hidden="true"></i><span data-sync-source>Sub2API · 已同步</span></em>
            <span class="board-sync" data-board-sync>0 / 10 在榜</span>
          </header>

          <div class="board-summary">
            <span>全榜消耗<strong data-total-tokens>0<small>Token</small></strong></span>
            <span>上榜门槛<strong data-threshold-tokens>0<small>Token</small></strong></span>
          </div>

          <div class="sidebar-notice is-warn" data-ranking-err hidden></div>

          <ol class="ranking board-list" data-board-list aria-label="算力排行榜 TOP 10"></ol>

          <section class="board-personal" aria-label="我的排名与积分">
            <div class="board-identity" data-board-identity></div>

            <div class="points-account points-compact ui-spotlight" data-points-hero>
              <span class="ui-lens hlm-panel-lens" aria-hidden="true"></span>
              <div class="points-dither-bg" data-points-dither aria-hidden="true"></div>
              <div class="points-hero-inner">
                <div class="points-heading">
                  <button type="button" class="points-heading-link" data-open-points>
                    ${icon(Coins, 14)}
                    <span>我的积分</span>
                  </button>
                  <span class="points-pats">摸老板 <b data-boss-hits>0</b> 次</span>
                </div>
                <div class="points-summary">
                  <strong class="points-bal-wrap" data-points-slot-host>${renderSlotCounterHtml("sidebar-pts", p?.balance ?? 0)}<small>PTS</small></strong>
                  <button type="button" class="checkin-btn" data-sidebar-checkin>
                    ${icon(CheckCircle2, 14)}
                    <span data-checkin-label>签到</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="wheel-launcher-bar">
              <span class="wheel-entry-info">
                ${icon(Disc3, 15)}
                <span>幸运转盘<small data-wheel-sub>试玩 / 兑换</small></span>
              </span>
              <button type="button" class="wheel-open-btn" data-open-wheel>
                <span>开启</span>
                ${icon(ArrowRight, 13)}
              </button>
            </div>
          </section>
        </aside>
      `;

      const periodGroup = this.mount.querySelector<HTMLElement>("[data-period-group]");
      if (periodGroup) {
        this.disposeSpring = bindDualSpringSegmented(periodGroup, '[aria-pressed="true"]');
      }

      const heroCard = this.mount.querySelector<HTMLElement>("[data-points-hero]");
      if (heroCard) {
        this.disposeHeroSpot = bindSpotlightSurface(heroCard);
      }

      const ditherHost = this.mount.querySelector<HTMLElement>("[data-points-dither]");
      if (ditherHost) {
        const pal = resolveCanvasThemePalette();
        this.ditherHandle = attachCraftDitherBackdrop(ditherHost, {
          mode: pal.palette === "wasteland-industrial" ? "bayer" : "halftone",
          color: pal.primary,
          intensity: 0.24,
          paused: true,
          pointerTarget: heroCard,
        });
      }

      this.mount.querySelectorAll<HTMLButtonElement>("[data-period]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.handlers.onPeriodChange(btn.dataset.period as RankingPeriod);
        });
      });
      this.mount.querySelector("[data-refresh-board]")?.addEventListener("click", () => {
        this.handlers.onRefresh();
      });
      this.mount.querySelector("[data-open-points]")?.addEventListener("click", () => {
        this.handlers.onOpenPoints();
      });
      this.mount.querySelector("[data-sidebar-checkin]")?.addEventListener("click", () => {
        const curState = this.latestState;
        if (curState?.authRequired) {
          navigateHost("/login");
          return;
        }
        if (curState?.featureDisabled) return;
        const ptsObj = curState?.points;
        const canQuick = Boolean(
          ptsObj && !ptsObj.needsActivation && ptsObj.checkInEnabled && !ptsObj.checkedIn,
        );
        if (canQuick) {
          this.handlers.onQuickCheckin();
        } else {
          this.handlers.onOpenPoints();
        }
      });
      this.mount.addEventListener("click", (evt) => {
        const loginTrigger = (evt.target as HTMLElement | null)?.closest<HTMLElement>("[data-go-login]");
        if (loginTrigger) {
          navigateHost("/login");
        }
      });
      this.mount.querySelector("[data-open-wheel]")?.addEventListener("click", () => {
        this.handlers.onOpenWheel();
      });
      this.mount.querySelector("[data-board-list]")?.addEventListener("click", (evt) => {
        const target = (evt.target as HTMLElement | null)?.closest<HTMLElement>("[data-rank]");
        if (target?.dataset.rank) {
          this.handlers.onSelectRank(Number(target.dataset.rank));
        }
      });
    }

    const pal = resolveCanvasThemePalette();
    this.ditherHandle?.update({
      mode: pal.palette === "wasteland-industrial" ? "bayer" : "halftone",
      color: pal.primary,
      intensity: pal.palette === "neutral-black" ? 0.14 : 0.24,
      paused: true,
    });

    const players = snap?.players ?? [];
    const cur = snap?.currentUser ?? null;
    const periodObj = PERIODS.find((x) => x.id === state.period) ?? PERIODS[1];

    const titleEl = this.mount.querySelector<HTMLElement>("[data-period-title]");
    if (titleEl) titleEl.textContent = periodObj.title;

    this.mount.querySelectorAll<HTMLButtonElement>("[data-period]").forEach((btn) => {
      const active = btn.dataset.period === state.period;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const refreshBtn = this.mount.querySelector<HTMLButtonElement>("[data-refresh-board]");
    if (refreshBtn) refreshBtn.classList.toggle("is-spinning", state.rankingLoading);

    const syncSrcEl = this.mount.querySelector<HTMLElement>("[data-sync-source]");
    if (syncSrcEl) {
      const sourceBadge = syncSrcEl.closest<HTMLElement>(".source-loaded");
      if (state.authRequired) {
        syncSrcEl.textContent = "未登录";
        sourceBadge?.classList.add("is-calm");
      } else if (state.featureDisabled) {
        syncSrcEl.textContent = "站点未开启";
        sourceBadge?.classList.add("is-calm");
      } else if (state.rankingError) {
        syncSrcEl.textContent = "Sub2API · 同步异常";
        sourceBadge?.classList.remove("is-calm");
      } else {
        syncSrcEl.textContent = "Sub2API · 已同步";
        sourceBadge?.classList.remove("is-calm");
      }
    }

    const syncCountEl = this.mount.querySelector<HTMLElement>("[data-board-sync]");
    if (syncCountEl) syncCountEl.textContent = `${snap?.activeUsers ?? 0} / 10 在榜`;

    const totalEl = this.mount.querySelector<HTMLElement>("[data-total-tokens]");
    if (totalEl) totalEl.innerHTML = `${formatTokens(snap?.totalTokens ?? 0)}<small>Token</small>`;

    const thresholdEl = this.mount.querySelector<HTMLElement>("[data-threshold-tokens]");
    if (thresholdEl) {
      thresholdEl.innerHTML = `${formatTokens(snap?.top10ThresholdTokens ?? 0)}<small>Token</small>`;
    }

    const errEl = this.mount.querySelector<HTMLElement>("[data-ranking-err]");
    if (errEl) {
      if (state.authRequired) {
        errEl.hidden = false;
        errEl.className = "sidebar-notice is-info";
        errEl.innerHTML = `<span>登录后查看实时排位与个人积分</span><button type="button" class="sidebar-login-btn" data-go-login>前往登录</button>`;
      } else if (state.featureDisabled) {
        errEl.hidden = false;
        errEl.className = "sidebar-notice is-info";
        errEl.textContent = state.featureDisabledMessage || "当前站点暂未开启互动娱乐大厅";
      } else if (state.rankingError) {
        errEl.hidden = false;
        errEl.className = "sidebar-notice is-warn";
        errEl.textContent = state.rankingError;
      } else {
        errEl.hidden = true;
        errEl.textContent = "";
      }
    }

    const listEl = this.mount.querySelector<HTMLElement>("[data-board-list]");
    if (listEl) {
      listEl.setAttribute("aria-label", `${periodObj.title} TOP 10`);
      listEl.innerHTML =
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
    }

    const idEl = this.mount.querySelector<HTMLElement>("[data-board-identity]");
    if (idEl) {
      const showLoginBtn = state.authRequired || !cur;
      idEl.innerHTML = `
        ${icon(User, 15)}
        <div>
          <strong>${cur ? escapeHTML(cur.name) : "未登录"}</strong>
          <span>${
            cur
              ? cur.rank
                ? `当前第 ${cur.rank} 名${cur.inTop ? " · TOP 10" : ""}`
                : "暂未进入 TOP 10"
              : state.featureDisabled
                ? "当前站点未开启大厅"
                : "登录后实时同步排位与积分"
          }</span>
        </div>
        ${
          showLoginBtn && !state.featureDisabled
            ? `<button type="button" class="identity-login-btn" data-go-login>前往登录</button>`
            : `<b>${cur ? formatTokens(cur.tokens) : "-"}</b>`
        }
      `;
    }

    const bossHitsEl = this.mount.querySelector<HTMLElement>("[data-boss-hits]");
    if (bossHitsEl) bossHitsEl.textContent = String(state.bossHits);

    const slotHost = this.mount.querySelector<HTMLElement>("[data-points-slot-host]");
    if (slotHost) {
      const counter = slotHost.querySelector<HTMLElement>("[data-slot-id='sidebar-pts']");
      syncSlotCounter(counter, p?.balance ?? 0);
    }

    const checkinLabel = state.authRequired
      ? "前往登录"
      : state.featureDisabled
        ? "未开启"
        : !p
          ? state.pointsLoading
            ? "同步中"
            : "积分账本"
          : p.needsActivation === true
            ? "开通积分"
            : !p.checkInEnabled
              ? "积分账本"
              : p.checkedIn
                ? "已签到"
                : `签到 +${p.checkInPoints}`;

    const checkinBtn = this.mount.querySelector<HTMLButtonElement>("[data-sidebar-checkin]");
    if (checkinBtn) {
      checkinBtn.classList.toggle("is-done", Boolean(p?.checkedIn));
      checkinBtn.disabled = Boolean(state.pointsLoading || state.featureDisabled);
      const labelSpan = checkinBtn.querySelector<HTMLElement>("[data-checkin-label]");
      if (labelSpan) labelSpan.textContent = checkinLabel;
    }

    const wheelSub = state.authRequired
      ? "登录后解锁"
      : state.featureDisabled
        ? "站点未开启"
        : ls && ls.enabled && ls.available
          ? `余 ${ls.remainingDraws} 次`
          : "试玩 / 兑换";
    const wheelSubEl = this.mount.querySelector<HTMLElement>("[data-wheel-sub]");
    if (wheelSubEl) wheelSubEl.textContent = wheelSub;
  }

  destroy(): void {
    this.disposeSpring?.();
    this.disposeSpring = null;
    this.disposeHeroSpot?.();
    this.disposeHeroSpot = null;
    this.ditherHandle?.destroy();
    this.ditherHandle = null;
    this.mounted = false;
    this.mount.innerHTML = "";
  }
}
