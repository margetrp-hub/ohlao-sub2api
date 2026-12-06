import "./styles/theme.css";
import "./styles/app.css";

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
  notifyHostBalanceUpdated,
} from "./core/runtime";
import { soundEngine } from "./core/sound";
import { createStore } from "./core/store";
import type { AppTab, RankingPeriod } from "./types";
import { LotteryView } from "./views/LotteryView";
import { OfficeView } from "./views/OfficeView";
import { WorkstationView } from "./views/WorkstationView";

const boot = bootstrapRuntime();
const root = document.querySelector<HTMLElement>("#app");
if (!root) {
  throw new Error("Missing #app mount node");
}

root.innerHTML = `
  <div class="haolema-shell">
    <div data-mount-nav></div>
    <div class="haolema-body">
      <main class="haolema-main" data-mount-main>
        <div data-pane="office"></div>
        <div data-pane="workstation" hidden></div>
        <div data-pane="lottery" hidden></div>
      </main>
      <div data-mount-sidebar></div>
    </div>
    <div data-mount-drawer></div>
    <div class="hlm-toast" data-hlm-toast role="status" hidden></div>
  </div>
`;

const store = createStore({
  activeTab: boot.tab,
  period: boot.period,
  theme: boot.theme,
  embedded: boot.embedded,
  soundMuted: soundEngine.isMuted(),
});

const navMount = root.querySelector<HTMLElement>("[data-mount-nav]")!;
const officePane = root.querySelector<HTMLElement>('[data-pane="office"]')!;
const workstationPane = root.querySelector<HTMLElement>('[data-pane="workstation"]')!;
const lotteryPane = root.querySelector<HTMLElement>('[data-pane="lottery"]')!;
const sidebarMount = root.querySelector<HTMLElement>("[data-mount-sidebar]")!;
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
    });
  } catch (err) {
    store.setState({
      rankingLoading: false,
      rankingError: err instanceof ApiError ? err.message : "排行榜加载失败，请先登录或稍后重试",
    });
  }
}

async function refreshPoints(): Promise<void> {
  store.setState({ pointsLoading: true, pointsError: "" });
  try {
    const points = await fetchPointsAccount();
    store.setState({ points, pointsLoading: false });
  } catch (err) {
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
    store.setState({ engagement, engagementLoading: false });
  } catch (err) {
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
    });
  } catch (err) {
    store.setState({
      lotteryLoading: false,
      lotteryError: err instanceof ApiError ? err.message : "抽奖池暂不可用",
    });
  }
}

let bossEggClaiming = false;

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
        officeView.celebrateStation(rank, `☕ ${name} 收到一杯续命咖啡！`);
        if (res.engagement) store.setState({ engagement: res.engagement });
        if (res.awardedPoints > 0) {
          showNotice(`已请 ${name} 喝咖啡！自己获得 +${res.awardedPoints} 积分`);
        } else {
          showNotice(`已请 ${name} 喝咖啡！`);
        }
        void refreshPoints();
      })
      .catch((err) => {
        showNotice(err instanceof ApiError ? err.message : "请咖啡失败，请稍后重试");
      });
  },
  onNavigateTab: (tab) => switchTab(tab),
  onOpenPoints: () => {
    store.setState({ pointsDrawerOpen: true });
    void refreshPoints();
  },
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

const lotteryView = new LotteryView(lotteryPane, {
  onDraw: async (count) => {
    store.setState({ lotteryError: "" });
    try {
      const resp = await drawLottery(count);
      store.setState({
        lastDraw: resp,
        lotteryState: resp.state ?? store.getState().lotteryState,
        lotteryModalOpen: true,
      });
      if (resp.balanceDelta > 0) {
        notifyHostBalanceUpdated();
      }
      await Promise.all([refreshPoints(), refreshLottery(), refreshEngagement()]);
    } catch (err) {
      store.setState({
        lotteryError: err instanceof ApiError ? err.message : "抽奖失败，请刷新确认结果",
      });
    }
  },
  onOpenPoints: () => store.setState({ pointsDrawerOpen: true }),
  onCloseModal: () => store.setState({ lotteryModalOpen: false }),
  onRedeem: async (itemId) => {
    store.setState({ redeemBusyId: itemId, lotteryError: "" });
    try {
      const resp = await redeemPoints(itemId);
      soundEngine.playWin("rare");
      if (resp.engagement) store.setState({ engagement: resp.engagement });
      if (resp.balanceDelta > 0) {
        notifyHostBalanceUpdated();
      }
      showNotice(`兑换成功！+$${resp.rewardUsd.toFixed(2)} 已实时入账账户余额`);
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

let renderedTab: AppTab | null = null;
function switchTab(next: AppTab): void {
  soundEngine.playClick();
  if (store.getState().activeTab !== next) {
    store.setState({ activeTab: next });
  }
}

const topNav = new TopNav(navMount, {
  onTabChange: (tab) => switchTab(tab),
  onTogglePoints: () => {
    soundEngine.playClick();
    const open = !store.getState().pointsDrawerOpen;
    store.setState({ pointsDrawerOpen: open });
    if (open) void refreshPoints();
  },
  onToggleMute: () => {
    const muted = soundEngine.toggleMute();
    store.setState({ soundMuted: muted });
  },
  onRefresh: () => {
    soundEngine.playClick();
    void refreshRanking(store.getState().period);
    void refreshPoints();
    void refreshEngagement();
    if (store.getState().activeTab === "lottery") void refreshLottery();
  },
});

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
  onGoLottery: () => {
    switchTab("lottery");
    void refreshLottery();
  },
  onOpenPoints: () => {
    soundEngine.playClick();
    store.setState({ pointsDrawerOpen: true });
    void refreshPoints();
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
      if (store.getState().activeTab === "lottery") void refreshLottery();
    } catch (err) {
      store.setState({
        pointsLoading: false,
        pointsError: err instanceof ApiError ? err.message : "开通失败",
      });
    }
  },
  onCheckin: async () => {
    store.setState({ pointsLoading: true, pointsError: "" });
    try {
      const res = await checkinPoints();
      if (res.awarded) soundEngine.playWin("rare");
      store.setState({ points: res.account, pointsLoading: false });
      void refreshEngagement();
      if (store.getState().activeTab === "lottery") void refreshLottery();
    } catch (err) {
      store.setState({
        pointsLoading: false,
        pointsError: err instanceof ApiError ? err.message : "签到失败",
      });
    }
  },
});

store.subscribe((state) => {
  topNav.render(state);
  sidebar.render(state);
  drawer.render(state);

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
    lotteryPane.hidden = state.activeTab !== "lottery";
    officeView.setActive(state.activeTab === "office");
    workstationView.setActive(state.activeTab === "workstation");
    lotteryView.setActive(state.activeTab === "lottery");
    if (state.activeTab === "lottery") {
      void refreshLottery();
    }
  }

  if (state.activeTab === "office") officeView.render(state);
  if (state.activeTab === "workstation") workstationView.render(state);
  if (state.activeTab === "lottery") lotteryView.render(state);
});

listenHostTheme((theme) => store.setState({ theme }));

void refreshRanking(boot.period);
void refreshPoints();
void refreshEngagement();
void refreshLottery();
