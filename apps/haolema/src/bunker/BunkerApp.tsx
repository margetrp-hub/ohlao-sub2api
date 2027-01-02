import "./bunker.css";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BunkerCanvas,
  getFloorVisualTier,
  getVisualTierLabel,
  type StressDrillSnapshot,
} from "./BunkerCanvas";
import {
  BOSS_POKE_HITS_THRESHOLD,
  ERA_TITLES,
  PRACTICE_PASS_SCORE_THRESHOLD,
  SITE_MILESTONE_ALCHEMY_POINTS,
  SITE_MILESTONE_ASCEND_POINTS,
  SITE_MILESTONE_B10_POINTS,
  SITE_MILESTONE_B5_POINTS,
  STRESS_GRADE_TABLE,
  VIP_MAX_BATCH_INVITE,
  computeOverclock,
  nextEraUnlockLabels,
  stressGradeForScore,
} from "./catalog";
import type { AlchemyParams } from "./components/BuildPanel";
import { BunkerErrorBoundary } from "./components/BunkerErrorBoundary";
import { BunkerHud, DrillHud, ToastBanner, TutorialOverlay, VisitBanner, WelcomeReportModal } from "./components/BunkerHud";
import { BunkerAssetProvider, BunkerIcon, type BunkerIconName } from "./components/BunkerIcon";
import { FloorInspector } from "./components/FloorInspector";
import type { GalaxyViewMode } from "./components/GalaxyColonyOverlay";
import type { StarshipTab } from "./components/StarshipOverlay";
import type { StationTab } from "./components/StationOverlay";
import type { StarshipCanvas } from "./StarshipCanvas";
import type { StationCanvas } from "./StationCanvas";



import {
  installButtonRippleSystem,
  installCraftSpotlightTracker,
  playRealmWarpTransition,
  showEvolutionRibbon,
  spawnEmpireWaterfall,
  spawnFloatingDelta,
  spawnFlyingOrbs,
  spawnMilestoneBurst,
  spotlightJumpTarget,
} from "./fxOverlay";
import { BunkerGatewayClient } from "./gatewayClient";
import {
  BunkerI18nProvider,
  createBunkerI18n,
  normalizeBunkerLocale,
  resolveInitialBunkerLocale,
  type BunkerLocale,
} from "./i18n";

import { BunkerSoundEngine, vibrate } from "./sound";
import type {
  ActiveRealm,
  BunkerAppData,
  BunkerEventKind,
  BunkerRankingSnapshot,
  ChipSetId,
  FloorId,
  GachaRewardItem,
  GachaRollSummary,
  GalaxyPlanetId,
  GatewayCapabilities,
  NeighborBunkerSnapshot,
  PlanetBuildingId,
  RankingPeriod,
  StarshipDeckId,
  StarshipRouteId,
  StarshipSystemId,
  StationFoundryRecipeId,
  StationModuleId,
  StationOrderId,
  StationResearchId,
  UndergroundFloorId,
} from "./types";
import {
  POWER_RANK_ORDER,
  TUTORIAL_KEY,
  TUTORIAL_STEPS,
  computeBunkerCultivationSummary,
  fmtTokens,
  getQuestClaimCounts,
  type ActivePanel,
  type BuildTab,
  type BunkerNativeHostProps,
  type BunkerRulesResolved,
  type CodexTab,
  type CrewTab,
  type QuestTab,
  type RankTab,
} from "./utils";

const BuildPanel = lazy(() => import("./components/BuildPanel").then((m) => ({ default: m.BuildPanel })));
const CodexPanel = lazy(() => import("./components/CodexPanel").then((m) => ({ default: m.CodexPanel })));
const CrewPanel = lazy(() => import("./components/CrewPanel").then((m) => ({ default: m.CrewPanel })));
const GachaPanel = lazy(() => import("./components/GachaPanel").then((m) => ({ default: m.GachaPanel })));
const QuestsPanel = lazy(() => import("./components/QuestsPanel").then((m) => ({ default: m.QuestsPanel })));
const RankingPanel = lazy(() => import("./components/RankingPanel").then((m) => ({ default: m.RankingPanel })));
const StarshipOverlay = lazy(() => import("./components/StarshipOverlay").then((m) => ({ default: m.StarshipOverlay })));
const StationOverlay = lazy(() => import("./components/StationOverlay").then((m) => ({ default: m.StationOverlay })));
const GalaxyColonyOverlay = lazy(() =>
  import("./components/GalaxyColonyOverlay").then((m) => ({ default: m.GalaxyColonyOverlay })),
);

export { BunkerErrorBoundary };
export type { BunkerNativeHostProps };

const THEME_KEY = "oh_haolema_bunker_theme";

const PANEL_META: Record<Exclude<ActivePanel, "none">, { icon: BunkerIconName; titleZh: string; titleEn: string }> = {
  build: { icon: "pickaxe", titleZh: "地堡建设", titleEn: "Build" },
  crew: { icon: "crew", titleZh: "战力养成", titleEn: "Cultivation" },
  gacha: { icon: "gacha", titleZh: "B3 幸运扭蛋", titleEn: "B3 Gacha" },
  ranking: { icon: "trophy", titleZh: "榜单与奇观", titleEn: "Rankings & Wonder" },
  quests: { icon: "tasks", titleZh: "任务与通行证", titleEn: "Quests & Pass" },
  codex: { icon: "codex", titleZh: "超频与图鉴", titleEn: "Overclock & Codex" },
};

export function BunkerApp({ nativeHost = {} }: { nativeHost?: BunkerNativeHostProps }) {
  const gatewayRef = useRef<BunkerGatewayClient | null>(null);
  if (!gatewayRef.current) gatewayRef.current = new BunkerGatewayClient();
  const gateway = gatewayRef.current;

  const soundRef = useRef<BunkerSoundEngine | null>(null);
  if (!soundRef.current) soundRef.current = new BunkerSoundEngine();
  const sound = soundRef.current;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<BunkerCanvas | null>(null);
  const starshipHostRef = useRef<HTMLDivElement | null>(null);
  const starshipCanvasRef = useRef<StarshipCanvas | null>(null);
  const stationHostRef = useRef<HTMLDivElement | null>(null);
  const stationCanvasRef = useRef<StationCanvas | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const isEmbedded = Boolean(
    nativeHost.nativeEmbedded ||
      (typeof window !== "undefined" &&
        (new URLSearchParams(window.location.search).get("embed") === "1" || window.self !== window.top)),
  );

  const [capabilities, setCapabilities] = useState<GatewayCapabilities>(() => gateway.getCapabilities());
  const [locale, setLocale] = useState<BunkerLocale>(() => resolveInitialBunkerLocale(nativeHost.locale));
  const [localTheme, setLocalTheme] = useState<"dark" | "light">(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const activeTheme: "dark" | "light" = nativeHost.theme ?? localTheme;
  const i18n = useMemo(() => createBunkerI18n(locale), [locale]);
  const [appData, setAppData] = useState<BunkerAppData | null>(null);
  const [ranking, setRanking] = useState<BunkerRankingSnapshot | null>(null);
  const [weeklyStationTokens, setWeeklyStationTokens] = useState(0);
  const [period, setPeriod] = useState<RankingPeriod>("week");
  const [loadError, setLoadError] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const [activeRealm, setActiveRealm] = useState<ActiveRealm>("bunker");
  const [starshipMounted, setStarshipMounted] = useState(false);
  const [selectedStarshipDeck, setSelectedStarshipDeck] = useState<StarshipDeckId | null>("bridge");
  const [starshipExpanded, setStarshipExpanded] = useState(false);
  const [starshipFocusTab, setStarshipFocusTab] = useState<{ tab: StarshipTab; seq: number } | null>(null);
  const [stationMounted, setStationMounted] = useState(false);
  const [selectedStationModule, setSelectedStationModule] = useState<StationModuleId | null>("docking_port");
  const [stationExpanded, setStationExpanded] = useState(false);
  const [stationFocusTab, setStationFocusTab] = useState<{ tab: StationTab; seq: number } | null>(null);
  const [colonyViewMode, setColonyViewMode] = useState<GalaxyViewMode>("map");
  const [selectedGalaxyPlanet, setSelectedGalaxyPlanet] = useState<GalaxyPlanetId>("p1_crimson");

  const [activePanel, setActivePanel] = useState<ActivePanel>("none");
  const [modalClosing, setModalClosing] = useState(false);
  const [buildTab, setBuildTab] = useState<BuildTab>("floors");
  const [crewTab, setCrewTab] = useState<CrewTab>("roster");
  const [rankTab, setRankTab] = useState<RankTab>("tokens");
  const [questTab, setQuestTab] = useState<QuestTab>("daily");
  const [codexTab, setCodexTab] = useState<CodexTab>("overclock");

  const [selectedFloor, setSelectedFloor] = useState<FloorId | null>(null);
  const [inspectorClosing, setInspectorClosing] = useState(false);
  const [inspectorPulse, setInspectorPulse] = useState(false);
  const [justEvolvedTier, setJustEvolvedTier] = useState(false);

  const [muted, setMuted] = useState(() => sound.isMuted());
  const [lastFlashKey, setLastFlashKey] = useState("");
  const [gachaSpinning, setGachaSpinning] = useState(false);
  const [gachaRollGen, setGachaRollGen] = useState(0);
  const [lastGachaRewards, setLastGachaRewards] = useState<GachaRewardItem[]>([]);
  const [lastGachaSummary, setLastGachaSummary] = useState<GachaRollSummary | null>(null);
  const [alchemyParams, setAlchemyParams] = useState<AlchemyParams>({ temp: "balanced", context: "128k", batch: "steady" });
  const [alchemyBrewing, setAlchemyBrewing] = useState(false);
  const [lastAlchemyResult, setLastAlchemyResult] = useState<{ message: string; isOom: boolean } | null>(null);

  const [visitingNeighbor, setVisitingNeighbor] = useState<NeighborBunkerSnapshot | null>(null);
  const [drillSnapshot, setDrillSnapshot] = useState<StressDrillSnapshot | null>(null);
  const [tutorialStep, setTutorialStep] = useState(-1);
  const [welcomeVisible, setWelcomeVisible] = useState(false);
  const [welcomeClosing, setWelcomeClosing] = useState(false);
  const [posterDataUrl, setPosterDataUrl] = useState("");
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    leaving: boolean;
    undoLabel?: string;
    onUndo?: () => void;
  } | null>(null);
  const toastMetaRef = useRef<{ id: number; remainMs: number; startedAt: number }>({
    id: 0,
    remainMs: 0,
    startedAt: 0,
  });
  const prevOverallRankRef = useRef<number>(-1);

  // Refs synced on render so imperative callbacks (Canvas, intervals, keyboard, debug hook) always see fresh state
  const stateRef = useRef({
    appData,
    ranking,
    weeklyStationTokens,
    period,
    activeRealm,
    activePanel,
    crewTab,
    visitingNeighbor,
    busyAction,
    tutorialStep,
    welcomeVisible,
    drillSnapshot,
    nativeHost,
    locale,
    i18n,
  });
  stateRef.current = {
    appData,
    ranking,
    weeklyStationTokens,
    period,
    activeRealm,
    activePanel,
    crewTab,
    visitingNeighbor,
    busyAction,
    tutorialStep,
    welcomeVisible,
    drillSnapshot,
    nativeHost,
    locale,
    i18n,
  };

  const timersRef = useRef<{
    toastLeave: number;
    toastHide: number;
    modalClose: number;
    inspectorClose: number;
    inspectorPulse: number;
    flashClear: number;
    welcomeClose: number;
  }>({
    toastLeave: 0,
    toastHide: 0,
    modalClose: 0,
    inspectorClose: 0,
    inspectorPulse: 0,
    flashClear: 0,
    welcomeClose: 0,
  });

  const brand = useMemo(() => gateway.getBrandConfig(), [gateway]);

  const rules: BunkerRulesResolved = useMemo(() => {
    const r = appData?.bunker.rules;
    return {
      bossPokeHits: r?.bossPokeHits ?? BOSS_POKE_HITS_THRESHOLD,
      practicePassScore: r?.practicePassScore ?? PRACTICE_PASS_SCORE_THRESHOLD,
      stressMaxScore: r?.stressMaxScore ?? STRESS_GRADE_TABLE[0].minScore,
      vipMaxBatchInvite: r?.vipMaxBatchInvite ?? VIP_MAX_BATCH_INVITE,
      siteMilestoneB5Points: r?.siteMilestoneB5Points ?? SITE_MILESTONE_B5_POINTS,
      siteMilestoneB10Points: r?.siteMilestoneB10Points ?? SITE_MILESTONE_B10_POINTS,
      siteMilestoneAscendPoints: r?.siteMilestoneAscendPoints ?? SITE_MILESTONE_ASCEND_POINTS,
      siteMilestoneAlchemyPoints: r?.siteMilestoneAlchemyPoints ?? SITE_MILESTONE_ALCHEMY_POINTS,
    };
  }, [appData?.bunker.rules]);

  const siteLabel = capabilities.siteName || i18n.t("本站", "Site");

  // Sync locale from React host prop or parent iframe postMessage (`ohlao:theme-sync`)
  useEffect(() => {
    if (nativeHost.locale) {
      setLocale(normalizeBunkerLocale(nativeHost.locale));
    }
  }, [nativeHost.locale]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (!ev.data || typeof ev.data !== "object") return;
      const msg = ev.data as { type?: string; locale?: string; theme?: string };
      if (msg.type === "ohlao:theme-sync") {
        if (msg.locale) setLocale(normalizeBunkerLocale(msg.locale));
        if (msg.theme === "light" || msg.theme === "dark") setLocalTheme(msg.theme);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    canvasRef.current?.setLocale(locale);
    starshipCanvasRef.current?.setLocale(locale);
    stationCanvasRef.current?.setLocale(locale);
  }, [locale]);

  const overclock = useMemo(() => {
    if (appData?.bunker.overclock) return appData.bunker.overclock;
    return computeOverclock(ranking?.personalTokens ?? 0, appData?.bunker.overclockChipBonus ?? 0);
  }, [appData?.bunker.overclock, appData?.bunker.overclockChipBonus, ranking?.personalTokens]);

  const scheduleToastDismiss = useCallback((id: number, durationMs: number) => {
    const t = timersRef.current;
    if (t.toastLeave) window.clearTimeout(t.toastLeave);
    if (t.toastHide) window.clearTimeout(t.toastHide);
    toastMetaRef.current = { id, remainMs: durationMs, startedAt: Date.now() };
    t.toastLeave = window.setTimeout(() => {
      setToast((cur) => (cur && cur.id === id ? { ...cur, leaving: true } : cur));
    }, Math.max(400, durationMs - 230));
    t.toastHide = window.setTimeout(() => {
      setToast((cur) => (cur && cur.id === id ? null : cur));
    }, durationMs);
  }, []);

  const showToast = useCallback(
    (text: string, undoOpts?: { label?: string; onUndo: () => void }) => {
      const localized = stateRef.current.i18n.serverMsg(text);
      const id = Date.now() + Math.random();
      setToast({
        id,
        text: localized,
        leaving: false,
        undoLabel: undoOpts ? undoOpts.label || stateRef.current.i18n.t("撤销", "Undo") : undefined,
        onUndo: undoOpts?.onUndo,
      });
      scheduleToastDismiss(id, undoOpts ? 4800 : 2980);
    },
    [scheduleToastDismiss],
  );

  const pauseToast = useCallback(() => {
    const t = timersRef.current;
    if (t.toastLeave) window.clearTimeout(t.toastLeave);
    if (t.toastHide) window.clearTimeout(t.toastHide);
    t.toastLeave = 0;
    t.toastHide = 0;
    const elapsed = Date.now() - toastMetaRef.current.startedAt;
    toastMetaRef.current.remainMs = Math.max(1400, toastMetaRef.current.remainMs - elapsed);
  }, []);

  const resumeToast = useCallback(() => {
    const meta = toastMetaRef.current;
    if (!meta.id) return;
    scheduleToastDismiss(meta.id, Math.max(1400, meta.remainMs));
  }, [scheduleToastDismiss]);

  const dismissToast = useCallback(() => {
    const t = timersRef.current;
    if (t.toastLeave) window.clearTimeout(t.toastLeave);
    if (t.toastHide) window.clearTimeout(t.toastHide);
    t.toastLeave = 0;
    t.toastHide = 0;
    toastMetaRef.current.id = 0;
    setToast(null);
  }, []);

  const captureAnchorPoint = useCallback((el?: HTMLElement | null): { x: number; y: number } | null => {
    const vp = viewportRef.current;
    if (!el || !vp) return null;
    const vpRect = vp.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.width <= 0 && r.height <= 0) return null;
    return { x: r.left - vpRect.left + r.width * 0.5, y: r.top - vpRect.top };
  }, []);

  const triggerRowFlash = useCallback((key: string, evolved = false) => {
    const t = timersRef.current;
    if (t.flashClear) window.clearTimeout(t.flashClear);
    setJustEvolvedTier(evolved);
    setLastFlashKey(key);
    t.flashClear = window.setTimeout(() => {
      setLastFlashKey("");
      setJustEvolvedTier(false);
    }, 920);
  }, []);

  const pulseInspectorFlash = useCallback(() => {
    const t = timersRef.current;
    if (t.inspectorPulse) window.clearTimeout(t.inspectorPulse);
    setInspectorPulse(false);
    requestAnimationFrame(() => {
      setInspectorPulse(true);
      t.inspectorPulse = window.setTimeout(() => setInspectorPulse(false), 740);
    });
  }, []);

  const resolveAssetUrl = useCallback(
    (rel: string): string => {
      const cleanRel = rel.replace(/^\/+/, "");
      const suffix = cleanRel.includes("?") ? "" : "?v=3a2";
      if (nativeHost.assetBase) {
        return `${nativeHost.assetBase.replace(/\/?$/, "/")}${cleanRel}${suffix}`;
      }
      const base = (import.meta.env?.BASE_URL || "/").replace(/\/?$/, "/");
      return `${base}assets/${cleanRel}${suffix}`;
    },
    [nativeHost.assetBase],
  );

  const notifyHostBalance = useCallback((sitePointsAwarded?: number) => {
    if (sitePointsAwarded !== undefined && sitePointsAwarded <= 0) return;
    try {
      stateRef.current.nativeHost.onBalanceUpdated?.();
    } catch {
      // ignore host callback errors
    }
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "ohlao:balance-updated" }, window.location.origin);
      }
    } catch {
      // ignore cross-frame postMessage errors
    }
  }, []);

  const navigateHost = useCallback((path: string) => {
    const cb = stateRef.current.nativeHost.onNavigate;
    if (cb) {
      cb(path);
      return;
    }
    if (window.parent && window.parent !== window) {
      try {
        if (path.startsWith("/activities?tab=")) {
          const tab = path.split("tab=")[1] || "checkin";
          window.parent.postMessage({ type: "ohlao:navigate-tab", tab }, window.location.origin);
        } else {
          window.parent.postMessage({ type: "ohlao:navigate", path }, window.location.origin);
        }
        return;
      } catch {
        // fallback
      }
    }
    window.open(path, "_blank", "noopener");
  }, []);

  const openPanel = useCallback(
    (panel: ActivePanel) => {
      if (stateRef.current.drillSnapshot?.active) {
        showToast(stateRef.current.i18n.t("压测抢修中，先完成本局再打开面板", "Drill in progress — finish it before opening panels"));
        return;
      }
      if (stateRef.current.activePanel === "none" && document.activeElement instanceof HTMLElement) {
        prevFocusRef.current = document.activeElement;
      }
      const t = timersRef.current;
      if (t.modalClose) {
        window.clearTimeout(t.modalClose);
        t.modalClose = 0;
      }
      if (panel === "quests" && stateRef.current.appData) {
        const qc = getQuestClaimCounts(stateRef.current.appData);
        setQuestTab((cur) => {
          const curHas =
            (cur === "daily" && qc.daily > 0) ||
            (cur === "season" && qc.season > 0) ||
            (cur === "achievements" && qc.achievements > 0);
          if (!curHas && qc.total > 0) {
            return qc.daily > 0 ? "daily" : qc.season > 0 ? "season" : "achievements";
          }
          return cur;
        });
      }
      setModalClosing(false);
      setActivePanel(panel);
    },
    [showToast],
  );

  const handleJumpPanel = useCallback(
    (panel: ActivePanel, subTab?: string) => {
      sound.playClick();
      if (panel === "build" && subTab) setBuildTab(subTab as BuildTab);
      else if (panel === "crew" && subTab) setCrewTab(subTab as CrewTab);
      else if (panel === "ranking" && subTab) setRankTab(subTab as RankTab);
      else if (panel === "quests" && subTab) setQuestTab(subTab as QuestTab);
      else if (panel === "codex" && subTab) {
        if (subTab === "chips") {
          setCrewTab("chips");
          openPanel("crew");
          return;
        }
        setCodexTab(subTab as CodexTab);
      }
      openPanel(panel);
    },
    [openPanel, sound],
  );

  const closePanel = useCallback(() => {
    if (stateRef.current.activePanel === "none") return;
    setModalClosing(true);
    const t = timersRef.current;
    if (t.modalClose) window.clearTimeout(t.modalClose);
    t.modalClose = window.setTimeout(() => {
      setActivePanel("none");
      setModalClosing(false);
      t.modalClose = 0;
      const restoreEl = prevFocusRef.current;
      prevFocusRef.current = null;
      if (restoreEl && restoreEl.isConnected) {
        restoreEl.focus({ preventScroll: true });
      }
    }, 160);
  }, []);

  const closeInspector = useCallback((immediate = false) => {
    const t = timersRef.current;
    if (t.inspectorClose) {
      window.clearTimeout(t.inspectorClose);
      t.inspectorClose = 0;
    }
    canvasRef.current?.setSelectedFloor(null);
    if (immediate) {
      setInspectorClosing(false);
      setSelectedFloor(null);
      return;
    }
    setInspectorClosing(true);
    t.inspectorClose = window.setTimeout(() => {
      setSelectedFloor(null);
      setInspectorClosing(false);
      t.inspectorClose = 0;
    }, 155);
  }, []);

  const finishTutorial = useCallback(
    (showGreeting = true) => {
      setTutorialStep(-1);
      try {
        window.localStorage.setItem(TUTORIAL_KEY, "done");
      } catch {
        // ignore storage errors
      }
      if (showGreeting) {
        sound.playCoin();
        showToast(
          stateRef.current.i18n.t(
            "新手引导完成，祝堡主早日掘穿 B10 冲刺星际母港",
            "Guide complete! Dig to B10 and ascend toward the Starport.",
          ),
        );
      }
    },
    [showToast, sound],
  );

  const closeWelcomeReport = useCallback(() => {
    if (!stateRef.current.welcomeVisible) return;
    setWelcomeClosing(true);
    const t = timersRef.current;
    if (t.welcomeClose) window.clearTimeout(t.welcomeClose);
    t.welcomeClose = window.setTimeout(() => {
      setWelcomeVisible(false);
      setWelcomeClosing(false);
      t.welcomeClose = 0;
    }, 160);
  }, []);

  const openWelcomeReport = useCallback(() => {
    if (!stateRef.current.appData) return;
    setWelcomeClosing(false);
    setWelcomeVisible(true);
    try {
      window.sessionStorage.setItem("oh_haolema_welcome_seen", "1");
    } catch {
      // ignore
    }
  }, []);

  const refreshAll = useCallback(
    async (targetPeriod?: RankingPeriod): Promise<BunkerAppData | null> => {
      const p = targetPeriod ?? stateRef.current.period;
      setLoadError("");
      try {
        const cachedWk = stateRef.current.weeklyStationTokens;
        const [nextRanking, bunkerData] = await Promise.all([
          gateway.fetchRanking(p),
          gateway.fetchBunker(cachedWk),
        ]);
        let wkTokens = cachedWk;
        if (p === "week") wkTokens = nextRanking.totalTokens;
        else if (wkTokens <= 0) wkTokens = (await gateway.fetchRanking("week")).totalTokens;
        setWeeklyStationTokens(wkTokens);
        setRanking(nextRanking);
        setAppData(bunkerData);
        setCapabilities({ ...gateway.getCapabilities() });
        return bunkerData;
      } catch {
        setLoadError("状态刷新失败");
        return null;
      }
    },
    [gateway],
  );

  const refreshRankingOnly = useCallback(
    async (targetPeriod?: RankingPeriod) => {
      const p = targetPeriod ?? stateRef.current.period;
      try {
        const nextRanking = await gateway.fetchRanking(p);
        setRanking(nextRanking);
        if (p === "week") setWeeklyStationTokens(nextRanking.totalTokens);
      } catch {
        // silent background poll failure
      }
    },
    [gateway],
  );

  // Set standalone document title when not skipped by host shell
  useEffect(() => {
    if (brand.title && !nativeHost.skipDocumentTitle) {
      document.title = `${brand.emblem} ${brand.title}`;
    }
  }, [brand.emblem, brand.title, nativeHost.skipDocumentTitle]);

  // Install CraftUI spotlight tracker + button ripple FX with strict cleanup
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return undefined;
    const disposeSpot = installCraftSpotlightTracker(vp);
    const disposeRipple = installButtonRippleSystem(vp);
    return () => {
      disposeSpot();
      disposeRipple();
    };
  }, []);

  // Cleanup all pending timers on unmount
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((id) => {
        if (id) window.clearTimeout(id);
      });
    };
  }, []);

  // Handle drill settlement
  const handleDrillComplete = useCallback(
    async (snap: StressDrillSnapshot) => {
      const res = await gateway.submitPracticeScore(snap.score);
      setAppData(res.data);
      if (res.sitePointsAwarded > 0) notifyHostBalance(res.sitePointsAwarded);
      const spec = stressGradeForScore(snap.score);
      const grade = res.grade || spec.grade;
      const isHigh = grade === "S" || grade === "SS" || grade === "SSS";
      sound.playDrillFinish(isHigh);
      canvasRef.current?.celebrateFloor(
        "b1",
        `抢修评级 ${grade} · ${snap.score} 分`,
        isHigh ? "#ffd866" : "#5ce6ff",
        isHigh ? "evolution" : "milestone",
      );

      const lootParts: string[] = [];
      if (res.drillSettled) lootParts.push(`Fever 升至 ${res.feverMultiplier.toFixed(1)}x`);
      if (res.awardedPoints > 0) lootParts.push(`+${res.awardedPoints} 词元币`);
      if (res.drillBonusTickets > 0) lootParts.push(`+${res.drillBonusTickets} 扭蛋币`);
      if (res.drillBonusShards > 0) lootParts.push(`+${res.drillBonusShards} 小马碎片`);
      if (res.sitePointsAwarded > 0) lootParts.push(`+${res.sitePointsAwarded} 站内积分`);
      if (res.isNewRecord) lootParts.push("刷新个人纪录！");

      if (viewportRef.current) {
        showEvolutionRibbon(
          viewportRef.current,
          res.drillSettled ? `压测评级 ${grade}` : `练习赛 ${grade}`,
          `${snap.score} 分 · 最高 ${snap.maxCombo} 连击`,
          lootParts.join(" · ") || "已记录至每周压测抢修榜",
          isHigh ? "gold" : "cyan",
        );
      }
    },
    [gateway, notifyHostBalance, sound],
  );

  // Mount BunkerCanvas once into stageHostRef
  useEffect(() => {
    const host = stageHostRef.current;
    if (!host) return undefined;
    const canvas = new BunkerCanvas(host, {
      assetBase: nativeHost.assetBase,
      onSelectFloor: (floorId) => {
        sound.playClick();
        if (floorId === "b2" || floorId === "b5" || floorId === "b8") sound.setAmbientTheme("cool");
        else if (floorId === "b4" || floorId === "b7" || floorId === "b9") sound.setAmbientTheme("cavern");
        else sound.setAmbientTheme("warm");
        if (stateRef.current.visitingNeighbor) return;
        setInspectorClosing(false);
        setSelectedFloor(floorId);
      },
      onElevatorArrive: () => {
        sound.playElevatorDing();
      },
      onTriggerEvent: (kind: BunkerEventKind, x: number, y: number) => {
        if (kind === "pet_cat") sound.playMeow();
        else if (kind === "steam_vent") sound.playSteam();
        else sound.playCoin();

        void gateway.triggerEvent(kind).then((res) => {
          setAppData(res.data);
          const drop = res.extraDrop ? ` ${res.extraDrop}` : "";
          const suffix = res.awarded > 0 ? `${res.critical ? "1.5x 暴击 " : ""}+${res.awarded}${drop}` : "已达上限";
          canvasRef.current?.spawnFloater(x, y, `${res.label} ${suffix}`, res.critical ? "#ffd866" : "#ffe27a");
          showToast(
            res.awarded > 0
              ? `${res.critical ? "超频暴击 1.5x · " : ""}${res.label}，获得 ${res.awarded} 词元币${res.extraDrop ? `与 ${res.extraDrop}` : ""}`
              : "今日事件奖励已领满",
          );
        });
      },
      onClickBoss: (hits: number) => {
        sound.playClick();
        const bossTarget = stateRef.current.appData?.bunker.rules?.bossPokeHits ?? BOSS_POKE_HITS_THRESHOLD;
        if (hits === bossTarget) {
          void gateway.claimBossEgg(hits).then((res) => {
            setAppData(res.data);
            if (res.sitePointsAwarded && res.sitePointsAwarded > 0) notifyHostBalance(res.sitePointsAwarded);
            if (res.awarded > 0) {
              sound.playCoin();
              const siteStr = res.sitePointsAwarded ? ` · 站内积分 +${res.sitePointsAwarded}` : "";
              showToast(`牛老板巡检任务达成，获得 ${res.awarded} 词元币${siteStr}`);
            }
          });
        } else if (hits < bossTarget) {
          showToast(`汇报进度 ${hits}/${bossTarget}`);
        }
      },
      onClickGacha: () => {
        sound.playClick();
        openPanel("gacha");
      },
      onClickWonder: () => {
        sound.playClick();
        setRankTab("wonder");
        openPanel("ranking");
      },
      onPokeAdvisor: () => {
        sound.playClick();
      },
      onDrillTick: (snap) => {
        setDrillSnapshot({ ...snap });
      },
      onDrillHit: (snap) => {
        sound.playComboHit(snap.combo);
        setDrillSnapshot({ ...snap });
      },
      onDrillComplete: (snap) => {
        setDrillSnapshot(null);
        void handleDrillComplete(snap);
      },
      onGreetVip: (vipId, fromInvite, x, y) => {
        const isFavorite = Boolean(stateRef.current.ranking?.favoriteVipId && stateRef.current.ranking.favoriteVipId === vipId);
        if (isFavorite) sound.playEvolution();
        else sound.playUpgrade();
        void gateway.greetAiVip(vipId, fromInvite, isFavorite).then((res) => {
          setAppData(res.data);
          if (res.ok) {
            const label = res.extra ? `+${res.awarded} 词元币 ${res.extra}` : `+${res.awarded} 词元币`;
            canvasRef.current?.spawnFloater(x, y, `${res.name} ${label}`, isFavorite ? "#ffd866" : "#7eeeff");
            if (isFavorite && viewportRef.current) {
              showEvolutionRibbon(viewportRef.current, "主力模型共鸣", `${res.name} 特别礼盒`, `+${res.awarded} 词元币 双倍羁绊`, "gold");
            } else {
              showToast(`接待「${res.name}」成功：+${res.awarded} 词元币${res.extra ? `，${res.extra}` : ""}`);
            }
          } else {
            showToast(res.extra || "接待失败");
          }
        });
      },
    });
    canvasRef.current = canvas;
    canvas.setLocale(stateRef.current.locale);
    return () => {
      canvas.destroy();
      canvasRef.current = null;
    };
  }, [gateway, handleDrillComplete, nativeHost.assetBase, notifyHostBalance, openPanel, showToast, sound]);

  // Reactively sync BunkerCanvas whenever game state, ranking, overclock, or neighbor changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !appData) return;
    if (visitingNeighbor) {
      canvas.setState(
        visitingNeighbor.floors,
        visitingNeighbor.crew,
        visitingNeighbor.vips,
        ranking?.totalTokens ?? 1_000_000,
        1.5,
        {
          advisorVipId: visitingNeighbor.advisorVipId,
          era: visitingNeighbor.era,
          feverActive: false,
          synergies: [],
          isVisiting: true,
          nightOwlActive: appData.bunker.nightOwlActive,
        },
      );
      return;
    }
    canvas.setState(
      appData.bunker.floors,
      appData.bunker.crew,
      appData.bunker.vips,
      ranking?.totalTokens ?? 1_000_000,
      overclock.totalMultiplier,
      {
        advisorVipId: appData.bunker.advisorVipId,
        favoriteVipId: ranking?.favoriteVipId ?? "",
        wonderProgress: appData.bunker.wonder.progress,
        era: appData.bunker.prestige.era,
        coreOverdriveRank: appData.bunker.coreOverdrive?.rank ?? 0,
        feverActive: appData.bunker.fever.active,
        synergies: appData.bunker.synergies,
        activeModels: appData.bunker.activeModels ?? [],
        isVisiting: false,
        nightOwlActive: appData.bunker.nightOwlActive,
      },
    );
  }, [appData, overclock.totalMultiplier, ranking?.favoriteVipId, ranking?.totalTokens, visitingNeighbor]);

  // Celebrate Overall Bunker Rank Ascension (C -> B -> A -> S -> SS -> SSS -> EX)
  useEffect(() => {
    if (!appData) return;
    const summary = computeBunkerCultivationSummary(appData);
    const nextIdx = POWER_RANK_ORDER.indexOf(summary.overall.tier);
    const prevIdx = prevOverallRankRef.current;
    if (prevIdx >= 0 && nextIdx > prevIdx) {
      sound.playEvolution();
      if (viewportRef.current) {
        const loc = stateRef.current.i18n;
        showEvolutionRibbon(
          viewportRef.current,
          loc.t("综合评级跃升", "RANK ASCENSION"),
          loc.isEn ? `Promoted to Rank ${summary.overall.tier}` : `晋级 ${summary.overall.tier} 级算力地堡`,
          loc.isEn ? `Total Power ${summary.overall.score}` : `综合战力 ${summary.overall.score}`,
          "gold",
        );
      }
    }
    prevOverallRankRef.current = nextIdx;
  }, [appData, sound]);

  // Generate high-res PNG poster whenever Codex -> Poster tab is active
  useEffect(() => {
    if (activePanel !== "codex" || codexTab !== "poster" || !appData || !canvasRef.current) return;
    let alive = true;
    const canvasEl = canvasRef.current.getCanvasElement();
    void import("./posterExport").then((m) => {
      if (!alive) return;
      setPosterDataUrl(m.renderBunkerPosterDataUrl(canvasEl, appData, overclock, fmtTokens(ranking?.totalTokens ?? 0), brand, capabilities.siteName, locale));
    });
    return () => { alive = false; };
  }, [activePanel, appData, brand, capabilities.siteName, codexTab, locale, overclock, ranking?.totalTokens]);

  // Lazily code-split & mount independent StarshipCanvas on first visit to Starship realm
  useEffect(() => {
    if (!starshipMounted) return undefined;
    const host = starshipHostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let sc: StarshipCanvas | null = null;
    void import("./StarshipCanvas").then(({ StarshipCanvas: StarshipCanvasCtor }) => {
      if (disposed || !starshipHostRef.current) return;
      sc = new StarshipCanvasCtor(starshipHostRef.current, {
        assetBase: nativeHost.assetBase,
        onSelectDeck: (deckId) => {
          sound.playClick();
          setSelectedStarshipDeck(deckId);
          setStarshipExpanded(true);
        },
      });
      starshipCanvasRef.current = sc;
      sc.setLocale(stateRef.current.locale);
      sc.setState(stateRef.current.appData?.starship ?? null);
      const covered = stateRef.current.activePanel !== "none" || stateRef.current.welcomeVisible || document.hidden;
      sc.setPaused(stateRef.current.activeRealm !== "starship" || covered);
    });
    return () => {
      disposed = true;
      sc?.destroy();
      starshipCanvasRef.current = null;
    };
  }, [nativeHost.assetBase, sound, starshipMounted]);

  // Lazily code-split & mount independent StationCanvas on first visit to Space Station realm
  useEffect(() => {
    if (!stationMounted) return undefined;
    const host = stationHostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let stc: StationCanvas | null = null;
    void import("./StationCanvas").then(({ StationCanvas: StationCanvasCtor }) => {
      if (disposed || !stationHostRef.current) return;
      stc = new StationCanvasCtor(stationHostRef.current, {
        assetBase: nativeHost.assetBase,
        onSelectModule: (modId) => {
          sound.playClick();
          setSelectedStationModule(modId);
          setStationExpanded(true);
        },
      });
      stationCanvasRef.current = stc;
      stc.setLocale(stateRef.current.locale);
      stc.setState(stateRef.current.appData?.station ?? null);
      const covered = stateRef.current.activePanel !== "none" || stateRef.current.welcomeVisible || document.hidden;
      stc.setPaused(stateRef.current.activeRealm !== "station" || covered);
    });
    return () => {
      disposed = true;
      stc?.destroy();
      stationCanvasRef.current = null;
    };
  }, [nativeHost.assetBase, sound, stationMounted]);

  // Sync StarshipCanvas & StationCanvas state and selection
  useEffect(() => {
    starshipCanvasRef.current?.setState(appData?.starship ?? null);
  }, [appData?.starship]);

  useEffect(() => {
    starshipCanvasRef.current?.setSelectedDeck(selectedStarshipDeck);
  }, [selectedStarshipDeck]);

  useEffect(() => {
    stationCanvasRef.current?.setState(appData?.station ?? null);
  }, [appData?.station]);

  useEffect(() => {
    stationCanvasRef.current?.setSelectedModule(selectedStationModule);
  }, [selectedStationModule]);

  // Pause whichever Canvas is hidden, covered by a modal, or backgrounded tab (zero wasted GPU!)
  useEffect(() => {
    const syncPause = () => {
      const covered = activePanel !== "none" || welcomeVisible || document.hidden;
      canvasRef.current?.setPaused(activeRealm !== "bunker" || covered);
      starshipCanvasRef.current?.setPaused(activeRealm !== "starship" || covered);
      stationCanvasRef.current?.setPaused(activeRealm !== "station" || covered);
    };
    syncPause();
    document.addEventListener("visibilitychange", syncPause);
    return () => document.removeEventListener("visibilitychange", syncPause);
  }, [activePanel, activeRealm, welcomeVisible]);

  // Reset modal scroll position ONLY when opening a modal or switching tabs (never on 1s appData ticks!)
  useEffect(() => {
    const el = modalBodyRef.current;
    if (!el || activePanel === "none") return;
    el.scrollTop = 0;
  }, [activePanel, buildTab, crewTab, rankTab, questTab, codexTab]);

  // Keep dynamic top/bottom scroll-fade masks in sync without disturbing scroll position
  useEffect(() => {
    const el = modalBodyRef.current;
    if (!el || activePanel === "none") return undefined;
    const syncFade = () => {
      const canTop = el.scrollTop > 8;
      const canBottom = el.scrollTop + el.clientHeight < el.scrollHeight - 8;
      el.classList.toggle("has-scroll-top", canTop);
      el.classList.toggle("has-scroll-bottom", canBottom);
    };
    const raf = requestAnimationFrame(syncFade);
    el.addEventListener("scroll", syncFade, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(syncFade);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("scroll", syncFade);
      ro?.disconnect();
    };
  }, [activePanel, buildTab, crewTab, rankTab, questTab, codexTab, appData]);

  // Modal focus trap + initial focus inside dialog
  useEffect(() => {
    if (activePanel === "none") return undefined;
    const card = modalCardRef.current;
    if (!card) return undefined;
    const raf = requestAnimationFrame(() => {
      if (!card.contains(document.activeElement)) {
        card.focus({ preventScroll: true });
      }
    });
    const onTrapKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusables = Array.from(
        card.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !card.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !card.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    card.addEventListener("keydown", onTrapKey);
    return () => {
      cancelAnimationFrame(raf);
      card.removeEventListener("keydown", onTrapKey);
    };
  }, [activePanel]);

  // Bootstrap discovery, initial fetch, onboarding checks, and background timers
  useEffect(() => {
    let cancelled = false;
    let tutorialTimer = 0;
    let welcomeTimer = 0;

    void (async () => {
      await gateway.discover();
      if (cancelled) return;
      setCapabilities({ ...gateway.getCapabilities() });
      const initialData = await refreshAll();
      if (cancelled || !initialData) return;

      const isTest = new URLSearchParams(window.location.search).get("test") === "1";
      if (!isTest) {
        let tutorialDone = false;
        try {
          tutorialDone = window.localStorage.getItem(TUTORIAL_KEY) === "done";
        } catch {
          tutorialDone = true;
        }
        if (!tutorialDone) {
          tutorialTimer = window.setTimeout(() => {
            if (!cancelled && stateRef.current.activePanel === "none" && stateRef.current.tutorialStep < 0) {
              setTutorialStep(0);
            }
          }, 600);
        } else {
          let welcomeSeen = false;
          try {
            welcomeSeen = window.sessionStorage.getItem("oh_haolema_welcome_seen") === "1";
          } catch {
            welcomeSeen = true;
          }
          const b = initialData.bunker;
          if (!welcomeSeen && (b.pendingCollect >= 15 || b.expeditions.readyCount > 0 || getQuestClaimCounts(initialData).total > 0)) {
            welcomeTimer = window.setTimeout(() => {
              if (!cancelled && stateRef.current.activePanel === "none" && stateRef.current.tutorialStep < 0) {
                openWelcomeReport();
              }
            }, 420);
          }
        }
      }
    })();

    const rankingInterval = window.setInterval(() => {
      if (!cancelled && !document.hidden) void refreshRankingOnly();
    }, 30000);

    const hudTickInterval = window.setInterval(() => {
      if (cancelled || document.hidden) return;
      const cur = stateRef.current.appData;
      if (!cur) return;
      const fv = cur.bunker.fever;
      if (fv.active && fv.until > Date.now()) {
        const remainingSec = Math.max(0, Math.ceil((fv.until - Date.now()) / 1000));
        if (remainingSec !== fv.remainingSec) {
          setAppData((prev) =>
            prev ? { ...prev, bunker: { ...prev.bunker, fever: { ...prev.bunker.fever, remainingSec } } } : prev,
          );
        }
      } else if (fv.active && fv.until <= Date.now()) {
        void refreshAll();
      }
      const av = cur.starship?.activeVoyage;
      if (av && !av.ready) {
        const now = Date.now();
        if (av.endsAt <= now) {
          void gateway.fetchBunker().then((d) => {
            if (!cancelled) setAppData(d);
          });
        } else {
          const remainingSec = Math.max(0, Math.ceil((av.endsAt - now) / 1000));
          const totalMs = Math.max(1, av.endsAt - av.startedAt);
          const progressPct = Math.min(100, Math.max(0, Math.round(((now - av.startedAt) * 100) / totalMs)));
          if (remainingSec !== av.remainingSec) {
            setAppData((prev) =>
              prev?.starship?.activeVoyage
                ? {
                    ...prev,
                    starship: {
                      ...prev.starship,
                      activeVoyage: { ...prev.starship.activeVoyage, remainingSec, progressPct },
                    },
                  }
                : prev,
            );
          }
        }
      }
      // Haolema 2.0: live 1s countdown on active build jobs & Station Foundry jobs + auto-settle when finished
      const engJobs = cur.bunker.engineeringQueue?.jobs ?? [];
      const fJobs = cur.station?.foundryQueue ?? [];
      if (engJobs.length > 0 || fJobs.length > 0) {
        const now = Date.now();
        const anyBuildFinished = engJobs.some((j) => j.endsAt <= now);
        if (anyBuildFinished) {
          void gateway.syncQueues().then((res) => {
            if (!cancelled) {
              setAppData(res.data);
              if (res.completedCount > 0) {
                sound.playEvolution();
                showToast(stateRef.current.i18n.t(`已有 ${res.completedCount} 项工程竣工投产！`, `${res.completedCount} build job(s) completed!`));
              }
            }
          });
        } else {
          const patchJob = <T extends { endsAt: number; totalSec: number; remainingSec: number; progressPct: number; freeFinish: boolean; ready: boolean }>(j: T): T => {
            const remSec = Math.max(0, Math.ceil((j.endsAt - now) / 1000));
            const tot = Math.max(1, j.totalSec);
            const pct = remSec === 0 ? 100 : Math.min(100, Math.round((Math.max(0, tot - remSec) / tot) * 100));
            return { ...j, remainingSec: remSec, progressPct: pct, freeFinish: remSec > 0 && remSec <= 300, ready: remSec === 0 };
          };
          setAppData((prev) => {
            if (!prev) return prev;
            const nextJobs = (prev.bunker.engineeringQueue?.jobs ?? []).map(patchJob);
            const byKey = new Map(nextJobs.map((j) => [`${j.realm}:${j.targetId}`, j]));
            const nextFoundry = prev.station?.foundryQueue ? prev.station.foundryQueue.map(patchJob) : undefined;
            return {
              ...prev,
              bunker: {
                ...prev.bunker,
                floors: prev.bunker.floors.map((f) => (f.activeJob ? { ...f, activeJob: byKey.get(`bunker:${f.id}`) ?? patchJob(f.activeJob) } : f)),
                tech: prev.bunker.tech.map((tc) => (tc.activeJob ? { ...tc, activeJob: byKey.get(`bunker:${tc.id}`) ?? patchJob(tc.activeJob) } : tc)),
                engineeringQueue: prev.bunker.engineeringQueue ? { ...prev.bunker.engineeringQueue, jobs: nextJobs } : prev.bunker.engineeringQueue,
              },
              starship: prev.starship
                ? {
                    ...prev.starship,
                    decks: prev.starship.decks.map((d) => (d.activeJob ? { ...d, activeJob: byKey.get(`starship:${d.id}`) ?? patchJob(d.activeJob) } : d)),
                    systems: prev.starship.systems.map((s) => (s.activeJob ? { ...s, activeJob: byKey.get(`starship:${s.id}`) ?? patchJob(s.activeJob) } : s)),
                  }
                : prev.starship,
              station: prev.station
                ? {
                    ...prev.station,
                    modules: prev.station.modules.map((m) => (m.activeJob ? { ...m, activeJob: byKey.get(`station:${m.id}`) ?? patchJob(m.activeJob) } : m)),
                    research: prev.station.research.map((r) => (r.activeJob ? { ...r, activeJob: byKey.get(`station:${r.id}`) ?? patchJob(r.activeJob) } : r)),
                    foundryQueue: nextFoundry ?? prev.station.foundryQueue,
                  }
                : prev.station,
              colony: prev.colony
                ? {
                    ...prev.colony,
                    outposts: prev.colony.outposts.map((o) => (o.activeJob ? { ...o, activeJob: byKey.get(`colony:${o.id}`) ?? patchJob(o.activeJob) } : o)),
                    directives: prev.colony.directives.map((d) => (d.activeJob ? { ...d, activeJob: byKey.get(`colony:${d.id}`) ?? patchJob(d.activeJob) } : d)),
                  }
                : prev.colony,
            };
          });
        }
      }
      if (
        stateRef.current.activePanel === "crew" &&
        stateRef.current.crewTab === "expeditions" &&
        cur.bunker.expeditions.active.length > 0
      ) {
        const anyReady = cur.bunker.expeditions.active.some((a) => a.ready);
        if (anyReady || Math.floor(Date.now() / 1000) % 5 === 0) {
          void gateway.fetchBunker().then((d) => {
            if (!cancelled) setAppData(d);
          });
        }
      }
    }, 1000);

    return () => {
      cancelled = true;
      if (tutorialTimer) window.clearTimeout(tutorialTimer);
      if (welcomeTimer) window.clearTimeout(welcomeTimer);
      window.clearInterval(rankingInterval);
      window.clearInterval(hudTickInterval);
    };
  }, [gateway, openWelcomeReport, refreshAll, refreshRankingOnly]);

  // Action handlers
  const handleCollectIdle = useCallback(
    async (anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.collectIdle();
        setAppData(res.data);
        if (res.collected > 0) {
          sound.playUpgrade();
          canvasRef.current?.celebrateFloor(
            "b2",
            `${res.critical ? "超频暴击 1.5x " : "收取离线产出 "}+${res.collected}`,
            res.critical ? "#ffd866" : "#57d68d",
            res.critical ? "milestone" : "normal",
          );
          if (viewportRef.current) {
            spawnFloatingDelta(
              viewportRef.current,
              origin,
              `${res.critical ? "1.5x 暴击 " : ""}+${res.collected} 词元币`,
              res.critical ? "gold" : "ok",
            );
            spawnFlyingOrbs(
              viewportRef.current,
              origin,
              "[data-hud-points]",
              res.critical ? 10 : 7,
              res.critical ? "gold" : "ok",
            );
          }
          showToast(
            `${res.critical ? "触发超频暴击 1.5x，额外" : "已"}收取离线产出 ${res.collected} 词元币（+20 赛季经验）`,
          );
          if (stateRef.current.tutorialStep === 1) setTutorialStep(2);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleEmpireCollectAll = useCallback(
    async (anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.empireCollectAll();
        setAppData(res.data);
        if (res.ok && res.sourcesCollected > 0) {
          if (res.bunkerCrit) sound.playEvolution();
          else sound.playUpgrade();
          const items: Array<{ text: string; tone: "gold" | "cyan" | "ok" }> = [];
          const summaryParts: string[] = [];
          if (res.bunkerPoints > 0) {
            const label = `${res.bunkerCrit ? "暴击 " : ""}+${res.bunkerPoints.toLocaleString()} 词元币`;
            items.push({ text: label, tone: res.bunkerCrit ? "gold" : "ok" });
            summaryParts.push(label);
            canvasRef.current?.celebrateFloor("b2", label, res.bunkerCrit ? "#ffd866" : "#57d68d", res.bunkerCrit ? "milestone" : "normal");
          }
          if (res.starDust > 0) {
            const label = `+${res.starDust.toLocaleString()} 星尘`;
            items.push({ text: label, tone: "cyan" });
            summaryParts.push(label);
          }
          if (res.orbitAlloy > 0) {
            const label = `+${res.orbitAlloy.toLocaleString()} 轨道晶圆`;
            items.push({ text: label, tone: "ok" });
            summaryParts.push(label);
          }
          const totalHe3 = res.colonyHe3 + res.planetHe3;
          if (totalHe3 > 0) {
            const label = `+${totalHe3.toLocaleString()} 氦-3`;
            items.push({ text: label, tone: "gold" });
            summaryParts.push(label);
          }
          if (res.planetSpec > 0) {
            const specTxt = Object.entries(res.specBreakdown)
              .map(([k, v]) => `${k} +${v}`)
              .join(" · ");
            const label = specTxt || `异星特产 +${res.planetSpec}`;
            items.push({ text: label, tone: "cyan" });
            summaryParts.push(label);
          }
          if (viewportRef.current) {
            spawnEmpireWaterfall(viewportRef.current, origin, items);
          }
          showToast(`全域巡收完成（${res.sourcesCollected} 处）：${summaryParts.join(" · ")}`);
          if (stateRef.current.tutorialStep === 1) setTutorialStep(2);
        } else {
          showToast(res.message || "当前各基地暂无可收产出");
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleTrainCrew = useCallback(
    async (crewId: string, steps: number, anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.trainCrew(crewId, steps);
        setAppData(res.data);
        if (res.ok) {
          if (res.crossedMilestone) {
            sound.playEvolution();
            if (viewportRef.current) {
              spawnMilestoneBurst(viewportRef.current, origin, `Lv.${res.newLevel} 质变突破 +6%`, "gold");
              spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 9, "gold");
            }
          } else {
            sound.playUpgrade();
            if (viewportRef.current) {
              spawnFloatingDelta(viewportRef.current, origin, `特训 +${res.trainedLevels} → Lv.${res.newLevel}`, "cyan");
              spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 5, "cyan");
            }
          }
          triggerRowFlash(`crew:${crewId}`);
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound, triggerRowFlash],
  );

  const handleClaimAirdrop = useCallback(
    async (anchor?: HTMLElement | null) => {
      const cur = stateRef.current.appData;
      if (stateRef.current.busyAction || !cur) return;
      const ad = cur.bunker.tokenAirdrop;
      if (!ad || !ad.ready || ad.claimableCrates <= 0) {
        sound.playClick();
        setCodexTab("overclock");
        openPanel("codex");
        return;
      }
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.claimTokenAirdrop();
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          canvasRef.current?.celebrateFloor("b1", `API 空投 ×${res.crates} +${res.awardedPoints}`, "#5ce6ff", "milestone");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `+${res.awardedPoints} 词元币`, "cyan");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", Math.min(12, 5 + res.crates * 2), "cyan");
            showEvolutionRibbon(
              viewportRef.current,
              `${gateway.getCapabilities().siteName || "本站"} 算力空投`,
              `拆开 ${res.crates} 个补给箱 · +${res.awardedPoints} 词元币`,
              res.extraText || "真实 API 消耗已回馈地堡",
              "cyan",
            );
          }
        } else {
          showToast(res.message);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, openPanel, showToast, sound],
  );

  const handleStartStressTest = useCallback(
    async (anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      if (canvasRef.current?.isStressDrillActive()) {
        showToast("30 秒抢修战正在进行中，快点画布危机气泡！");
        return;
      }
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.startStressTest();
        setAppData(res.data);
        if (res.ok) {
          closePanel();
          closeInspector();
          sound.playFever();
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "30s 抢修战打响！", "gold");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 8, "gold");
          }
          canvasRef.current?.startStressDrill(30);
          showToast(res.message);
        } else {
          showToast(res.message);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, closeInspector, closePanel, gateway, showToast, sound],
  );

  const handleUnlockFloor = useCallback(
    async (floorId: FloorId, anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.unlockFloor(floorId);
        setAppData(res.data);
        const nextFloor = res.data.bunker.floors.find((f) => f.id === floorId);
        if (res.ok) {
          triggerRowFlash(`floor:${floorId}`);
          if (res.sitePointsAwarded && res.sitePointsAwarded > 0) notifyHostBalance(res.sitePointsAwarded);
          sound.playDig();
          canvasRef.current?.focusFloor(floorId);
          canvasRef.current?.celebrateFloor(floorId, `${floorId.toUpperCase()} 开挖完成`, "#ffd866", "dig");
          pulseInspectorFlash();
          const fxPt = origin ?? canvasRef.current?.getFloorScreenCenter(floorId) ?? null;
          const yGain = nextFloor?.effectiveYield ?? nextFloor?.yieldPerLevel ?? 0;
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, fxPt, `掘通 ${nextFloor?.code ?? floorId.toUpperCase()}  +${yGain}/时`, "gold");
            spawnFlyingOrbs(viewportRef.current, fxPt, "[data-stat-yield]", 7, "gold");
            showEvolutionRibbon(
              viewportRef.current,
              "新层掘通",
              `${nextFloor?.code ?? floorId.toUpperCase()} ${nextFloor?.name ?? ""}`.trim(),
              `${yGain > 0 ? `时产新增 +${yGain}/时` : ""}${res.sitePointsAwarded ? ` · 站内积分 +${res.sitePointsAwarded}` : ""}`.trim(),
              "gold",
            );
          }
        } else {
          showToast(res.message);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, notifyHostBalance, pulseInspectorFlash, showToast, sound, triggerRowFlash],
  );

  const handleUpgradeFloor = useCallback(
    async (floorId: FloorId, anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      const prevFloor = stateRef.current.appData?.bunker.floors.find((f) => f.id === floorId);
      const prevLevel = prevFloor?.level ?? 1;
      const prevYield = prevFloor?.effectiveYield ?? 0;
      const prevTier = prevFloor ? getFloorVisualTier(floorId, prevFloor.level) : 1;
      try {
        const res = await gateway.upgradeFloor(floorId);
        setAppData(res.data);
        const nextFloor = res.data.bunker.floors.find((f) => f.id === floorId);
        const nextLevel = nextFloor?.level ?? prevLevel + 1;
        const nextYield = nextFloor?.effectiveYield ?? prevYield;
        const yieldDelta = Math.max(0, nextYield - prevYield);
        const nextTier = nextFloor ? getFloorVisualTier(floorId, nextFloor.level) : prevTier;
        const evolved = nextTier > prevTier;
        const hitMilestone = Boolean(res.hitMilestone);
        if (res.ok) {
          triggerRowFlash(`floor:${floorId}`, evolved);
          if (evolved || hitMilestone) sound.playEvolution();
          else sound.playUpgrade();
          const label = evolved
            ? `建筑进化 ${getVisualTierLabel(nextTier)}`
            : hitMilestone
              ? "质变产速跃迁"
              : `Lv.${nextLevel} 升级完成`;
          const intensity = evolved ? "evolution" : hitMilestone ? "milestone" : "normal";
          canvasRef.current?.celebrateFloor(floorId, label, evolved || hitMilestone ? "#ffd866" : "#5ce6ff", intensity);
          pulseInspectorFlash();
          const fxPt = origin ?? canvasRef.current?.getFloorScreenCenter(floorId) ?? null;
          const fxTone = evolved || hitMilestone ? "gold" : "cyan";
          if (viewportRef.current) {
            spawnFloatingDelta(
              viewportRef.current,
              fxPt,
              `Lv.${prevLevel} -> Lv.${nextLevel}${yieldDelta > 0 ? `  +${yieldDelta}/时` : ""}`,
              fxTone,
            );
            spawnFlyingOrbs(viewportRef.current, fxPt, "[data-stat-yield]", evolved || hitMilestone ? 9 : 5, fxTone);
            if (evolved) {
              showEvolutionRibbon(
                viewportRef.current,
                `${nextFloor?.code ?? floorId.toUpperCase()} 建筑进化`,
                `${getVisualTierLabel(nextTier)} 实景解锁`,
                yieldDelta > 0 ? `时产 +${yieldDelta}/时` : `Lv.${nextLevel}`,
                "gold",
              );
            } else if (hitMilestone) {
              showEvolutionRibbon(
                viewportRef.current,
                `${nextFloor?.code ?? floorId.toUpperCase()} 质变跃迁`,
                `Lv.${nextLevel} 产速 x${nextFloor?.milestoneMult ?? 2}`,
                `当前时产 +${nextYield}/时`,
                "cyan",
              );
            } else {
              showToast(res.message);
            }
          }
        } else {
          showToast(res.message);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, pulseInspectorFlash, showToast, sound, triggerRowFlash],
  );

  const handleEnterVisitMode = useCallback(
    async (targetUserId: number | string, targetName = "") => {
      const res = await gateway.fetchNeighborBunker(targetUserId, targetName);
      if (!res.ok || !res.neighbor) {
        showToast(res.message || "无法串门该地堡");
        return;
      }
      setVisitingNeighbor(res.neighbor);
      closeInspector(true);
      closePanel();
      canvasRef.current?.resetCamera();
      sound.playElevatorDing();
      showToast(`已乘黄铜电梯抵达「${res.neighbor.name}」的地下算力地堡`);
    },
    [closeInspector, closePanel, gateway, showToast, sound],
  );

  const handleExitVisitMode = useCallback(() => {
    setVisitingNeighbor(null);
    canvasRef.current?.resetCamera();
    showToast("已返回自家算力地堡");
  }, [showToast]);

  const handleSelectRealm = useCallback(
    (realm: ActiveRealm) => {
      const prevRealm = stateRef.current.activeRealm;
      if (realm === "starship") {
        if (stateRef.current.drillSnapshot?.active) {
          showToast(stateRef.current.i18n.t("压测抢修中，请先完成本局再切换星舰", "Finish the active 429 Drill before switching to Starship"));
          return;
        }
        setVisitingNeighbor(null);
        closeInspector(true);
        closePanel();
        setStarshipMounted(true);
        setActiveRealm("starship");
        sound.playElevatorDing();
        if (prevRealm !== "starship" && viewportRef.current) {
          playRealmWarpTransition(
            viewportRef.current,
            "cyan",
            stateRef.current.i18n.t("OH-STARSHIP 01", "OH-STARSHIP 01"),
            stateRef.current.i18n.t("曲率跃迁 · 深空星舰基地", "Warp Transition · Starship Realm"),
          );
        }
        return;
      }
      if (realm === "station") {
        if (stateRef.current.drillSnapshot?.active) {
          showToast(stateRef.current.i18n.t("压测抢修中，请先完成本局再切换太空站", "Finish the active 429 Drill before switching to Space Station"));
          return;
        }
        setVisitingNeighbor(null);
        closeInspector(true);
        closePanel();
        setStationMounted(true);
        setActiveRealm("station");
        sound.playElevatorDing();
        if (prevRealm !== "station" && viewportRef.current) {
          playRealmWarpTransition(
            viewportRef.current,
            "emerald",
            stateRef.current.i18n.t("近地轨道太空站", "Orbital Space Station"),
            stateRef.current.i18n.t("星港对接 · 工坊与轨道科研", "Docking · Foundry & Research"),
          );
        }
        return;
      }
      if (realm === "colony") {
        if (stateRef.current.drillSnapshot?.active) {
          showToast(stateRef.current.i18n.t("压测抢修中，请先完成本局再切换殖民地", "Finish the active 429 Drill before switching to Planetary Colony"));
          return;
        }
        setVisitingNeighbor(null);
        closeInspector(true);
        closePanel();
        setActiveRealm("colony");
        sound.playElevatorDing();
        if (prevRealm !== "colony" && viewportRef.current) {
          playRealmWarpTransition(
            viewportRef.current,
            "amber",
            stateRef.current.i18n.t("星域星图与行星殖民", "Galaxy & Planetary Colony"),
            stateRef.current.i18n.t("星际远征 · 氦-3 与异星城建", "Conquest · Helium-3 & City Builder"),
          );
        }
        return;
      }
      closePanel();
      setActiveRealm("bunker");
      sound.playTabSwitch();
      if (prevRealm !== "bunker" && viewportRef.current) {
        playRealmWarpTransition(
          viewportRef.current,
          "gold",
          stateRef.current.i18n.t("地下算力地堡", "Compute Bunker"),
          stateRef.current.i18n.t("返回主堡 · 地表至深层矿脉", "Home Base · Surface to Deep Core"),
        );
      }
    },
    [closeInspector, closePanel, showToast, sound],
  );

  const handleJumpToMaterial = useCallback(
    (matKey: string) => {
      const cur = stateRef.current.appData;
      const t = stateRef.current.i18n.t;
      sound.playClick();
      if (matKey === "points") {
        handleSelectRealm("bunker");
        if ((cur?.bunker.pendingCollect ?? 0) > 0 && viewportRef.current) {
          spotlightJumpTarget(viewportRef.current, "[data-collect-idle]");
          showToast(t("已切回主地堡：点击右上角收取离线词元币，或通过每日连签与压测快速入账", "Switched to Bunker: collect idle Token Coins or run check-in & 429 drill"));
        } else {
          setBuildTab("floors");
          openPanel("build");
          showToast(t("词元币由地堡楼层挂机、API 补给箱与 429 压测稳定产出", "Earn Token Coins via Bunker idle yield, API drops & 429 drills"));
        }
        return;
      }
      if (matKey === "chipDust") {
        setCrewTab("chips");
        openPanel("crew");
        if (viewportRef.current) spotlightJumpTarget(viewportRef.current, "[data-chip-dismantle-all]");
        showToast(t("已定位芯片工坊：分解富余芯片或完成远征可稳定获得粉尘", "Jumped to Chips: dismantle surplus copies or run expeditions for Dust"));
        return;
      }
      if (matKey === "starCores") {
        setBuildTab("prestige");
        openPanel("build");
        showToast(t("已定位纪元飞升与超频：飞升、远征与星舰深空航线可获取奇点星核", "Jumped to Ascension: earn Star Cores via Ascension, Expeditions & Voyages"));
        return;
      }
      if (matKey === "promoBadges" || matKey === "latticeCores" || matKey === "hullPlates" || matKey === "colonyPods" || matKey === "orbitAlloy") {
        handleSelectRealm("station");
        if (matKey === "orbitAlloy") {
          setStationFocusTab({ tab: "modules", seq: Date.now() });
          showToast(t("已切换至轨道太空站 · 收取或扩建模块获取轨道晶圆", "Switched to Space Station for Orbit Alloy"));
        } else {
          setStationFocusTab({ tab: "foundry", seq: Date.now() });
          if (viewportRef.current) {
            spotlightJumpTarget(viewportRef.current, `[data-foundry-recipe-card="craft_promo_badge"]`);
          }
          showToast(
            cur?.station?.launched
              ? t("已直达太空站工坊 · 锻造轨道精材（通用晋升/精炼/舰体/登陆舱）", "Jumped to Station Foundry: craft Orbital Alloy Parts")
              : t("轨道精材由太空站工坊锻造 · 请先启航星舰并建造太空站", "Orbital Alloy Parts are crafted in Station Foundry — build Station first"),
          );
        }
        return;
      }
      if (matKey === "computeBeacons" || matKey === "starCharts" || matKey === "starDust") {
        handleSelectRealm("starship");
        setStarshipFocusTab({ tab: matKey === "starDust" ? "decks" : "voyages", seq: Date.now() });
        showToast(
          cur?.starship?.launched
            ? matKey === "starDust"
              ? t("已切换至独立星舰 · 收取舱室产出或启航获取曲率星尘", "Switched to Starship for StarDust")
              : t("已直达星舰深空航线 · 派遣曲率航线可掉落深空航标", "Jumped to Starship Voyages for Deep-Space Beacons")
            : t("深空航标由独立星舰航线掉落 · 请先点火启航星舰", "Earned via Starship Voyages — launch Starship first"),
        );
        return;
      }
      if (matKey === "gaiaCores") {
        const hasGaia = Boolean(cur?.galaxy?.planets.find((p) => p.id === "p6_gaia")?.conquered);
        if (hasGaia && (cur?.bunker.materials?.gaiaCores ?? 0) >= 2 && cur?.station?.launched) {
          handleSelectRealm("station");
          setStationFocusTab({ tab: "foundry", seq: Date.now() });
          if (viewportRef.current) spotlightJumpTarget(viewportRef.current, `[data-foundry-recipe-card="craft_gaia_singularity"]`);
          showToast(t("已定位太空站 O6 奇点熔炼：2 盖亚源核 → 1 奇点星核 + 2 扭蛋币", "Jumped to Station O6 Singularity Forge: 2 Gaia Cores -> 1 Star Core + 2 Tickets"));
          return;
        }
        handleSelectRealm("colony");
        setSelectedGalaxyPlanet("p6_gaia");
        setColonyViewMode("map");
        showToast(
          hasGaia
            ? t("已定位 P6 盖亚母星：收集盖亚源核并在太空站 O6 熔炼为奇点星核", "Jumped to P6 Gaia: harvest Gaia Cores and forge Star Cores at Station O6")
            : t("已定位终极 P6 盖亚母星：攻占后可开采盖亚源核", "Jumped to P6 Gaia Homeworld: conquer to harvest Gaia Cores"),
        );
        return;
      }
      if (matKey === "cryoCrystals" || matKey === "xenoGenes" || matKey === "antimatterAlloy" || matKey === "nebulaCapacitors" || matKey === "helium3") {
        const hasGal = Boolean((cur?.galaxy?.conqueredCount ?? 0) > 0 || cur?.colony?.launched);
        if (matKey === "helium3" || hasGal) {
          handleSelectRealm("colony");
          setSelectedGalaxyPlanet(matKey === "helium3" ? "p1_crimson" : "p2_cryo");
          setColonyViewMode("map");
          showToast(
            matKey === "helium3"
              ? t("已切换至殖民星域 · 占领并建设星球获取海量氦-3", "Switched to Planetary Colony for Helium-3")
              : t("已定位殖民星域 P2–P5（特产统一产异星源质，亦可在太空站工坊 O5 提纯）", "Jumped to Galaxy P2–P5 for Xeno Essence (also craftable in Station O5)"),
          );
          return;
        }
        handleSelectRealm("station");
        setStationFocusTab({ tab: "foundry", seq: Date.now() });
        if (viewportRef.current) spotlightJumpTarget(viewportRef.current, `[data-foundry-recipe-card="craft_xeno_serum"]`);
        showToast(t("已定位太空站工坊 O5 异星源质提纯（解锁星域 P2–P5 后亦可星球直产）", "Jumped to Station O5 Xeno Essence extraction"));
      }
    },
    [handleSelectRealm, openPanel, showToast, sound],
  );

  const handleExecuteGoal = useCallback(
    (goal: import("./utils").TrackableGoal) => {
      sound.playClick();
      if (goal.actionRealm !== stateRef.current.activeRealm) {
        handleSelectRealm(goal.actionRealm);
      }
      if (goal.actionPanel === "build") {
        if (goal.actionSubTab === "prestige" || goal.actionSubTab === "floors" || goal.actionSubTab === "tech" || goal.actionSubTab === "alchemy") {
          setBuildTab(goal.actionSubTab);
        }
        openPanel("build");
        return;
      }
      if (goal.actionPanel === "crew") {
        if (goal.actionSubTab === "roster" || goal.actionSubTab === "chips" || goal.actionSubTab === "vips" || goal.actionSubTab === "expeditions") {
          setCrewTab(goal.actionSubTab);
        }
        openPanel("crew");
        return;
      }
      if (goal.actionRealm === "starship" && goal.actionSubTab) {
        setStarshipFocusTab({ tab: goal.actionSubTab as StarshipTab, seq: Date.now() });
        return;
      }
      if (goal.actionRealm === "station" && goal.actionSubTab) {
        setStationFocusTab({ tab: goal.actionSubTab as StationTab, seq: Date.now() });
        if (goal.id === "station:gaia_forge" && viewportRef.current) {
          spotlightJumpTarget(viewportRef.current, `[data-foundry-recipe-card="craft_gaia_singularity"]`);
        }
        return;
      }
      if (goal.actionRealm === "colony" && goal.actionPlanetId) {
        setColonyViewMode("map");
        setSelectedGalaxyPlanet(goal.actionPlanetId);
      }
    },
    [handleSelectRealm, openPanel, sound],
  );

  const handleLaunchStarship = useCallback(
    async (anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.launchStarship();
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          starshipCanvasRef.current?.celebrateDeck("bridge", "OH-STARSHIP 启航！", "#ffd866");
          if (viewportRef.current) {
            spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 10, "cyan");
            showEvolutionRibbon(
              viewportRef.current,
              "独立星舰基地启航",
              "OH-STARSHIP 01 驶入深空轨道",
              "双基地并行产出已激活 · S1 曲率引擎舱与 S3 舰桥上线",
              "cyan",
            );
          }
        } else {
          showToast(res.message);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleUnlockStarshipDeck = useCallback(
    async (deckId: StarshipDeckId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.unlockStarshipDeck(deckId);
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          setSelectedStarshipDeck(deckId);
          starshipCanvasRef.current?.celebrateDeck(deckId, "新舱室启用", "#67e8f9");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "新舱室上线", "cyan");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-starship-yield]", 7, "cyan");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleUpgradeStarshipDeck = useCallback(
    async (deckId: StarshipDeckId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.upgradeStarshipDeck(deckId);
        setAppData(res.data);
        if (res.ok) {
          sound.playUpgrade();
          setSelectedStarshipDeck(deckId);
          const dk = res.data.starship?.decks.find((x) => x.id === deckId);
          starshipCanvasRef.current?.celebrateDeck(deckId, `Lv.${dk?.level ?? ""}`, "#ffd866");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `${dk?.code ?? ""} Lv.${dk?.level ?? ""}`, "gold");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-starship-yield]", 5, "cyan");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleUpgradeStarshipSystem = useCallback(
    async (systemId: StarshipSystemId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.upgradeStarshipSystem(systemId);
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          const sys = res.data.starship?.systems.find((x) => x.id === systemId);
          starshipCanvasRef.current?.celebrateDeck("warp_core", `${sys?.name ?? "改装"} Lv.${sys?.level ?? ""}`, "#67e8f9");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `改装 Lv.${sys?.level ?? ""}`, "cyan");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-starship-yield]", 6, "cyan");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleAssignStarshipSeat = useCallback(
    async (seatIndex: number, vipId: string, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      const prevVipId = stateRef.current.appData?.starship?.seats[seatIndex]?.vipId ?? "";
      try {
        const res = await gateway.assignStarshipSeat(seatIndex, vipId);
        setAppData(res.data);
        if (res.ok) {
          sound.playUpgrade();
          const seat = res.data.starship?.seats[seatIndex];
          if (seat && vipId) {
            starshipCanvasRef.current?.celebrateDeck(seat.deckId, `${seat.vipName} 就位`, "#ffd866");
          }
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, vipId ? "舰桥就位" : "席位已空", "gold");
          }
        }
        if (res.ok && !vipId && prevVipId) {
          showToast(res.message, {
            onUndo: () => {
              void gateway.assignStarshipSeat(seatIndex, prevVipId).then((undoRes) => {
                setAppData(undoRes.data);
                if (undoRes.ok) sound.playUpgrade();
                showToast(undoRes.message);
              });
            },
          });
        } else {
          showToast(res.message);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleCollectStarshipYield = useCallback(
    async (anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.collectStarshipYield();
        setAppData(res.data);
        if (res.ok && res.collected > 0) {
          sound.playCoin();
          starshipCanvasRef.current?.celebrateDeck("cargo_bay", `+${res.collected} 星尘`, "#67e8f9");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `+${res.collected} 星尘`, "cyan");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-starship-stardust]", 8, "cyan");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleStartStarshipVoyage = useCallback(
    async (routeId: StarshipRouteId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.startStarshipVoyage(routeId);
        setAppData(res.data);
        if (res.ok) {
          sound.playFever();
          starshipCanvasRef.current?.celebrateDeck("warp_core", "曲率引擎点火！", "#67e8f9");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "曲率巡航启航", "cyan");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleClaimStarshipVoyage = useCallback(
    async (anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.claimStarshipVoyage();
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          starshipCanvasRef.current?.celebrateDeck("hangar", `+${res.starDust} 星尘 · +${res.points} 词元币`, "#ffd866");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `+${res.starDust} 星尘`, "cyan");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-starship-stardust]", 9, "gold");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  // ==================== Space Station Action Handlers ====================

  const handleLaunchStation = useCallback(
    async (anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.launchStation();
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          stationCanvasRef.current?.celebrateModule("docking_port", "OH-STATION 01 上线！", "#6ee7b7");
          if (viewportRef.current) {
            spawnFlyingOrbs(viewportRef.current, origin, "[data-station-alloy]", 10, "ok");
            showEvolutionRibbon(
              viewportRef.current,
              "独立轨道太空站落成",
              "OH-STATION 01 星环合拢",
              "轨道晶圆体系激活 · O1 对接星港与 O2 光帆环上线",
              "cyan",
            );
          }
        } else {
          showToast(res.message);
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleUnlockStationModule = useCallback(
    async (moduleId: StationModuleId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.unlockStationModule(moduleId);
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          setSelectedStationModule(moduleId);
          stationCanvasRef.current?.celebrateModule(moduleId, "新轨道模块上线", "#6ee7b7");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "模块启用", "ok");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-station-yield]", 7, "ok");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleUpgradeStationModule = useCallback(
    async (moduleId: StationModuleId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.upgradeStationModule(moduleId);
        setAppData(res.data);
        if (res.ok) {
          sound.playUpgrade();
          setSelectedStationModule(moduleId);
          const md = res.data.station?.modules.find((x) => x.id === moduleId);
          stationCanvasRef.current?.celebrateModule(moduleId, `Lv.${md?.level ?? ""}`, "#ffd866");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `${md?.code ?? ""} Lv.${md?.level ?? ""}`, "gold");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-station-yield]", 5, "ok");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleCollectStationYield = useCallback(
    async (anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.collectStationYield();
        setAppData(res.data);
        if (res.ok && res.collected > 0) {
          sound.playCoin();
          stationCanvasRef.current?.celebrateModule("wafer_foundry", `+${res.collected} 轨道晶圆`, "#6ee7b7");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `+${res.collected} 晶圆`, "ok");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-station-alloy]", 8, "ok");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleRunStationOrder = useCallback(
    async (orderId: StationOrderId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.runStationOrder(orderId);
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          stationCanvasRef.current?.celebrateModule("trade_exchange", "星港订单交付", "#ffd866");
          if (viewportRef.current) {
            const lbl =
              res.rewardOrbitAlloy > 0
                ? `+${res.rewardOrbitAlloy} 晶圆`
                : res.rewardStarCores > 0
                  ? `+${res.rewardStarCores} 星核`
                  : `+${res.rewardTickets} 扭蛋币`;
            spawnFloatingDelta(viewportRef.current, origin, lbl, "gold");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-station-alloy]", 7, "gold");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleUpgradeStationResearch = useCallback(
    async (researchId: StationResearchId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.upgradeStationResearch(researchId);
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          const rv = res.data.station?.research.find((x) => x.id === researchId);
          stationCanvasRef.current?.celebrateModule("command_ring", `${rv?.name ?? "科研"} Lv.${rv?.level ?? ""}`, "#6ee7b7");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `科研 Lv.${rv?.level ?? ""}`, "ok");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-station-yield]", 6, "ok");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  // ==================== Haolema 2.0 Stage 1 Action Handlers ====================

  const handleSpeedupJob = useCallback(
    async (jobId: string, mode: "free" | "speedup") => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.speedupJob(jobId, mode);
        setAppData(res.data);
        if (res.ok) {
          if (res.completed) sound.playEvolution();
          else sound.playUpgrade();
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleExchangeGachaTicket = useCallback(async () => {
    if (stateRef.current.busyAction) return;
    setBusyAction(true);
    try {
      const res = await gateway.exchangeGachaTicket();
      setAppData(res.data);
      if (res.ok) sound.playCoin();
      showToast(res.message);
    } finally {
      setBusyAction(false);
    }
  }, [gateway, showToast, sound]);

  const handleDismantleChip = useCallback(
    async (chipId: string, batchAll: boolean, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.dismantleChip(chipId, batchAll);
        setAppData(res.data);
        if (res.ok) {
          sound.playCoin();
          if (chipId) triggerRowFlash(`chip:${chipId}`);
          if (viewportRef.current && res.gainDust > 0) {
            spawnFloatingDelta(viewportRef.current, origin, `+${res.gainDust} 粉尘`, "cyan");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound, triggerRowFlash],
  );

  const handleBreakthroughVip = useCallback(
    async (vipId: string, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.breakthroughVip(vipId);
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          triggerRowFlash(`vip:${vipId}`);
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "位阶突破！", "gold");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 8, "gold");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound, triggerRowFlash],
  );

  const handleStartStationFoundry = useCallback(
    async (recipeId: StationFoundryRecipeId, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.startStationFoundry(recipeId);
        setAppData(res.data);
        if (res.ok) {
          sound.playUpgrade();
          stationCanvasRef.current?.celebrateModule("wafer_foundry", "工坊产线启动", "#6ee7b7");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "工坊开工", "ok");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleClaimStationFoundry = useCallback(
    async (jobId: string, anchor: HTMLElement) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      try {
        const res = await gateway.claimStationFoundry(jobId);
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          stationCanvasRef.current?.celebrateModule("wafer_foundry", "成品入库！", "#fde68a");
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "工坊成品入库", "gold");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 7, "gold");
          }
        }
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleAssignStationCrew = useCallback(
    async (crewId: string) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.assignStationCrew(crewId);
        setAppData(res.data);
        if (res.ok) sound.playUpgrade();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  // ==================== Haolema 2.0 Stage 2 Action Handlers ====================

  const handleAscendStarshipHull = useCallback(async () => {
    if (stateRef.current.busyAction) return;
    setBusyAction(true);
    try {
      const res = await gateway.ascendStarshipHull();
      setAppData(res.data);
      if (res.ok) {
        sound.playEvolution();
        if (viewportRef.current) {
          showEvolutionRibbon(
            viewportRef.current,
            "舰体升阶",
            res.data.starship?.hullName ?? "星舰进化",
            `舰队战力 ${res.data.starship?.fleetPower ?? 0} · 供电与全舰产速已跃升`,
            "gold",
          );
        }
      }
      showToast(res.message);
    } finally {
      setBusyAction(false);
    }
  }, [gateway, showToast, sound]);

  const handleSurveyGalaxyPlanet = useCallback(
    async (planetId: GalaxyPlanetId) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.surveyGalaxyPlanet(planetId);
        setAppData(res.data);
        if (res.ok) sound.playUpgrade();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleStartGalaxyConquest = useCallback(
    async (planetId: GalaxyPlanetId, leadVipId: string, vanguardCrewIds: string[]) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.startGalaxyConquest(planetId, leadVipId, vanguardCrewIds);
        setAppData(res.data);
        if (res.ok) sound.playUpgrade();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleClaimGalaxyConquest = useCallback(async () => {
    if (stateRef.current.busyAction) return;
    setBusyAction(true);
    try {
      const res = await gateway.claimGalaxyConquest();
      setAppData(res.data);
      if (res.ok) {
        sound.playEvolution();
        if (viewportRef.current) {
          showEvolutionRibbon(
            viewportRef.current,
            "星域占领",
            "插旗宣誓成功",
            "首通宝箱已发放 · 2.5D 星球城建沙盘解锁",
            "gold",
          );
        }
      }
      showToast(res.message);
    } finally {
      setBusyAction(false);
    }
  }, [gateway, showToast, sound]);

  const handleClearPlanetObstacle = useCallback(
    async (planetId: GalaxyPlanetId, x: number, y: number) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.clearPlanetObstacle(planetId, x, y);
        setAppData(res.data);
        if (res.ok) sound.playUpgrade();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handlePlacePlanetBuilding = useCallback(
    async (planetId: GalaxyPlanetId, buildingId: PlanetBuildingId, x: number, y: number, flipped = false) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.placePlanetBuilding(planetId, buildingId, x, y, flipped);
        setAppData(res.data);
        if (res.ok) sound.playUpgrade();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleUpgradePlanetBuilding = useCallback(
    async (planetId: GalaxyPlanetId, instanceId: string) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.upgradePlanetBuilding(planetId, instanceId);
        setAppData(res.data);
        if (res.ok) sound.playUpgrade();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleMovePlanetBuilding = useCallback(
    async (planetId: GalaxyPlanetId, instanceId: string, x: number, y: number, flipped = false) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.movePlanetBuilding(planetId, instanceId, x, y, flipped);
        setAppData(res.data);
        if (res.ok) sound.playClick();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleDemolishPlanetBuilding = useCallback(
    async (planetId: GalaxyPlanetId, instanceId: string) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.demolishPlanetBuilding(planetId, instanceId);
        setAppData(res.data);
        if (res.ok) sound.playClick();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleAssignPlanetGovernor = useCallback(
    async (planetId: GalaxyPlanetId, actorKind: "" | "vip" | "crew", actorId: string) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.assignPlanetGovernor(planetId, actorKind, actorId);
        setAppData(res.data);
        if (res.ok) sound.playUpgrade();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleCollectGalaxyPlanet = useCallback(
    async (planetId: GalaxyPlanetId | "") => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      try {
        const res = await gateway.collectGalaxyPlanet(planetId);
        setAppData(res.data);
        if (res.ok) sound.playCoin();
        showToast(res.message);
      } finally {
        setBusyAction(false);
      }
    },
    [gateway, showToast, sound],
  );

  const handleAutoEquipChips = useCallback(
    async (floorId: UndergroundFloorId | "", anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      const loc = stateRef.current.i18n;
      try {
        const res = await gateway.autoEquipChips(floorId);
        setAppData(res.data);
        if (res.ok) {
          sound.playUpgrade();
          if (floorId) {
            triggerRowFlash(`floor:${floorId}`);
            pulseInspectorFlash();
            canvasRef.current?.celebrateFloor(
              floorId,
              loc.t("芯片一键最优插装", "Optimal Chips Equipped"),
              "#5ce6ff",
              "normal",
            );
          }
          if (viewportRef.current) {
            spawnFloatingDelta(
              viewportRef.current,
              origin,
              floorId
                ? loc.isEn
                  ? `${floorId.toUpperCase()} Auto-Slotted (${res.totalEquipped})`
                  : `${floorId.toUpperCase()} 已放入 ${res.totalEquipped} 枚芯片`
                : loc.isEn
                  ? `Auto-Equipped ${res.totalEquipped} Chips`
                  : `全堡配装 ${res.totalEquipped} 枚芯片`,
              "cyan",
            );
            spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 6, "cyan");
          }
        }
        showToast(
          res.ok && loc.isEn
            ? floorId
              ? `${floorId.toUpperCase()}: auto-equipped ${res.totalEquipped} optimal chips`
              : `Auto-equipped ${res.totalEquipped} chips across ${res.changedFloors} strata`
            : res.message,
        );
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, pulseInspectorFlash, showToast, sound, triggerRowFlash],
  );

  const handleUpgradeChip = useCallback(
    (cid: string, anchor: HTMLElement) => {
      const origin = captureAnchorPoint(anchor);
      void gateway.upgradeChip(cid).then((res) => {
        setAppData(res.data);
        if (res.ok) {
          sound.playUpgrade();
          triggerRowFlash(`chip:${cid}`);
          const chObj = res.data.bunker.chips.find((x) => x.id === cid);
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, `芯片 Lv.${chObj?.level ?? ""}`, "gold");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 5, "gold");
          }
        }
        showToast(res.message);
      });
    },
    [captureAnchorPoint, gateway, showToast, sound, triggerRowFlash],
  );

  const handleForgeChip = useCallback(
    (cid: string, anchor: HTMLElement) => {
      const origin = captureAnchorPoint(anchor);
      void gateway.forgeChip(cid).then((res) => {
        setAppData(res.data);
        if (res.ok) {
          sound.playAlchemy();
          triggerRowFlash(`chip:${cid}`);
          if (viewportRef.current) {
            spawnFloatingDelta(viewportRef.current, origin, "高阶芯片重铸成功", "cyan");
            spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 7, "cyan");
          }
        }
        showToast(res.message);
      });
    },
    [captureAnchorPoint, gateway, showToast, sound, triggerRowFlash],
  );

  const handleForgeChipsBatch = useCallback(
    (opts: { setId?: ChipSetId | ""; includeSsr?: boolean }, anchor: HTMLElement) => {
      const origin = captureAnchorPoint(anchor);
      void gateway.forgeChipsBatch(opts).then((res) => {
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          if (viewportRef.current) {
            spawnFloatingDelta(
              viewportRef.current,
              origin,
              stateRef.current.i18n.isEn ? `Reforged ×${res.forgedCount}` : `一键跃升 ×${res.forgedCount}`,
              "cyan",
            );
            spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 9, "cyan");
          }
        }
        showToast(res.message);
      });
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleAutoAssignCrew = useCallback(
    async (anchor?: HTMLElement | null) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      const loc = stateRef.current.i18n;
      try {
        const res = await gateway.autoAssignCrew();
        setAppData(res.data);
        if (res.ok) {
          sound.playEvolution();
          if (viewportRef.current) {
            spawnFloatingDelta(
              viewportRef.current,
              origin,
              loc.isEn
                ? `${res.assigned} Crew · ${res.activeSynergies} Synergies`
                : `派驻 ${res.assigned} 位 · 激活 ${res.activeSynergies} 羁绊`,
              "gold",
            );
            spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 8, "gold");
          }
        }
        showToast(
          res.ok && loc.isEn
            ? `Auto-assigned ${res.assigned} crew (${res.activeSynergies} active synergies)`
            : res.message,
        );
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleClaimAllRewards = useCallback(
    async (
      scope: "all" | "season" | "achievements" | "expeditions" | "wonder" | "milestones",
      stationTokens = 0,
      anchor?: HTMLElement | null,
    ) => {
      if (stateRef.current.busyAction) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      const loc = stateRef.current.i18n;
      try {
        const res = await gateway.claimAllRewards(scope, stationTokens);
        setAppData(res.data);
        if (res.ok && res.claimedCount > 0) {
          sound.playEvolution();
          if (viewportRef.current) {
            spawnFloatingDelta(
              viewportRef.current,
              origin,
              loc.isEn ? `Claimed ×${res.claimedCount}` : `一键领取 ×${res.claimedCount}`,
              "gold",
            );
            spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", Math.min(12, 4 + res.claimedCount), "gold");
          }
        }
        showToast(
          res.ok && loc.isEn
            ? `Claimed ${res.claimedCount} rewards!`
            : res.message,
        );
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, gateway, showToast, sound],
  );

  const handleWelcomeClaimAll = useCallback(
    async (anchor: HTMLElement) => {
      const cur = stateRef.current.appData;
      if (stateRef.current.busyAction || !cur) return;
      setBusyAction(true);
      const origin = captureAnchorPoint(anchor);
      let totalCollected = 0;
      let claimedExps = 0;
      let latest = cur;
      try {
        if (latest.bunker.pendingCollect > 0) {
          const res = await gateway.collectIdle();
          latest = res.data;
          setAppData(latest);
          totalCollected += res.collected;
        }
        const readyIds = latest.bunker.expeditions.active.filter((a) => a.ready).map((a) => a.id);
        for (const eid of readyIds) {
          const r = await gateway.claimExpedition(eid);
          latest = r.data;
          setAppData(latest);
          if (r.ok) claimedExps += 1;
        }
        closeWelcomeReport();
        if (totalCollected > 0 || claimedExps > 0) {
          sound.playEvolution();
          canvasRef.current?.celebrateFloor("b1", "早班值守产出全数入库", "#ffd866", "milestone");
          if (viewportRef.current) {
            spawnFloatingDelta(
              viewportRef.current,
              origin,
              `+${totalCollected} 词元币${claimedExps > 0 ? `  ${claimedExps} 队远征` : ""}`,
              "gold",
            );
            spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 10, "gold");
            showEvolutionRibbon(
              viewportRef.current,
              "值守入库",
              `已全数收取 +${totalCollected} 离线词元币`,
              claimedExps > 0 ? `同步开启 ${claimedExps} 队远征战利品箱` : "欢迎堡主归位",
              "gold",
            );
          }
        }
      } finally {
        setBusyAction(false);
      }
    },
    [captureAnchorPoint, closeWelcomeReport, gateway, sound],
  );

  // Global keyboard shortcuts with IME composition safety
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "Escape") {
        if (stateRef.current.welcomeVisible) {
          closeWelcomeReport();
          return;
        }
        if (stateRef.current.tutorialStep >= 0) {
          finishTutorial(false);
          return;
        }
        closePanel();
        closeInspector();
        return;
      }
      if (inField || e.metaKey || e.ctrlKey || e.altKey || stateRef.current.tutorialStep >= 0) return;

      const panelHotkeys: Record<string, ActivePanel> = {
        "1": "build",
        "2": "crew",
        "3": "gacha",
        "4": "ranking",
        "5": "quests",
        "6": "codex",
        c: "codex",
        C: "codex",
      };
      const mapped = panelHotkeys[e.key];
      if (mapped) {
        e.preventDefault();
        sound.playClick();
        if (stateRef.current.welcomeVisible) closeWelcomeReport();
        if (stateRef.current.activePanel === mapped) closePanel();
        else openPanel(mapped);
        return;
      }
      if ((e.key === "[" || e.key === "]") && stateRef.current.activePanel === "none" && !stateRef.current.welcomeVisible) {
        e.preventDefault();
        const cycle: ActiveRealm[] = ["bunker", "starship", "station", "colony"];
        const idx = Math.max(0, cycle.indexOf(stateRef.current.activeRealm));
        const nextIdx = e.key === "]" ? (idx + 1) % cycle.length : (idx - 1 + cycle.length) % cycle.length;
        handleSelectRealm(cycle[nextIdx]);
        return;
      }

      if (
        e.key === " " &&
        stateRef.current.activePanel === "none" &&
        !stateRef.current.welcomeVisible &&
        !stateRef.current.busyAction
      ) {
        if (stateRef.current.activeRealm === "starship") {
          if ((stateRef.current.appData?.starship?.pendingCollect ?? 0) > 0) {
            e.preventDefault();
            const el = viewportRef.current?.querySelector<HTMLElement>("[data-starship-collect]");
            if (el) void handleCollectStarshipYield(el);
          }
          return;
        }
        if (stateRef.current.activeRealm === "station") {
          if ((stateRef.current.appData?.station?.pendingCollect ?? 0) > 0) {
            e.preventDefault();
            const el = viewportRef.current?.querySelector<HTMLElement>("[data-station-collect]");
            if (el) void handleCollectStationYield(el);
          }
          return;
        }
        if (stateRef.current.activeRealm === "colony") {
          const gal = stateRef.current.appData?.galaxy;
          if ((gal?.totalPendingHe3 ?? 0) > 0 || (gal?.totalPendingSpec ?? 0) > 0) {
            e.preventDefault();
            void handleCollectGalaxyPlanet("");
          }
          return;
        }
        const curData = stateRef.current.appData;
        const hasSpaceRealm = Boolean(
          curData?.starship?.launched || curData?.station?.launched || curData?.colony?.launched || (curData?.galaxy?.conqueredCount ?? 0) > 0,
        );
        if (hasSpaceRealm) {
          e.preventDefault();
          const collectEl = viewportRef.current?.querySelector<HTMLElement>("[data-collect-idle]") ?? null;
          void handleEmpireCollectAll(collectEl);
          return;
        }
        if ((curData?.bunker.pendingCollect ?? 0) > 0) {
          e.preventDefault();
          const collectEl = viewportRef.current?.querySelector<HTMLElement>("[data-collect-idle]") ?? null;
          void handleCollectIdle(collectEl);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeInspector, closePanel, closeWelcomeReport, finishTutorial, handleCollectGalaxyPlanet, handleCollectIdle, handleCollectStarshipYield, handleCollectStationYield, handleEmpireCollectAll, handleSelectRealm, openPanel, sound]);

  // QA / E2E debug hook when ?test=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("test") !== "1") return undefined;
    const hook = {
      getState: () => {
        const cur = stateRef.current.appData;
        return {
          mode: gateway.getCapabilities().mode,
          points: cur?.points ?? 0,
          deepestCode: cur?.bunker.deepestCode ?? "",
          totalFloors: cur?.bunker.totalFloors ?? 0,
          crewOwned: cur?.bunker.crew.filter((c) => c.owned).length ?? 0,
          chipsOwned: cur?.bunker.chips.filter((c) => c.owned).length ?? 0,
          vipsMet: cur?.bunker.codex.vipsMet ?? 0,
          gachaRolls: cur?.bunker.gacha.totalRolls ?? 0,
          seasonLevel: cur?.bunker.season.level ?? 0,
          seasonXp: cur?.bunker.season.xp ?? 0,
          era: cur?.bunker.prestige.era ?? 1,
          achievementsTotal: cur?.bunker.achievements.totalCount ?? 0,
          activeExpeditions: cur?.bunker.expeditions.active.length ?? 0,
          activeRealm: stateRef.current.activeRealm,
          starshipLaunched: cur?.starship?.launched ?? false,
          starshipSeated: cur?.starship?.seatedCount ?? 0,
          starshipStarDust: cur?.starship?.starDust ?? 0,
          starshipYield: cur?.starship?.hourlyYield ?? 0,
          stationLaunched: cur?.station?.launched ?? false,
          stationAlloy: cur?.station?.orbitAlloy ?? 0,
          stationYield: cur?.station?.hourlyYield ?? 0,
          colonyLaunched: cur?.colony?.launched ?? false,
          colonyHelium3: cur?.colony?.helium3 ?? 0,
          colonyEcoStage: cur?.colony?.ecoStage ?? 0,
          colonyTerraformingPct: cur?.colony?.terraformingPct ?? 0,
          colonyYield: cur?.colony?.hourlyYield ?? 0,
          starshipHullTier: cur?.starship?.hullTier ?? 1,
          starshipPowerUsed: cur?.starship?.powerUsed ?? 0,
          starshipPowerCap: cur?.starship?.powerCap ?? 16,
          stationPowerUsed: cur?.station?.powerUsed ?? 0,
          stationPowerCap: cur?.station?.powerCap ?? 16,
          galaxyConquered: cur?.galaxy?.conqueredCount ?? 0,
          galaxyFleetPower: cur?.galaxy?.baseFleetPower ?? 0,
          galaxyActiveConquest: cur?.galaxy?.activeConquest?.planetId ?? null,
          galaxyPlanets: cur?.galaxy?.planets.map((p) => ({
            id: p.id,
            conquered: p.conquered,
            surveyed: p.surveyed,
            placements: p.placements.length,
            synergies: p.synergyLinks.length,
            governor: p.governorId || "",
          })) ?? [],
          canvas: canvasRef.current?.getDebugSnapshot() ?? null,
          starshipCanvas: starshipCanvasRef.current?.getDebugSnapshot() ?? null,
          stationCanvas: stationCanvasRef.current?.getDebugSnapshot() ?? null,
        };
      },
      switchRealm: (realm: ActiveRealm) => handleSelectRealm(realm),
      seedStarshipDemo: async (opts?: { launched?: boolean; warping?: boolean; readyToClaim?: boolean }) => {
        if (gateway.getCapabilities().live) return;
        const next = await gateway.seedDemoStarship(opts);
        setAppData(next);
      },
      seedStationDemo: async (opts?: { launched?: boolean }) => {
        if (gateway.getCapabilities().live) return;
        const next = await gateway.seedDemoStation(opts);
        setAppData(next);
      },
      seedColonyDemo: async (opts?: { launched?: boolean; ecoStage?: 0 | 1 | 2 | 3 }) => {
        if (gateway.getCapabilities().live) return;
        const next = await gateway.seedDemoColony(opts);
        setAppData(next);
      },
      seedV2Demo: async () => {
        if (gateway.getCapabilities().live) return;
        const next = await gateway.seedDemoV2();
        setAppData(next);
      },
      seedGalaxyDemo: async () => {
        if (gateway.getCapabilities().live) return;
        const next = await gateway.seedDemoGalaxy();
        setAppData(next);
      },
      setColonyViewMode: (mode: GalaxyViewMode) => setColonyViewMode(mode),
      selectGalaxyPlanet: (pid: GalaxyPlanetId) => setSelectedGalaxyPlanet(pid),
      setStarshipExpanded: (next: boolean) => setStarshipExpanded(Boolean(next)),
      setStationExpanded: (next: boolean) => setStationExpanded(Boolean(next)),
      openPanel: (p: ActivePanel) => openPanel(p),
      selectFloor: (f: FloorId) => {
        setInspectorClosing(false);
        setSelectedFloor(f);
        canvasRef.current?.setSelectedFloor(f);
      },
      focusFloor: (f: FloorId) => {
        setInspectorClosing(false);
        setSelectedFloor(f);
        canvasRef.current?.focusFloor(f);
      },
      spawnEvent: () => canvasRef.current?.forceSpawnEvent(),
      spawnVip: (vipId?: string, floorId?: UndergroundFloorId) => canvasRef.current?.summonAiVip(vipId, false, floorId),
      setCamera: (camX: number, camY: number, zoom = 1.0) => canvasRef.current?.setCameraInstant(camX, camY, zoom),
      visitNeighbor: (uid: string, name = "") => void handleEnterVisitMode(uid, name),
      exitVisit: () => handleExitVisitMode(),
      openWelcomeReport: () => openWelcomeReport(),
      setLocale: (next: string) => setLocale(normalizeBunkerLocale(next)),
      setTheme: (next: "dark" | "light") => setLocalTheme(next === "light" ? "light" : "dark"),
      previewEra: (era: number, unlockHighFloors = false) => {
        if (gateway.getCapabilities().live) return;
        const safeEra = Math.max(1, Math.min(6, Math.trunc(era)));
        const curTitle = ERA_TITLES[Math.min(ERA_TITLES.length - 1, safeEra - 1)] ?? `纪元 ${safeEra}`;
        const nextTitle = ERA_TITLES[Math.min(ERA_TITLES.length - 1, safeEra)] ?? `纪元 ${safeEra + 1}`;
        setAppData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            bunker: {
              ...prev.bunker,
              prestige: {
                ...prev.bunker.prestige,
                era: safeEra,
                eraTitle: curTitle,
                nextEraTitle: nextTitle,
                nextEraNewFloors: nextEraUnlockLabels(safeEra),
              },
              floors: unlockHighFloors
                ? prev.bunker.floors.map((f) =>
                    (f.minEra ?? 1) <= safeEra ? { ...f, unlocked: true, eraLocked: false, level: Math.max(1, f.level) } : f,
                  )
                : prev.bunker.floors,
            },
          };
        });
      },
      previewFloorLevels: (overrides: Record<string, number>) => {
        if (gateway.getCapabilities().live) return;
        setAppData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            bunker: {
              ...prev.bunker,
              floors: prev.bunker.floors.map((f) => {
                const lv = overrides[f.id];
                if (lv === undefined) return f;
                const idx = Math.min(f.tierNames.length - 1, Math.max(0, Math.floor((lv - 1) / 3)));
                return { ...f, unlocked: true, level: lv, tierName: f.tierNames[idx] ?? f.tierName };
              }),
            },
          };
        });
      },
    };
    const win = window as unknown as Record<string, unknown>;
    win.__bunkerDebug = hook;
    return () => {
      if (win.__bunkerDebug === hook) delete win.__bunkerDebug;
    };
  }, [gateway, handleEnterVisitMode, handleExitVisitMode, handleSelectRealm, openPanel, openWelcomeReport]);

  const panelHeader = activePanel !== "none" ? PANEL_META[activePanel] : null;
  const panelHeaderTitle = panelHeader ? (i18n.isEn ? panelHeader.titleEn : panelHeader.titleZh) : i18n.t("地堡蓝图", "Blueprints");

  const hideNextGoal =
    activePanel !== "none" ||
    Boolean(visitingNeighbor) ||
    Boolean(drillSnapshot?.active) ||
    tutorialStep >= 0 ||
    welcomeVisible ||
    selectedFloor !== null;
  const hideRightTracker =
    hideNextGoal || (activeRealm === "colony" && colonyViewMode === "city");
  const hideRealmSwitcher =
    Boolean(visitingNeighbor) || Boolean(drillSnapshot?.active) || tutorialStep >= 0;
  const modalUnitLabel =
    i18n.isEn && ((appData?.pointsLabel ?? "词元币") === "积分" || (appData?.pointsLabel ?? "词元币") === "词元币")
      ? "TC"
      : (appData?.pointsLabel ?? "词元币");

  return (
    <BunkerI18nProvider locale={locale}>
      <BunkerAssetProvider resolveAssetUrl={resolveAssetUrl}>
      <div
        ref={viewportRef}
        className={`bunker-viewport${isEmbedded ? " is-embedded" : ""}${activePanel !== "none" || welcomeVisible ? " has-modal" : ""}${activeRealm === "starship" ? " is-realm-starship" : ""}${activeRealm === "station" ? " is-realm-station" : ""}${activeRealm === "colony" ? " is-realm-colony" : ""}`}
        data-bunker-theme={activeTheme}
        data-bunker-locale={locale}
        data-active-realm={activeRealm}
      >
      <div ref={stageHostRef} className={`bunker-stage-host${activeRealm !== "bunker" ? " is-realm-hidden" : ""}`} data-stage-host />
      <div ref={starshipHostRef} className={`bunker-stage-host starship-stage-host${activeRealm !== "starship" ? " is-realm-hidden" : ""}`} data-starship-stage-host />
      <div ref={stationHostRef} className={`bunker-stage-host station-stage-host${activeRealm !== "station" ? " is-realm-hidden" : ""}`} data-station-stage-host />

      <BunkerHud
        brand={brand}
        capabilities={capabilities}
        loadError={loadError}
        appData={appData}
        ranking={ranking}
        overclock={overclock}
        activePanel={activePanel}
        busyAction={busyAction}
        muted={muted}
        isEmbedded={isEmbedded}
        nativeEmbedded={Boolean(nativeHost.nativeEmbedded)}
        theme={activeTheme}
        tutorialStep={tutorialStep}
        hideRightTracker={hideRightTracker}
        hideRealmSwitcher={hideRealmSwitcher}
        activeRealm={activeRealm}
        onSelectRealm={handleSelectRealm}
        onOpenPanel={(panel) => {
          sound.playClick();
          openPanel(panel);
        }}
        onToggleDock={(panel) => {
          sound.playClick();
          if (activePanel === panel) closePanel();
          else openPanel(panel);
        }}
        onJumpToMaterial={handleJumpToMaterial}
        onExecuteGoal={handleExecuteGoal}
        onClaimAirdrop={(anchor) => void handleClaimAirdrop(anchor)}
        onStartStressTest={(anchor) => void handleStartStressTest(anchor)}
        onCollectIdle={(anchor) => void handleCollectIdle(anchor)}
        onEmpireCollectAll={(anchor) => void handleEmpireCollectAll(anchor)}
        onSpeedupJob={(jobId, mode) => void handleSpeedupJob(jobId, mode)}
        onClaimConquest={() => void handleClaimGalaxyConquest()}
        onOpenTutorial={() => {
          sound.playClick();
          closePanel();
          setTutorialStep(0);
        }}
        onToggleSound={() => {
          const nextMuted = sound.toggleMute();
          setMuted(nextMuted);
          showToast(nextMuted ? i18n.t("音效已关闭", "Sound muted") : i18n.t("音效已开启", "Sound enabled"));
        }}
        onToggleTheme={
          !nativeHost.nativeEmbedded
            ? () => {
                const next = activeTheme === "dark" ? "light" : "dark";
                setLocalTheme(next);
                try {
                  window.localStorage.setItem(THEME_KEY, next);
                } catch {
                  // ignore storage errors
                }
                sound.playClick();
                showToast(next === "light" ? i18n.t("已切换浅色珍珠主题", "Switched to Light theme") : i18n.t("已切换深色黑曜主题", "Switched to Dark theme"));
              }
            : undefined
        }
        onToggleFullscreen={() => {
          sound.playClick();
          if (isEmbedded && !nativeHost.nativeEmbedded) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete("embed");
            window.open(cleanUrl.toString(), "_blank", "noopener");
            return;
          }
          const fsTarget = nativeHost.nativeEmbedded ? viewportRef.current : document.documentElement;
          if (!document.fullscreenElement) {
            void fsTarget?.requestFullscreen?.().catch(() => showToast("当前浏览器未允许全屏模式"));
          } else {
            void document.exitFullscreen?.();
          }
        }}
        onZoom={(dir) => {
          sound.playClick();
          const target =
            activeRealm === "starship"
              ? starshipCanvasRef.current
              : activeRealm === "station"
                ? stationCanvasRef.current
                : activeRealm === "colony"
                  ? null
                  : canvasRef.current;
          if (dir === "+") target?.adjustZoom(0.18);
          else if (dir === "-") target?.adjustZoom(-0.18);
          else target?.resetCamera();
        }}
      />

      {activeRealm === "starship" && appData && (
        <Suspense fallback={null}>
        <StarshipOverlay
          data={appData}
          selectedDeck={selectedStarshipDeck}
          busyAction={busyAction}
          expanded={starshipExpanded}
          focusTab={starshipFocusTab}
          onExpandedChange={setStarshipExpanded}
          portalTarget={viewportRef.current}
          resolveAssetUrl={resolveAssetUrl}
          onSelectDeck={(did) => {
            sound.playClick();
            setSelectedStarshipDeck(did);
          }}
          onBackToBunker={() => handleSelectRealm("bunker")}
          onLaunch={(anchor) => void handleLaunchStarship(anchor)}
          onUnlockDeck={(did, anchor) => void handleUnlockStarshipDeck(did, anchor)}
          onUpgradeDeck={(did, anchor) => void handleUpgradeStarshipDeck(did, anchor)}
          onUpgradeSystem={(sid, anchor) => void handleUpgradeStarshipSystem(sid, anchor)}
          onAssignSeat={(idx, vid, anchor) => void handleAssignStarshipSeat(idx, vid, anchor)}
          onCollectYield={(anchor) => void handleCollectStarshipYield(anchor)}
          onStartVoyage={(rid, anchor) => void handleStartStarshipVoyage(rid, anchor)}
          onClaimVoyage={(anchor) => void handleClaimStarshipVoyage(anchor)}
          onAscendHull={() => void handleAscendStarshipHull()}
          onSpeedupJob={(jobId, mode) => void handleSpeedupJob(jobId, mode)}
        />
        </Suspense>
      )}

      {activeRealm === "station" && appData && (
        <Suspense fallback={null}>
        <StationOverlay
          data={appData}
          selectedModule={selectedStationModule}
          busyAction={busyAction}
          expanded={stationExpanded}
          focusTab={stationFocusTab}
          onExpandedChange={setStationExpanded}
          resolveAssetUrl={resolveAssetUrl}
          onSelectModule={(mid) => {
            sound.playClick();
            setSelectedStationModule(mid);
          }}
          onBackToBunker={() => handleSelectRealm("bunker")}
          onSwitchToStarship={() => handleSelectRealm("starship")}
          onLaunch={(anchor) => void handleLaunchStation(anchor)}
          onUnlockModule={(mid, anchor) => void handleUnlockStationModule(mid, anchor)}
          onUpgradeModule={(mid, anchor) => void handleUpgradeStationModule(mid, anchor)}
          onCollectYield={(anchor) => void handleCollectStationYield(anchor)}
          onRunOrder={(oid, anchor) => void handleRunStationOrder(oid, anchor)}
          onUpgradeResearch={(rid, anchor) => void handleUpgradeStationResearch(rid, anchor)}
          onStartFoundry={(rid, anchor) => void handleStartStationFoundry(rid, anchor)}
          onClaimFoundry={(jid, anchor) => void handleClaimStationFoundry(jid, anchor)}
          onAssignStationCrew={(cid) => void handleAssignStationCrew(cid)}
          onSpeedupJob={(jobId, mode) => void handleSpeedupJob(jobId, mode)}
        />
        </Suspense>
      )}

      {activeRealm === "colony" && appData && (
        <Suspense fallback={null}>
          <GalaxyColonyOverlay
            data={appData}
            viewMode={colonyViewMode}
            selectedPlanetId={selectedGalaxyPlanet}
            paused={activePanel !== "none" || welcomeVisible}
            busyAction={busyAction}
            resolveAssetUrl={resolveAssetUrl}
            onChangeViewMode={(m) => {
              sound.playClick();
              setColonyViewMode(m);
            }}
            onSelectPlanet={(pid) => {
              sound.playClick();
              setSelectedGalaxyPlanet(pid);
            }}
            onBackToBunker={() => handleSelectRealm("bunker")}
            onSwitchToStarship={() => handleSelectRealm("starship")}
            onSurveyPlanet={(pid) => void handleSurveyGalaxyPlanet(pid)}
            onStartConquest={(pid, vip, crewIds) => void handleStartGalaxyConquest(pid, vip, crewIds)}
            onClaimConquest={() => void handleClaimGalaxyConquest()}
            onSpeedupJob={(jobId, mode) => void handleSpeedupJob(jobId, mode)}
            onClearObstacle={(pid, x, y) => void handleClearPlanetObstacle(pid, x, y)}
            onPlaceBuilding={(pid, bid, x, y, flipped) => void handlePlacePlanetBuilding(pid, bid, x, y, flipped)}
            onUpgradeBuilding={(pid, instId) => void handleUpgradePlanetBuilding(pid, instId)}
            onMoveBuilding={(pid, instId, x, y, flipped) => void handleMovePlanetBuilding(pid, instId, x, y, flipped)}
            onDemolishBuilding={(pid, instId) => void handleDemolishPlanetBuilding(pid, instId)}
            onAssignGovernor={(pid, kind, aid) => void handleAssignPlanetGovernor(pid, kind, aid)}
            onCollectPlanet={(pid) => void handleCollectGalaxyPlanet(pid)}
          />
        </Suspense>
      )}

      {activeRealm === "bunker" && (
      <FloorInspector
        selectedFloor={selectedFloor}
        closing={inspectorClosing}
        flashPulse={inspectorPulse}
        justEvolvedTier={justEvolvedTier}
        appData={appData}
        busyAction={busyAction}
        resolveAssetUrl={resolveAssetUrl}
        onClose={() => {
          sound.playClick();
          closeInspector();
        }}
        onOpenPanel={(p) => {
          sound.playClick();
          openPanel(p);
        }}
        onOpenPrestige={() => {
          sound.playClick();
          setBuildTab("prestige");
          openPanel("build");
        }}
        onNavigate={(path) => {
          sound.playClick();
          navigateHost(path);
        }}
        onUnlock={(fid, anchor) => void handleUnlockFloor(fid, anchor)}
        onUpgrade={(fid, anchor) => void handleUpgradeFloor(fid, anchor)}
        onEquipChip={(fid, slotIdx, chipId) => {
          const prevChipId =
            stateRef.current.appData?.bunker.floors.find((x) => x.id === fid)?.equippedChipIds[slotIdx] ?? "";
          void gateway.equipChip(fid, slotIdx, chipId).then((res) => {
            setAppData(res.data);
            if (res.ok && !chipId && prevChipId) {
              showToast(res.message, {
                onUndo: () => {
                  void gateway.equipChip(fid, slotIdx, prevChipId).then((undoRes) => {
                    setAppData(undoRes.data);
                    if (undoRes.ok) sound.playUpgrade();
                    showToast(undoRes.message);
                  });
                },
              });
            } else {
              showToast(res.message);
            }
          });
        }}
        onAutoEquipChips={(fid, anchor) => void handleAutoEquipChips(fid, anchor)}
      />
      )}

      <VisitBanner
        neighbor={visitingNeighbor}
        onExit={handleExitVisitMode}
        onHelp={() => {
          if (!visitingNeighbor) return;
          void gateway.helpNeighbor(visitingNeighbor.targetUserId, visitingNeighbor.name).then((res) => {
            setAppData(res.data);
            if (res.neighbor) setVisitingNeighbor(res.neighbor);
            if (res.ok) {
              sound.playCoin();
              canvasRef.current?.celebrateFloor("b1", "邻里互助补给送达", "#57d68d");
            }
            showToast(res.message);
          });
        }}
      />

      <DrillHud
        snapshot={drillSnapshot}
        rules={rules}
        onFinishEarly={() => canvasRef.current?.stopStressDrill(true)}
      />

      <TutorialOverlay
        stepIndex={tutorialStep}
        resolveAssetUrl={resolveAssetUrl}
        onSkip={() => finishTutorial(false)}
        onPrev={() => {
          sound.playClick();
          setTutorialStep((s) => Math.max(0, s - 1));
        }}
        onNext={() => {
          sound.playClick();
          if (tutorialStep >= TUTORIAL_STEPS.length - 1) finishTutorial(true);
          else setTutorialStep((s) => Math.min(TUTORIAL_STEPS.length - 1, s + 1));
        }}
      />

      <div
        className={`modal-backdrop${modalClosing ? " is-closing" : ""}`}
        data-modal-backdrop
        hidden={activePanel === "none"}
        onClick={(e) => {
          if (e.target === e.currentTarget) closePanel();
        }}
      >
        <div
          ref={modalCardRef}
          tabIndex={-1}
          className="brass-panel craft-surface brass-modal"
          role="dialog"
          aria-modal="true"
          aria-label={panelHeaderTitle}
        >
          <div className="modal-header">
            <h2 data-modal-title>
              {panelHeader ? (
                <>
                  <span className="modal-title-badge">
                    <BunkerIcon name={panelHeader.icon} size={15} />
                  </span>
                  <span>{panelHeaderTitle}</span>
                </>
              ) : (
                panelHeaderTitle
              )}
            </h2>
            <div className="modal-header-right">
              {appData && (
                <div className="modal-balance-pill" data-modal-balance>
                  <strong>
                    {appData.points.toLocaleString()} {modalUnitLabel}
                  </strong>
                  {activePanel === "build" && buildTab === "prestige" && (
                    <span className="modal-balance-sub is-cyan">
                      {appData.bunker.prestige.starCores} {i18n.t("核", "Cores")}
                    </span>
                  )}
                  {activePanel === "gacha" && (
                    <span className="modal-balance-sub">
                      {appData.bunker.gacha.tickets} {i18n.t("币", "Tix")}
                    </span>
                  )}
                  {activePanel === "crew" && crewTab === "vips" && (
                    <span className="modal-balance-sub">
                      {appData.bunker.vipInvites} {i18n.t("函", "Inv")}
                    </span>
                  )}
                </div>
              )}
              <button type="button" className="close-btn" data-close-modal aria-label={i18n.t("关闭", "Close")} onClick={closePanel}>
                <BunkerIcon name="close" size={14} />
              </button>
            </div>
          </div>
          <div ref={modalBodyRef} className="modal-body" data-modal-body data-busy={busyAction ? "true" : undefined}>
            <Suspense fallback={<div className="row-meta" style={{ padding: 24, textAlign: "center" }}>{i18n.t("载入中…", "Loading…")}</div>}>
            {appData && activePanel === "build" && (
              <BuildPanel
                data={appData}
                tab={buildTab}
                rules={rules}
                lastFlashKey={lastFlashKey}
                alchemyParams={alchemyParams}
                alchemyBrewing={alchemyBrewing}
                lastAlchemyResult={lastAlchemyResult}
                resolveAssetUrl={resolveAssetUrl}
                onTabChange={(t) => {
                  sound.playTabSwitch();
                  setBuildTab(t);
                }}
                onStartStressTest={(anchor) => void handleStartStressTest(anchor)}
                onFocusFloor={(fid) => {
                  sound.playClick();
                  closePanel();
                  canvasRef.current?.focusFloor(fid);
                  setInspectorClosing(false);
                  setSelectedFloor(fid);
                }}
                onUnlockFloor={(fid, anchor) => void handleUnlockFloor(fid, anchor)}
                onUpgradeFloor={(fid, anchor) => void handleUpgradeFloor(fid, anchor)}
                onUpgradeTech={(tid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.upgradeTech(tid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`tech:${tid}`);
                      const tObj = res.data.bunker.tech.find((x) => x.id === tid);
                      if (viewportRef.current) {
                        spawnFloatingDelta(viewportRef.current, origin, `${tObj?.name ?? "科技"} Lv.${tObj?.level ?? ""}`.trim(), "cyan");
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 5, "cyan");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onAlchemyParamsChange={(next) => {
                  sound.playClick();
                  setAlchemyParams(next);
                }}
                onBrewAlchemy={(anchor) => {
                  if (alchemyBrewing) return;
                  const origin = captureAnchorPoint(anchor);
                  setAlchemyBrewing(true);
                  sound.playClick();
                  void gateway.brewAlchemy(alchemyParams).then((res) => {
                    window.setTimeout(() => {
                      setAlchemyBrewing(false);
                      setAppData(res.data);
                      if (res.ok) {
                        setLastAlchemyResult({ message: res.message, isOom: Boolean(res.isOom) });
                        if (res.sitePointsAwarded && res.sitePointsAwarded > 0) notifyHostBalance(res.sitePointsAwarded);
                        sound.playAlchemy();
                        triggerRowFlash("alchemy:furnace");
                        if (res.isOom) canvasRef.current?.celebrateFloor("b2", "显存炸炉焦香四溢", "#ff9e5c", "normal");
                        if (viewportRef.current) {
                          spawnFloatingDelta(viewportRef.current, origin, res.isOom ? "炼出废丹图鉴" : "开炉成丹成功", res.isOom ? "cyan" : "gold");
                          spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 6, res.isOom ? "cyan" : "gold");
                        }
                      }
                      showToast(res.message);
                    }, 360);
                  });
                }}
                onUpgradeCoreOverdrive={(anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.upgradeCoreOverdrive().then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playEvolution();
                      triggerRowFlash("overdrive:core");
                      canvasRef.current?.celebrateFloor("b10", `奇点炉心 +${res.newRank ?? ""}`, "#5ce6ff", "evolution");
                      if (viewportRef.current) {
                        spawnFloatingDelta(viewportRef.current, origin, `奇点阶位 +${res.newRank ?? ""}`, "cyan");
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 10, "cyan");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onAscend={(anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.ascendBunker().then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      if (res.sitePointsAwarded && res.sitePointsAwarded > 0) notifyHostBalance(res.sitePointsAwarded);
                      sound.playEvolution();
                      canvasRef.current?.focusFloor("surface");
                      if (viewportRef.current) {
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 11, "gold");
                        showEvolutionRibbon(
                          viewportRef.current,
                          "纪元飞升 · 地面进化",
                          `踏入 ${res.data.bunker.prestige.eraTitle}`,
                          `星核 ${res.data.bunker.prestige.starCores} 枚 · 地面建筑已升级 · 单层上限 +5${res.sitePointsAwarded ? ` · 站内积分 +${res.sitePointsAwarded}` : ""}`,
                          "gold",
                        );
                      }
                    } else {
                      showToast(res.message);
                    }
                  });
                }}
                onUpgradeRelic={(rid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.upgradeRelic(rid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`relic:${rid}`);
                      const rObj = res.data.bunker.prestige.relics.find((x) => x.id === rid);
                      if (viewportRef.current) {
                        spawnFloatingDelta(viewportRef.current, origin, `${rObj?.name ?? "圣物"} Lv.${rObj?.level ?? ""}`.trim(), "cyan");
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 6, "cyan");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onSwitchToStarship={() => handleSelectRealm("starship")}
              />
            )}

            {appData && activePanel === "crew" && (
              <CrewPanel
                data={appData}
                ranking={ranking}
                tab={crewTab}
                rules={rules}
                lastFlashKey={lastFlashKey}
                resolveAssetUrl={resolveAssetUrl}
                onTabChange={(t) => {
                  sound.playTabSwitch();
                  setCrewTab(t);
                }}
                onOpenBuild={() => {
                  sound.playClick();
                  setBuildTab("floors");
                  openPanel("build");
                }}
                onRecruitCrew={(cid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.recruitCrew(cid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`crew:${cid}`);
                      if (viewportRef.current) {
                        spawnFloatingDelta(viewportRef.current, origin, "小马入驻 图鉴 +3%", "gold");
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 6, "gold");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onAssignCrew={(cid, floorId) => {
                  const prevFloorId =
                    (stateRef.current.appData?.bunker.crew.find((c) => c.id === cid)?.assignedFloor as
                      | UndergroundFloorId
                      | "") ?? "";
                  void gateway.assignCrew(cid, floorId).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playClick();
                      triggerRowFlash(`crew:${cid}`);
                    }
                    if (res.ok && !floorId && prevFloorId) {
                      showToast(res.message, {
                        onUndo: () => {
                          void gateway.assignCrew(cid, prevFloorId).then((undoRes) => {
                            setAppData(undoRes.data);
                            if (undoRes.ok) {
                              sound.playUpgrade();
                              triggerRowFlash(`crew:${cid}`);
                            }
                            showToast(undoRes.message);
                          });
                        },
                      });
                    } else {
                      showToast(res.message);
                    }
                  });
                }}
                onAutoAssignCrew={(anchor) => void handleAutoAssignCrew(anchor)}
                onStarUpCrew={(cid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.starUpCrew(cid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playEvolution();
                      triggerRowFlash(`crew:${cid}`);
                      const cObj = res.data.bunker.crew.find((x) => x.id === cid);
                      if (viewportRef.current) {
                        spawnMilestoneBurst(viewportRef.current, origin, `升星成功 ${cObj?.stars ?? ""}★`, "gold");
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 8, "gold");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onTrainCrew={(cid, steps, anchor) => void handleTrainCrew(cid, steps, anchor)}
                onJumpToMaterial={handleJumpToMaterial}
                onSpeedupJob={(jobId, mode) => void handleSpeedupJob(jobId, mode)}
                onUpgradeChip={handleUpgradeChip}
                onDismantleChip={(cid, batchAll, anchor) => void handleDismantleChip(cid, batchAll, anchor)}
                onForgeChip={handleForgeChip}
                onForgeChipsBatch={handleForgeChipsBatch}
                onAutoEquipAllChips={(anchor) => void handleAutoEquipChips("", anchor)}
                onGiftVip={(vid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.giftAiVip(vid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playCoin();
                      triggerRowFlash(`vip:${vid}`);
                      if (viewportRef.current) spawnFloatingDelta(viewportRef.current, origin, "羁绊提升 +1", "cyan");
                    }
                    showToast(res.message);
                  });
                }}
                onSummonVip={(vipId) => {
                  closePanel();
                  const spawned = canvasRef.current?.summonAiVip(vipId, true);
                  if (spawned) {
                    sound.playCoin();
                    showToast(`${spawned.name} 已乘黄铜电梯入场，点击人物即可接待领奖`);
                  }
                }}
                onBatchInviteVip={(vipId, count, anchor) => {
                  const isFav = ranking?.favoriteVipId === vipId;
                  const origin = captureAnchorPoint(anchor);
                  void gateway.greetAiVip(vipId, true, isFav, count).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`vip:${vipId}`);
                      if (viewportRef.current) {
                        spawnFloatingDelta(viewportRef.current, origin, `连邀 ×${res.invitedCount}  +${res.awarded} 词元币`, "gold");
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", Math.min(12, 4 + res.invitedCount), "gold");
                      }
                      canvasRef.current?.summonAiVip(vipId, false);
                      showToast(
                        `已一键招待「${res.name}」×${res.invitedCount}，获得 +${res.awarded} 词元币${res.extra ? `，${res.extra}` : ""}`,
                      );
                    } else {
                      showToast(res.extra || "批量邀请失败");
                    }
                  });
                }}
                onSetAdvisorVip={(vid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.setAdvisorVip(vid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`vip:${vid}`);
                      if (res.data.bunker.advisorVipId) {
                        canvasRef.current?.celebrateFloor("b1", "首席顾问入驻 B1", "#ffd866", "milestone");
                        if (viewportRef.current) {
                          spawnFloatingDelta(viewportRef.current, origin, "B1 首席顾问就位", "gold");
                          spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 6, "gold");
                        }
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onBreakthroughVip={(vid, anchor) => void handleBreakthroughVip(vid, anchor)}
                onStartExpedition={(mid, cid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.startExpedition(mid, cid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playClick();
                      if (viewportRef.current) spawnFloatingDelta(viewportRef.current, origin, "远征队已出发", "cyan");
                    }
                    showToast(res.message);
                  });
                }}
                onClaimExpedition={(eid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.claimExpedition(eid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      if (res.greatSuccess) sound.playEvolution();
                      else sound.playUpgrade();
                      canvasRef.current?.celebrateFloor(
                        "b4",
                        res.greatSuccess
                          ? stateRef.current.i18n.t("远征大成功 x1.5", "Great Success ×1.5")
                          : stateRef.current.i18n.t("远征满载归来", "Expedition Returned"),
                        "#ffd866",
                        res.greatSuccess ? "milestone" : "normal",
                      );
                      if (viewportRef.current) {
                        spawnFloatingDelta(
                          viewportRef.current,
                          origin,
                          res.greatSuccess
                            ? stateRef.current.i18n.t("远征大成功 x1.5", "Great Success ×1.5")
                            : stateRef.current.i18n.t("战利品已入库", "Loot Claimed"),
                          "gold",
                        );
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 7, "gold");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onClaimAllExpeditions={(anchor) => void handleClaimAllRewards("expeditions", 0, anchor)}
              />
            )}

            {appData && activePanel === "gacha" && (
              <GachaPanel
                data={appData}
                spinning={gachaSpinning}
                rollGeneration={gachaRollGen}
                rewards={lastGachaRewards}
                summary={lastGachaSummary}
                resolveAssetUrl={resolveAssetUrl}
                onOpenChips={() => {
                  sound.playClick();
                  setCrewTab("chips");
                  openPanel("crew");
                }}
                onExchangeTicket={() => void handleExchangeGachaTicket()}
                onRoll={(count) => {
                  if (gachaSpinning) return;
                  setGachaSpinning(true);
                  sound.playUpgrade();
                  vibrate(count >= 10 ? [15, 40, 15] : 15);
                  void gateway.rollGacha(count).then((res) => {
                    window.setTimeout(() => {
                      setGachaSpinning(false);
                      setAppData(res.data);
                      setLastGachaRewards(res.rewards);
                      setLastGachaSummary(res.summary ?? null);
                      setGachaRollGen((g) => g + 1);
                      const ssrHit = res.rewards.find((r) => r.rarity === "SSR");
                      if (ssrHit) {
                        sound.playEvolution();
                        if (viewportRef.current) {
                          const ssrTotal = res.summary?.ssrCount ?? res.rewards.filter((x) => x.rarity === "SSR").length;
                          showEvolutionRibbon(
                            viewportRef.current,
                            ssrTotal > 1 ? `SSR 出货 ×${ssrTotal}` : "SSR 出货",
                            ssrHit.name,
                            ssrHit.detail,
                            "gold",
                          );
                        }
                      } else {
                        sound.playCoin();
                        showToast(res.message);
                      }
                    }, 420);
                  }).catch(() => { setGachaSpinning(false); showToast(i18n.t("网络异常，扭蛋未生效，请重试", "Network error — roll not applied, retry")); });
                }}
              />
            )}

            {appData && activePanel === "ranking" && (
              <RankingPanel
                data={appData}
                ranking={ranking}
                weeklyStationTokens={weeklyStationTokens}
                tab={rankTab}
                period={period}
                rules={rules}
                lastFlashKey={lastFlashKey}
                onTabChange={(t) => {
                  sound.playTabSwitch();
                  setRankTab(t);
                }}
                onPeriodChange={(p) => {
                  sound.playTabSwitch();
                  setPeriod(p);
                  void refreshRankingOnly(p);
                }}
                onVisitNeighbor={(uid, name) => void handleEnterVisitMode(uid, name)}
                onSendKudos={(uid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.sendKudos(uid).then((res) => {
                    setAppData(res.data);
                    if (res.sitePointsAwarded && res.sitePointsAwarded > 0) notifyHostBalance(res.sitePointsAwarded);
                    sound.playCoin();
                    if (res.awarded > 0 && viewportRef.current) {
                      spawnFloatingDelta(viewportRef.current, origin, `+${res.awarded} 词元币`, "ok");
                      spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 4, "ok");
                    }
                    showToast(
                      `请同站好友喝了冰红茶，获得 ${res.awarded} 词元币${res.sitePointsAwarded ? ` · 站内积分 +${res.sitePointsAwarded}` : ""}`,
                    );
                  });
                }}
                onStartPracticeDrill={(anchor) => {
                  const fv = appData.bunker.fever;
                  if (fv.nextCost !== null && (fv.freeAvailable || appData.points >= fv.nextCost)) {
                    void handleStartStressTest(anchor);
                  } else {
                    closePanel();
                    closeInspector();
                    sound.playFever();
                    canvasRef.current?.startStressDrill(30);
                    showToast("免费练习冲榜启动！30 秒内连击冲刺每周高分榜");
                  }
                }}
                onContributeWonder={(stationTotal, all, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.contributeWonder(stationTotal, all).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playCoin();
                      triggerRowFlash("wonder:contrib");
                      if (viewportRef.current) {
                        spawnFloatingDelta(
                          viewportRef.current,
                          origin,
                          all
                            ? stateRef.current.i18n.t("奇观一键投满", "Max Contributed")
                            : stateRef.current.i18n.t("奇观投料成功", "Wonder Contributed"),
                          "cyan",
                        );
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", all ? 9 : 5, "cyan");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onClaimWonderTier={(tier, stationTotal, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.claimWonderTier(tier, stationTotal).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`wonder:${tier}`);
                      if (viewportRef.current) {
                        spawnFloatingDelta(
                          viewportRef.current,
                          origin,
                          stateRef.current.i18n.isEn ? `Wonder Stage ${tier} Claimed` : `奇观阶段 ${tier} 已领`,
                          "gold",
                        );
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 8, "gold");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onClaimAllWonder={(stationTotal, anchor) => void handleClaimAllRewards("wonder", stationTotal, anchor)}
                onClaimMilestone={(mid, stationTotal, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.claimMilestone(mid, stationTotal).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`ms:${mid}`);
                      if (viewportRef.current) {
                        spawnFloatingDelta(
                          viewportRef.current,
                          origin,
                          stateRef.current.i18n.t("周耗空投已入库", "Airdrop Claimed"),
                          "gold",
                        );
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 8, "gold");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onClaimAllMilestones={(stationTotal, anchor) => void handleClaimAllRewards("milestones", stationTotal, anchor)}
              />
            )}

            {appData && activePanel === "quests" && (
              <QuestsPanel
                data={appData}
                tab={questTab}
                siteLabel={siteLabel}
                rules={rules}
                lastFlashKey={lastFlashKey}
                resolveAssetUrl={resolveAssetUrl}
                onTabChange={(t) => {
                  sound.playTabSwitch();
                  setQuestTab(t);
                }}
                onCheckin={(anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.checkin().then((res) => {
                    setAppData(res.data);
                    if (res.sitePointsAwarded && res.sitePointsAwarded > 0) notifyHostBalance(res.sitePointsAwarded);
                    sound.playCoin();
                    if (!res.alreadyDone && viewportRef.current) {
                      spawnFloatingDelta(
                        viewportRef.current,
                        origin,
                        stateRef.current.i18n.isEn ? `+${res.awarded} TC +1 Ticket` : `+${res.awarded} 词元币 +1 扭蛋币`,
                        "gold",
                      );
                      spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 8, "gold");
                    }
                    showToast(
                      res.alreadyDone
                        ? stateRef.current.i18n.t("今日已签到", "Already checked in today")
                        : stateRef.current.i18n.isEn
                          ? `Checked in: +${res.awarded} TC, +1 Ticket, +120 XP${res.sitePointsAwarded ? ` · +${res.sitePointsAwarded} site pts` : ""}`
                          : `签到成功：+${res.awarded} 词元币、1 扭蛋币、120 经验${res.sitePointsAwarded ? ` · 站内积分 +${res.sitePointsAwarded}` : ""}${res.streakBonusMsg ? `（${res.streakBonusMsg}）` : ""}`,
                    );
                  });
                }}
                onNavigateHost={navigateHost}
                onJumpPanel={handleJumpPanel}
                onClaimSeasonReward={(lv, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.claimSeasonReward(lv).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playUpgrade();
                      triggerRowFlash(`season:${lv}`);
                      if (viewportRef.current) {
                        spawnFloatingDelta(
                          viewportRef.current,
                          origin,
                          stateRef.current.i18n.isEn ? `Pass Lv.${lv} Claimed` : `通行证 Lv.${lv} 已领`,
                          "gold",
                        );
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-hud-points]", 6, "gold");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onClaimAllSeason={(anchor) => void handleClaimAllRewards("season", 0, anchor)}
                onClaimAchievement={(aid, anchor) => {
                  const origin = captureAnchorPoint(anchor);
                  void gateway.claimAchievement(aid).then((res) => {
                    setAppData(res.data);
                    if (res.ok) {
                      sound.playEvolution();
                      triggerRowFlash(`ach:${aid}`);
                      if (viewportRef.current) {
                        spawnFloatingDelta(
                          viewportRef.current,
                          origin,
                          stateRef.current.i18n.t("永久产速 +1%", "+1% Permanent Yield"),
                          "ok",
                        );
                        spawnFlyingOrbs(viewportRef.current, origin, "[data-stat-yield]", 7, "ok");
                      }
                    }
                    showToast(res.message);
                  });
                }}
                onClaimAllAchievements={(anchor) => void handleClaimAllRewards("achievements", 0, anchor)}
              />
            )}

            {appData && activePanel === "codex" && (
              <CodexPanel
                data={appData}
                overclock={overclock}
                tab={codexTab}
                siteLabel={siteLabel}
                posterDataUrl={posterDataUrl}
                onTabChange={(t) => {
                  sound.playTabSwitch();
                  setCodexTab(t);
                }}
                onClaimAirdrop={(anchor) => void handleClaimAirdrop(anchor)}
                onNavigateHost={navigateHost}
                onJumpPanel={handleJumpPanel}
                onCopyPoster={() => {
                  if (!posterDataUrl) return;
                  void fetch(posterDataUrl)
                    .then((r) => r.blob())
                    .then(async (blob) => {
                      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
                        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
                        showToast(
                          stateRef.current.i18n.t(
                            "高清极客战报已复制，可直接粘贴到聊天群分享",
                            "HD battle poster copied to clipboard!",
                          ),
                        );
                      } else {
                        showToast(
                          stateRef.current.i18n.t("请点击左侧保存高清 PNG 战报", "Use Download PNG on the left to save"),
                        );
                      }
                    })
                    .catch(() =>
                      showToast(
                        stateRef.current.i18n.t("请点击左侧保存高清 PNG 战报", "Use Download PNG on the left to save"),
                      ),
                    );
                }}
              />
            )}
            </Suspense>
          </div>
        </div>
      </div>

      <WelcomeReportModal
        visible={welcomeVisible}
        closing={welcomeClosing}
        appData={appData}
        ranking={ranking}
        overclock={overclock}
        busyAction={busyAction}
        onDismiss={() => {
          sound.playClick();
          closeWelcomeReport();
        }}
        onClaimAll={(anchor) => void handleWelcomeClaimAll(anchor)}
      />

      <ToastBanner
        toast={toast}
        onPause={pauseToast}
        onResume={resumeToast}
        onDismiss={dismissToast}
      />
      </div>
      </BunkerAssetProvider>
    </BunkerI18nProvider>
  );
}

export default BunkerApp;
