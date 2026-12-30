import { useState, type MouseEvent } from "react";
import {
  ALCHEMY_RECIPES,
  CIVILIZATION_STAGES,
  ERA_TITLES,
  STRESS_GRADE_TABLE,
  getCivilizationStage,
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
import { BunkerIcon, ItemArt } from "./BunkerIcon";
import { SpringSegmentedControl } from "./KineticWidgets";

export interface AlchemyParams {
  temp: string;
  context: string;
  batch: string;
}

export function BuildPanel({
  data,
  tab,
  rules,
  lastFlashKey,
  alchemyParams,
  alchemyBrewing,
  lastAlchemyResult,
  resolveAssetUrl,
  onTabChange,
  onStartStressTest,
  onFocusFloor,
  onUnlockFloor,
  onUpgradeFloor,
  onUpgradeTech,
  onAlchemyParamsChange,
  onBrewAlchemy,
  onUpgradeCoreOverdrive,
  onAscend,
  onUpgradeRelic,
}: {
  data: BunkerAppData;
  tab: BuildTab;
  rules: BunkerRulesResolved;
  lastFlashKey: string;
  alchemyParams: AlchemyParams;
  alchemyBrewing: boolean;
  lastAlchemyResult: { message: string; isOom: boolean } | null;
  resolveAssetUrl: (rel: string) => string;
  onTabChange: (tab: BuildTab) => void;
  onStartStressTest: (anchor: HTMLElement) => void;
  onFocusFloor: (floorId: FloorId) => void;
  onUnlockFloor: (floorId: FloorId, anchor: HTMLElement) => void;
  onUpgradeFloor: (floorId: FloorId, anchor: HTMLElement) => void;
  onUpgradeTech: (techId: string, anchor: HTMLElement) => void;
  onAlchemyParamsChange: (next: AlchemyParams) => void;
  onBrewAlchemy: (anchor: HTMLElement) => void;
  onUpgradeCoreOverdrive: (anchor: HTMLElement) => void;
  onAscend: (anchor: HTMLElement) => void;
  onUpgradeRelic: (relicId: string, anchor: HTMLElement) => void;
}) {
  const { t, isEn, fmtDur, floorText, techText, relicText, recipeText, eraTitle } = useBunkerI18n();
  const [ascendConfirm, setAscendConfirm] = useState(false);

  const pr = data.bunker.prestige;
  const fv = data.bunker.fever;
  const al = data.bunker.alchemy;
  const od = data.bunker.coreOverdrive;
  const cult = computeBunkerCultivationSummary(data);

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

  // Phase 3: Civilization Ladder (Bunker -> Starship -> Station -> Colony) & 4-Seat Bridge Deck
  const curCiv = getCivilizationStage(pr.era);
  const nextEraNum = Math.min(6, pr.era + 1);
  const nextCiv = getCivilizationStage(nextEraNum);
  const resolvedNextEraTitle =
    ERA_TITLES[Math.min(ERA_TITLES.length - 1, Math.max(0, nextEraNum - 1))] ||
    pr.nextEraTitle ||
    (isEn ? nextCiv.nameEn : nextCiv.nameZh);
  const curSurfaceUrl = resolveAssetUrl(surfaceArtForEra(pr.era));
  const nextSurfaceUrl = resolveAssetUrl(surfaceArtForEra(nextEraNum));
  const bridgeOfficers = (() => {
    const out: Array<{ id: string; name: string; roleTag: string; live: boolean }> = [];
    const seen = new Set<string>();
    const vipsById = new Map((data.bunker.vips ?? []).map((v) => [v.id, v]));
    const advisorId = data.bunker.advisorVipId;
    if (advisorId && vipsById.has(advisorId)) {
      const v = vipsById.get(advisorId)!;
      seen.add(v.id);
      out.push({ id: v.id, name: v.name, roleTag: t("首席顾问", "Advisor"), live: true });
    }
    for (const m of data.bunker.activeModels ?? []) {
      if (out.length >= 4 || seen.has(m.vipId)) continue;
      seen.add(m.vipId);
      out.push({
        id: m.vipId,
        name: vipsById.get(m.vipId)?.name ?? m.vipName,
        roleTag: t("M1 在岗", "M1 Live"),
        live: true,
      });
    }
    for (const v of data.bunker.vips ?? []) {
      if (out.length >= 4 || seen.has(v.id) || !v.met) continue;
      seen.add(v.id);
      out.push({ id: v.id, name: v.name, roleTag: t("已邂逅", "Met"), live: false });
    }
    return out;
  })();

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

  const unitLabel = isEn && data.pointsLabel === "积分" ? "pts" : data.pointsLabel;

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
        <div className="panel-balance-pill">
          <span className={`rank-badge is-${cult.pillars.infra.tier.toLowerCase()}`}>{cult.pillars.infra.tier}</span>
          <strong>
            {data.points.toLocaleString()} {unitLabel}
          </strong>
        </div>
      </div>

      {tab === "floors" && (
        <div key="build:floors" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="qol-action-strip">
            <div style={{ minWidth: 0 }}>
              <div className="row-title">
                <span className="floor-code">
                  {fv.active ? `Fever ${fv.multiplier.toFixed(1)}x` : t("30s 压测抢修", "30s 429 Drill")}
                </span>
                <span>
                  {fv.active
                    ? isEn
                      ? `${fmtDur(fv.remainingSec)} left`
                      : `剩余 ${fmtDur(fv.remainingSec)}`
                    : isEn
                      ? `Peak ${STRESS_GRADE_TABLE[0].feverMult.toFixed(1)}x Fever · ${rules.practicePassScore}+ site pts`
                      : `最高 ${STRESS_GRADE_TABLE[0].feverMult.toFixed(1)}x Fever · ${rules.practicePassScore} 分得站内积分`}
                </span>
              </div>
              <div className="row-meta">
                {isEn
                  ? `Today ${fv.stressTestsToday}/${fv.maxDailyStressTests}${data.bunker.nightOwlActive ? " · Night Owl +10%" : ""}`
                  : `今日 ${fv.stressTestsToday}/${fv.maxDailyStressTests}${data.bunker.nightOwlActive ? " · 深夜 +10%" : ""}`}
              </div>
            </div>
            <button
              type="button"
              className="action-btn is-gold"
              data-modal-stress
              disabled={fv.nextCost === null || (!fv.freeAvailable && data.points < fv.nextCost)}
              onClick={(e: MouseEvent<HTMLButtonElement>) => onStartStressTest(e.currentTarget)}
            >
              <BunkerIcon name="flame" size={14} />
              <span>
                {fv.nextCost === null
                  ? t("今日已满", "Maxed")
                  : fv.freeAvailable
                    ? t("免费开战", "Free Drill")
                    : isEn
                      ? `Start (${fv.nextCost})`
                      : `开战 (${fv.nextCost})`}
              </span>
            </button>
          </div>

          <div className="grouped-list">
            {data.bunker.floors.map((f) => {
              const fl = floorText(f);
              const rank = floorRankForLevel(f.level, f.unlocked);
              const pv = f.unlocked && f.nextUpgradeCost !== null ? previewFloorUpgrade(f) : null;
              const major = Boolean(pv && (pv.hitsMilestone || pv.nextVisualLabel));
              const eraLocked = Boolean(f.eraLocked || (f.minEra ?? 1) > pr.era);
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
                          +{pv.deltaYield}/{t("时", "h")}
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
                    {f.unlocked && f.id !== "surface" && (
                      <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 260 }}>
                        <div className="hairline-fill" style={{ width: `${rank.pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div>
                    {!f.unlocked ? (
                      eraLocked ? (
                        <button type="button" className="action-btn is-ghost is-sm" data-m-era-lock={f.id} onClick={() => onTabChange("prestige")}>
                          {isEn ? `Era ${f.minEra}` : `纪元 ${f.minEra}`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="action-btn is-tonal is-sm row-cta-uniform"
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
                  <div className="row-meta">{tt.currentEffect}</div>
                  <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 240 }}>
                    <div className="hairline-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div>
                  {tc.nextCost !== null ? (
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
                  {al.activeBuffPct > 0
                    ? isEn
                      ? `Active Buff +${al.activeBuffPct}% · +2% per new pill`
                      : `丹药增益 +${al.activeBuffPct}% · 每新丹永久 +2%`
                    : t("调参组合解锁 8 种丹方 · 每新丹永久 +2%", "Combine 3 knobs to discover 8 pills (+2% each)")}
                </div>
              </div>
              <button
                type="button"
                className="action-btn is-gold"
                data-do-brew
                disabled={
                  alchemyBrewing ||
                  al.brewsToday >= al.maxDailyBrews ||
                  (!al.freeAvailable && data.points < al.nextCost)
                }
                onClick={(e: MouseEvent<HTMLButtonElement>) => onBrewAlchemy(e.currentTarget)}
              >
                <BunkerIcon name="flame" size={14} />
                <span>
                  {alchemyBrewing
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
                <span>{isEn ? `Recipes ${triedCount}/18` : `已探索 ${triedCount}/18`}</span>
                <span style={{ color: al.masterBonusActive ? "var(--ui-state-ok)" : "var(--ui-accent-gold)" }}>
                  {al.masterBonusActive
                    ? t("大宗师 +10% & 免费 +1 炉", "Master +10% & +1 Free")
                    : t("集齐 8 丹 +10% 产速 & 免费 +1 炉", "All 8: +10% & +1 Free Brew")}
                </span>
              </div>
              <div className="alchemy-combo-grid">
                {temps.flatMap(([tv, tl, ts]) =>
                  ctxs.flatMap(([cv, cl]) =>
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
                  ),
                )}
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
            <div className="civ-rail" aria-label={t("文明阶梯", "Civilization Ladder")}>
              {CIVILIZATION_STAGES.map((st) => {
                const isCur = st.id === curCiv.id;
                const isDone = st.index < curCiv.index;
                return (
                  <div
                    key={st.id}
                    className={`civ-rail-node${isCur ? " is-current" : isDone ? " is-done" : ""}`}
                  >
                    <span className="civ-rail-dot" />
                    <span className="civ-rail-lbl">{isEn ? st.shortEn : st.shortZh}</span>
                    <span className="civ-rail-era">
                      {st.minEra === st.maxEra
                        ? `E${st.minEra}`
                        : st.maxEra >= 99
                          ? `E${st.minEra}+`
                          : `E${st.minEra}-${st.maxEra}`}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="civ-landmark-strip">
              <div className="civ-landmark-box">
                <img src={curSurfaceUrl} alt={isEn ? curCiv.nameEn : curCiv.nameZh} loading="lazy" />
                <div className="civ-landmark-cap">
                  <span>{t("当前地表", "Current")}</span>
                  <strong>{isEn ? curCiv.nameEn : curCiv.nameZh}</strong>
                </div>
              </div>
              <div className="civ-landmark-arrow" aria-hidden="true">→</div>
              <div className="civ-landmark-box is-next">
                <img src={nextSurfaceUrl} alt={isEn ? nextCiv.nameEn : nextCiv.nameZh} loading="lazy" />
                <div className="civ-landmark-cap">
                  <span>{pr.era >= 6 ? t("终极形态", "Apex Form") : t(`纪元 ${nextEraNum} 进化`, `Era ${nextEraNum}`)}</span>
                  <strong>{eraTitle(nextEraNum, resolvedNextEraTitle)}</strong>
                </div>
              </div>
            </div>

            <div className="civ-bridge-row">
              <span className="civ-bridge-lbl">
                {t(`天团驻舰席位 (${bridgeOfficers.length}/4)`, `Bridge Deck (${bridgeOfficers.length}/4)`)}
              </span>
              <div className="civ-bridge-seats">
                {[0, 1, 2, 3].map((slot) => {
                  const off = bridgeOfficers[slot];
                  if (!off) {
                    return (
                      <div key={slot} className="civ-seat is-empty">
                        <span>{t("空席", "Open")}</span>
                      </div>
                    );
                  }
                  return (
                    <div key={off.id} className={`civ-seat${off.live ? " is-live" : ""}`}>
                      <img src={resolveAssetUrl(`bunker-aaa/troupe/${off.id}.webp`)} alt={off.name} loading="lazy" />
                      <div className="civ-seat-meta">
                        <strong>{off.name}</strong>
                        <span>{off.roleTag}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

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
                className="action-btn is-cyan is-sm"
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
                    <span>{t("重置：全部楼层等级、当前积分（重置为启动资金）、小马派驻。保留：小马与星级、芯片库存、科技、圣物、星核、天团羁绊、赛季与成就。", "Resets: all floor levels, current points (to starting funds), crew assignments. Keeps: crew & stars, chip inventory, tech, relics, star cores, squad bonds, season & achievements.")}</span>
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
