import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { StressDrillSnapshot } from "../BunkerCanvas";
import { STRESS_GRADE_TABLE, stressGradeForScore } from "../catalog";
import { localizeModeLabel, useBunkerI18n } from "../i18n";
import { fmtCompactDuration } from "../v2Helpers";
import type {
  ActiveRealm,
  BrandRuntimeConfig,
  BunkerAppData,
  BunkerRankingSnapshot,
  GatewayCapabilities,
  NeighborBunkerSnapshot,
  OverclockState,
} from "../types";
import {
  GOAL_COLLAPSED_KEY,
  PINNED_GOAL_KEY,
  computeBunkerCultivationSummary,
  computeEmpireProgress,
  computeTrackableGoals,
  fmtTokens,
  getQuestClaimCounts,
  type ActivePanel,
  type BunkerRulesResolved,
  type TrackableGoal,
} from "../utils";
import { BunkerIcon, CowBossMascot } from "./BunkerIcon";
import { RollingNumber } from "./KineticWidgets";

export function BunkerHud({
  brand,
  capabilities,
  loadError,
  appData,
  ranking,
  overclock,
  activePanel,
  busyAction,
  muted,
  isEmbedded,
  nativeEmbedded,
  theme = "dark",
  tutorialStep,
  hideRightTracker = false,
  hideRealmSwitcher = false,
  activeRealm = "bunker",
  onSelectRealm,
  onOpenPanel,
  onToggleDock,
  onJumpToMaterial,
  onExecuteGoal,
  onClaimAirdrop,
  onStartStressTest,
  onCollectIdle,
  onEmpireCollectAll,
  onSpeedupJob,
  onClaimConquest,
  onOpenTutorial,
  onToggleSound,
  onToggleTheme,
  onToggleFullscreen,
  onZoom,
}: {
  brand: BrandRuntimeConfig;
  capabilities: GatewayCapabilities;
  loadError: string;
  appData: BunkerAppData | null;
  ranking: BunkerRankingSnapshot | null;
  overclock: OverclockState;
  activePanel: ActivePanel;
  busyAction: boolean;
  muted: boolean;
  isEmbedded: boolean;
  nativeEmbedded: boolean;
  theme?: "dark" | "light";
  tutorialStep: number;
  hideRightTracker?: boolean;
  hideRealmSwitcher?: boolean;
  activeRealm?: ActiveRealm;
  onSelectRealm?: (realm: ActiveRealm) => void;
  onOpenPanel: (panel: ActivePanel) => void;
  onToggleDock: (panel: ActivePanel) => void;
  onJumpToMaterial?: (matKey: string) => void;
  onExecuteGoal?: (goal: TrackableGoal) => void;
  onClaimAirdrop: (anchor: HTMLElement) => void;
  onStartStressTest: (anchor: HTMLElement) => void;
  onCollectIdle: (anchor: HTMLElement) => void;
  onEmpireCollectAll?: (anchor: HTMLElement) => void;
  onSpeedupJob?: (jobId: string, mode: "free" | "speedup") => void;
  onClaimConquest?: () => void;
  onOpenTutorial: () => void;
  onToggleSound: () => void;
  onToggleTheme?: () => void;
  onToggleFullscreen: () => void;
  onZoom: (dir: "+" | "-" | "reset") => void;
}) {
  const { t, isEn, locale, fmtDur, tutorialSteps } = useBunkerI18n();
  const [radarOpen, setRadarOpen] = useState(false);
  const [empireOpen, setEmpireOpen] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const [goalPickerOpen, setGoalPickerOpen] = useState(false);
  const [pinnedGoalId, setPinnedGoalId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(PINNED_GOAL_KEY) || "";
    } catch {
      return "";
    }
  });
  const [goalCollapsed, setGoalCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(GOAL_COLLAPSED_KEY);
      if (saved === "1") return true;
      if (saved === "0") return false;
    } catch {
      // ignore storage errors
    }
    return typeof window !== "undefined" ? window.innerWidth <= 900 : false;
  });
  const b = appData?.bunker;
  const eng = b?.engineeringQueue;
  const foundryJobs = appData?.station?.foundryQueue ?? [];
  const activeVoyage = appData?.starship?.activeVoyage ?? null;
  const activeConquest = appData?.galaxy?.activeConquest ?? null;
  const activeExps = b?.expeditions?.active ?? [];
  const totalRadarItems =
    foundryJobs.length +
    (activeVoyage ? 1 : 0) +
    (activeConquest ? 1 : 0) +
    activeExps.length;
  const freeFinishCount =
    foundryJobs.filter((f) => f.freeFinish || f.ready).length +
    (activeConquest && (activeConquest.freeFinish || activeConquest.ready) ? 1 : 0) +
    (activeVoyage && (activeVoyage.freeFinish || activeVoyage.ready) ? 1 : 0) +
    activeExps.filter((e) => e.freeFinish || e.ready).length;
  const boostedYield = b?.overclock ? b.hourlyYield : Math.round((b?.hourlyYield ?? 0) * overclock.totalMultiplier);
  const rawUnit =
    brand.pointsLabel !== "积分" && brand.pointsLabel !== "词元币"
      ? brand.pointsLabel
      : (appData?.pointsLabel ?? "词元币");
  const unitLabel = isEn && (rawUnit === "积分" || rawUnit === "词元币") ? "TC" : rawUnit;
  const displayTitle = isEn && brand.title === "薅乐马算力地堡" ? "Compute Bunker" : brand.title;
  const modeLabel = localizeModeLabel(capabilities.mode, loadError, locale);

  const ad = b?.tokenAirdrop;
  const airdropReady = Boolean(ad && ad.ready && ad.claimableCrates > 0);
  const airdropText = !ad
    ? t("API 补给", "API Drop")
    : airdropReady
      ? isEn
        ? `Airdrop ×${ad.claimableCrates}`
        : `API 空投 ×${ad.claimableCrates}`
      : ad.claimedToday >= ad.maxDailyCrates
        ? t("补给已满", "Drops Max")
        : isEn
          ? `API Drop ${ad.nextCratePct}%`
          : `API 补给 ${ad.nextCratePct}%`;

  const fv = b?.fever;
  const stressCapped = Boolean(fv && fv.nextCost === null);
  const stressText = !fv
    ? t("压测抢修", "429 Drill")
    : fv.active
      ? `Fever ${fv.multiplier.toFixed(1)}x ${fmtDur(fv.remainingSec)}`
      : stressCapped
        ? isEn
          ? `Drill Max (${fv.stressTestsToday}/${fv.maxDailyStressTests})`
          : `压测已满 (${fv.stressTestsToday}/${fv.maxDailyStressTests})`
        : fv.freeAvailable
          ? t("压测抢修 (免费)", "429 Drill (Free)")
          : isEn
            ? `429 Drill (${fv.nextCost})`
            : `压测抢修 (${fv.nextCost})`;

  const pending = b?.pendingCollect ?? 0;
  const pendingCompact =
    pending >= 100000
      ? `${(pending / 1000).toFixed(0)}K`
      : pending >= 10000
        ? `${(pending / 1000).toFixed(1)}K`
        : String(pending);
  const cult = useMemo(() => (appData ? computeBunkerCultivationSummary(appData) : null), [appData]);
  const empireProg = useMemo(() => (appData ? computeEmpireProgress(appData) : null), [appData]);
  const overallTier = cult?.overall.tier ?? "C";
  const currentEra = Math.max(1, b?.prestige.era ?? 1);
  const curStage = empireProg?.currentStage ?? null;
  const trackableGoals = useMemo(() => (appData ? computeTrackableGoals(appData) : []), [appData]);
  const activeGoal = useMemo(() => {
    if (trackableGoals.length === 0) return null;
    if (pinnedGoalId) {
      const matched = trackableGoals.find((g) => g.id === pinnedGoalId);
      if (matched) return matched;
    }
    if (curStage) {
      const byRealm = trackableGoals.find((g) => g.actionRealm === curStage.realm);
      if (byRealm) return byRealm;
    }
    return trackableGoals[0];
  }, [trackableGoals, pinnedGoalId, curStage]);
  const isGoalPinned = Boolean(activeGoal && pinnedGoalId === activeGoal.id);
  const toggleGoalCollapsed = (next: boolean) => {
    setGoalCollapsed(next);
    if (next) setGoalPickerOpen(false);
    try {
      window.localStorage.setItem(GOAL_COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  };
  const selectPinnedGoal = (goalId: string) => {
    setPinnedGoalId(goalId);
    setGoalPickerOpen(false);
    try {
      window.localStorage.setItem(PINNED_GOAL_KEY, goalId);
    } catch {
      // ignore storage errors
    }
  };
  const fmtGoalQty = (n: number) => (n >= 10000 ? fmtTokens(n) : n.toLocaleString());

  const empirePending = useMemo(() => {
    const bunkerPend = appData?.bunker.pendingCollect ?? 0;
    const shipPend = appData?.starship?.launched ? appData.starship.pendingCollect : 0;
    const stPend = appData?.station?.launched ? appData.station.pendingCollect : 0;
    const colPend = appData?.colony?.launched ? appData.colony.pendingCollect : 0;
    const galHe3 = appData?.galaxy?.totalPendingHe3 ?? 0;
    const galSpec = appData?.galaxy?.totalPendingSpec ?? 0;
    const planetPend = galHe3 + galSpec;
    const readySources =
      (bunkerPend > 0 ? 1 : 0) +
      (shipPend > 0 ? 1 : 0) +
      (stPend > 0 ? 1 : 0) +
      (colPend > 0 ? 1 : 0) +
      (planetPend > 0 ? 1 : 0);
    const hasSpaceRealm = Boolean(
      appData?.starship?.launched ||
        appData?.station?.launched ||
        appData?.colony?.launched ||
        (appData?.galaxy?.conqueredCount ?? 0) > 0,
    );
    return { bunkerPend, shipPend, stPend, colPend, galHe3, galSpec, planetPend, readySources, hasSpaceRealm };
  }, [appData]);

  const nextLocked = b?.floors.find((f) => !f.unlocked && !(f.eraLocked || (f.minEra ?? 1) > (b?.prestige.era ?? 1)));
  const canDigNext = Boolean(nextLocked && (appData?.points ?? 0) >= nextLocked.discountedUnlockCost);
  // Curated actionable dock badges (eliminates 5-tab simultaneous red-badge fatigue)
  const buildAscendReady = Boolean(b?.prestige.canAscend);
  const buildDotOnly = !buildAscendReady && canDigNext;
  const questBadgeCount = appData ? getQuestClaimCounts(appData).total : 0;
  const gachaBadgeCount = b?.gacha.tickets ?? 0;
  const rankBadgeCount = b ? b.wonder.tiers.filter((x) => x.claimable).length : 0;
  const crewBadgeCount = b ? b.expeditions.readyCount : 0;

  const tourTarget = tutorialStep >= 0 ? tutorialSteps[tutorialStep]?.target : undefined;
  const tourCls = (sel: string) => (tourTarget === sel ? " is-tour-highlight" : "");

  const isStarship = activeRealm === "starship";
  const isStation = activeRealm === "station";
  const isColony = activeRealm === "colony";
  const isSpaceRealm = isStarship || isStation || isColony;
  const st = appData?.starship;
  const station = appData?.station;
  const colony = appData?.colony;
  const bunkerDotReady = isSpaceRealm && pending > 0;
  const starshipDotReady =
    !isStarship &&
    Boolean(st && (st.canLaunch || st.pendingCollect > 0 || st.activeVoyage?.ready));
  const stationDotReady =
    !isStation &&
    Boolean(station && (station.canLaunch || station.pendingCollect > 0));
  const colonyDotReady =
    !isColony &&
    Boolean(colony && (colony.canLaunch || colony.pendingCollect > 0));

  // Attention Budget = 1: at most ONE top CTA pulses at any time
  const collectPulse = !isSpaceRealm && pending > 0;
  const airdropPulse = !isSpaceRealm && !collectPulse && airdropReady;

  const realmNavRef = useRef<HTMLElement | null>(null);
  const realmThumbRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const nav = realmNavRef.current;
    const thumb = realmThumbRef.current;
    if (!nav || !thumb) return;
    const sync = () => {
      const btn = nav.querySelector<HTMLElement>(".realm-btn.is-active");
      if (!btn) return;
      thumb.style.width = `${btn.offsetWidth}px`;
      thumb.style.height = `${btn.offsetHeight}px`;
      thumb.style.transform = `translate3d(${btn.offsetLeft}px, ${btn.offsetTop}px, 0)`;
    };
    sync();
    const raf = requestAnimationFrame(sync);
    window.addEventListener("resize", sync);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(sync);
      ro.observe(nav);
      nav.querySelectorAll<HTMLElement>(".realm-btn").forEach((el) => ro?.observe(el));
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", sync);
      ro?.disconnect();
    };
  }, [activeRealm, hideRealmSwitcher, st?.launched, st?.seatedCount, station?.launched, station?.unlockedModuleCount, colony?.launched, colony?.unlockedOutpostCount, locale]);

  return (
    <>
      <div className="hud-top-stack">
      <header className="hud-top">
        <div className="hud-group">
          <div
            className="brass-panel craft-surface brand-plaque"
            title={!capabilities.live ? t("演示模式 · 进度仅存本机，登录后同步真实进度", "Demo mode · local progress only; sign in to sync") : undefined}
          >
            <span className="brand-emblem">{brand.emblem}</span>
            <div className="brand-title">
              <span className="brand-name">{displayTitle}</span>
              <span className="brand-status">
                <i className={`live-dot${!capabilities.live ? " is-demo" : ""}`} data-live-dot />
                <span data-mode-text>{modeLabel}</span>
              </span>
            </div>
          </div>

          <div className="brass-panel craft-surface gauge-strip">
            <div className="hud-stage-wrap">
              <button
                type="button"
                className={`gauge-cell hud-rank-cell${stageOpen ? " is-open" : ""}`}
                data-hud-stage-toggle
                aria-expanded={stageOpen}
                title={
                  curStage
                    ? `${isEn ? `Stage ${curStage.code} ${curStage.nameEn}` : `阶段 ${curStage.code}·${curStage.nameZh}`} · ${isEn ? `Era ${currentEra}` : `纪元 ${currentEra}`} · ${overallTier} (${empireProg?.overallPct ?? 0}%)`
                    : t("文明进程与综合战力评级", "Empire Stage & Power Rank")
                }
                onClick={() => setStageOpen((v) => !v)}
              >
                <span className={`rank-badge is-${overallTier.toLowerCase()}`} data-hud-rank>
                  {overallTier}
                </span>
                <span className="hud-stage-meta">
                  <span className="hud-stage-tag" data-hud-stage-label>
                    {curStage
                      ? isEn
                        ? `S${curStage.stageNum} ${curStage.nameEn}`
                        : `阶段${curStage.code}·${curStage.nameZh}`
                      : t("评级", "Rank")}
                  </span>
                  <span className="hud-stage-sub">
                    {isEn ? `Era ${currentEra} · ${empireProg?.overallPct ?? 0}%` : `纪元 ${currentEra} · ${empireProg?.overallPct ?? 0}%`}
                  </span>
                </span>
              </button>
              {stageOpen && empireProg && (
                <div className="brass-panel craft-surface stage-progress-drawer modal-pane-enter" data-stage-progress-drawer>
                  <div className="stage-drawer-head">
                    <div>
                      <div className="row-title" style={{ gap: 6 }}>
                        <span className={`rank-badge is-${overallTier.toLowerCase()}`}>{overallTier}</span>
                        <strong>
                          {isEn
                            ? `Empire Stage ${empireProg.currentStage.code} · ${empireProg.currentStage.nameEn}`
                            : `帝国进程 · 阶段 ${empireProg.currentStage.code} ${empireProg.currentStage.nameZh}`}
                        </strong>
                      </div>
                      <div className="row-meta" style={{ marginTop: 2 }}>
                        {isEn
                          ? `Era ${currentEra} · ${empireProg.completedCount}/${empireProg.totalStages} Milestones · Overall ${empireProg.overallPct}%`
                          : `当前纪元 ${currentEra} · 已达成 ${empireProg.completedCount}/${empireProg.totalStages} 阶段 · 总进度 ${empireProg.overallPct}%`}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="action-btn is-tonal is-sm"
                      data-stage-open-cult
                      onClick={() => {
                        setStageOpen(false);
                        onOpenPanel("crew");
                      }}
                    >
                      {t("战力详情", "Power")}
                    </button>
                  </div>
                  <div className="hairline-bar" style={{ margin: "2px 0 6px" }}>
                    <div className="hairline-fill is-gold" style={{ width: `${empireProg.overallPct}%` }} />
                  </div>
                  <div className="stage-roadmap-list">
                    {empireProg.stages.map((stItem) => {
                      const isCurrent = stItem.id === empireProg.currentStage.id && !stItem.done;
                      return (
                        <button
                          key={stItem.id}
                          type="button"
                          className={`stage-roadmap-row is-accent-${stItem.accent}${stItem.done ? " is-done" : isCurrent ? " is-current" : ""}`}
                          data-stage-step={stItem.id}
                          onClick={() => {
                            setStageOpen(false);
                            if (stItem.realm === "bunker") {
                              onSelectRealm?.("bunker");
                              onOpenPanel("build");
                            } else {
                              onSelectRealm?.(stItem.realm);
                            }
                          }}
                        >
                          <span className="stage-step-code">{stItem.done ? "✓" : stItem.code}</span>
                          <div className="stage-step-body">
                            <div className="stage-step-top">
                              <strong>{isEn ? stItem.nameEn : stItem.nameZh}</strong>
                              <span className="stage-step-pct">{stItem.progressPct}%</span>
                            </div>
                            <div className="stage-step-sub">
                              {stItem.done
                                ? isEn
                                  ? stItem.summaryEn
                                  : stItem.summaryZh
                                : isEn
                                  ? `${stItem.summaryEn} · ${stItem.nextHintEn}`
                                  : `${stItem.summaryZh} · ${stItem.nextHintZh}`}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              className="gauge-cell"
              data-open="build"
              title={t("地堡词元币与建设 (快捷键 1)", "Token Coins & Build (Hotkey 1)")}
              onClick={() => onOpenPanel("build")}
            >
              <BunkerIcon name="coin" size={15} />
              <RollingNumber
                value={String(appData?.points ?? 0)}
                className="gauge-num"
                dataAttrs={{ "data-hud-points": "" }}
              />
              <span className="gauge-label hud-unit-hide-sm" data-hud-unit>
                {unitLabel}
              </span>
            </button>
            {isStarship ? (
              <div
                className="gauge-cell is-static-gauge"
                title={t("星舰专属货币：曲率星尘（舱室扩建、舰体改装与建太空站）", "Native Starship currency: StarDust")}
              >
                <BunkerIcon name="spark" size={15} />
                <RollingNumber
                  value={(st?.starDust ?? 0).toLocaleString()}
                  className="gauge-num is-cyan"
                  dataAttrs={{ "data-hud-stardust": "" }}
                />
                <span className="gauge-label hud-unit-hide-sm">{t("星尘", "Dust")}</span>
              </div>
            ) : isStation ? (
              <div
                className="gauge-cell is-static-gauge"
                title={t("太空站专属货币：轨道晶圆（模块扩建、轨道科研与星港提纯）", "Native Station currency: Orbit Alloy")}
              >
                <BunkerIcon name="spark" size={15} />
                <RollingNumber
                  value={(station?.orbitAlloy ?? 0).toLocaleString()}
                  className="gauge-num is-emerald"
                  dataAttrs={{ "data-hud-alloy": "" }}
                />
                <span className="gauge-label hud-unit-hide-sm">{t("晶圆", "Alloy")}</span>
              </div>
            ) : isColony ? (
              <div
                className="gauge-cell is-static-gauge"
                title={t("星际殖民地专属货币：氦-3（前哨扩建、生态演化与天梯货运）", "Native Colony currency: Helium-3")}
              >
                <BunkerIcon name="spark" size={15} />
                <RollingNumber
                  value={(colony?.helium3 ?? 0).toLocaleString()}
                  className="gauge-num is-colony"
                  dataAttrs={{ "data-hud-helium3": "" }}
                />
                <span className="gauge-label hud-unit-hide-sm">{t("氦-3", "He-3")}</span>
              </div>
            ) : (
              <button
                type="button"
                className="gauge-cell"
                data-open="build"
                title={t("地堡深度与繁荣度 (快捷键 1)", "Depth & Prosperity (Hotkey 1)")}
                onClick={() => onOpenPanel("build")}
              >
                <BunkerIcon name="layers" size={15} />
                <span className="gauge-num" data-hud-depth>
                  {b?.deepestCode ?? "B1"}
                </span>
                <span className="gauge-label">
                  <span className="hud-unit-hide-sm">{t("繁荣", "Prosp")} </span>
                  <RollingNumber
                    value={String(b?.prosperity ?? 0)}
                    dataAttrs={{ "data-hud-prosperity": "" }}
                  />
                </span>
              </button>
            )}
            <button
              type="button"
              className="gauge-cell"
              data-open="codex"
              title={t("个人 Token 算力超频与荣誉工牌 (快捷键 6)", "Token Overclock & Codex (Hotkey 6)")}
              onClick={() => onOpenPanel("codex")}
            >
              <BunkerIcon name="bolt" size={15} />
              <span className="gauge-num is-cyan" data-hud-tokens>
                {fmtTokens(overclock.personalTokens || ranking?.totalTokens || 0)}
              </span>
              <span className="overclock-pill" data-hud-overclock>
                {overclock.totalMultiplier}x
              </span>
            </button>
          </div>
        </div>

        <div className="hud-group hud-actions-group">
          {!isSpaceRealm && (
            <button
              type="button"
              className={`brass-panel craft-surface airdrop-hud-btn${airdropReady ? " is-ready" : ""}${airdropPulse ? " is-primary-pulse" : ""}`}
              data-airdrop-btn
              title={t("真实 API Token 消耗换取算力补给箱", "Real API Token usage earns supply drops")}
              onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAirdrop(e.currentTarget)}
            >
              <BunkerIcon name="gift" size={14} />
              <span data-airdrop-label>{airdropText}</span>
            </button>
          )}
          {!isSpaceRealm && (
            <button
              type="button"
              className={`brass-panel craft-surface fever-hud-btn${fv?.active ? " is-fever" : ""}`}
              data-stress-btn
              disabled={stressCapped && !fv?.active}
              title={
                isEn
                  ? `Launch 30s 429 Stress Drill (up to ${STRESS_GRADE_TABLE[0].feverMult.toFixed(1)}x Fever)`
                  : `拉闸开启 30 秒 429 洪峰抢修战（最高飙至 ${STRESS_GRADE_TABLE[0].feverMult.toFixed(1)}x Fever）`
              }
              onClick={(e: MouseEvent<HTMLButtonElement>) => onStartStressTest(e.currentTarget)}
            >
              <BunkerIcon name="flame" size={14} />
              <span data-stress-label>{stressText}</span>
            </button>
          )}
          <div className="collect-empire-wrap">
            <button
              type="button"
              className={`collect-btn${empirePending.hasSpaceRealm && empirePending.readySources >= 2 ? " is-empire-ready" : isSpaceRealm && empirePending.readySources === 0 ? " is-secondary-realm" : empirePending.readySources > 0 ? " is-ready" : ""}${collectPulse || empirePending.readySources >= 2 ? " is-primary-pulse" : ""}${tourCls("[data-collect-idle]")}`}
              data-collect-idle
              data-empire-collect-all={empirePending.hasSpaceRealm ? "true" : undefined}
              title={
                empirePending.hasSpaceRealm
                  ? t("一键全域巡收：同步收取地堡、星舰、太空站、殖民地与全部已占领星球产出 (Space)", "Empire Collect All across all 4 realms & conquered planets (Space)")
                  : t("收取离线放置产出 (快捷键 Space)", "Collect offline yield (Space)")
              }
              disabled={(empirePending.hasSpaceRealm ? empirePending.readySources <= 0 : pending <= 0) || busyAction}
              onClick={(e: MouseEvent<HTMLButtonElement>) => {
                setEmpireOpen(false);
                if (empirePending.hasSpaceRealm && onEmpireCollectAll) {
                  onEmpireCollectAll(e.currentTarget);
                } else {
                  onCollectIdle(e.currentTarget);
                }
              }}
            >
              <BunkerIcon name="crate" size={15} />
              <span data-collect-label>
                {empirePending.hasSpaceRealm && empirePending.readySources >= 2
                  ? isEn
                    ? `Collect All (${empirePending.readySources})`
                    : `全域巡收 · ${empirePending.readySources}地`
                  : empirePending.hasSpaceRealm && empirePending.readySources === 1 && pending <= 0
                    ? t("全域巡收", "Collect All")
                    : pending > 0
                      ? isEn
                        ? `Collect +${pendingCompact}`
                        : `收取 +${pendingCompact}`
                      : t("暂无产出", "Idle")}
              </span>
            </button>
            {empirePending.hasSpaceRealm && (
              <>
                <button
                  type="button"
                  className="brass-panel craft-surface empire-overview-btn"
                  data-empire-overview-toggle
                  aria-expanded={empireOpen}
                  title={t("展开四基地巡收总览", "Empire Yield Overview")}
                  onClick={() => setEmpireOpen((v) => !v)}
                >
                  <BunkerIcon name={empireOpen ? "chevronUp" : "chevronDown"} size={13} />
                </button>
                {empireOpen && (
                  <div className="brass-panel craft-surface empire-overview-drawer modal-pane-enter" data-empire-overview-drawer>
                    <div className="row-title" style={{ justifyContent: "space-between", fontSize: 12 }}>
                      <strong>{t("四基地全域巡收总览", "4-Realm Yield Overview")}</strong>
                      {onEmpireCollectAll && (
                        <button
                          type="button"
                          className={`action-btn is-sm ${empirePending.readySources > 0 ? "is-gold" : "is-ghost"}`}
                          data-empire-drawer-collect
                          disabled={empirePending.readySources <= 0 || busyAction}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            setEmpireOpen(false);
                            onEmpireCollectAll(e.currentTarget);
                          }}
                        >
                          {t("一键全收", "Collect All")}
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      className={`empire-overview-row${empirePending.bunkerPend > 0 ? " is-ready" : ""}`}
                      onClick={() => { setEmpireOpen(false); onSelectRealm?.("bunker"); }}
                    >
                      <span>{t("地堡 · 词元币", "Bunker · TC")}</span>
                      <strong>{empirePending.bunkerPend > 0 ? `+${empirePending.bunkerPend.toLocaleString()}` : t("蓄能中", "Idle")}</strong>
                    </button>
                    {st?.launched && (
                      <button
                        type="button"
                        className={`empire-overview-row${empirePending.shipPend > 0 ? " is-ready" : ""}`}
                        onClick={() => { setEmpireOpen(false); onSelectRealm?.("starship"); }}
                      >
                        <span>{t("星舰 · 曲率星尘", "Starship · Dust")}</span>
                        <strong style={{ color: "var(--ui-accent-cyan)" }}>
                          {empirePending.shipPend > 0 ? `+${empirePending.shipPend.toLocaleString()}` : t("蓄能中", "Idle")}
                        </strong>
                      </button>
                    )}
                    {station?.launched && (
                      <button
                        type="button"
                        className={`empire-overview-row${empirePending.stPend > 0 ? " is-ready" : ""}`}
                        onClick={() => { setEmpireOpen(false); onSelectRealm?.("station"); }}
                      >
                        <span>{t("太空站 · 轨道晶圆", "Station · Alloy")}</span>
                        <strong style={{ color: "#6ee7b7" }}>
                          {empirePending.stPend > 0 ? `+${empirePending.stPend.toLocaleString()}` : t("蓄能中", "Idle")}
                        </strong>
                      </button>
                    )}
                    {(colony?.launched || (appData?.galaxy?.conqueredCount ?? 0) > 0) && (
                      <button
                        type="button"
                        className={`empire-overview-row${empirePending.colPend + empirePending.planetPend > 0 ? " is-ready" : ""}`}
                        onClick={() => { setEmpireOpen(false); onSelectRealm?.("colony"); }}
                      >
                        <span>{t("殖民星域 · 氦-3/特产", "Colony · He-3/Spec")}</span>
                        <strong style={{ color: "#ffb56b" }}>
                          {empirePending.colPend + empirePending.galHe3 > 0
                            ? `+${(empirePending.colPend + empirePending.galHe3).toLocaleString()} He-3${empirePending.galSpec > 0 ? ` · +${empirePending.galSpec}` : ""}`
                            : empirePending.galSpec > 0
                              ? `+${empirePending.galSpec} ${t("特产", "Spec")}`
                              : t("蓄能中", "Idle")}
                        </strong>
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            className="brass-panel craft-surface square-btn"
            data-open-tutorial
            title={t("新手教程", "Guide")}
            aria-label={t("新手教程", "Guide")}
            onClick={onOpenTutorial}
          >
            <BunkerIcon name="help" size={16} />
          </button>
          <button
            type="button"
            className="brass-panel craft-surface square-btn"
            data-toggle-sound
            title={t("开关音效", "Toggle Sound")}
            aria-label={t("开关音效", "Toggle Sound")}
            onClick={onToggleSound}
          >
            <BunkerIcon name={muted ? "soundOff" : "soundOn"} size={16} />
          </button>
          {!nativeEmbedded && onToggleTheme && (
            <button
              type="button"
              className="brass-panel craft-surface square-btn"
              data-toggle-theme
              title={theme === "light" ? t("切换暗曜主题", "Switch to Dark Theme") : t("切换珍珠浅色弹窗", "Switch to Light Theme")}
              aria-label={theme === "light" ? t("切换暗曜主题", "Switch to Dark Theme") : t("切换珍珠浅色弹窗", "Switch to Light Theme")}
              onClick={onToggleTheme}
            >
              <BunkerIcon name={theme === "light" ? "moon" : "sun"} size={16} />
            </button>
          )}
          {!nativeEmbedded && (
            <button
              type="button"
              className="brass-panel craft-surface square-btn"
              data-toggle-fullscreen
              title={isEmbedded ? t("独立大屏打开", "Open Full Window") : t("切换全屏", "Fullscreen")}
              aria-label={isEmbedded ? t("独立大屏打开", "Open Full Window") : t("切换全屏", "Fullscreen")}
              onClick={onToggleFullscreen}
            >
              <BunkerIcon name="expand" size={15} />
            </button>
          )}
        </div>
      </header>

      {onSelectRealm && !hideRealmSwitcher && (
        <nav
          ref={realmNavRef}
          className="brass-panel craft-surface realm-switcher"
          data-realm-switcher
          aria-label={t("多基地并行切换 (快捷键 [ / ])", "Parallel Base Switcher (Hotkeys [ / ])")}
        >
          <div ref={realmThumbRef} className="realm-spring-thumb" aria-hidden="true" />
          <button
            type="button"
            className={`realm-btn${activeRealm === "bunker" ? " is-active" : ""}`}
            data-realm-btn="bunker"
            onClick={() => onSelectRealm("bunker")}
          >
            <BunkerIcon name="layers" size={12} />
            <span>{t("地堡", "Bunker")}</span>
            {bunkerDotReady && <i className="realm-dot is-ok" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`realm-btn${activeRealm === "starship" ? " is-active" : ""}${st?.launched ? " is-live" : ""}`}
            data-realm-btn="starship"
            onClick={() => onSelectRealm("starship")}
          >
            <BunkerIcon name="spark" size={12} />
            <span>{t("星舰", "Starship")}</span>
            {st?.launched && (
              <span className="realm-sub">{st.seatedCount}/6</span>
            )}
            {starshipDotReady && <i className="realm-dot is-cyan" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`realm-btn${activeRealm === "station" ? " is-active" : ""}${station?.launched ? " is-live" : ""}`}
            data-realm-btn="station"
            title={t("独立近地轨道太空站（轨道晶圆 · 星港订单 · 轨道科研）", "Independent Orbital Space Station (Orbit Alloy · Orders · Research)")}
            onClick={() => onSelectRealm("station")}
          >
            <BunkerIcon name="bolt" size={12} />
            <span>{t("太空站", "Station")}</span>
            {station?.launched && (
              <span className="realm-sub is-emerald">{station.unlockedModuleCount}/6</span>
            )}
            {stationDotReady && <i className="realm-dot is-emerald" aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`realm-btn${activeRealm === "colony" ? " is-active" : ""}${colony?.launched ? " is-live" : ""}`}
            data-realm-btn="colony"
            title={t("独立星际殖民地（氦-3 · 6 处地貌前哨 · 4 阶段行星生态演化）", "Independent Planetary Colony (Helium-3 · 6 Outposts · 4-Stage Terraforming)")}
            onClick={() => onSelectRealm("colony")}
          >
            <BunkerIcon name="star" size={12} />
            <span>{t("殖民", "Colony")}</span>
            {(appData?.galaxy?.conqueredCount ?? 0) > 0 ? (
              <span className="realm-sub is-colony">{appData!.galaxy!.conqueredCount}/{appData!.galaxy!.totalPlanets}</span>
            ) : colony?.launched ? (
              <span className="realm-sub is-colony">{colony.unlockedOutpostCount}/6</span>
            ) : null}
            {(colonyDotReady || Boolean(activeConquest?.ready) || (appData?.galaxy?.totalPendingHe3 ?? 0) > 0) && (
              <i className="realm-dot is-colony" aria-hidden="true" />
            )}
          </button>
        </nav>
      )}

      {/* Haolema 2.0 Imperial Engineering Radar (Active Conquest / Foundry / Voyage; hidden when idle so HUD stays unobstructed) */}
      {eng && totalRadarItems > 0 && (
        <div className={`eng-radar-wrap${radarOpen ? " is-open" : ""}`} data-eng-radar>
          <button
            type="button"
            className={`brass-panel craft-surface eng-radar-pill${freeFinishCount > 0 ? " is-free-ready" : ""}`}
            data-eng-radar-toggle
            aria-expanded={radarOpen}
            onClick={() => setRadarOpen((v) => !v)}
          >
            <BunkerIcon name="bolt" size={12} />
            <span>
              {totalRadarItems > 0
                ? isEn
                  ? `Imperial Radar ${totalRadarItems}${freeFinishCount > 0 ? ` (${freeFinishCount} Ready)` : ""}`
                  : `帝国雷达 ${totalRadarItems} 项${freeFinishCount > 0 ? ` · ${freeFinishCount}可操作` : ""}`
                : t("算力加速池", "Speedup Pool")}
            </span>
            <span className="eng-radar-sep">·</span>
            <strong className="is-cyan" data-eng-speedup-pool>
              {isEn
                ? `Speedup ${fmtCompactDuration(eng.speedupSeconds, true)}`
                : `算力加速 ${fmtCompactDuration(eng.speedupSeconds)}`}
            </strong>
            <BunkerIcon name={radarOpen ? "chevronUp" : "chevronDown"} size={12} />
          </button>

          {radarOpen && (
            <div className="brass-panel craft-surface eng-radar-drawer modal-pane-enter" data-eng-radar-drawer>
              <div className="eng-radar-drawer-head">
                <span>
                  {isEn
                    ? `Real Sub2API Tokens charge Speedup (100K = +5m · Today ${fmtCompactDuration(eng.speedupDailyEarnedSec, true)}/${fmtCompactDuration(eng.speedupDailyCapSec, true)})`
                    : `Sub2API 调用自动攒加速（100K Token = +5分 · 今日 ${fmtCompactDuration(eng.speedupDailyEarnedSec)}/${fmtCompactDuration(eng.speedupDailyCapSec)}）`}
                </span>
              </div>
              {totalRadarItems > 0 ? (
                <div className="eng-radar-list">
                  {activeConquest && (
                    <div className="eng-radar-row is-highlight" data-eng-conquest={activeConquest.id}>
                      <div className="eng-radar-job-info">
                        <div className="eng-radar-job-top">
                          <span className="floor-code">{t("远征占领", "Conquest")}</span>
                          <strong>{activeConquest.planetName}</strong>
                          <span className="row-lv-tag">
                            {activeConquest.ready ? t("可插旗", "Ready") : fmtCompactDuration(activeConquest.remainingSec, isEn)}
                          </span>
                        </div>
                        <div className="hairline-bar" style={{ marginTop: 4 }}>
                          <div className="hairline-fill" style={{ width: `${activeConquest.progressPct}%` }} />
                        </div>
                      </div>
                      <div className="eng-radar-job-act">
                        {activeConquest.ready && onClaimConquest ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            data-radar-claim-conquest
                            disabled={busyAction}
                            onClick={() => onClaimConquest()}
                          >
                            {t("插旗领奖", "Flag!")}
                          </button>
                        ) : activeConquest.freeFinish && onSpeedupJob ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            data-radar-free-finish={activeConquest.id}
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(activeConquest.id, "free")}
                          >
                            {t("免费秒完", "Free")}
                          </button>
                        ) : onSpeedupJob ? (
                          <button
                            type="button"
                            className={`action-btn is-sm ${eng.speedupSeconds > 0 ? "is-cyan" : "is-ghost"}`}
                            data-radar-speedup={activeConquest.id}
                            disabled={busyAction || eng.speedupSeconds <= 0}
                            onClick={() => onSpeedupJob(activeConquest.id, "speedup")}
                          >
                            {t("算力加速", "Boost")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                  {foundryJobs.map((fj) => (
                    <div key={fj.id} className="eng-radar-row" data-eng-foundry={fj.id}>
                      <div className="eng-radar-job-info">
                        <div className="eng-radar-job-top">
                          <span className="floor-code">{t("工坊", "Foundry")}</span>
                          <strong>{fj.recipeName}</strong>
                          <span className="row-lv-tag">
                            {fj.ready ? t("已完工", "Done") : fmtCompactDuration(fj.remainingSec, isEn)}
                          </span>
                        </div>
                        <div className="hairline-bar" style={{ marginTop: 4 }}>
                          <div className="hairline-fill" style={{ width: `${fj.progressPct}%` }} />
                        </div>
                      </div>
                      <div className="eng-radar-job-act">
                        {fj.ready && onSelectRealm ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            onClick={() => {
                              setRadarOpen(false);
                              onSelectRealm("station");
                            }}
                          >
                            {t("去领取", "Claim")}
                          </button>
                        ) : fj.freeFinish && onSpeedupJob ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(fj.id, "free")}
                          >
                            {t("免费秒完", "Free")}
                          </button>
                        ) : onSpeedupJob ? (
                          <button
                            type="button"
                            className={`action-btn is-sm ${eng.speedupSeconds > 0 ? "is-cyan" : "is-ghost"}`}
                            disabled={busyAction || eng.speedupSeconds <= 0}
                            onClick={() => onSpeedupJob(fj.id, "speedup")}
                          >
                            {t("加速", "Boost")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  {activeVoyage && (
                    <div className="eng-radar-row" data-eng-voyage={activeVoyage.id}>
                      <div className="eng-radar-job-info">
                        <div className="eng-radar-job-top">
                          <span className="floor-code">{t("星舰航线", "Voyage")}</span>
                          <strong>{activeVoyage.routeName}</strong>
                          <span className="row-lv-tag">
                            {activeVoyage.ready ? t("已返航", "Arrived") : fmtCompactDuration(activeVoyage.remainingSec, isEn)}
                          </span>
                        </div>
                        <div className="hairline-bar" style={{ marginTop: 4 }}>
                          <div className="hairline-fill" style={{ width: `${activeVoyage.progressPct}%` }} />
                        </div>
                      </div>
                      <div className="eng-radar-job-act">
                        {activeVoyage.ready && onSelectRealm ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            onClick={() => {
                              setRadarOpen(false);
                              onSelectRealm("starship");
                            }}
                          >
                            {t("去领奖", "Claim")}
                          </button>
                        ) : activeVoyage.freeFinish && onSpeedupJob ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(activeVoyage.id, "free")}
                          >
                            {t("免费秒完", "Free")}
                          </button>
                        ) : onSpeedupJob && eng.speedupSeconds > 0 ? (
                          <button
                            type="button"
                            className="action-btn is-cyan is-sm"
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(activeVoyage.id, "speedup")}
                          >
                            {t("加速", "Boost")}
                          </button>
                        ) : onSelectRealm ? (
                          <button
                            type="button"
                            className="action-btn is-tonal is-sm"
                            onClick={() => {
                              setRadarOpen(false);
                              onSelectRealm("starship");
                            }}
                          >
                            {t("查看", "View")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                  {activeExps.map((ex) => (
                    <div key={ex.id} className="eng-radar-row" data-eng-exp={ex.id}>
                      <div className="eng-radar-job-info">
                        <div className="eng-radar-job-top">
                          <span className="floor-code">{t("远征", "Exp")}</span>
                          <strong>{ex.crewName} · {ex.missionName}</strong>
                          <span className="row-lv-tag">
                            {ex.ready ? t("已返航", "Ready") : fmtCompactDuration(ex.remainingSec, isEn)}
                          </span>
                        </div>
                        <div className="hairline-bar" style={{ marginTop: 4 }}>
                          <div className="hairline-fill" style={{ width: `${ex.progressPct ?? (ex.ready ? 100 : 10)}%` }} />
                        </div>
                      </div>
                      <div className="eng-radar-job-act">
                        {ex.ready ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            onClick={() => {
                              setRadarOpen(false);
                              onOpenPanel("crew");
                            }}
                          >
                            {t("去领取", "Claim")}
                          </button>
                        ) : ex.freeFinish && onSpeedupJob ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(ex.id, "free")}
                          >
                            {t("免费秒完", "Free")}
                          </button>
                        ) : onSpeedupJob ? (
                          <button
                            type="button"
                            className={`action-btn is-sm ${eng.speedupSeconds > 0 ? "is-cyan" : "is-ghost"}`}
                            disabled={busyAction || eng.speedupSeconds <= 0}
                            onClick={() => onSpeedupJob(ex.id, "speedup")}
                          >
                            {t("加速", "Boost")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="row-meta" style={{ padding: "4px 2px" }}>
                  {t("当前无进行中的工坊、航线或远征任务", "No active foundry, voyage, or expedition tasks.")}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      </div>

      {appData && !hideRightTracker && activeGoal && (() => {
        const sortedReqs = [...activeGoal.requirements].sort((a, bReq) => Number(a.done) - Number(bReq.done));
        const missingReqs = sortedReqs.filter((r) => !r.done);
        const missingCount = missingReqs.length;
        const hasJumpableMissing = missingReqs.some((r) => Boolean(r.matKey));
        return (
          <aside className="goal-tracker-dock" data-goal-tracker aria-label={t("右侧目标追踪器", "Goal Tracker")}>
            {goalCollapsed ? (
              <button
                type="button"
                className={`brass-panel craft-surface goal-tracker-pill${activeGoal.ready ? " is-ready" : ""}`}
                data-goal-tracker-expand
                onClick={() => toggleGoalCollapsed(false)}
                title={t("展开目标追踪与缺料清单", "Expand Goal Tracker")}
              >
                <BunkerIcon name="star" size={13} />
                <span className="goal-pill-title">{isEn ? activeGoal.titleEn : activeGoal.titleZh}</span>
                <span className={`goal-pill-badge${activeGoal.ready ? " is-ready" : ""}`}>
                  {activeGoal.ready
                    ? t("可执行", "Ready")
                    : isEn
                      ? `${missingCount} left`
                      : `缺 ${missingCount}项`}
                </span>
              </button>
            ) : (
              <div className={`brass-panel craft-surface goal-tracker-card is-accent-${activeGoal.accent}${activeGoal.ready ? " is-ready" : ""}`}>
                <div className="goal-tracker-head">
                  <div className="goal-head-left">
                    <span className={`goal-cat-pill is-accent-${activeGoal.accent}`}>
                      {isEn ? activeGoal.categoryEn : activeGoal.categoryZh}
                    </span>
                    {isGoalPinned && (
                      <span className="goal-pin-tag" data-goal-pinned-badge>
                        {t("跟随中", "Pinned")}
                      </span>
                    )}
                  </div>
                  <div className="goal-head-actions">
                    <button
                      type="button"
                      className={`goal-mini-btn${goalPickerOpen ? " is-active" : ""}`}
                      data-goal-switch
                      aria-expanded={goalPickerOpen}
                      onClick={() => setGoalPickerOpen((v) => !v)}
                    >
                      {goalPickerOpen ? t("收起列表", "Done") : t("换目标", "Switch")}
                    </button>
                    <button
                      type="button"
                      className="goal-mini-btn is-icon"
                      data-goal-collapse
                      title={t("收起追踪卡", "Collapse Tracker")}
                      aria-label={t("收起追踪卡", "Collapse Tracker")}
                      onClick={() => toggleGoalCollapsed(true)}
                    >
                      <BunkerIcon name="chevronUp" size={12} />
                    </button>
                  </div>
                </div>

                {goalPickerOpen ? (
                  <div className="goal-picker-list" data-goal-picker-list>
                    {trackableGoals.map((g) => {
                      const picked = g.id === activeGoal.id;
                      const gMissing = g.requirements.filter((r) => !r.done).length;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          className={`goal-picker-item${picked ? " is-picked" : ""}${g.ready ? " is-ready" : ""}`}
                          data-goal-option={g.id}
                          onClick={() => selectPinnedGoal(g.id)}
                        >
                          <div className="goal-picker-top">
                            <span className={`goal-cat-dot is-accent-${g.accent}`} aria-hidden="true" />
                            <strong className="goal-picker-name">{isEn ? g.titleEn : g.titleZh}</strong>
                            <span className="goal-picker-pct">{g.ready ? t("可达成", "Ready") : `${g.progressPct}%`}</span>
                          </div>
                          <div className="goal-picker-sub">
                            <span>{isEn ? g.categoryEn : g.categoryZh}</span>
                            <span>
                              {g.ready
                                ? t("材料已齐", "All met")
                                : isEn
                                  ? `${gMissing} req(s) missing`
                                  : `还差 ${gMissing} 项条件`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <div className="goal-title-row">
                      <strong className="goal-title-text" data-goal-title>
                        {isEn ? activeGoal.titleEn : activeGoal.titleZh}
                      </strong>
                      <span className={`goal-pct-num${activeGoal.ready ? " is-ready" : ""}`}>
                        {activeGoal.progressPct}%
                      </span>
                    </div>
                    <div className="hairline-bar" style={{ margin: "1px 0 3px" }}>
                      <div
                        className={`hairline-fill ${activeGoal.ready ? "is-ok" : activeGoal.accent === "cyan" ? "is-cyan" : "is-gold"}`}
                        style={{ width: `${activeGoal.progressPct}%` }}
                      />
                    </div>

                    <div className="goal-req-list" data-goal-req-list>
                      {sortedReqs.map((req) => {
                        const lack = Math.max(0, req.target - req.current);
                        return (
                          <div
                            key={req.id}
                            className={`goal-req-row${req.done ? " is-done" : " is-missing"}`}
                            data-goal-req={req.id}
                          >
                            <span className="goal-req-name">
                              <i className={`goal-req-dot${req.done ? " is-done" : ""}`} aria-hidden="true" />
                              <span>{isEn ? req.labelEn : req.labelZh}</span>
                            </span>
                            <span className="goal-req-right">
                              <span className="goal-req-ratio">
                                {fmtGoalQty(req.current)}/{fmtGoalQty(req.target)}
                              </span>
                              {req.done ? (
                                <span className="goal-req-ok">✓</span>
                              ) : req.matKey && onJumpToMaterial ? (
                                <button
                                  type="button"
                                  className="goal-req-jump"
                                  data-goal-jump-mat={req.matKey}
                                  title={t("点击直达该材料产出基地", "Jump to farm this material")}
                                  onClick={() => onJumpToMaterial(req.matKey!)}
                                >
                                  {isEn ? `-${fmtGoalQty(lack)}` : `缺${fmtGoalQty(lack)}`}
                                </button>
                              ) : (
                                <span className="goal-req-lack">
                                  {isEn ? `-${fmtGoalQty(lack)}` : `缺${fmtGoalQty(lack)}`}
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="goal-tracker-foot">
                      <span className="goal-foot-hint">
                        {activeGoal.ready
                          ? t("条件已齐，可立即执行", "All gates met")
                          : hasJumpableMissing
                            ? isEn
                              ? `${missingCount} missing · tap tag to farm`
                              : `缺 ${missingCount} 项 · 点缺料直达产出`
                            : isEn
                              ? `${missingCount} gate(s) left`
                              : `还差 ${missingCount} 项前置条件`}
                      </span>
                      <button
                        type="button"
                        className={`action-btn is-sm ${activeGoal.ready ? "is-gold" : "is-tonal"}`}
                        data-goal-execute
                        onClick={() => {
                          if (onExecuteGoal) {
                            onExecuteGoal(activeGoal);
                          } else if (activeGoal.actionPanel) {
                            onOpenPanel(activeGoal.actionPanel);
                          } else if (onSelectRealm) {
                            onSelectRealm(activeGoal.actionRealm);
                          }
                        }}
                      >
                        {isEn ? activeGoal.actionLabelEn : activeGoal.actionLabelZh}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </aside>
        );
      })()}
      {!isSpaceRealm && (
      <footer className="hud-bottom">
        <div className="hud-bottom-left">
          <button
            type="button"
            className="brass-panel craft-surface telemetry-card"
            data-open="quests"
            title={t("查看产出明细、常驻倍率与月度赛季", "Open yield telemetry, aura & season pass")}
            onClick={() => onOpenPanel("quests")}
          >
            <div className="telemetry-row">
              <span>{t("放置产出", "Idle Yield")}</span>
              <RollingNumber
                value={`+${boostedYield}/${t("时", "hr")}`}
                className="telemetry-val"
                dataAttrs={{ "data-stat-yield": "" }}
              />
            </div>
            <div className="telemetry-row">
              <span>{t("常驻倍率", "Codex Aura")}</span>
              <span className="telemetry-val" data-stat-codex>
                +{b?.codex.permanentBonusPct ?? 0}%
              </span>
            </div>
            <div className="telemetry-row">
              <span>{t("月度赛季", "Season Pass")}</span>
              <span className="telemetry-val" data-stat-season>
                {b ? `Lv.${b.season.level}/${b.season.maxLevel}` : "Lv.0/30"}
              </span>
            </div>
          </button>
        </div>

        <nav className="brass-panel craft-surface brass-dock" aria-label={t("地堡功能导航", "Bunker Navigation")}>
          <button
            type="button"
            className={`dock-btn${activePanel === "build" ? " is-active" : ""}${tourCls('[data-dock="build"]')}`}
            data-dock="build"
            title={t("地堡建设与炼丹 (快捷键 1)", "Build, Tech & Ascension (1)")}
            onClick={() => onToggleDock("build")}
          >
            <BunkerIcon name="pickaxe" size={18} />
            <span>{t("建设", "Build")}</span>
            <i
              className={`dock-badge${buildAscendReady ? " is-gold" : buildDotOnly ? " is-dot" : ""}`}
              data-build-badge
              hidden={!buildAscendReady && !buildDotOnly}
            >
              {buildAscendReady ? t("升", "UP") : ""}
            </i>
          </button>
          <button
            type="button"
            className={`dock-btn${activePanel === "crew" ? " is-active" : ""}${tourCls('[data-dock="crew"]')}`}
            data-dock="crew"
            title={t("战力养成：小马、芯片、天团与远征 (快捷键 2)", "Cultivation: Crew, Chips, Squad & Expeditions (2)")}
            onClick={() => onToggleDock("crew")}
          >
            <BunkerIcon name="crew" size={18} />
            <span>{t("养成", "Grow")}</span>
            <i className="dock-badge" data-vip-badge hidden={crewBadgeCount === 0}>
              {crewBadgeCount}
            </i>
          </button>
          <button
            type="button"
            className={`dock-btn${activePanel === "gacha" ? " is-active" : ""}`}
            data-dock="gacha"
            title={t("B3 幸运扭蛋机 (快捷键 3)", "B3 Gacha Machine (3)")}
            onClick={() => onToggleDock("gacha")}
          >
            <BunkerIcon name="gacha" size={18} />
            <span>{t("扭蛋", "Gacha")}</span>
            <i className="dock-badge is-gold" data-gacha-badge hidden={gachaBadgeCount === 0}>
              {gachaBadgeCount}
            </i>
          </button>
          <button
            type="button"
            className={`dock-btn${activePanel === "ranking" ? " is-active" : ""}`}
            data-dock="ranking"
            title={t("全站榜单、串门与奇观共建 (快捷键 4)", "Rankings, Visits & Wonder (4)")}
            onClick={() => onToggleDock("ranking")}
          >
            <BunkerIcon name="trophy" size={18} />
            <span>{t("榜单", "Ranks")}</span>
            <i className="dock-badge" data-rank-badge hidden={rankBadgeCount === 0}>
              {rankBadgeCount}
            </i>
          </button>
          <button
            type="button"
            className={`dock-btn${activePanel === "quests" ? " is-active" : ""}${tourCls('[data-dock="quests"]')}`}
            data-dock="quests"
            title={t("每日连签、通行证与成就 (快捷键 5)", "Daily, Pass & Achievements (5)")}
            onClick={() => onToggleDock("quests")}
          >
            <BunkerIcon name="tasks" size={18} />
            <span>{t("任务", "Quests")}</span>
            <i className="dock-badge" data-quest-badge hidden={questBadgeCount === 0}>
              {questBadgeCount}
            </i>
          </button>
        </nav>

        <div className="hud-bottom-right">
          <div className="brass-panel zoom-bar" role="group" aria-label={t("视角缩放", "Zoom Controls")}>
            <button type="button" className="zoom-btn" data-zoom="-" aria-label={t("缩小", "Zoom Out")} onClick={() => onZoom("-")}>
              <BunkerIcon name="zoomOut" size={15} />
            </button>
            <button type="button" className="zoom-btn" data-zoom="reset" aria-label={t("复位", "Reset View")} onClick={() => onZoom("reset")}>
              <BunkerIcon name="reset" size={15} />
            </button>
            <button type="button" className="zoom-btn" data-zoom="+" aria-label={t("放大", "Zoom In")} onClick={() => onZoom("+")}>
              <BunkerIcon name="zoomIn" size={15} />
            </button>
          </div>
        </div>
      </footer>
      )}
    </>
  );
}

export function VisitBanner({
  neighbor,
  onHelp,
  onExit,
}: {
  neighbor: NeighborBunkerSnapshot | null;
  onHelp: () => void;
  onExit: () => void;
}) {
  const { t, isEn, eraTitle } = useBunkerI18n();
  if (!neighbor) return <div className="brass-panel craft-surface visit-banner" data-visit-banner hidden />;
  const canHelp = !neighbor.helpedToday && neighbor.helpsRemainingToday > 0;
  return (
    <div className="brass-panel craft-surface visit-banner" data-visit-banner>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className="floor-code">{t("串门参观", "Visiting")}</span>
        <strong>{neighbor.name}</strong>
        <span style={{ fontSize: "var(--fs-sm)", color: "var(--ui-text-secondary)" }}>
          {eraTitle(neighbor.era, neighbor.eraTitle)} · {t("深度", "Depth")} {neighbor.deepestCode} ·{" "}
          {t("繁荣", "Prosp")} {neighbor.prosperity}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <button
          type="button"
          className="action-btn is-gold is-sm"
          data-visit-help
          disabled={!canHelp}
          onClick={onHelp}
        >
          <BunkerIcon name="coffee" size={13} />
          <span>
            {neighbor.helpedToday
              ? t("今日已投喂", "Helped")
              : neighbor.helpsRemainingToday > 0
                ? isEn
                  ? `Help (${neighbor.helpsRemainingToday} left)`
                  : `投喂补给 (余${neighbor.helpsRemainingToday}次)`
                : t("今日互助已满", "Daily Cap")}
          </span>
        </button>
        <button
          type="button"
          className="action-btn is-ghost is-sm"
          data-visit-exit
          onClick={onExit}
        >
          {t("返回自家", "Return Home")}
        </button>
      </div>
    </div>
  );
}

export function DrillHud({
  snapshot,
  rules,
  onFinishEarly,
}: {
  snapshot: StressDrillSnapshot | null;
  rules: BunkerRulesResolved;
  onFinishEarly: () => void;
}) {
  const { t, isEn } = useBunkerI18n();
  const active = Boolean(snapshot && snapshot.active);
  if (!active || !snapshot) {
    return <div className="brass-panel craft-surface drill-hud" data-drill-hud hidden />;
  }
  const spec = stressGradeForScore(snapshot.score);
  const topSpec = STRESS_GRADE_TABLE[0];
  const urgent = snapshot.remainingSec <= 10;

  return (
    <div className="brass-panel craft-surface drill-hud" data-drill-hud>
      <div className="drill-hud-main">
        <span className={`drill-grade-pill is-${spec.grade.toLowerCase()}`} data-drill-grade>
          {spec.grade}
        </span>
        <div className="drill-stat-block">
          <span className="drill-lbl">{t("429 抢修倒计时", "429 Drill Timer")}</span>
          <strong className={`drill-val${urgent ? " is-urgent" : ""}`} data-drill-time>
            {snapshot.remainingSec.toFixed(1)}s
          </strong>
        </div>
        <div className="drill-stat-block">
          <span className="drill-lbl">{t("当前得分", "Score")}</span>
          <strong className="drill-val is-gold" data-drill-score>
            {snapshot.score}
          </strong>
        </div>
        <div className="drill-stat-block">
          <span className="drill-lbl">{t("连击 / 预计倍率", "Combo / Fever")}</span>
          <strong className="drill-val is-cyan" data-drill-combo>
            {snapshot.combo > 1 ? (isEn ? `${snapshot.combo}x · ` : `${snapshot.combo} 连击 · `) : ""}
            {spec.feverMult.toFixed(1)}x
          </strong>
        </div>
        <button
          type="button"
          className="action-btn is-ghost is-sm"
          data-drill-finish-early
          onClick={onFinishEarly}
        >
          {t("提前结算", "Finish")}
        </button>
      </div>
      <div className="drill-hud-hint">
        {isEn
          ? `Click 429 spikes, crawler moles & golden medkits on the canvas! ${rules.practicePassScore}+ awards site pts; ${rules.stressMaxScore}+ reaches ${topSpec.grade} (${topSpec.feverMult.toFixed(1)}x Fever).`
          : `狂点画布上的 429 洪峰、爬虫地鼠与黄金满血包冲连击！${rules.practicePassScore} 分触发站内积分奖励，${rules.stressMaxScore} 分登顶 ${topSpec.grade} (${topSpec.feverMult.toFixed(1)}x Fever)`}
      </div>
    </div>
  );
}

export function TutorialOverlay({
  stepIndex,
  resolveAssetUrl,
  onSkip,
  onPrev,
  onNext,
}: {
  stepIndex: number;
  resolveAssetUrl: (rel: string) => string;
  onSkip: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const { t, tutorialSteps } = useBunkerI18n();
  if (stepIndex < 0 || stepIndex >= tutorialSteps.length) {
    return <aside className="brass-panel craft-surface tour-card" data-tour-card role="dialog" aria-label={t("新手引导", "Guide")} hidden />;
  }
  const step = tutorialSteps[stepIndex];
  const isLast = stepIndex === tutorialSteps.length - 1;
  return (
    <>
      <div className="tour-scrim" aria-hidden="true" />
      <aside
        className={`brass-panel craft-surface tour-card${step.position === "top" ? " is-top" : " is-bottom"}`}
        data-tour-card
        role="dialog"
        aria-label={t("新手引导", "Guide")}
      >
        <div className="tour-head">
          <div className="mascot-avatar" style={{ width: 40, height: 40, flexShrink: 0 }}>
            <CowBossMascot size={36} src={resolveAssetUrl("bunker-aaa/troupe/cow-boss.webp")} />
          </div>
          <div className="tour-title">{step.title}</div>
          <span className="tour-step-pill">
            {stepIndex + 1} / {tutorialSteps.length}
          </span>
        </div>
        <div className="tour-body">{step.body}</div>
        <div className="tour-tip">{step.tip}</div>
        <div className="tour-actions">
          <button type="button" className="tour-skip-link" data-tour-skip onClick={onSkip}>
            {t("跳过引导", "Skip")}
          </button>
          <div style={{ display: "flex", gap: 6 }}>
            {stepIndex > 0 && (
              <button type="button" className="action-btn is-ghost" data-tour-prev onClick={onPrev}>
                {t("上一步", "Back")}
              </button>
            )}
            <button type="button" className="action-btn is-gold" data-tour-next onClick={onNext}>
              {isLast ? t("开始经营地堡", "Start Bunker") : t("下一步", "Next")}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

export function WelcomeReportModal({
  visible,
  closing,
  appData,
  ranking,
  overclock,
  busyAction,
  onDismiss,
  onClaimAll,
}: {
  visible: boolean;
  closing: boolean;
  appData: BunkerAppData | null;
  ranking: BunkerRankingSnapshot | null;
  overclock: OverclockState;
  busyAction: boolean;
  onDismiss: () => void;
  onClaimAll: (anchor: HTMLElement) => void;
}) {
  const { t, isEn, eraTitle, vipText } = useBunkerI18n();
  if (!visible || !appData) {
    return (
      <div className="modal-backdrop" data-welcome-backdrop hidden>
        <div className="brass-panel craft-surface welcome-card" data-welcome-card role="dialog" aria-modal="true" aria-label={t("值守归来战报", "Welcome Back")} />
      </div>
    );
  }
  const b = appData.bunker;
  const readyExps = b.expeditions.active.filter((a) => a.ready);
  const qc = getQuestClaimCounts(appData);
  const unchecked = qc.daily > 0;
  const favVip = ranking?.favoriteVipId ? b.vips.find((v) => v.id === ranking.favoriteVipId) : null;
  const favVipName = favVip ? vipText(favVip).name : "";
  const hourly = b.overclock ? b.hourlyYield : Math.round(b.hourlyYield * overclock.totalMultiplier);

  return (
    <div
      className={`modal-backdrop is-centered-dialog${closing ? " is-closing" : ""}`}
      data-welcome-backdrop
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div className="brass-panel craft-surface welcome-card" data-welcome-card role="dialog" aria-modal="true" aria-label={t("值守归来战报", "Welcome Back")}>
        <div className="welcome-head">
          <div className="welcome-title">
            <span className="modal-title-badge">
              <BunkerIcon name="crate" size={15} />
            </span>
            <span>{t("值守归来战报", "Welcome Back Report")}</span>
          </div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span className="floor-code">
              {b.deepestCode} {eraTitle(b.prestige.era, b.prestige.eraTitle)}
            </span>
            <button type="button" className="close-btn" aria-label={t("关闭", "Close")} onClick={onDismiss}>
              <BunkerIcon name="close" size={14} />
            </button>
          </div>
        </div>
        <div className="hairline-ledger">
          <div className="hairline-ledger-cell">
            <span className="hairline-ledger-lbl">{t("离线已蓄能", "Offline Stored")}</span>
            <span className="hairline-ledger-val is-gold">+{b.pendingCollect}</span>
          </div>
          <div className="hairline-ledger-cell">
            <span className="hairline-ledger-lbl">{t("算力超频倍率", "Overclock")}</span>
            <span className="hairline-ledger-val is-cyan">{overclock.totalMultiplier}x</span>
          </div>
          <div className="hairline-ledger-cell">
            <span className="hairline-ledger-lbl">{t("返航远征 / 待办", "Exps / Claims")}</span>
            <span className="hairline-ledger-val is-ok">
              {isEn ? `${readyExps.length} / ${qc.total}` : `${readyExps.length} 队 / ${qc.total} 项`}
            </span>
          </div>
        </div>
        {favVip && (
          <div className="welcome-model-bar">
            <span>
              {t("主力 API 模型", "Top API Model")}{" "}
              <strong>{ranking?.favoriteModelFamily || ranking?.personalTopModel || ""}</strong>
            </span>
            <span style={{ color: "#ffe49c", fontWeight: 600 }}>
              {isEn ? `${favVipName} +50% Gift & 2× Bond` : `「${favVipName}」+50% 礼盒与双倍羁绊`}
            </span>
          </div>
        )}
        <div className="row-meta" style={{ lineHeight: 1.55 }}>
          {isEn
            ? `Offline cap ${b.offlineCapHours}h · Live rate +${hourly}/hr${unchecked ? " · Daily check-in ready" : ""}.`
            : `离线蓄能上限 ${b.offlineCapHours} 小时；当前全堡实时时产 +${hourly}/时${unchecked ? "，今日连签待打卡" : ""}。`}
        </div>
        <div className="welcome-todo">
          <div>{t("今日待办", "Today")}: {[
            unchecked ? t("签到领奖", "check-in") : null,
            readyExps.length ? t(`${readyExps.length} 队远征待领`, `${readyExps.length} expeditions ready`) : null,
            qc.season ? t(`赛季奖励 ${qc.season} 项可领`, `${qc.season} pass rewards`) : null,
            qc.achievements ? t(`成就 ${qc.achievements} 项可领`, `${qc.achievements} achievements`) : null,
            b.social.helpsToday < b.social.maxDailyHelps ? t(`串门互助 ${b.social.helpsToday}/${b.social.maxDailyHelps}`, `visits ${b.social.helpsToday}/${b.social.maxDailyHelps}`) : null,
          ].filter(Boolean).join(" · ") || t("已全部完成，明天见", "all done")}</div>
          <div>{t("明日预告", "Tomorrow")}: {isEn
            ? `check-in streak day ${b.streak.current + 1}, pass Lv.${b.season.level} (${b.season.currentLevelXp}/${b.season.xpPerLevel} XP to next)`
            : `连签第 ${b.streak.current + 1} 天奖励 · 赛季 Lv.${b.season.level} 还差 ${Math.max(0, b.season.xpPerLevel - b.season.currentLevelXp)} 经验升级`}</div>
          {b.social.recentLogs.length > 0 && <div>{t("邻里动态", "Neighbors")}: {b.social.recentLogs[0]}</div>}
        </div>
        <div className="welcome-actions">
          <button type="button" className="action-btn is-ghost" data-welcome-dismiss onClick={onDismiss}>
            {t("稍后再收", "Later")}
          </button>
          <button
            type="button"
            className="action-btn is-gold"
            data-welcome-claim-all
            disabled={busyAction || (b.pendingCollect <= 0 && readyExps.length === 0)}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAll(e.currentTarget)}
          >
            <BunkerIcon name="spark" size={14} />
            <span>
              {readyExps.length > 0
                ? isEn
                  ? `Collect Yield & ${readyExps.length} Expeditions`
                  : `一键全收产出与 ${readyExps.length} 队远征`
                : isEn
                  ? `Collect +${b.pendingCollect} TC`
                  : `一键收取 +${b.pendingCollect} 词元币`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastBanner({
  toast,
  onPause,
  onResume,
  onDismiss,
}: {
  toast: { id: number; text: string; leaving: boolean; undoLabel?: string; onUndo?: () => void } | null;
  onPause?: () => void;
  onResume?: () => void;
  onDismiss?: () => void;
}) {
  if (!toast) {
    return <div className="brass-panel toast-banner" data-toast role="status" hidden />;
  }
  return (
    <div
      key={toast.id}
      className={`brass-panel toast-banner${toast.leaving ? " is-leaving" : ""}${toast.onUndo ? " has-undo" : ""}`}
      data-toast
      role="status"
      onMouseEnter={onPause}
      onMouseLeave={onResume}
    >
      <span className="toast-text">{toast.text}</span>
      {toast.onUndo && (
        <button
          type="button"
          className="toast-undo-btn"
          data-toast-undo
          onClick={() => {
            toast.onUndo?.();
            onDismiss?.();
          }}
        >
          {toast.undoLabel || "撤销"}
        </button>
      )}
    </div>
  );
}
