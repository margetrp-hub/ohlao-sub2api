import { useState, type MouseEvent } from "react";
import {
  ALCHEMY_RECIPES,
  ERA_TITLES,
  surfaceArtForEra,
} from "../catalog";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, FloorId } from "../types";
import {
  computeBunkerCultivationSummary,
  floorRankForLevel,
  previewFloorUpgrade,
  type BuildTab,
  type BunkerRulesResolved,
} from "../utils";
import { fmtCompactDuration } from "../v2Helpers";
import { BunkerIcon, ItemArt } from "./BunkerIcon";
import { SpringSegmentedControl } from "./KineticWidgets";

const ERA_ROMAN = ["I", "II", "III", "IV", "V", "VI"] as const;

export interface AlchemyParams {
  temp: string;
  context: string;
  batch: string;
}

export function BuildPanel({
  data,
  tab,
  lastFlashKey,
  alchemyParams,
  alchemyBrewing,
  lastAlchemyResult,
  resolveAssetUrl,
  onTabChange,
  onFocusFloor,
  onUnlockFloor,
  onUpgradeFloor,
  onUpgradeTech,
  onSpeedupJob,
  onAlchemyParamsChange,
  onBrewAlchemy,
  onUpgradeCoreOverdrive,
  onAscend,
  onUpgradeRelic,
  onSwitchToStarship,
}: {
  data: BunkerAppData;
  tab: BuildTab;
  rules?: BunkerRulesResolved;
  lastFlashKey: string;
  alchemyParams: AlchemyParams;
  alchemyBrewing: boolean;
  lastAlchemyResult: { message: string; isOom: boolean } | null;
  resolveAssetUrl: (rel: string) => string;
  onTabChange: (tab: BuildTab) => void;
  onStartStressTest?: (anchor: HTMLElement) => void;
  onFocusFloor: (floorId: FloorId) => void;
  onUnlockFloor: (floorId: FloorId, anchor: HTMLElement) => void;
  onUpgradeFloor: (floorId: FloorId, anchor: HTMLElement) => void;
  onUpgradeTech: (techId: string, anchor: HTMLElement) => void;
  onSpeedupJob?: (jobId: string, mode: "free" | "speedup") => void;
  onAlchemyParamsChange: (next: AlchemyParams) => void;
  onBrewAlchemy: (anchor: HTMLElement) => void;
  onUpgradeCoreOverdrive: (anchor: HTMLElement) => void;
  onAscend: (anchor: HTMLElement) => void;
  onUpgradeRelic: (relicId: string, anchor: HTMLElement) => void;
  onSwitchToStarship?: () => void;
}) {
  const { t, isEn, floorText, techText, relicText, recipeText, eraTitle } = useBunkerI18n();
  const [ascendConfirm, setAscendConfirm] = useState(false);

  const pr = data.bunker.prestige;
  const al = data.bunker.alchemy;
  const od = data.bunker.coreOverdrive;
  const cult = computeBunkerCultivationSummary(data);
  const b6Unlocked = Boolean(data.bunker.floors.find((f) => f.id === "b6")?.unlocked);
  const firstAffordableDigId =
    data.bunker.floors.find(
      (f) => !f.unlocked && !f.eraLocked && (f.minEra ?? 1) <= pr.era && data.points >= f.discountedUnlockCost,
    )?.id ?? null;

  const tried = al.triedCombos ?? {};
  const triedCount = Object.keys(tried).length;
  const curComboKey = `${alchemyParams.temp}:${alchemyParams.context}:${alchemyParams.batch}`;

  const temps: Array<[string, string, string]> = [
    ["strict", t("严谨", "Strict"), isEn ? "S" : "严"],
    ["balanced", t("均衡", "Bal"), isEn ? "B" : "均"],
    ["wild", t("狂野", "Wild"), isEn ? "W" : "狂"],
  ];
  const ctxs: Array<[string, string]> = [
    ["32k", "32K"],
    ["128k", "128K"],
    ["2m", "2M"],
  ];
  const batches: Array<[string, string, string]> = [
    ["steady", t("稳健", "Steady"), isEn ? "S" : "稳"],
    ["overclock", t("超频", "OC"), isEn ? "O" : "超"],
  ];

  const capCode = pr.reqCapstoneCode || "B10";
  const reqCapLv = pr.reqCapstoneLevel ?? pr.reqB10Level;
  const curCapLv = pr.curCapstoneLevel ?? pr.curB10Level;
  const activeModelsCount = (data.bunker.activeModels ?? []).length;
  const modelHubBonusPct = data.bunker.modelHubBonusPct ?? 0;

  // Underground Bunker Surface Era Evolution (E1-E6) + Independent Starship Parallel Base link
  const nextEraNum = Math.min(6, pr.era + 1);
  const resolvedCurEraTitle = ERA_TITLES[Math.min(ERA_TITLES.length - 1, Math.max(0, pr.era - 1))] || pr.eraTitle;
  const resolvedNextEraTitle =
    ERA_TITLES[Math.min(ERA_TITLES.length - 1, Math.max(0, nextEraNum - 1))] || pr.nextEraTitle || `纪元 ${nextEraNum}`;
  const curSurfaceUrl = resolveAssetUrl(surfaceArtForEra(pr.era));
  const nextSurfaceUrl = resolveAssetUrl(surfaceArtForEra(nextEraNum));
  const st = data.starship;

  const reqChecks = [
    {
      ok: pr.unlockedUnderground >= pr.reqUnderground,
      label: isEn ? `Dig ${pr.reqUnderground} strata` : `开挖本纪元 ${pr.reqUnderground} 层`,
      val: `${pr.unlockedUnderground}/${pr.reqUnderground}`,
    },
    {
      ok: curCapLv >= reqCapLv,
      label: isEn ? `${capCode} Era cap` : `${capCode} 达本纪元满级`,
      val: `Lv.${curCapLv}/${reqCapLv}`,
    },
    {
      ok: pr.curTotalUndergroundLevel >= pr.reqTotalUndergroundLevel,
      label: t("地下总级 ≥70%", "Depth ≥70%"),
      val: `${pr.curTotalUndergroundLevel}/${pr.reqTotalUndergroundLevel}`,
    },
    {
      ok: data.bunker.prosperity >= pr.reqProsperity,
      label: t("繁荣度达标", "Prosperity"),
      val: `${data.bunker.prosperity}/${pr.reqProsperity}`,
    },
  ];

  return (
    <>
      <div className="panel-toolbar">
        <SpringSegmentedControl<BuildTab>
          id="build"
          value={tab}
          onChange={onTabChange}
          options={[
            { value: "floors", label: <><BunkerIcon name="layers" size={13} /><span>{t("楼层", "Strata")}</span></>, dataAttr: { "data-btab": "floors" } },
            { value: "tech", label: <><BunkerIcon name="flask" size={13} /><span>{t("科技", "Tech")}</span></>, dataAttr: { "data-btab": "tech" } },
            { value: "alchemy", label: <><BunkerIcon name="flame" size={13} /><span>{t("炼丹", "Alchemy")} ({al.discoveredCount}/{al.totalRecipes})</span></>, dataAttr: { "data-btab": "alchemy" } },
            { value: "prestige", label: <><BunkerIcon name="spark" size={13} /><span>{t("飞升", "Ascend")} ({pr.starCores})</span></>, dataAttr: { "data-btab": "prestige" } },
          ]}
        />
        <span className="panel-rank-pill" title={isEn ? cult.pillars.infra.detailEn : cult.pillars.infra.detailZh}>
          <span className={`rank-badge is-${cult.pillars.infra.tier.toLowerCase()}`}>{cult.pillars.infra.tier}</span>
          <span>{t("基建评级", "Infra")}</span>
        </span>
      </div>

      {tab === "floors" && (
        <div key="build:floors" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="grouped-list">
            {data.bunker.floors.map((f) => {
              const fl = floorText(f);
              const rank = floorRankForLevel(f.level, f.unlocked);
              const pv = f.unlocked && f.nextUpgradeCost !== null ? previewFloorUpgrade(f) : null;
              const major = Boolean(pv && (pv.hitsMilestone || pv.nextVisualLabel));
              const eraLocked = Boolean(f.eraLocked || (f.minEra ?? 1) > pr.era);
              const isHeroDig = !f.unlocked && f.id === firstAffordableDigId;
              return (
                <div
                  key={f.id}
                  className={`grouped-row${lastFlashKey === `floor:${f.id}` ? " is-just-upgraded" : ""}${eraLocked ? " is-era-locked" : ""}`}
                  data-flash-key={`floor:${f.id}`}
                >
                  <div style={{ cursor: "pointer", minWidth: 0 }} data-m-focus={f.id} onClick={() => onFocusFloor(f.id)}>
                    <div className="row-title">
                      <span className="floor-code">{fl.code}</span>
                      <span>{fl.name}</span>
                      {f.unlocked && f.id !== "surface" && (
                        <span className={`rank-badge is-${rank.tier.toLowerCase()}`}>{rank.tier}</span>
                      )}
                      {f.id === "m1" && (
                        <span className="tier-pill is-t2">
                          {isEn ? `${activeModelsCount} Live +${modelHubBonusPct}%` : `${activeModelsCount} 活体 +${modelHubBonusPct}%`}
                        </span>
                      )}
                      {eraLocked && (
                        <span className="tier-pill is-era-seal">{isEn ? `Era ${f.minEra}` : `纪元 ${f.minEra}`}</span>
                      )}
                      <span className="row-lv-tag">
                        {f.unlocked ? `Lv.${f.level}/${f.maxLevel}` : t("未开挖", "Locked")}
                      </span>
                    </div>
                    <div className="row-meta row-meta-tokens">
                      <span>+{f.unlocked ? f.effectiveYield : f.yieldPerLevel}/{t("时", "h")}</span>
                      {pv && (
                        <span className={`preview-inline${major ? " is-major" : ""}`}>
                          {isEn ? `Next +${pv.deltaYield}/h` : `下级 +${pv.deltaYield}/时`}
                          {pv.hitsMilestone ? ` ×${pv.nextMult}` : ""}
                        </span>
                      )}
                      {f.id !== "surface" && f.unlocked && (
                        <>
                          <span>· {t("工位", "Crew")} {f.assignedCrewIds.length}/{f.crewSlots}</span>
                          <span>· {t("芯片", "Chip")} {f.equippedChipIds.length}/{f.chipSlots}</span>
                        </>
                      )}
                      {f.unlocked && f.level < f.maxLevel && rank.nextTier && rank.nextLevel && f.id !== "surface" && (
                        <span>· Lv.{rank.nextLevel}→{rank.nextTier}</span>
                      )}
                    </div>
                    {f.activeJob ? (
                      <div className="row-meta" style={{ color: f.activeJob.freeFinish ? "var(--ui-state-ok)" : "var(--ui-accent-gold-strong)", marginTop: 3 }}>
                        {isEn
                          ? `Building Lv.${f.activeJob.targetLevel} · ${fmtCompactDuration(f.activeJob.remainingSec, true)} (${f.activeJob.progressPct}%)`
                          : `施工中 Lv.${f.activeJob.targetLevel} · 剩余 ${fmtCompactDuration(f.activeJob.remainingSec)} (${f.activeJob.progressPct}%)`}
                      </div>
                    ) : f.nextBuildSec && f.nextBuildSec > 0 ? (
                      <div className="row-meta" style={{ marginTop: 2 }}>
                        {isEn ? `Build time ${fmtCompactDuration(f.nextBuildSec, true)}` : `施工耗时 ${fmtCompactDuration(f.nextBuildSec)}`}
                      </div>
                    ) : null}
                    {f.unlocked && f.id !== "surface" && (
                      <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 260 }}>
                        <div className="hairline-fill" style={{ width: `${f.activeJob ? f.activeJob.progressPct : rank.pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div>
                    {f.activeJob && onSpeedupJob ? (
                      f.activeJob.freeFinish ? (
                        <button
                          type="button"
                          className="action-btn is-gold is-sm row-cta-uniform"
                          data-build-free-finish={f.activeJob.id}
                          onClick={() => onSpeedupJob(f.activeJob!.id, "free")}
                        >
                          {t("免费秒完", "Free Finish")}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={`action-btn is-sm row-cta-uniform ${(data.bunker.engineeringQueue?.speedupSeconds ?? 0) > 0 ? "is-cyan" : "is-ghost"}`}
                          data-build-speedup={f.activeJob.id}
                          disabled={(data.bunker.engineeringQueue?.speedupSeconds ?? 0) <= 0}
                          onClick={() => onSpeedupJob(f.activeJob!.id, "speedup")}
                        >
                          {t("算力加速", "Boost")}
                        </button>
                      )
                    ) : !f.unlocked ? (
                      eraLocked ? (
                        <button type="button" className="action-btn is-ghost is-sm" data-m-era-lock={f.id} onClick={() => onTabChange("prestige")}>
                          {isEn ? `Era ${f.minEra}` : `纪元 ${f.minEra}`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={`action-btn ${isHeroDig ? "is-gold" : "is-tonal"} is-sm row-cta-uniform`}
                          data-m-unlock={f.id}
                          disabled={data.points < f.discountedUnlockCost}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => onUnlockFloor(f.id, e.currentTarget)}
                        >
                          {t("开挖", "Dig")} {f.discountedUnlockCost.toLocaleString()}
                        </button>
                      )
                    ) : f.nextUpgradeCost !== null ? (
                      <button
                        type="button"
                        className="action-btn is-tonal is-sm row-cta-uniform"
                        data-m-upgrade={f.id}
                        disabled={data.points < f.nextUpgradeCost}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeFloor(f.id, e.currentTarget)}
                      >
                        {isEn
                          ? `Lv.${f.level + 1} (${f.nextUpgradeCost.toLocaleString()})`
                          : `升 Lv.${f.level + 1} (${f.nextUpgradeCost.toLocaleString()})`}
                      </button>
                    ) : (
                      <span className="row-max-label row-cta-uniform">{t("满级", "MAX")} Lv.{f.maxLevel}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "tech" && (
        <div key="build:tech" className="grouped-list modal-pane-enter">
          {data.bunker.tech.map((tc) => {
            const tt = techText(tc);
            const pct = Math.min(100, Math.round((tc.level / Math.max(1, tc.maxLevel)) * 100));
            return (
              <div
                key={tc.id}
                className={`grouped-row${lastFlashKey === `tech:${tc.id}` ? " is-just-upgraded" : ""}`}
                data-flash-key={`tech:${tc.id}`}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="row-title">
                    <ItemArt rel={`bunker-aaa/items/tech-${tc.id}.webp`} dim={tc.level === 0} />
                    <span>{tt.name}</span>
                    <span className="floor-code">Lv.{tc.level}/{tc.maxLevel}</span>
                  </div>
                  <div className="row-meta">
                    {tc.activeJob
                      ? isEn
                        ? `Researching Lv.${tc.activeJob.targetLevel} · ${fmtCompactDuration(tc.activeJob.remainingSec, true)}`
                        : `研发中 Lv.${tc.activeJob.targetLevel} · 剩余 ${fmtCompactDuration(tc.activeJob.remainingSec)}`
                      : `${tt.currentEffect}${tc.nextBuildSec ? ` · ${t("耗时", "Time")} ${fmtCompactDuration(tc.nextBuildSec, isEn)}` : ""}`}
                  </div>
                  <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 240 }}>
                    <div className="hairline-fill" style={{ width: `${tc.activeJob ? tc.activeJob.progressPct : pct}%` }} />
                  </div>
                </div>
                <div>
                  {tc.activeJob && onSpeedupJob ? (
                    tc.activeJob.freeFinish ? (
                      <button
                        type="button"
                        className="action-btn is-gold is-sm row-cta-uniform"
                        data-tech-free-finish={tc.activeJob.id}
                        onClick={() => onSpeedupJob(tc.activeJob!.id, "free")}
                      >
                        {t("免费秒完", "Free Finish")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={`action-btn is-sm row-cta-uniform ${(data.bunker.engineeringQueue?.speedupSeconds ?? 0) > 0 ? "is-cyan" : "is-ghost"}`}
                        data-tech-speedup={tc.activeJob.id}
                        disabled={(data.bunker.engineeringQueue?.speedupSeconds ?? 0) <= 0}
                        onClick={() => onSpeedupJob(tc.activeJob!.id, "speedup")}
                      >
                        {t("算力加速", "Boost")}
                      </button>
                    )
                  ) : tc.nextCost !== null ? (
                    <button
                      type="button"
                      className="action-btn is-tonal is-sm row-cta-uniform"
                      data-tech-up={tc.id}
                      disabled={data.points < tc.nextCost}
                      onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeTech(tc.id, e.currentTarget)}
                    >
                      {t("研发", "Research")} ({tc.nextCost.toLocaleString()})
                    </button>
                  ) : (
                    <span className="row-max-label">{t("满级", "MAX")}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "alchemy" && (
        <div key="build:alchemy" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className={`alchemy-stage${lastFlashKey === "alchemy:furnace" ? " is-just-upgraded" : ""}`}>
            <div className="alchemy-top">
              <div className={`alchemy-hero-wrap${alchemyBrewing ? " is-brewing" : ""}${lastAlchemyResult?.isOom ? " is-oom" : ""}`}>
                <img
                  src={resolveAssetUrl("bunker-aaa/props/alchemy-hero.webp")}
                  alt={t("B6 琥珀炼丹炉", "B6 Alchemy Crucible")}
                  className="alchemy-hero-img"
                />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row-title">
                  <span className="floor-code">B6</span>
                  <span>{t("调参炼丹炉", "Alchemy Crucible")}</span>
                  <span className="row-lv-tag">{isEn ? `${al.brewsToday}/${al.maxDailyBrews} today` : `今日 ${al.brewsToday}/${al.maxDailyBrews}`}</span>
                </div>
                <div className="row-meta">
                  {!b6Unlocked
                    ? t("开挖 B6 深度炼丹工坊后解锁开炉调参", "Dig B6 Alchemy Foundry to unlock brewing")
                    : al.activeBuffPct > 0
                      ? isEn
                        ? `Active Buff +${al.activeBuffPct}% · +1.5% per new pill`
                        : `丹药增益 +${al.activeBuffPct}% · 每新丹永久 +1.5%`
                      : t("调参组合解锁 8 种丹方 · 每新丹永久 +1.5%", "Combine 3 knobs to discover 8 pills (+1.5% each)")}
                </div>
              </div>
              <button
                type="button"
                className={`action-btn ${b6Unlocked ? "is-gold" : "is-ghost"}`}
                data-do-brew
                disabled={
                  !b6Unlocked ||
                  alchemyBrewing ||
                  al.brewsToday >= al.maxDailyBrews ||
                  (!al.freeAvailable && data.points < al.nextCost)
                }
                onClick={(e: MouseEvent<HTMLButtonElement>) => onBrewAlchemy(e.currentTarget)}
              >
                <BunkerIcon name="flame" size={14} />
                <span>
                  {!b6Unlocked
                    ? t("需先开挖 B6", "Dig B6 First")
                    : alchemyBrewing
                      ? t("炼制中", "Brewing")
                      : al.brewsToday >= al.maxDailyBrews
                        ? t("今日已满", "Maxed")
                        : al.freeAvailable
                          ? t("免费开炉", "Free Brew")
                          : isEn
                            ? `Brew (${al.nextCost})`
                            : `开炉 (${al.nextCost})`}
                </span>
              </button>
            </div>

            <div className="alchemy-knobs">
              <div className="alchemy-knob-group">
                <span className="alchemy-knob-lbl">{t("温度 Temp", "Temp")}</span>
                <div className="alchemy-pill-row">
                  {temps.map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={`alchemy-pill${alchemyParams.temp === val ? " is-selected" : ""}`}
                      data-alch-set={`temp:${val}`}
                      onClick={() => onAlchemyParamsChange({ ...alchemyParams, temp: val })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div className="alchemy-knob-group">
                <span className="alchemy-knob-lbl">{t("窗口 Context", "Context")}</span>
                <div className="alchemy-pill-row">
                  {ctxs.map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={`alchemy-pill${alchemyParams.context === val ? " is-selected" : ""}`}
                      data-alch-set={`context:${val}`}
                      onClick={() => onAlchemyParamsChange({ ...alchemyParams, context: val })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div className="alchemy-knob-group">
                <span className="alchemy-knob-lbl">{t("批次 Batch", "Batch")}</span>
                <div className="alchemy-pill-row">
                  {batches.map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      className={`alchemy-pill${alchemyParams.batch === val ? " is-selected" : ""}`}
                      data-alch-set={`batch:${val}`}
                      onClick={() => onAlchemyParamsChange({ ...alchemyParams, batch: val })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {lastAlchemyResult && (
              <div className="alchemy-result-card">
                <span style={{ fontSize: 12, color: lastAlchemyResult.isOom ? "#ffad8c" : "var(--ui-accent-gold-strong)", fontWeight: 600 }}>
                  {lastAlchemyResult.message}
                </span>
                <span className="floor-code">{lastAlchemyResult.isOom ? t("炸炉", "OOM") : t("成丹", "Brewed")}</span>
              </div>
            )}

            <div className="alchemy-notebook">
              <div className="alchemy-notebook-head">
                <span>{isEn ? `Matrix ${triedCount}/18 (Temp × Ctx × Batch)` : `参数矩阵 ${triedCount}/18（行：温度 · 列：窗口×批次）`}</span>
                <span style={{ color: al.masterBonusActive ? "var(--ui-state-ok)" : "var(--ui-accent-gold)" }}>
                  {al.masterBonusActive
                    ? t("大宗师 +6% & 免费 +1 炉", "Master +6% & +1 Free")
                    : t("集齐 8 丹 +6% 产速 & 免费 +1 炉", "All 8: +6% & +1 Free Brew")}
                </span>
              </div>
              <div className="alchemy-matrix-colheads" aria-hidden="true">
                <span className="alchemy-matrix-corner">{t("温\\参", "T\\P")}</span>
                {ctxs.flatMap(([cv, cl]) =>
                  batches.map(([bv, , bs]) => (
                    <span key={`${cv}:${bv}`} className="alchemy-matrix-colhead">{cl}{bs}</span>
                  )),
                )}
              </div>
              <div className="alchemy-combo-rows">
                {temps.map(([tv, tl, ts]) => (
                  <div key={tv} className="alchemy-combo-row">
                    <span className="alchemy-matrix-rowhead" title={tl}>{ts}</span>
                    {ctxs.flatMap(([cv, cl]) =>
                      batches.map(([bv, bl, bs]) => {
                        const key = `${tv}:${cv}:${bv}`;
                        const recId = tried[key];
                        const recDef = recId ? ALCHEMY_RECIPES.find((r) => r.id === recId) : null;
                        const recLoc = recDef ? recipeText(recDef.id, recDef) : null;
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`alchemy-combo-cell${key === curComboKey ? " is-selected" : ""}${recDef ? ` is-${recDef.rarity.toLowerCase()}` : ""}`}
                            data-alch-combo={key}
                            title={`${tl} · ${cl} · ${bl}${recLoc ? ` → ${recLoc.name}` : ""}`}
                            onClick={() => onAlchemyParamsChange({ temp: tv, context: cv, batch: bv })}
                          >
                            <span className="combo-coord">{ts}{cl}{bs}</span>
                            <span className="combo-pill">{recLoc ? recLoc.short : "?"}</span>
                          </button>
                        );
                      }),
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grouped-list">
            {al.recipes.map((rc) => {
              const rLoc = recipeText(rc.id, rc);
              return (
                <div key={rc.id} className="grouped-row">
                  <div>
                    <div className="row-title">
                      <span className={`rarity-tag rarity-${rc.rarity}`}>{rc.rarity}</span>
                      <span>{rc.discovered ? rLoc.name : t("未解锁丹方", "Undiscovered")}</span>
                      <span className="row-lv-tag">
                        {rc.discovered ? `×${rc.count}` : t("待探索", "Locked")}
                      </span>
                    </div>
                    <div className="row-meta">{rc.discovered ? rLoc.summary : rLoc.hint}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "prestige" && (
        <div key="build:prestige" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="hairline-ledger">
            <div className="hairline-ledger-cell" title={eraTitle(pr.era, pr.eraTitle)}>
              <span className="hairline-ledger-lbl">{t("当前纪元 / 造价", "Era / Cost")}</span>
              <span className="hairline-ledger-val is-gold">
                {isEn ? `Era ${pr.era} · ×${pr.eraCostMult.toFixed(2)}` : `纪元 ${pr.era} · ×${pr.eraCostMult.toFixed(2)}`}
              </span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("星核常驻", "Star Cores")}</span>
              <span className="hairline-ledger-val is-cyan">
                {isEn ? `${pr.starCores} (+${pr.starCoreBonusPct}%)` : `${pr.starCores} 枚 (+${pr.starCoreBonusPct}%)`}
              </span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("奇点炉心", "Core Overdrive")}</span>
              <span className="hairline-ledger-val is-ok">{od?.rank ? `OC +${od.rank}` : t("未启动", "Off")}</span>
            </div>
          </div>

          <div className="civ-evolution-card" data-civ-evolution>
            <div className="civ-head-row">
              <span className="floor-code">{t("地堡纪元地表进化", "Bunker Surface Evolution")}</span>
              <span className="row-meta">{t("每次飞升同步进化地面建筑与开放更深岩层", "Each Ascension evolves surface architecture & opens deeper strata")}</span>
            </div>

            <div className="civ-rail civ-rail-6" aria-label={t("地堡纪元阶梯", "Bunker Era Ladder")}>
              {[1, 2, 3, 4, 5, 6].map((eraNo) => {
                const isCur = eraNo === Math.min(6, pr.era);
                const isDone = eraNo < Math.min(6, pr.era);
                return (
                  <div
                    key={eraNo}
                    className={`civ-rail-node${isCur ? " is-current" : isDone ? " is-done" : ""}`}
                  >
                    <span className="civ-rail-dot" />
                    <span className="civ-rail-lbl">E{eraNo}</span>
                  </div>
                );
              })}
            </div>

            <div className="civ-landmark-strip">
              <div className="civ-landmark-box">
                <img src={curSurfaceUrl} alt={eraTitle(pr.era, resolvedCurEraTitle)} loading="lazy" />
                <div className="civ-landmark-cap">
                  <span>{t("当前地表", "Current")}</span>
                  <strong>{eraTitle(pr.era, resolvedCurEraTitle)}</strong>
                </div>
              </div>
              <div className="civ-landmark-arrow" aria-hidden="true">→</div>
              <div className="civ-landmark-box is-next">
                <img src={nextSurfaceUrl} alt={eraTitle(nextEraNum, resolvedNextEraTitle)} loading="lazy" />
                <div className="civ-landmark-cap">
                  <span>{pr.era >= 6 ? t("终极形态", "Apex Form") : t(`纪元 ${ERA_ROMAN[nextEraNum - 1] ?? nextEraNum} 地表`, `Era ${ERA_ROMAN[nextEraNum - 1] ?? nextEraNum}`)}</span>
                  <strong>{eraTitle(nextEraNum, resolvedNextEraTitle)}</strong>
                </div>
              </div>
            </div>
          </div>

          {st && onSwitchToStarship && (
            <div className="civ-starship-link" data-civ-starship-link>
              <div style={{ minWidth: 0 }}>
                <div className="row-title">
                  <span className="floor-code">{t("独立并行基地", "Parallel Base")}</span>
                  <strong>{t("OH-STARSHIP 星舰基地", "OH-STARSHIP Base")}</strong>
                </div>
                <div className="row-meta">
                  {st.launched
                    ? isEn
                      ? `Online · ${st.seatedCount}/6 Bridge Officers · +${st.hourlyYield}/hr${st.bunkerSynergyBonusPct > 0 ? ` · Bunker +${st.bunkerSynergyBonusPct}%` : ""}`
                      : `轨道运行中 · 天团驻舰 ${st.seatedCount}/6 · 时产 +${st.hourlyYield}/时${st.bunkerSynergyBonusPct > 0 ? ` · 反哺地堡 +${st.bunkerSynergyBonusPct}%` : ""}`
                    : st.unlockHint}
                </div>
              </div>
              <button
                type="button"
                className="action-btn is-tonal is-sm"
                data-go-starship
                onClick={onSwitchToStarship}
              >
                {st.launched ? t("进入星舰 →", "Open Starship →") : t("前往船坞 →", "Drydock →")}
              </button>
            </div>
          )}

          <div className="grouped-list">
            <div className={`grouped-row${od?.unlocked ? " is-highlight" : ""}${lastFlashKey === "overdrive:core" ? " is-just-upgraded" : ""}`}>
              <div style={{ minWidth: 0 }}>
                <div className="row-title">
                  <span className="floor-code">{t("B10 奇点炉心", "B10 Core")}</span>
                  <span>
                    {od ? `OC +${od.rank}/${od.maxRank} · +${od.yieldBonusPct}% · +${od.prosperityBonus} ${t("繁荣", "Prosp")}` : ""}
                  </span>
                </div>
                <div className="row-meta">
                  {od?.unlocked
                    ? t("跨纪元永不清零 · 每调谐 1 阶 +1 星核 +1 扭蛋币", "Permanent across eras · +1 Core & +1 Ticket per rank")
                    : t("掘通 B10 并升至 Lv.10 解锁", "Unlock at B10 Lv.10")}
                </div>
              </div>
              <button
                type="button"
                className="action-btn is-tonal is-sm"
                data-do-overdrive
                disabled={!(od?.unlocked && od.nextCost !== null && data.points >= od.nextCost)}
                onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeCoreOverdrive(e.currentTarget)}
              >
                {!od?.unlocked
                  ? t("待解锁", "Locked")
                  : od.nextCost === null
                    ? t("满阶", "MAX")
                    : isEn
                      ? `Tune +${od.rank + 1} (${od.nextCost})`
                      : `调谐 +${od.rank + 1} (${od.nextCost})`}
              </button>
            </div>

            <div className={`grouped-row${pr.canAscend ? " is-highlight" : ""}`}>
              <div style={{ minWidth: 0 }}>
                <div className="row-title">
                  <span className="floor-code">{t("纪元跃迁", "Ascension")}</span>
                  <span>
                    {pr.canAscend
                      ? isEn
                        ? `Ready · +${pr.ascendRewardCores} Cores`
                        : `已就绪 · 飞升得 +${pr.ascendRewardCores} 星核`
                      : t("达成以下 4 项门槛即可飞升", "Meet all 4 gates to Ascend")}
                  </span>
                </div>
                <div className="ascend-checklist">
                  {reqChecks.map((ck) => (
                    <div key={ck.label} className={`ascend-check-item${ck.ok ? " is-done" : ""}`}>
                      <span>{ck.ok ? <span className="ascend-check-ok" aria-hidden="true" /> : <span className="ascend-check-pending" aria-hidden="true" />} {ck.label}</span>
                      <strong>{ck.val}</strong>
                    </div>
                  ))}
                </div>
                {(pr.nextEraTitle || (pr.nextEraNewFloors && pr.nextEraNewFloors.length > 0)) && (
                  <div className="next-era-preview" data-next-era-preview>
                    <strong>{eraTitle(pr.era + 1, pr.nextEraTitle || `纪元 ${pr.era + 1}`)}</strong>
                    <span> · {t("地面进化", "New Surface")}</span>
                    {pr.nextEraNewFloors && pr.nextEraNewFloors.length > 0 && (
                      <span> · {t("新开", "Unlocks")} {pr.nextEraNewFloors.join(" / ")}</span>
                    )}
                  </div>
                )}
                <div className="row-meta" style={{ marginTop: 6 }}>
                  {t("保留全部小马、芯片、天团、科技、圣物与奇点炉心 · 单层上限 +5 级", "Keeps Crew, Chips, Squad, Tech, Relics & Core · Floor cap +5")}
                </div>
                {ascendConfirm && pr.canAscend && (
                  <div className="ascend-confirm" role="alert">
                    <strong>{t("确认飞升？此操作不可撤销", "Confirm ascension? This cannot be undone")}</strong>
                    <span>{t("重置：全部楼层等级、当前词元币（重置为启动资金）、小马派驻。保留：小马与星级、芯片库存与粉尘、养成材料、科技、圣物、星核、天团战力与羁绊、赛季与成就。", "Resets: all floor levels, current Token Coins (to starting funds), crew assignments. Keeps: crew & stars, chips & dust, materials, tech, relics, star cores, squad ranks, season & achievements.")}</span>
                    <span>
                      <button type="button" className="action-btn is-ghost" onClick={() => setAscendConfirm(false)}>{t("再想想", "Cancel")}</button>{" "}
                      <button type="button" className="action-btn is-gold" data-do-ascend-confirm onClick={(e: MouseEvent<HTMLButtonElement>) => { setAscendConfirm(false); onAscend(e.currentTarget); }}>{t(`确认飞升 +${pr.ascendRewardCores} 星核`, `Confirm +${pr.ascendRewardCores} Cores`)}</button>
                    </span>
                  </div>
                )}
              </div>
              {!ascendConfirm && (
                <button
                  type="button"
                  className="action-btn is-gold"
                  data-do-ascend
                  disabled={!pr.canAscend}
                  onClick={() => setAscendConfirm(true)}
                >
                  {pr.canAscend
                    ? isEn
                      ? `Ascend +${pr.ascendRewardCores}`
                      : `飞升 +${pr.ascendRewardCores}`
                    : t("未达门槛", "Locked")}
                </button>
              )}
            </div>

            {pr.relics.map((r) => {
              const rt = relicText(r);
              const pct = Math.min(100, Math.round((r.level / Math.max(1, r.maxLevel)) * 100));
              return (
                <div
                  key={r.id}
                  className={`grouped-row${lastFlashKey === `relic:${r.id}` ? " is-just-upgraded" : ""}`}
                  data-flash-key={`relic:${r.id}`}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="row-title">
                      <ItemArt rel={`bunker-aaa/items/relic-${r.id.replace("relic_", "")}.webp`} dim={r.level === 0} />
                      <span>{rt.name}</span>
                      <span className="floor-code">Lv.{r.level}/{r.maxLevel}</span>
                    </div>
                    <div className="row-meta">{rt.currentEffect}</div>
                    <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 240 }}>
                      <div className="hairline-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div>
                    {r.nextCost !== null ? (
                      <button
                        type="button"
                        className="action-btn is-tonal is-sm"
                        data-relic-up={r.id}
                        disabled={pr.starCores < r.nextCost}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeRelic(r.id, e.currentTarget)}
                      >
                        {isEn ? `Upgrade (${r.nextCost})` : `强化 (${r.nextCost} 核)`}
                      </button>
                    ) : (
                      <span className="row-max-label">{t("满级", "MAX")}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
