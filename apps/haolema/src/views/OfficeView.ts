import { CheckCircle2, Coffee, Sparkles } from "lucide";
import { escapeHTML, icon } from "../components/icons";
import { formatTokens } from "../core/runtime";
import type { AppState } from "../core/store";
import type { NetbarCanvas } from "../engine/netbar/NetbarCanvas";
import type { AppTab, Player } from "../types";

export class OfficeView {
  private stage: NetbarCanvas | null = null;
  private hostEl: HTMLElement | null = null;
  private latestPlayers: Player[] = [];
  private latestSelectedRank = 1;
  private lastPlayersSig = "";
  private lastSelected = -1;
  private lastDockSig = "";
  private mounted = false;

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onPlayerSelect: (player: Player) => void;
      onBossHit: (hits: number) => void;
      onSendKudos: (targetUserId: number, rank: number, name: string) => void;
      onNavigateTab: (tab: Exclude<AppTab, "lottery">) => void;
      onOpenWheel: () => void;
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
          <div class="office-canvas-wrap" data-netbar-stage></div>
          <div class="office-stage-fallback" data-netbar-err hidden></div>
          <div class="office-bottom-dock" data-office-dock></div>
        </section>
      `;
      this.hostEl = this.mount.querySelector("[data-netbar-stage]");
      void this.bootStage();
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

    const eng = state.engagement;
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

    const dockSig = JSON.stringify([
      selectedPlayer?.rank,
      selectedPlayer?.name,
      selectedPlayer?.title,
      selectedPlayer?.tokens,
      selectedPlayer?.self,
      kudosCount,
      kudosDoneToday,
      canKudosTarget,
      eng?.completedQuestCount,
      eng?.totalQuestCount,
      (eng?.quests ?? []).map((q) => `${q.key}:${q.done}`),
    ]);
    const dockEl = this.mount.querySelector<HTMLElement>("[data-office-dock]");
    if (dockEl && dockSig !== this.lastDockSig) {
      this.lastDockSig = dockSig;

      const stationInfo = selectedPlayer
        ? `<div class="dock-station">
            <span class="dock-rank">#${String(selectedPlayer.rank).padStart(2, "0")}</span>
            <strong class="dock-name">${escapeHTML(selectedPlayer.name)}</strong>
            <span class="dock-meta">${escapeHTML(selectedPlayer.title)} · ${formatTokens(selectedPlayer.tokens)}</span>
            <button
              type="button"
              class="dock-kudos-btn ${kudosDoneToday ? "is-done" : ""}"
              data-send-kudos
              ${canKudosTarget ? "" : "disabled"}
              title="${selectedPlayer.self ? "不能给自己送咖啡" : kudosDoneToday ? "今日已请咖啡" : "请喝咖啡并领 +2 积分"}"
            >
              ${icon(Coffee, 13)}
              <span>${selectedPlayer.self ? `获赞 ${kudosCount}` : kudosDoneToday ? `已请咖啡 (${kudosCount})` : `请咖啡 +2分 (${kudosCount})`}</span>
            </button>
          </div>`
        : `<div class="dock-station"><span class="dock-meta">点击席位查看算力明细，或轻点吧台老板互动</span></div>`;

      const questsHtml = eng
        ? `<div class="dock-quests">
            <span class="dock-quest-progress">任务 ${eng.completedQuestCount}/${eng.totalQuestCount}</span>
            ${(eng.quests ?? [])
              .map(
                (q) => `<button type="button" class="dock-quest-chip ${q.done ? "is-done" : ""}" data-quest-key="${escapeHTML(q.key)}" title="${escapeHTML(q.description)}">
                  ${q.done ? icon(CheckCircle2, 12) : icon(Sparkles, 12)}
                  <span>${escapeHTML(q.label)}</span>
                </button>`,
              )
              .join("")}
          </div>`
        : "";

      dockEl.innerHTML = `${stationInfo}${questsHtml}`;

      dockEl.querySelector("[data-send-kudos]")?.addEventListener("click", () => {
        if (!selectedPlayer?.userId || !canKudosTarget) return;
        this.handlers.onSendKudos(
          Number(selectedPlayer.userId),
          selectedPlayer.rank,
          selectedPlayer.name,
        );
      });
      dockEl.querySelectorAll<HTMLButtonElement>("[data-quest-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.dataset.questKey;
          if (key === "checkin") this.handlers.onOpenPoints();
          else if (key === "practice_clear") this.handlers.onNavigateTab("workstation");
          else if (key === "lottery_spin") this.handlers.onOpenWheel();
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
    this.lastDockSig = "";
    this.mount.innerHTML = "";
  }

  private async bootStage(): Promise<void> {
    if (!this.hostEl) return;
    const { NetbarCanvas } = await import("../engine/netbar/NetbarCanvas");
    if (!this.mounted || !this.hostEl) return;

    const latestPlayers = this.latestPlayers;
    const latestRank = this.latestSelectedRank;
    this.lastPlayersSig = JSON.stringify(
      latestPlayers.map((p) => `${p.rank}:${p.name}:${p.tokens}:${p.mode}`),
    );
    this.lastSelected = latestRank;

    const instance = new NetbarCanvas(this.hostEl, {
      onPlayerSelect: (player) => this.handlers.onPlayerSelect(player),
      onBossHit: (hits) => this.handlers.onBossHit(hits),
      onEnterWorkstation: () => this.handlers.onNavigateTab("workstation"),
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
  }
}
