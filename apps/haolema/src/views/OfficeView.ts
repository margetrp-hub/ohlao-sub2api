import {
  ArrowUpRight,
  CheckCircle2,
  Coffee,
  Flame,
  RotateCcw,
  Sparkles,
  Terminal,
} from "lucide";
import { escapeHTML, icon } from "../components/icons";
import { formatTokens, navigateHost } from "../core/runtime";
import type { AppState } from "../core/store";
import type { CyberForgeStage } from "../engine/forge/CyberForgeStage";
import type { AppTab, Player } from "../types";

export class OfficeView {
  private stage: CyberForgeStage | null = null;
  private hostEl: HTMLElement | null = null;
  private latestPlayers: Player[] = [];
  private latestSelectedRank = 1;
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
    this.stage?.setPaused(!active);
  }

  celebrateStation(rank: number, message: string): void {
    this.stage?.celebrateStation(rank, message);
  }

  render(state: Readonly<AppState>): void {
    const snap = state.ranking;
    const players = snap?.players ?? [];
    this.latestPlayers = players;
    this.latestSelectedRank = state.selectedRank;

    const selectedPlayer =
      players.find((p) => p.rank === state.selectedRank) ?? players[0] ?? null;

    if (!this.mounted) {
      this.mounted = true;
      this.mount.innerHTML = `
        <section class="office-view">
          <div class="office-stage-wrap">
            <div class="office-stage" data-netbar-stage></div>
            <div class="office-hud-top">
              <span class="hud-chip">${icon(Terminal, 13)} <span>分站算力工坊 · 拖拽环视 / 点击工位或牛老板互动</span></span>
              <div class="hud-right-group">
                <span class="hud-chip" data-boss-hits>摸老板 ${state.bossHits} 次</span>
                <button type="button" class="hud-chip hud-chip-btn" data-forge-reset title="重置 3D 视角">
                  ${icon(RotateCcw, 12)} <span>重置视角</span>
                </button>
              </div>
            </div>
            <div class="office-stage-fallback" data-netbar-err hidden></div>
          </div>
          <div class="office-detail-bar" data-office-detail></div>
          <div class="office-engagement-strip" data-office-engagement></div>
        </section>
      `;
      this.hostEl = this.mount.querySelector("[data-netbar-stage]");
      this.mount.querySelector("[data-forge-reset]")?.addEventListener("click", () => {
        this.stage?.resetView();
      });
      void this.bootStage();
    }

    const eng = state.engagement;
    const bossDone = eng?.quests.find((q) => q.key === "boss_poke")?.done ?? false;
    const bossEl = this.mount.querySelector<HTMLElement>("[data-boss-hits]");
    if (bossEl) {
      bossEl.textContent = bossDone
        ? `摸老板 ${state.bossHits} 次 · 彩蛋已领`
        : `摸老板 ${state.bossHits} 次 (${Math.min(10, state.bossHits)}/10 彩蛋)`;
    }

    const sig = JSON.stringify(players.map((p) => `${p.rank}:${p.name}:${p.tokens}:${p.mode}`));
    if (this.stage && sig !== this.lastPlayersSig) {
      this.lastPlayersSig = sig;
      this.stage.setPlayers(players);
    }
    if (this.stage && state.selectedRank !== this.lastSelected) {
      this.lastSelected = state.selectedRank;
      this.stage.selectRank(state.selectedRank);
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
                <span>当前消耗 <b>${formatTokens(cur.tokens)}</b> Tokens，距工坊前 10 工位仅差 <b>${formatTokens(gap)}</b></span>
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
    this.stage?.destroy();
    this.stage = null;
    this.hostEl = null;
    this.mounted = false;
    this.lastPlayersSig = "";
    this.lastSelected = -1;
    this.lastDetailSig = "";
    this.lastBottomSig = "";
    this.mount.innerHTML = "";
  }

  private async bootStage(): Promise<void> {
    if (!this.hostEl) return;
    const { CyberForgeStage } = await import("../engine/forge/CyberForgeStage");
    if (!this.mounted || !this.hostEl) return;

    const latestPlayers = this.latestPlayers;
    const latestRank = this.latestSelectedRank;
    this.lastPlayersSig = JSON.stringify(
      latestPlayers.map((p) => `${p.rank}:${p.name}:${p.tokens}:${p.mode}`),
    );
    this.lastSelected = latestRank;

    const instance = new CyberForgeStage(this.hostEl, {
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
    this.stage = instance;
    await instance.init(latestPlayers, latestRank);
    // Sync once more in case ranking resolved during WebGL setup
    if (this.mounted && this.stage === instance) {
      const currentSig = JSON.stringify(
        this.latestPlayers.map((p) => `${p.rank}:${p.name}:${p.tokens}:${p.mode}`),
      );
      if (currentSig !== this.lastPlayersSig || this.latestSelectedRank !== this.lastSelected) {
        this.lastPlayersSig = currentSig;
        this.lastSelected = this.latestSelectedRank;
        instance.setPlayers(this.latestPlayers);
        instance.selectRank(this.latestSelectedRank);
      }
    }
  }
}
