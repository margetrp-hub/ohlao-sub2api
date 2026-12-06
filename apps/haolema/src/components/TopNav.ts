import { Coins, Disc3, LayoutGrid, Monitor, Volume2, VolumeX } from "lucide";
import type { AppState } from "../core/store";
import type { AppTab } from "../types";
import { escapeHTML, icon } from "./icons";

export class TopNav {
  private lastKey = "";

  constructor(
    private readonly mount: HTMLElement,
    private readonly handlers: {
      onTabChange: (tab: Exclude<AppTab, "lottery">) => void;
      onOpenWheel: () => void;
      onTogglePoints: () => void;
      onToggleMute: () => void;
    },
  ) {}

  render(state: Readonly<AppState>): void {
    const p = state.points;
    const costPerSpin = state.lotteryState?.costPoints ?? 100;
    const ptsBal = p?.balance ?? 0;
    const canDraw = Boolean(
      state.lotteryState?.enabled &&
        state.lotteryState?.available &&
        !p?.needsActivation &&
        ptsBal >= costPerSpin &&
        (state.lotteryState?.remainingDraws ?? 0) >= 1,
    );
    const hasCheckinDot = Boolean(p && !p.needsActivation && p.checkInEnabled && !p.checkedIn);
    const activeScene = state.activeTab === "workstation" ? "workstation" : "office";

    const renderKey = [
      activeScene,
      state.wheelOpen ? "w1" : "w0",
      ptsBal,
      p?.needsActivation ? "na" : "ok",
      hasCheckinDot ? "dot" : "nd",
      canDraw ? "cd" : "nc",
      state.soundMuted ? "m1" : "m0",
    ].join("|");
    if (renderKey === this.lastKey) return;
    this.lastKey = renderKey;

    const sceneLabel = activeScene === "workstation" ? "08号工位" : "公共大厅";
    const pointsLabel = p?.needsActivation ? "开通积分" : `${ptsBal} PTS`;

    this.mount.innerHTML = `
      <div class="office-scene-heading">
        <strong>OH! 薅乐马</strong>
        <span>${sceneLabel}</span>
      </div>
      <div class="stage-toolbar" role="toolbar" aria-label="场景与互动">
        <div class="ui-segmented" role="group" aria-label="视角切换">
          <button type="button" class="seg-btn ${activeScene === "office" ? "is-active" : ""}" data-nav-tab="office">
            ${icon(LayoutGrid, 14)}
            <span>公共大厅</span>
          </button>
          <button type="button" class="seg-btn ${activeScene === "workstation" ? "is-active" : ""}" data-nav-tab="workstation">
            ${icon(Monitor, 14)}
            <span>个人工位</span>
          </button>
        </div>

        <button type="button" class="tool-btn ${state.wheelOpen || canDraw ? "is-active" : ""}" data-open-wheel title="打开幸运转盘">
          ${icon(Disc3, 14)}
          <span>幸运转盘</span>
        </button>

        <button type="button" class="tool-btn" data-toggle-points title="打开积分账本与签到">
          ${icon(Coins, 14)}
          <span>${escapeHTML(pointsLabel)}</span>
          ${hasCheckinDot ? '<i class="tool-dot" aria-label="今日待签到"></i>' : ""}
        </button>

        <button type="button" class="tool-btn is-icon" data-toggle-mute title="${state.soundMuted ? "开启音效" : "静音"}" aria-label="${state.soundMuted ? "开启音效" : "静音"}">
          ${state.soundMuted ? icon(VolumeX, 14) : icon(Volume2, 14)}
        </button>
      </div>
    `;

    this.mount.querySelectorAll<HTMLButtonElement>("[data-nav-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.navTab as Exclude<AppTab, "lottery">;
        this.handlers.onTabChange(next);
      });
    });
    this.mount.querySelector("[data-open-wheel]")?.addEventListener("click", () => {
      this.handlers.onOpenWheel();
    });
    this.mount.querySelector("[data-toggle-points]")?.addEventListener("click", () => {
      this.handlers.onTogglePoints();
    });
    this.mount.querySelector("[data-toggle-mute]")?.addEventListener("click", () => {
      this.handlers.onToggleMute();
    });
  }
}
