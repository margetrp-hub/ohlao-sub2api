import type {
  AppTab,
  GameEngagementView,
  LotteryDrawRecord,
  LotteryDrawResponse,
  LotteryStateView,
  LotteryWinnerBroadcast,
  PaletteId,
  PointsAccountData,
  RankingPeriod,
  RankingSnapshot,
  ThemeMode,
} from "../types";

export interface AppState {
  activeTab: AppTab;
  period: RankingPeriod;
  theme: ThemeMode;
  palette: PaletteId;
  themeRevision: number;
  embedded: boolean;
  authRequired: boolean;
  featureDisabled: boolean;
  featureDisabledMessage: string;
  ranking: RankingSnapshot | null;
  rankingLoading: boolean;
  rankingError: string;
  selectedRank: number;
  points: PointsAccountData | null;
  pointsLoading: boolean;
  pointsError: string;
  pointsDrawerOpen: boolean;
  lotteryState: LotteryStateView | null;
  lotteryLoading: boolean;
  lotteryError: string;
  lastDraw: LotteryDrawResponse | null;
  lotteryHistory: LotteryDrawRecord[];
  winners: LotteryWinnerBroadcast[];
  engagement: GameEngagementView | null;
  engagementLoading: boolean;
  engagementError: string;
  actionNotice: string;
  redeemBusyId: string;
  lotteryModalOpen: boolean;
  wheelOpen: boolean;
  soundMuted: boolean;
  bossHits: number;
  demoOnly: boolean;
}

type Listener = (state: Readonly<AppState>) => void;

export function createStore(initial: Partial<AppState> = {}) {
  let state: AppState = {
    activeTab: "office",
    period: "week",
    theme: "light",
    palette: "black-gold",
    themeRevision: 0,
    embedded: false,
    authRequired: false,
    featureDisabled: false,
    featureDisabledMessage: "",
    ranking: null,
    rankingLoading: false,
    rankingError: "",
    selectedRank: 1,
    points: null,
    pointsLoading: false,
    pointsError: "",
    pointsDrawerOpen: false,
    lotteryState: null,
    lotteryLoading: false,
    lotteryError: "",
    lastDraw: null,
    lotteryHistory: [],
    winners: [],
    engagement: null,
    engagementLoading: false,
    engagementError: "",
    actionNotice: "",
    redeemBusyId: "",
    lotteryModalOpen: false,
    wheelOpen: false,
    soundMuted: false,
    bossHits: 0,
    demoOnly: false,
    ...initial,
  };

  const listeners = new Set<Listener>();

  return {
    getState(): Readonly<AppState> {
      return state;
    },
    setState(patch: Partial<AppState>): void {
      state = { ...state, ...patch };
      for (const listener of listeners) {
        listener(state);
      }
    },
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type AppStore = ReturnType<typeof createStore>;
