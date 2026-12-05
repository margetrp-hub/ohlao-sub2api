import { ArrowUpRight, CheckCircle2, Coffee, Flame, Sparkles, Terminal } from "lucide";
import { escapeHTML, icon } from "../components/icons";
import { formatTokens, navigateHost } from "../core/runtime";
import type { AppState } from "../core/store";
import type { NetbarCanvas } from "../engine/netbar/NetbarCanvas";
import type { AppTab, Player } from "../types";

export class OfficeView {
  private canvas: NetbarCanvas | null = null;
  private hostEl: HTMLElement | null = null;
  private lastPlayersSig = "";
  private lastSelected = -1;
  private lastDetailSig = "";
  private lastBottomSig = "";
  private mounted = false;

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onPlayerSelect: (player: Player) => void;
      onBossHit: (hits: number) => void;
      onSendKudos: (targetUserId: number, rank: number, name: string) => void;
      onNavigateTab: (tab: AppTab) => void;
      onOpenPoints: () => void;
    },
  ) {}

  setActive(active: boolean): void {
    this.canvas?.setPaused(!active);
  }

  celebrateStation(rank: number, message: string): void {
    this.canvas?.celebrateStation(rank, message);
  }

  render(state: Readonly<AppState>): void {
    const snap = state.ranking;
    const players = snap?.players ?? [];
    const selectedPlayer =
      players.find((p) => p.rank === state.selectedRank) ?? players[0] ?? null;

    if (!this.mounted) {
      this.mounted = true;
      this.mount.innerHTML = `
        <section class="office-view">
          <div class="office-stage-wrap">
            <div class="office-stage" data-netbar-stage></div>
            <div class="office-hud-top">
              <span class="hud-chip">${icon(Terminal, 14)} 分站独立工位实时映射</span>
              <span class="hud-chip" data-boss-hits>摸老板 ${state.bossHits} 次</span>
            </div>
            <div class="office-stage-fallback" data-netbar-err hidden></div>
          </div>
          <div class="office-detail-bar" data-office-detail></div>
          <div class="office-engagement-strip" data-office-engagement></div>
        </section>
      `;
      this.hostEl = this.mount.querySelector("[data-netbar-stage]");
      void this.bootCanvas(players, state.selectedRank);
    }

    const eng = state.engagement;
    const bossDone = eng?.quests.find((q) => q.key === "boss_poke")?.done ?? false;
    const bossEl = this.mount.querySelector<HTMLElement>("[data-boss-hits]");
    if (bossEl) {
      bossEl.textContent = bossDone
        ? `摸老板 ${state.bossHits} 次 · 彩蛋已领`
        : `摸老板 ${state.bossHits} 次 (${Math.min(10, state.bossHits)}/10 彩蛋)`;
    }

    const sig = JSON.stringify(players.map((p) => `${p.rank}:${p.tokens}:${p.mode}:${p.screen}`));
    if (this.canvas && sig !== this.lastPlayersSig) {
      this.lastPlayersSig = sig;
      this.canvas.setPlayers(players);
    }
    if (this.canvas && state.selectedRank !== this.lastSelected) {
      this.lastSelected = state.selectedRank;
      this.canvas.selectRank(state.selectedRank);
    }

    const kudosCount = selectedPlayer?.userId
      ? Number(eng?.stationKudos?.[String(selectedPlayer.userId)] ?? 0)
      : 0;
    const kudosDoneToday = Boolean(eng?.kudosGivenToday);
    const canKudosTarget = Boolean(
      selectedPlayer?.userId &&
        Number(selectedPlayer.userId) > 0 &&
        !selectedPlayer.self &&
        !kudosDoneToday,
    );

    const detailSig = JSON.stringify([
      selectedPlayer?.rank,
      selectedPlayer?.name,
      selectedPlayer?.title,
      selectedPlayer?.state,
      selectedPlayer?.tokens,
      selectedPlayer?.requests,
      selectedPlayer?.self,
      kudosCount,
      kudosDoneToday,
      canKudosTarget,
    ]);
    const detailEl = this.mount.querySelector<HTMLElement>("[data-office-detail]");
    if (detailEl && detailSig !== this.lastDetailSig) {
      this.lastDetailSig = detailSig;
      detailEl.innerHTML = selectedPlayer
        ? `
          <div class="detail-left">
            <span class="detail-rank ${selectedPlayer.rank <= 3 ? `is-top-${selectedPlayer.rank}` : ""}">#${selectedPlayer.rank}</span>
            <div>
              <strong>${escapeHTML(selectedPlayer.name)}</strong>
              <span class="detail-title">${icon(Sparkles, 13)} ${escapeHTML(selectedPlayer.title)}</span>
            </div>
          </div>
          <div class="detail-stats">
            <span>状态：<b>${escapeHTML(selectedPlayer.state)}</b></span>
            <span>Tokens：<b>${formatTokens(selectedPlayer.tokens)}</b></span>
            <span>请求：<b>${selectedPlayer.requests}</b></span>
            <span>获赞咖啡：<b>☕ ${kudosCount}</b></span>
            <button
              type="button"
              class="btn-kudos ${kudosDoneToday ? "is-done" : ""}"
              data-send-kudos
              ${canKudosTarget ? "" : "disabled"}
              title="${selectedPlayer.self ? "不能给自己送咖啡" : kudosDoneToday ? "今日已送过咖啡" : "送一杯咖啡并领 +2 积分"}"
            >
              ${icon(Coffee, 14)}
              <span>${selectedPlayer.self ? "我的工位" : kudosDoneToday ? "今日已请咖啡" : "请喝咖啡 +2分"}</span>
            </button>
          </div>
        `
        : `<div class="detail-left"><strong>工位待命中</strong><span class="detail-title">消费 API 或 AI 创作后即可入驻工位榜单</span></div>`;

      detailEl.querySelector("[data-send-kudos]")?.addEventListener("click", () => {
        if (!selectedPlayer?.userId || !canKudosTarget) return;
        this.handlers.onSendKudos(Number(selectedPlayer.userId), selectedPlayer.rank, selectedPlayer.name);
      });
    }

    const bottomSig = JSON.stringify([
      snap?.currentUser?.rank,
      snap?.currentUser?.tokens,
      snap?.currentUser?.inTop,
      snap?.top10ThresholdTokens,
      eng?.completedQuestCount,
      eng?.quests.map((q) => `${q.key}:${q.done}`),
    ]);
    const bottomEl = this.mount.querySelector<HTMLElement>("[data-office-engagement]");
    if (bottomEl && bottomSig !== this.lastBottomSig) {
      this.lastBottomSig = bottomSig;
      const cur = snap?.currentUser;
      const threshold = snap?.top10ThresholdTokens ?? 0;
      const gap = cur ? Math.max(1, threshold - cur.tokens) : threshold;
      const sprintHtml =
        cur && !cur.inTop && threshold > 0
          ? `<div class="sprint-banner">
              <div class="sprint-info">
                ${icon(Flame, 15)}
                <span>当前消耗 <b>${formatTokens(cur.tokens)}</b> Tokens，距网吧前 10 工位仅差 <b>${formatTokens(gap)}</b></span>
              </div>
              <button type="button" class="btn-secondary btn-xs" data-office-studio>
                <span>去 AI 创作台冲榜</span> ${icon(ArrowUpRight, 13)}
              </button>
            </div>`
          : "";

      const questsHtml = eng
        ? `<div class="quest-strip">
            <div class="quest-strip-head">
              <strong>今日互动任务（${eng.completedQuestCount}/${eng.totalQuestCount}）</strong>
              <small>完成轻任务即可每日零成本攒积分抽大奖</small>
            </div>
            <div class="quest-chips">
              ${eng.quests
                .map(
                  (q) => `<button type="button" class="quest-chip ${q.done ? "is-done" : ""}" data-quest-key="${escapeHTML(q.key)}" title="${escapeHTML(q.description)}">
                    ${q.done ? icon(CheckCircle2, 14) : icon(Sparkles, 14)}
                    <span>${escapeHTML(q.label)}</span>
                    ${q.rewardPoints > 0 ? `<em>${q.done ? "已领" : `+${q.rewardPoints}分`}</em>` : `<em>${q.done ? "已完成" : "待抽"}</em>`}
                  </button>`,
                )
                .join("")}
            </div>
          </div>`
        : "";

      bottomEl.innerHTML = `${sprintHtml}${questsHtml}`;
      bottomEl.querySelector("[data-office-studio]")?.addEventListener("click", () => {
        navigateHost("/studio");
      });
      bottomEl.querySelectorAll<HTMLButtonElement>("[data-quest-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.dataset.questKey;
          if (key === "checkin") this.handlers.onOpenPoints();
          else if (key === "practice_clear") this.handlers.onNavigateTab("workstation");
          else if (key === "lottery_spin") this.handlers.onNavigateTab("lottery");
        });
      });
    }
  }

  destroy(): void {
    this.canvas?.destroy();
    this.canvas = null;
    this.hostEl = null;
    this.mounted = false;
    this.lastPlayersSig = "";
    this.lastSelected = -1;
    this.lastDetailSig = "";
    this.lastBottomSig = "";
    this.mount.innerHTML = "";
  }

  private async bootCanvas(initialPlayers: Player[], selectedRank: number): Promise<void> {
    if (!this.hostEl) return;
    const { NetbarCanvas } = await import("../engine/netbar/NetbarCanvas");
    if (!this.mounted || !this.hostEl) return;
    this.lastPlayersSig = JSON.stringify(
      initialPlayers.map((p) => `${p.rank}:${p.tokens}:${p.mode}:${p.screen}`),
    );
    this.lastSelected = selectedRank;
    this.canvas = new NetbarCanvas(this.hostEl, {
      onPlayerSelect: (player) => this.handlers.onPlayerSelect(player),
      onBossHit: (hits) => this.handlers.onBossHit(hits),
      onError: (msg) => {
        const errEl = this.mount.querySelector<HTMLElement>("[data-netbar-err]");
        if (errEl) {
          errEl.hidden = false;
          errEl.textContent = msg;
        }
      },
    });
    await this.canvas.init(initialPlayers, selectedRank);
  }
}
