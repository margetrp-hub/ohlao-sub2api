import "@ai-design-system/styles/tokens.css";
import "@ai-design-system/styles/languages.css";
import "@ai-design-system/styles/effects.css";
import "./styles/theme.css";
import "./styles/app.css";

import { enableAutoHideScrollbars } from "@ai-design-system/effects";
import { PointsDrawer } from "./components/PointsDrawer";
import { RankingSidebar } from "./components/RankingSidebar";
import { TopNav } from "./components/TopNav";
import {
  activatePointsAccount,
  ApiError,
  checkinPoints,
  claimBossEgg,
  drawLottery,
  fetchGameEngagement,
  fetchLotteryHistory,
  fetchLotteryState,
  fetchLotteryWinners,
  fetchPointsAccount,
  fetchRanking,
  redeemPoints,
  sendStationKudos,
  submitPracticeScore,
} from "./core/api";
import {
  bootstrapRuntime,
  listenHostTheme,
  navigateHostTab,
  notifyHostBalanceUpdated,
} from "./core/runtime";
import { soundEngine } from "./core/sound";
import { createStore } from "./core/store";
import type { AppTab, LotteryDrawResponse, RankingPeriod } from "./types";
import { LotteryView } from "./views/LotteryView";
import { OfficeView } from "./views/OfficeView";
import { WorkstationView } from "./views/WorkstationView";

const boot = bootstrapRuntime();
const root = document.querySelector<HTMLElement>("#app");
if (!root) {
  throw new Error("Missing #app mount node");
}
enableAutoHideScrollbars({ root });

root.innerHTML = `
  <div class="game-shell">
    <section class="playfield" aria-label="网吧交互舞台">
      <header class="playfield-header" data-mount-nav></header>
      <div class="playfield-panes" data-mount-main>
        <div class="playfield-pane" data-pane="office"></div>
        <div class="playfield-pane" data-pane="workstation" hidden></div>
      </div>
    </section>
    <div class="sidebar-mount" data-mount-sidebar></div>
  </div>
  <div data-mount-lottery></div>
  <div data-mount-drawer></div>
  <div class="hlm-toast" data-hlm-toast role="status" hidden></div>
`;

const initialScene: AppTab = boot.tab === "workstation" ? "workstation" : "office";

const store = createStore({
  activeTab: initialScene,
  period: boot.period,
  theme: boot.theme,
  palette: boot.palette,
  embedded: boot.embedded,
  wheelOpen: boot.tab === "lottery",
  soundMuted: soundEngine.isMuted(),
});

const navMount = root.querySelector<HTMLElement>("[data-mount-nav]")!;
const officePane = root.querySelector<HTMLElement>('[data-pane="office"]')!;
const workstationPane = root.querySelector<HTMLElement>('[data-pane="workstation"]')!;
const sidebarMount = root.querySelector<HTMLElement>("[data-mount-sidebar]")!;
const lotteryMount = root.querySelector<HTMLElement>("[data-mount-lottery]")!;
const drawerMount = root.querySelector<HTMLElement>("[data-mount-drawer]")!;
const toastEl = root.querySelector<HTMLElement>("[data-hlm-toast]")!;

let toastTimer: number | undefined;
function showNotice(message: string): void {
  store.setState({ actionNotice: message });
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    store.setState({ actionNotice: "" });
  }, 3400);
}

function isAuthError(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 401 || err.code.toLowerCase() === "unauthorized");
}

function isFeatureDisabledError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  const code = err.code.toLowerCase();
  return err.status === 403 || code === "game_disabled" || code === "feature_disabled";
}

async function refreshRanking(period: RankingPeriod): Promise<void> {
  store.setState({ rankingLoading: true, rankingError: "" });
  try {
    const snap = await fetchRanking(period);
    const currentSelected = snap.players.some((p) => p.rank === store.getState().selectedRank)
      ? store.getState().selectedRank
      : (snap.players.find((p) => p.self)?.rank ?? snap.players[0]?.rank ?? 1);
    store.setState({
      ranking: snap,
      rankingLoading: false,
      selectedRank: currentSelected,
      featureDisabled: false,
      featureDisabledMessage: "",
      ...(snap.currentUser ? { authRequired: false } : {}),
    });
  } catch (err) {
    if (isAuthError(err)) {
      store.setState({
        rankingLoading: false,
        rankingError: "",
        authRequired: true,
      });
      return;
    }
    if (isFeatureDisabledError(err)) {
      store.setState({
        rankingLoading: false,
        rankingError: "",
        featureDisabled: true,
        featureDisabledMessage: err instanceof ApiError && err.message ? err.message : "当前站点暂未开启互动娱乐大厅",
      });
      return;
    }
    store.setState({
      rankingLoading: false,
      rankingError: err instanceof ApiError ? err.message : "排行榜加载失败，请稍后重试",
    });
  }
}

async function refreshPoints(): Promise<void> {
  store.setState({ pointsLoading: true, pointsError: "" });
  try {
    const points = await fetchPointsAccount();
    store.setState({
      points,
      pointsLoading: false,
      authRequired: false,
      featureDisabled: false,
      featureDisabledMessage: "",
    });
  } catch (err) {
    if (isAuthError(err)) {
      store.setState({
        points: null,
        pointsLoading: false,
        pointsError: "",
        authRequired: true,
      });
      return;
    }
    if (isFeatureDisabledError(err)) {
      store.setState({
        points: null,
        pointsLoading: false,
        pointsError: "",
        featureDisabled: true,
        featureDisabledMessage: err instanceof ApiError && err.message ? err.message : "当前站点暂未开启积分活动",
      });
      return;
    }
    store.setState({
      pointsLoading: false,
      pointsError: err instanceof ApiError ? err.message : "积分状态暂不可用",
    });
  }
}

async function refreshEngagement(): Promise<void> {
  store.setState({ engagementLoading: true, engagementError: "" });
  try {
    const engagement = await fetchGameEngagement();
    store.setState({
      engagement,
      engagementLoading: false,
      authRequired: false,
      featureDisabled: false,
      featureDisabledMessage: "",
    });
  } catch (err) {
    if (isAuthError(err)) {
      store.setState({
        engagement: null,
        engagementLoading: false,
        engagementError: "",
        authRequired: true,
      });
      return;
    }
    if (isFeatureDisabledError(err)) {
      store.setState({
        engagement: null,
        engagementLoading: false,
        engagementError: "",
        featureDisabled: true,
        featureDisabledMessage: err instanceof ApiError && err.message ? err.message : "当前站点暂未开启互动活动",
      });
      return;
    }
    store.setState({
      engagementLoading: false,
      engagementError: err instanceof ApiError ? err.message : "互动状态暂不可用",
    });
  }
}

async function refreshLottery(): Promise<void> {
  store.setState({ lotteryLoading: true, lotteryError: "" });
  try {
    const [lotteryState, hist, winners] = await Promise.all([
      fetchLotteryState(),
      fetchLotteryHistory(15).catch(() => ({ items: [], total: 0 })),
      fetchLotteryWinners(12).catch(() => []),
    ]);
    store.setState({
      lotteryState,
      lotteryHistory: hist.items,
      winners,
      lotteryLoading: false,
      authRequired: false,
      featureDisabled: false,
      featureDisabledMessage: "",
    });
  } catch (err) {
    if (isAuthError(err)) {
      store.setState({
        lotteryState: null,
        lotteryHistory: [],
        lotteryLoading: false,
        lotteryError: "",
        authRequired: true,
      });
      return;
    }
    if (isFeatureDisabledError(err)) {
      store.setState({
        lotteryState: null,
        lotteryHistory: [],
        lotteryLoading: false,
        lotteryError: "",
        featureDisabled: true,
        featureDisabledMessage: err instanceof ApiError && err.message ? err.message : "当前站点暂未开启幸运转盘",
      });
      return;
    }
    store.setState({
      lotteryLoading: false,
      lotteryError: err instanceof ApiError ? err.message : "抽奖池暂不可用",
    });
  }
}

function openWheelModal(): void {
  soundEngine.playClick();
  store.setState({ wheelOpen: true });
  void refreshLottery();
}

let bossEggClaiming = false;

function openPointsDestination(): void {
  if (boot.embedded) {
    navigateHostTab("checkin");
    return;
  }
  store.setState({ wheelOpen: false, pointsDrawerOpen: true });
  void refreshPoints();
}

function switchTab(next: Exclude<AppTab, "lottery">): void {
  soundEngine.playClick();
  if (store.getState().activeTab !== next) {
    store.setState({ activeTab: next });
  }
}

const officeView = new OfficeView(officePane, {
  onPlayerSelect: (player) => {
    soundEngine.playClick();
    store.setState({ selectedRank: player.rank });
  },
  onBossHit: (hits) => {
    store.setState({ bossHits: hits });
    const done = store.getState().engagement?.quests.find((q) => q.key === "boss_poke")?.done;
    if (hits >= 10 && !done && !bossEggClaiming) {
      bossEggClaiming = true;
      void claimBossEgg(hits)
        .then((res) => {
          if (res.engagement) store.setState({ engagement: res.engagement });
          if (res.awardedPoints > 0) {
            soundEngine.playWin("rare");
            showNotice(`摸老板解压彩蛋达成！获得 +${res.awardedPoints} 积分`);
            void refreshPoints();
          }
        })
        .catch(() => undefined)
        .finally(() => {
          bossEggClaiming = false;
        });
    }
  },
  onSendKudos: (targetUserId, rank, name) => {
    void sendStationKudos(targetUserId)
      .then((res) => {
        soundEngine.playKudos();
        officeView.celebrateStation(rank, `${name} 收到一杯续命咖啡`);
        if (res.engagement) store.setState({ engagement: res.engagement });
        if (res.awardedPoints > 0) {
          showNotice(`已请 ${name} 喝咖啡！获得 +${res.awardedPoints} 积分`);
        } else {
          showNotice(`已请 ${name} 喝咖啡`);
        }
        void refreshPoints();
      })
      .catch((err) => {
        showNotice(err instanceof ApiError ? err.message : "请咖啡失败，请稍后重试");
      });
  },
  onNavigateTab: (tab) => switchTab(tab),
  onOpenWheel: () => openWheelModal(),
  onOpenPoints: () => openPointsDestination(),
});

const workstationView = new WorkstationView(workstationPane, {
  onRoundFinish: (score) => {
    void submitPracticeScore(score)
      .then((res) => {
        if (res.engagement) store.setState({ engagement: res.engagement });
        if (res.awardedPoints > 0) {
          showNotice(`摸鱼手速达标（${score} 分）！获得每日奖励 +${res.awardedPoints} 积分`);
          void refreshPoints();
        } else if (score > 0) {
          showNotice(`本轮安全得分 ${score}，本周手速榜已同步更新`);
        }
      })
      .catch(() => undefined);
  },
});

const lotteryView = new LotteryView(lotteryMount, {
  onDraw: async (count): Promise<LotteryDrawResponse | null> => {
    store.setState({ lotteryError: "" });
    try {
      const resp = await drawLottery(count);
      store.setState({
        lastDraw: resp,
        lotteryState: resp.state ?? store.getState().lotteryState,
      });
      if (resp.balanceDelta > 0) {
        notifyHostBalanceUpdated();
      }
      void Promise.all([refreshPoints(), refreshLottery(), refreshEngagement()]);
      return resp;
    } catch (err) {
      store.setState({
        lotteryError: err instanceof ApiError ? err.message : "抽奖失败，请刷新确认结果",
      });
      return null;
    }
  },
  onOpenPoints: () => openPointsDestination(),
  onClose: () => store.setState({ wheelOpen: false }),
  onRedeem: async (itemId) => {
    store.setState({ redeemBusyId: itemId, lotteryError: "" });
    try {
      const resp = await redeemPoints(itemId);
      soundEngine.playWin("rare");
      if (resp.engagement) store.setState({ engagement: resp.engagement });
      if (resp.balanceDelta > 0) {
        notifyHostBalanceUpdated();
      }
      if (resp.kind === "subscription_pass") {
        showNotice(`兑换成功！已开通「${resp.groupName || "专属分组"}」+${resp.durationHours || 0} 小时`);
      } else {
        showNotice(`兑换成功！+$${resp.rewardUsd.toFixed(2)} 已实时入账账户余额`);
      }
      await Promise.all([refreshPoints(), refreshLottery()]);
    } catch (err) {
      store.setState({
        lotteryError: err instanceof ApiError ? err.message : "积分兑换失败，请稍后重试",
      });
    } finally {
      store.setState({ redeemBusyId: "" });
    }
  },
});

const topNav = new TopNav(navMount, {
  onTabChange: (tab) => switchTab(tab),
  onOpenWheel: () => openWheelModal(),
  onTogglePoints: () => {
    soundEngine.playClick();
    if (boot.embedded) {
      navigateHostTab("checkin");
      return;
    }
    const open = !store.getState().pointsDrawerOpen;
    store.setState({ pointsDrawerOpen: open });
    if (open) void refreshPoints();
  },
  onToggleMute: () => {
    const muted = soundEngine.toggleMute();
    store.setState({ soundMuted: muted });
  },
});

async function handleCheckin(): Promise<void> {
  store.setState({ pointsLoading: true, pointsError: "" });
  try {
    const res = await checkinPoints();
    if (res.awarded) {
      soundEngine.playWin("rare");
      showNotice(`每日签到成功！获得 +${res.account.checkInPoints} 积分`);
    }
    store.setState({ points: res.account, pointsLoading: false });
    void refreshEngagement();
    if (store.getState().wheelOpen) void refreshLottery();
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : "签到失败";
    store.setState({ pointsLoading: false, pointsError: msg });
    showNotice(msg);
  }
}

const sidebar = new RankingSidebar(sidebarMount, {
  onPeriodChange: (period) => {
    soundEngine.playClick();
    store.setState({ period });
    void refreshRanking(period);
  },
  onSelectRank: (rank) => {
    soundEngine.playClick();
    store.setState({ selectedRank: rank, activeTab: "office" });
  },
  onOpenWheel: () => openWheelModal(),
  onOpenPoints: () => {
    soundEngine.playClick();
    openPointsDestination();
  },
  onQuickCheckin: () => {
    soundEngine.playClick();
    void handleCheckin();
  },
  onRefresh: () => {
    soundEngine.playClick();
    void refreshRanking(store.getState().period);
    void refreshPoints();
    void refreshEngagement();
    if (store.getState().wheelOpen) void refreshLottery();
  },
});

const drawer = new PointsDrawer(drawerMount, {
  onClose: () => store.setState({ pointsDrawerOpen: false }),
  onActivate: async () => {
    store.setState({ pointsLoading: true, pointsError: "" });
    try {
      const res = await activatePointsAccount();
      soundEngine.playWin("common");
      store.setState({ points: res.account, pointsLoading: false });
      showNotice("积分账户已开通");
      if (store.getState().wheelOpen) void refreshLottery();
    } catch (err) {
      store.setState({
        pointsLoading: false,
        pointsError: err instanceof ApiError ? err.message : "开通失败",
      });
    }
  },
  onCheckin: () => {
    void handleCheckin();
  },
  onOpenRedeem: () => {
    store.setState({ pointsDrawerOpen: false });
    lotteryView.setSubTab("redeem");
    openWheelModal();
  },
});

let renderedTab: AppTab | null = null;

store.subscribe((state) => {
  topNav.render(state);
  sidebar.render(state);
  drawer.render(state);
  lotteryView.render(state);

  if (state.actionNotice) {
    toastEl.hidden = false;
    toastEl.textContent = state.actionNotice;
  } else {
    toastEl.hidden = true;
  }

  if (renderedTab !== state.activeTab) {
    renderedTab = state.activeTab;
    officePane.hidden = state.activeTab !== "office";
    workstationPane.hidden = state.activeTab !== "workstation";
    officeView.setActive(state.activeTab === "office");
    workstationView.setActive(state.activeTab === "workstation");
  }

  if (state.activeTab === "office") officeView.render(state);
  if (state.activeTab === "workstation") workstationView.render(state);
});

listenHostTheme(
  (theme, palette) => {
    const cur = store.getState();
    store.setState({
      theme,
      palette: palette ?? cur.palette,
      themeRevision: cur.themeRevision + 1,
    });
  },
  () => {
    store.setState({
      authRequired: false,
      featureDisabled: false,
      featureDisabledMessage: "",
    });
    void refreshRanking(store.getState().period);
    void refreshPoints();
    void refreshEngagement();
    void refreshLottery();
  },
);

void refreshRanking(boot.period);
void refreshPoints();
void refreshEngagement();
void refreshLottery();
