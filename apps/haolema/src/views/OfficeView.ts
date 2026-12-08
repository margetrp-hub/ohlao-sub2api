import { CheckCircle2, Coffee, Hand, Sparkles, X } from "lucide";
import { escapeHTML, icon } from "../components/icons";
import { formatTokens } from "../core/runtime";
import type { AppState } from "../core/store";
import type { NetbarCanvas } from "../engine/netbar/NetbarCanvas";
import type { AppTab, HorseMode, Player } from "../types";

const HORSE_MODE_LABEL: Record<HorseMode, string> = {
  working: "搬砖中",
  overdrive: "暴走冲榜",
  gaming: "偷打游戏",
  sleep: "挂机打盹",
};

function resolvePlayerModeLabel(player: Player): string {
  if (player.mode === "gaming") {
    if (player.screen === "shooter") return "偷打 CS 中";
    if (player.screen === "moba") return "偷偷打排位";
    if (player.screen === "video") return "摸鱼刷剧中";
    if (player.screen === "fishing") return "挂机摸鱼中";
  }
  return HORSE_MODE_LABEL[player.mode] ?? player.mode;
}

export class OfficeView {
  private stage: NetbarCanvas | null = null;
  private hostEl: HTMLElement | null = null;
  private popoverEl: HTMLElement | null = null;
  private latestPlayers: Player[] = [];
  private latestSelectedRank = 1;
  private latestKudosDoneToday = false;
  private slackCaughtCount = 0;
  private slackCaughtCombo = 0;
  private popoverRank: number | null = null;
  private popoverAnchor: { xPct: number; yPct: number } = { xPct: 50, yPct: 48 };
  private lastPlayersSig = "";
  private lastSelected = -1;
  private lastDockSig = "";
  private mounted = false;
  private keyListener?: (e: KeyboardEvent) => void;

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
          <div class="office-canvas-wrap">
            <div class="office-stage-host" data-netbar-stage></div>
            <div class="office-stage-fallback" data-netbar-err hidden></div>
            <div class="horse-interact-card" data-horse-popover hidden></div>
          </div>
          <div class="office-bottom-dock" data-office-dock></div>
        </section>
      `;
      this.hostEl = this.mount.querySelector("[data-netbar-stage]");
      this.popoverEl = this.mount.querySelector("[data-horse-popover]");
      this.keyListener = (e: KeyboardEvent) => {
        if (e.key === "Escape" && this.popoverRank !== null) {
          this.closeHorsePopover();
        }
      };
      window.addEventListener("keydown", this.keyListener);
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
    this.latestKudosDoneToday = kudosDoneToday;
    if (this.popoverRank !== null) {
      this.renderHorsePopover();
    }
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
      this.slackCaughtCount,
      this.slackCaughtCombo,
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

      const slackBadge = `<span class="dock-quest-chip ${this.slackCaughtCount > 0 ? "is-done" : ""}" title="工位屏幕随机变摸鱼（打CS/排位/刷剧）时，立刻点击工位抓现行拍回认真搬砖！">
          <span>🎯 抓摸鱼 ${this.slackCaughtCount}${this.slackCaughtCombo > 1 ? ` · ${this.slackCaughtCombo}连击` : ""}</span>
        </span>`;

      dockEl.innerHTML = `${stationInfo}${slackBadge}${questsHtml}`;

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
    this.popoverEl = null;
    this.popoverRank = null;
    if (this.keyListener) {
      window.removeEventListener("keydown", this.keyListener);
      this.keyListener = undefined;
    }
    this.mounted = false;
    this.lastPlayersSig = "";
    this.lastSelected = -1;
    this.lastDockSig = "";
    this.mount.innerHTML = "";
  }

  private closeHorsePopover(): void {
    this.popoverRank = null;
    if (this.popoverEl) {
      this.popoverEl.hidden = true;
      this.popoverEl.innerHTML = "";
    }
  }

  private renderHorsePopover(): void {
    if (!this.popoverEl) return;
    if (this.popoverRank === null) {
      this.popoverEl.hidden = true;
      return;
    }
    const player = this.latestPlayers.find((p) => p.rank === this.popoverRank);
    if (!player) {
      this.closeHorsePopover();
      return;
    }
    const kudosDoneToday = this.latestKudosDoneToday;
    const canKudos = Boolean(player.userId && Number(player.userId) > 0 && !player.self && !kudosDoneToday);
    const modeLabel = resolvePlayerModeLabel(player);

    this.popoverEl.hidden = false;
    this.popoverEl.style.left = `${this.popoverAnchor.xPct}%`;
    this.popoverEl.style.top = `${this.popoverAnchor.yPct}%`;
    this.popoverEl.innerHTML = `
      <div class="horse-card-head">
        <div class="horse-card-ident">
          <span class="dock-rank">#${String(player.rank).padStart(2, "0")}</span>
          <strong>${escapeHTML(player.name)}</strong>
        </div>
        <button type="button" class="horse-card-close" data-horse-close aria-label="关闭互动菜单">${icon(X, 13)}</button>
      </div>
      <div class="horse-card-meta">
        <span>${escapeHTML(player.title)} · ${formatTokens(player.tokens)}</span>
        <span class="horse-card-state">${escapeHTML(modeLabel)}</span>
      </div>
      <div class="horse-card-actions">
        <button type="button" class="horse-card-btn" data-horse-poke>
          ${icon(Hand, 12)}
          <span>拍拍马头</span>
        </button>
        <button type="button" class="horse-card-btn is-primary" data-horse-cheer>
          ${icon(Sparkles, 12)}
          <span>加油助威</span>
        </button>
        ${
          player.self
            ? `<button type="button" class="horse-card-btn is-primary" data-horse-workstation><span>进入工位</span></button>`
            : `<button type="button" class="horse-card-btn ${kudosDoneToday ? "is-done" : ""}" data-horse-kudos ${canKudos ? "" : "disabled"}>
                ${icon(Coffee, 12)}
                <span>${kudosDoneToday ? "已请咖啡" : "请咖啡 +2分"}</span>
              </button>`
        }
      </div>
    `;

    this.popoverEl.querySelector("[data-horse-close]")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.closeHorsePopover();
    });
    this.popoverEl.querySelector("[data-horse-poke]")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.stage?.interactStation(player.rank, "poke");
    });
    this.popoverEl.querySelector("[data-horse-cheer]")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.stage?.interactStation(player.rank, "cheer");
    });
    this.popoverEl.querySelector("[data-horse-workstation]")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.closeHorsePopover();
      this.handlers.onNavigateTab("workstation");
    });
    this.popoverEl.querySelector("[data-horse-kudos]")?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!player.userId || !canKudos) return;
      this.handlers.onSendKudos(Number(player.userId), player.rank, player.name);
      this.closeHorsePopover();
    });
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
      onStationInteract: (player, anchor) => {
        this.popoverRank = player.rank;
        this.popoverAnchor = anchor;
        this.renderHorsePopover();
      },
      onSlackCaught: (caught, combo) => {
        this.slackCaughtCount = caught;
        this.slackCaughtCombo = combo;
        this.lastDockSig = "";
        this.closeHorsePopover();
        this.updateSlackBadgeInDock();
      },
      onStageBlankClick: () => this.closeHorsePopover(),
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

  private updateSlackBadgeInDock(): void {
    const dockEl = this.mount.querySelector<HTMLElement>("[data-office-dock]");
    if (!dockEl) return;
    const badge = dockEl.querySelector<HTMLElement>('span.dock-quest-chip[title*="抓现行"]');
    if (!badge) return;
    badge.classList.toggle("is-done", this.slackCaughtCount > 0);
    badge.innerHTML = `<span>🎯 抓摸鱼 ${this.slackCaughtCount}${this.slackCaughtCombo > 1 ? ` · ${this.slackCaughtCombo}连击` : ""}</span>`;
  }
}
