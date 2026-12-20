import { Coins, Disc3, LayoutGrid, Monitor, Volume2, VolumeX } from "lucide";
import type { AppState } from "../core/store";
import type { AppTab } from "../types";
import { bindDualSpringSegmented, renderSlotCounterHtml, syncSlotCounter } from "./craftPrimitives";
import { escapeHTML, icon } from "./icons";

export class TopNav {
  private lastKey = "";
  private mounted = false;
  private disposeSpring: (() => void) | null = null;
  private activeTab: Exclude<AppTab, "lottery"> = "office";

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
    const activeScene: Exclude<AppTab, "lottery"> =
      state.activeTab === "workstation" ? "workstation" : "office";
    this.activeTab = activeScene;

    const renderKey = [
      activeScene,
      state.wheelOpen ? "w1" : "w0",
      state.authRequired ? "a1" : "a0",
      state.featureDisabled ? "f1" : "f0",
      ptsBal,
      p?.needsActivation ? "na" : "ok",
      hasCheckinDot ? "dot" : "nd",
      canDraw ? "cd" : "nc",
      state.soundMuted ? "m1" : "m0",
      state.palette,
    ].join("|");
    if (renderKey === this.lastKey) return;
    this.lastKey = renderKey;

    const sceneLabel = activeScene === "workstation" ? "08号工位 · 个人练兵场" : "公共大厅 · 算力席位";

    if (!this.mounted) {
      this.mounted = true;
      const brandMarkup = state.embedded
        ? `
        <div class="playfield-scene-meta">
          <span class="playfield-scene-dot" aria-hidden="true"></span>
          <span data-scene-label>${sceneLabel}</span>
        </div>`
        : `
        <div class="playfield-brand">
          <span class="playfield-mark" aria-hidden="true">OH!</span>
          <div class="playfield-title-meta">
            <strong>OH! 薅乐马</strong>
            <span data-scene-label>${sceneLabel}</span>
          </div>
        </div>`;
      const pointsTitle = state.embedded ? "前往「每日签到」积分中心" : "打开积分账本与签到";
      this.mount.innerHTML = `
        ${brandMarkup}
        <div class="stage-toolbar" role="toolbar" aria-label="场景与互动">
          <div class="ui-segmented" role="group" aria-label="视角切换" data-nav-segment>
            <button type="button" class="seg-btn" data-nav-tab="office" aria-pressed="true">
              ${icon(LayoutGrid, 14)}
              <span>公共大厅</span>
            </button>
            <button type="button" class="seg-btn" data-nav-tab="workstation" aria-pressed="false">
              ${icon(Monitor, 14)}
              <span>个人工位</span>
            </button>
          </div>

          <button type="button" class="tool-btn" data-open-wheel title="打开幸运转盘">
            ${icon(Disc3, 14)}
            <span>幸运转盘</span>
          </button>

          <button type="button" class="tool-btn" data-toggle-points title="${pointsTitle}">
            ${icon(Coins, 14)}
            <span class="nav-pts-wrap" data-nav-pts-wrap>${renderSlotCounterHtml("nav-pts", ptsBal, { suffix: " PTS" })}</span>
            <i class="tool-dot" data-nav-checkin-dot aria-label="今日待签到" hidden></i>
          </button>

          <button type="button" class="tool-btn is-icon" data-toggle-mute title="静音" aria-label="静音" data-nav-mute>
            ${icon(Volume2, 14)}
          </button>
        </div>
      `;

      const segEl = this.mount.querySelector<HTMLElement>("[data-nav-segment]");
      if (segEl) {
        this.disposeSpring = bindDualSpringSegmented(segEl, '[aria-pressed="true"]');
      }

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

    const labelEl = this.mount.querySelector<HTMLElement>("[data-scene-label]");
    if (labelEl) labelEl.textContent = sceneLabel;

    this.mount.querySelectorAll<HTMLButtonElement>("[data-nav-tab]").forEach((btn) => {
      const isCur = btn.dataset.navTab === this.activeTab;
      btn.classList.toggle("is-active", isCur);
      btn.setAttribute("aria-pressed", isCur ? "true" : "false");
    });

    const wheelBtn = this.mount.querySelector<HTMLButtonElement>("[data-open-wheel]");
    if (wheelBtn) {
      wheelBtn.classList.toggle("is-active", Boolean(state.wheelOpen || canDraw));
    }

    const ptsWrap = this.mount.querySelector<HTMLElement>("[data-nav-pts-wrap]");
    if (ptsWrap) {
      if (state.authRequired) {
        ptsWrap.innerHTML = `<span>${escapeHTML("未登录")}</span>`;
      } else if (state.featureDisabled) {
        ptsWrap.innerHTML = `<span>${escapeHTML("未开启")}</span>`;
      } else if (p?.needsActivation === true) {
        ptsWrap.innerHTML = `<span>${escapeHTML("开通积分")}</span>`;
      } else {
        const counter = ptsWrap.querySelector<HTMLElement>("[data-slot-id='nav-pts']");
        if (counter) {
          syncSlotCounter(counter, ptsBal, { suffix: " PTS" });
        } else {
          ptsWrap.innerHTML = renderSlotCounterHtml("nav-pts", ptsBal, { suffix: " PTS" });
        }
      }
    }

    const dotEl = this.mount.querySelector<HTMLElement>("[data-nav-checkin-dot]");
    if (dotEl) {
      dotEl.hidden = !hasCheckinDot;
    }

    const muteBtn = this.mount.querySelector<HTMLButtonElement>("[data-nav-mute]");
    if (muteBtn) {
      const title = state.soundMuted ? "开启音效" : "静音";
      muteBtn.title = title;
      muteBtn.setAttribute("aria-label", title);
      muteBtn.innerHTML = state.soundMuted ? icon(VolumeX, 14) : icon(Volume2, 14);
    }
  }

  destroy(): void {
    this.disposeSpring?.();
    this.disposeSpring = null;
    this.mounted = false;
    this.mount.innerHTML = "";
  }
}
