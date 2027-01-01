import { useState, type MouseEvent } from "react";
import { useBunkerI18n } from "../i18n";
import { STATION_STARTER_ORBIT_ALLOY } from "../stationCatalog";
import type {
  BunkerAppData,
  StationFoundryRecipeId,
  StationModuleId,
  StationOrderId,
  StationResearchId,
} from "../types";
import { fmtCompactDuration } from "../v2Helpers";
import { BunkerIcon } from "./BunkerIcon";
import { RollingNumber, SpringSegmentedControl } from "./KineticWidgets";

export type StationTab = "modules" | "foundry" | "orders" | "research";

export function StationOverlay({
  data,
  selectedModule,
  busyAction,
  expanded,
  onExpandedChange,
  resolveAssetUrl,
  onSelectModule,
  onBackToBunker,
  onSwitchToStarship,
  onLaunch,
  onUnlockModule,
  onUpgradeModule,
  onCollectYield,
  onRunOrder,
  onUpgradeResearch,
  onStartFoundry,
  onClaimFoundry,
  onAssignStationCrew,
  onSpeedupJob,
}: {
  data: BunkerAppData;
  selectedModule: StationModuleId | null;
  busyAction: boolean;
  expanded: boolean;
  onExpandedChange: (next: boolean) => void;
  resolveAssetUrl: (rel: string) => string;
  onSelectModule: (moduleId: StationModuleId) => void;
  onBackToBunker: () => void;
  onSwitchToStarship: () => void;
  onLaunch: (anchor: HTMLElement) => void;
  onUnlockModule: (moduleId: StationModuleId, anchor: HTMLElement) => void;
  onUpgradeModule: (moduleId: StationModuleId, anchor: HTMLElement) => void;
  onCollectYield: (anchor: HTMLElement) => void;
  onRunOrder: (orderId: StationOrderId, anchor: HTMLElement) => void;
  onUpgradeResearch: (researchId: StationResearchId, anchor: HTMLElement) => void;
  onStartFoundry?: (recipeId: StationFoundryRecipeId, anchor: HTMLElement) => void;
  onClaimFoundry?: (jobId: string, anchor: HTMLElement) => void;
  onAssignStationCrew?: (crewId: string) => void;
  onSpeedupJob?: (jobId: string, mode: "free" | "speedup") => void;
}) {
  const { t, isEn } = useBunkerI18n();
  const [tab, setTab] = useState<StationTab>("modules");
  const collapsed = !expanded;
  const setCollapsed = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === "function" ? next(collapsed) : next;
    onExpandedChange(!val);
  };

  const st = data.station;
  if (!st) return null;

  const ptsUnit = isEn && (data.pointsLabel === "积分" || data.pointsLabel === "词元币") ? "TC" : data.pointsLabel;
  const dustUnit = t("星尘", "Dust");
  const alloyUnit = t("晶圆", "Alloy");
  const he3Unit = t("氦-3", "He-3");
  const shipDust = data.starship?.starDust ?? 0;
  const speedupSec = data.bunker.engineeringQueue?.speedupSeconds ?? 0;
  const eligibleCrew = data.bunker.crew.filter((c) => c.owned && c.stars >= 4);
  const foundryQueue = st.foundryQueue ?? [];
  const foundryReadyCount = foundryQueue.filter((fj) => fj.ready).length;
  const foundryMaxSlots = st.foundryMaxSlots ?? 2;
  const foundryRecipes = st.foundryRecipes ?? [];

  // Pre-launch Orbital Scaffold card
  if (!st.launched) {
    const fleetOk =
      Boolean(data.starship?.launched) &&
      (st.curStarshipTotalLevel >= st.reqStarshipTotalLevel || st.curStarshipUnlocked >= st.reqStarshipUnlocked);
    const ptsOk = data.points >= st.launchPointsCost;
    const dustOk = shipDust >= st.launchStarDustCost;
    return (
      <section className="starship-drydock-card station-drydock-card brass-panel craft-surface" data-station-drydock>
        <div className="starship-drydock-head">
          <div>
            <span className="starship-kicker is-emerald">
              {t("独立基地 · 近地轨道枢纽", "INDEPENDENT BASE · ORBITAL HUB")}
            </span>
            <h2>{t("OH-STATION 01 号轨道太空站", "OH-STATION 01 · Orbital Space Station")}</h2>
            <p className="row-meta">
              {t(
                `建成后以独立货币「轨道晶圆」运转（赠 ${STATION_STARTER_ORBIT_ALLOY} 起步晶圆）：含 6 座轨道环模块、4 条跨基地精炼订单供应链，以及反哺地堡与星舰的 4 项轨道科研！`,
                `Operates on native Orbit Alloy (+${STATION_STARTER_ORBIT_ALLOY} starter): 6 orbital ring modules, 4 cross-base refining orders, and 4 global Orbital Researches buffing both Bunker & Starship!`,
              )}
            </p>
          </div>
          <button type="button" className="action-btn is-ghost is-sm" onClick={onBackToBunker}>
            {t("← 返回地堡", "← Bunker")}
          </button>
        </div>

        <div className="station-gate-grid">
          <div className={`starship-gate-item${fleetOk ? " is-done" : ""}`}>
            <span>{t("星舰舰队门槛", "Starship Fleet Gate")}</span>
            <strong>
              {fleetOk
                ? t("已达标", "Ready")
                : isEn
                  ? `Ship Lv.${st.curStarshipTotalLevel}/${st.reqStarshipTotalLevel} (or ${st.curStarshipUnlocked}/${st.reqStarshipUnlocked} decks)`
                  : `星舰总级 ${st.curStarshipTotalLevel}/${st.reqStarshipTotalLevel}（或 ${st.curStarshipUnlocked}/${st.reqStarshipUnlocked} 舱）`}
            </strong>
          </div>
          <div className={`starship-gate-item${ptsOk ? " is-done" : ""}`}>
            <span>{t("地堡词元币投入", "Token Coin Investment")}</span>
            <strong>
              {data.points.toLocaleString()} / {st.launchPointsCost.toLocaleString()} {ptsUnit}
            </strong>
          </div>
          <div className={`starship-gate-item${dustOk ? " is-done" : ""}`}>
            <span>{t("星舰星尘投入", "Starship StarDust")}</span>
            <strong>
              {shipDust.toLocaleString()} / {st.launchStarDustCost.toLocaleString()} {dustUnit}
            </strong>
          </div>
        </div>

        <div className="starship-drydock-actions">
          <button
            type="button"
            className="action-btn is-gold"
            data-station-launch
            disabled={!st.canLaunch || busyAction}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onLaunch(e.currentTarget)}
          >
            <BunkerIcon name="spark" size={14} />
            <span>
              {st.canLaunch
                ? isEn
                  ? `Build Space Station (+${STATION_STARTER_ORBIT_ALLOY} Alloy)`
                  : `合拢星环 · 建造太空站（赠 ${STATION_STARTER_ORBIT_ALLOY} 晶圆）`
                : t("条件未达标 · 请先强化星舰与资源储备", "Requirements Not Met")}
            </span>
          </button>
          {(!fleetOk || !dustOk) && (
            <button type="button" className="action-btn is-cyan" onClick={onSwitchToStarship}>
              {t("前往星舰积蓄星尘 →", "Go to Starship →")}
            </button>
          )}
        </div>
      </section>
    );
  }

  const pendingCompact =
    st.pendingCollect >= 10000 ? `${(st.pendingCollect / 1000).toFixed(1)}K` : String(st.pendingCollect);
  const openQuickTab = (next: StationTab) => {
    setTab(next);
    onExpandedChange(true);
  };
  const availableOrders = st.orders.filter((o) => o.canRun).length;

  return (
    <section
      className={`starship-console station-console brass-panel craft-surface${collapsed ? " is-collapsed" : ""}`}
      data-station-console
    >
      {/* Top telemetry, quick-tabs (when collapsed) & quick-collect strip */}
      <div className="starship-console-bar">
        <div className="starship-console-metrics">
          <span
            className="starship-metric-pill is-emerald-glow"
            title={t("太空站专属货币：用于模块扩建、轨道科研与星港高阶提纯", "Native Station currency for modules, orbital research & Starport purification")}
          >
            <BunkerIcon name="spark" size={13} />
            <span className="starship-metric-lbl">{alloyUnit}</span>
            <RollingNumber
              value={st.orbitAlloy.toLocaleString()}
              className="starship-metric-val is-emerald"
              dataAttrs={{ "data-station-alloy": "" }}
            />
          </span>
          <span className="starship-metric-pill">
            <BunkerIcon name="bolt" size={13} />
            <RollingNumber
              value={`+${st.hourlyYield}/${t("时", "hr")}`}
              className="starship-metric-val is-emerald"
              dataAttrs={{ "data-station-yield": "" }}
            />
          </span>
          {st.fleetDockingBonusPct > 0 && (
            <span className="starship-metric-pill is-cyan-glow starship-hide-sm">
              <span className="starship-metric-lbl">{t("舰队吞吐", "Fleet")}</span>
              <strong className="starship-metric-val" data-station-fleet-sync>
                +{st.fleetDockingBonusPct}%
              </strong>
            </span>
          )}
          <span className="starship-metric-pill is-ok starship-hide-sm">
            <span className="starship-metric-lbl">{t("殖民测绘", "Colony")}</span>
            <strong className="starship-metric-val" data-station-colony-pct>
              {st.colonyReadinessPct}%
            </strong>
          </span>
          {typeof st.powerCap === "number" && (
            <span
              className={`starship-metric-pill${(st.powerUsed ?? 0) > st.powerCap - 3 ? " is-warn" : ""}`}
              data-station-power
              title={t("太空站能源负载：升级 O2 太阳能环阵可扩容电力上限", "Station Power Load: Upgrade O2 Solar Ring to expand capacity")}
            >
              <BunkerIcon name="bolt" size={12} />
              <span className="starship-metric-lbl">{t("电力", "PWR")}</span>
              <strong className="starship-metric-val">{st.powerUsed ?? 0}/{st.powerCap}</strong>
            </span>
          )}
        </div>

        {collapsed && (
          <div className="console-quick-tabs" data-station-quick-tabs>
            <button type="button" className="console-qtab" data-sqtab="modules" onClick={() => openQuickTab("modules")}>
              {t("模块", "Modules")}
            </button>
            <button
              type="button"
              className={`console-qtab${foundryReadyCount > 0 ? " is-ready" : ""}`}
              data-sqtab="foundry"
              onClick={() => openQuickTab("foundry")}
            >
              {t("工坊", "Foundry")}
              {foundryReadyCount > 0 ? ` (${foundryReadyCount})` : foundryQueue.length > 0 ? ` ${foundryQueue.length}/${foundryMaxSlots}` : ""}
            </button>
            <button
              type="button"
              className={`console-qtab${availableOrders > 0 ? " is-ready" : ""}`}
              data-sqtab="orders"
              onClick={() => openQuickTab("orders")}
            >
              {t("订单", "Orders")}
              {availableOrders > 0 ? ` (${availableOrders})` : ""}
            </button>
            <button type="button" className="console-qtab" data-sqtab="research" onClick={() => openQuickTab("research")}>
              {t("科研", "Research")}
            </button>
          </div>
        )}

        <div className="starship-console-right">
          <button
            type="button"
            className={`collect-btn starship-collect-btn station-collect-btn${st.pendingCollect > 0 ? " is-ready is-primary-pulse" : ""}`}
            data-station-collect
            disabled={st.pendingCollect <= 0 || busyAction}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onCollectYield(e.currentTarget)}
          >
            <BunkerIcon name="crate" size={14} />
            <span>
              {st.pendingCollect > 0
                ? isEn
                  ? `+${pendingCompact} Alloy`
                  : `收晶圆 +${pendingCompact}`
                : t("蓄能中", "Charging")}
            </span>
          </button>
          <button
            type="button"
            className="starship-collapse-icon-btn"
            data-station-collapse
            title={collapsed ? t("展开轨道中控", "Expand Station Console") : t("收起轨道中控", "Collapse Station Console")}
            aria-label={collapsed ? t("展开轨道中控", "Expand Station Console") : t("收起轨道中控", "Collapse Station Console")}
            onClick={() => setCollapsed((c) => !c)}
          >
            <BunkerIcon name={collapsed ? "chevronUp" : "chevronDown"} size={15} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="starship-tab-row">
            <SpringSegmentedControl<StationTab>
              id="station"
              value={tab}
              onChange={(next) => setTab(next)}
              options={[
                {
                  value: "modules",
                  label: (
                    <>
                      <BunkerIcon name="layers" size={13} />
                      <span>{t(`模块 O1–O6 (${st.unlockedModuleCount}/${st.totalModules})`, `Modules (${st.unlockedModuleCount}/${st.totalModules})`)}</span>
                    </>
                  ),
                  dataAttr: { "data-sttab": "modules" },
                },
                {
                  value: "foundry",
                  label: (
                    <>
                      <BunkerIcon name="flame" size={13} />
                      <span>
                        {foundryReadyCount > 0
                          ? t(`工坊制造 (可领 ${foundryReadyCount})`, `Foundry (${foundryReadyCount}!)`)
                          : t(`工坊制造 (${foundryQueue.length}/${foundryMaxSlots})`, `Foundry (${foundryQueue.length}/${foundryMaxSlots})`)}
                      </span>
                    </>
                  ),
                  dataAttr: { "data-sttab": "foundry" },
                },
                {
                  value: "orders",
                  label: (
                    <>
                      <BunkerIcon name="gift" size={13} />
                      <span>
                        {availableOrders > 0
                          ? t(`星港订单 (${availableOrders})`, `Orders (${availableOrders})`)
                          : t("星港订单", "Orders")}
                      </span>
                    </>
                  ),
                  dataAttr: { "data-sttab": "orders" },
                },
                {
                  value: "research",
                  label: (
                    <>
                      <BunkerIcon name="bolt" size={13} />
                      <span>{t("轨道科研", "Research")}</span>
                    </>
                  ),
                  dataAttr: { "data-sttab": "research" },
                },
              ]}
            />
            <span className="starship-cap-hint">
              {t(
                `离线蓄能 ${st.offlineCapHours.toFixed(1)}h · 反哺地堡 +${st.bunkerSynergyBonusPct}% · 反哺星舰 +${st.starshipSynergyPct}%`,
                `Cap ${st.offlineCapHours.toFixed(1)}h · Bunker +${st.bunkerSynergyBonusPct}% · Ship +${st.starshipSynergyPct}%`,
              )}
            </span>
          </div>

          {/* TAB 1: 6 Orbital Modules O1-O6 (Native OrbitAlloy Economy) */}
          {tab === "modules" && (
            <div className="starship-deck-grid" data-station-modules-pane>
              {st.modules.map((m) => {
                const isSel = selectedModule === m.id;
                const canAffordUnlock = !m.unlocked && st.orbitAlloy >= m.unlockCost;
                const canAffordUpgrade = m.unlocked && m.nextUpgradeCost !== null && st.orbitAlloy >= m.nextUpgradeCost;
                return (
                  <div
                    key={m.id}
                    className={`starship-deck-card station-mod-card${isSel ? " is-selected" : ""}${!m.unlocked ? " is-locked" : ""}`}
                    data-station-module={m.id}
                    onClick={() => onSelectModule(m.id)}
                  >
                    <img
                      className="starship-deck-thumb"
                      src={resolveAssetUrl(`bunker-aaa/${m.artFile}`)}
                      alt={isEn ? m.nameEn : m.name}
                      loading="lazy"
                    />
                    <div className="starship-deck-info">
                      <div className="starship-deck-top">
                        <span className="floor-code is-emerald">{m.code}</span>
                        <strong>{isEn ? m.nameEn : m.name}</strong>
                      </div>
                      <div className="starship-deck-sub">
                        <span className="starship-deck-lv-inline">
                          {m.unlocked ? `Lv.${m.level}/${m.maxLevel}` : t("待启", "Locked")}
                        </span>
                        {" · "}
                        {isEn ? m.effectTagEn : m.effectTag}
                        {m.unlocked ? ` · +${m.effectiveYield}/${t("时", "h")}` : ""}
                      </div>
                    </div>
                    <div className="starship-deck-act">
                      {m.activeJob && onSpeedupJob ? (
                        m.activeJob.freeFinish ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            data-station-mod-free={m.activeJob.id}
                            disabled={busyAction}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => {
                              e.stopPropagation();
                              onSpeedupJob(m.activeJob!.id, "free");
                            }}
                          >
                            {t("免费秒完", "Free")} ({fmtCompactDuration(m.activeJob.remainingSec, isEn)})
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`action-btn is-sm ${speedupSec > 0 ? "is-cyan" : "is-ghost"}`}
                            data-station-mod-speedup={m.activeJob.id}
                            disabled={busyAction || speedupSec <= 0}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => {
                              e.stopPropagation();
                              onSpeedupJob(m.activeJob!.id, "speedup");
                            }}
                          >
                            {t("加速", "Boost")} · {fmtCompactDuration(m.activeJob.remainingSec, isEn)}
                          </button>
                        )
                      ) : !m.unlocked ? (
                        <button
                          type="button"
                          className="action-btn is-emerald is-sm"
                          data-station-mod-unlock={m.id}
                          disabled={!canAffordUnlock || busyAction}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            e.stopPropagation();
                            onUnlockModule(m.id, e.currentTarget);
                          }}
                        >
                          {t("排程", "Build")} · {m.unlockCost} {alloyUnit}
                        </button>
                      ) : m.nextUpgradeCost !== null ? (
                        <button
                          type="button"
                          className={`action-btn is-sm ${canAffordUpgrade ? "is-tonal" : "is-ghost"}`}
                          data-station-mod-upgrade={m.id}
                          disabled={!canAffordUpgrade || busyAction}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            e.stopPropagation();
                            onUpgradeModule(m.id, e.currentTarget);
                          }}
                        >
                          {t("升级", "Up")} · {m.nextUpgradeCost.toLocaleString()} {alloyUnit}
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

          {/* TAB 2 (NEW 2.0): Timed Orbital Foundry + 4★+ Crew Cross-Base Dispatch */}
          {tab === "foundry" && (
            <div className="station-foundry-wrap" data-station-foundry-pane>
              <div className="station-foundry-top">
                <div className="station-foundry-crew">
                  <span className="floor-code is-emerald">{t("4★+ 外派监造", "4★+ Specialist")}</span>
                  <select
                    className="slot-select"
                    data-station-crew-select
                    disabled={busyAction || !onAssignStationCrew}
                    value={st.assignedCrewId || ""}
                    onChange={(e) => onAssignStationCrew?.(e.target.value)}
                  >
                    <option value="">
                      {eligibleCrew.length > 0
                        ? t("未外派（选 4★+ 小马享 -15% 耗时 & 15% 双产）", "None (4★+ gives -15% time & 15% 2× crit)")
                        : t("暂无 4★+ 小马（养成升至 4★ 解锁外派）", "No 4★+ Crew yet")}
                    </option>
                    {eligibleCrew.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.stars}★ ({c.grade || "SS"})
                      </option>
                    ))}
                  </select>
                </div>
                {foundryReadyCount > 0 && onClaimFoundry && (
                  <button
                    type="button"
                    className="action-btn is-gold is-sm"
                    data-station-foundry-claim-all
                    disabled={busyAction}
                    onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimFoundry("", e.currentTarget)}
                  >
                    <BunkerIcon name="spark" size={13} />
                    <span>{isEn ? `Claim All (${foundryReadyCount})` : `一键领货 (${foundryReadyCount})`}</span>
                  </button>
                )}
              </div>

              {foundryQueue.length > 0 && (
                <div className="station-foundry-queue" data-station-foundry-queue>
                  {foundryQueue.map((fj) => (
                    <div key={fj.id} className={`station-foundry-job${fj.ready ? " is-ready" : ""}`} data-foundry-job={fj.id}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="row-title">
                          <strong>{fj.recipeName}</strong>
                          <span className="row-lv-tag">{fj.outputLabel}</span>
                          {fj.crewBonus && <span className="tier-pill is-t2">{t("4★暴击15%", "4★ 15% 2×")}</span>}
                        </div>
                        <div className="row-meta">
                          {fj.ready
                            ? t("制造完工，点击领取入库", "Production complete — ready to claim")
                            : `${t("剩余", "ETA")} ${fmtCompactDuration(fj.remainingSec, isEn)} · ${fj.progressPct}%`}
                        </div>
                        <div className="hairline-bar" style={{ marginTop: 4 }}>
                          <div className="hairline-fill is-emerald" style={{ width: `${fj.progressPct}%` }} />
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {fj.ready && onClaimFoundry ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            data-foundry-claim={fj.id}
                            disabled={busyAction}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimFoundry(fj.id, e.currentTarget)}
                          >
                            {t("领货", "Claim")}
                          </button>
                        ) : fj.freeFinish && onSpeedupJob ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            data-foundry-free={fj.id}
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(fj.id, "free")}
                          >
                            {t("免费秒完", "Free")}
                          </button>
                        ) : onSpeedupJob ? (
                          <button
                            type="button"
                            className={`action-btn is-sm ${speedupSec > 0 ? "is-cyan" : "is-ghost"}`}
                            data-foundry-speedup={fj.id}
                            disabled={busyAction || speedupSec <= 0}
                            onClick={() => onSpeedupJob(fj.id, "speedup")}
                          >
                            {t("算力加速", "Boost")}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="station-orders-grid">
                {foundryRecipes.map((rc) => {
                  const costs: string[] = [];
                  if (rc.costPoints) costs.push(`${rc.costPoints} ${ptsUnit}`);
                  if (rc.costStarDust) costs.push(`${rc.costStarDust} ${dustUnit}`);
                  if (rc.costOrbitAlloy) costs.push(`${rc.costOrbitAlloy} ${alloyUnit}`);
                  if (rc.costHelium3) costs.push(`${rc.costHelium3} ${he3Unit}`);
                  return (
                    <div
                      key={rc.id}
                      className={`starship-route-card station-order-card${!rc.unlocked ? " is-locked" : ""}`}
                      data-foundry-recipe-card={rc.id}
                    >
                      <div className="starship-route-top">
                        <strong>{isEn ? rc.nameEn : rc.name}</strong>
                        <span className="floor-code is-emerald">{fmtCompactDuration(rc.effectiveDurationSec, isEn)}</span>
                      </div>
                      <div className="starship-route-sub">{isEn ? rc.subtitleEn : rc.subtitle}</div>
                      <div className="station-order-flow">
                        <span className="station-order-cost">{costs.join(" + ")}</span>
                        <span className="station-order-arrow">→</span>
                        <span className="station-order-reward">{isEn ? rc.outputLabelEn : rc.outputLabel}</span>
                      </div>
                      <div className="starship-route-foot">
                        {rc.lockReason ? (
                          <span className="starship-route-lock">{rc.lockReason}</span>
                        ) : (
                          <span className="row-meta">{t("定时产线制造", "Timed Foundry")}</span>
                        )}
                        <button
                          type="button"
                          className={`action-btn is-sm ${rc.canCraft ? "is-emerald" : "is-ghost"}`}
                          data-foundry-start={rc.id}
                          disabled={!rc.canCraft || busyAction || !onStartFoundry}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => onStartFoundry?.(rc.id, e.currentTarget)}
                        >
                          {rc.canCraft ? t("启动制造", "Craft") : !rc.unlocked ? t("待解锁", "Locked") : foundryQueue.length >= foundryMaxSlots ? t("产线已满", "Full") : t("资源不足", "Short")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: 4 Cross-Base Starport Refining Orders */}
          {tab === "orders" && (
            <div className="station-orders-grid" data-station-orders-pane>
              {st.orders.map((o) => {
                const costParts: string[] = [];
                if (o.costPoints) costParts.push(`${o.costPoints} ${ptsUnit}`);
                if (o.costStarDust) costParts.push(`${o.costStarDust} ${dustUnit}`);
                if (o.costOrbitAlloy) costParts.push(`${o.costOrbitAlloy} ${alloyUnit}`);
                const rewardParts: string[] = [];
                if (o.effectiveRewardOrbitAlloy) rewardParts.push(`+${o.effectiveRewardOrbitAlloy} ${alloyUnit}`);
                if (o.rewardTickets) rewardParts.push(`+${o.rewardTickets} ${t("扭蛋币", "Tkt")}`);
                if (o.rewardShards) rewardParts.push(`+${o.rewardShards} ${t("碎片", "Shard")}`);
                if (o.rewardStarCores) rewardParts.push(`+${o.rewardStarCores} ${t("星核", "Core")}`);
                const periodLbl = o.limitPeriod === "weekly" ? t("本周", "Wk") : t("今日", "Day");

                return (
                  <div
                    key={o.id}
                    className={`starship-route-card station-order-card${!o.unlocked ? " is-locked" : ""}`}
                    data-station-order-card={o.id}
                  >
                    <div className="starship-route-top">
                      <strong>{isEn ? o.nameEn : o.name}</strong>
                      <span className="floor-code">
                        {periodLbl} {o.remainingRuns}/{o.maxRuns}
                      </span>
                    </div>
                    <div className="starship-route-sub">{isEn ? o.subtitleEn : o.subtitle}</div>
                    <div className="station-order-flow">
                      <span className="station-order-cost">{costParts.join(" + ")}</span>
                      <span className="station-order-arrow">→</span>
                      <span className="station-order-reward">{rewardParts.join(" · ")}</span>
                    </div>
                    <div className="starship-route-foot">
                      {o.lockReason ? (
                        <span className="starship-route-lock">{o.lockReason}</span>
                      ) : (
                        <span className="row-meta">{t("即时精炼交付", "Instant refine")}</span>
                      )}
                      <button
                        type="button"
                        className={`action-btn is-sm ${o.canRun ? "is-emerald" : "is-ghost"}`}
                        data-station-order={o.id}
                        disabled={!o.canRun || busyAction}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onRunOrder(o.id, e.currentTarget)}
                      >
                        {o.canRun ? t("交付订单", "Execute") : !o.unlocked ? t("待解锁", "Locked") : o.remainingRuns <= 0 ? t("已满", "Maxed") : t("资源不足", "Short")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: 4 Cross-Base Orbital Researches + Colony Survey Progress */}
          {tab === "research" && (
            <div className="station-research-wrap" data-station-research-pane>
              <div className="station-colony-bar">
                <div className="station-colony-head">
                  <BunkerIcon name="spark" size={13} />
                  <span>
                    {t(
                      `星际殖民地先遣测绘进度 ${st.colonyReadinessPct}% · 全部三域蓄能 +${st.offlineBonusHours.toFixed(1)}h · 反哺地堡 +${st.bunkerSynergyBonusPct}% / 星舰 +${st.starshipSynergyPct}%`,
                      `Colony Survey ${st.colonyReadinessPct}% · All-Base Cap +${st.offlineBonusHours.toFixed(1)}h · Bunker +${st.bunkerSynergyBonusPct}% / Ship +${st.starshipSynergyPct}%`,
                    )}
                  </span>
                </div>
                <div className="hairline-bar">
                  <div className="hairline-fill is-emerald" style={{ width: `${st.colonyReadinessPct}%` }} />
                </div>
              </div>

              <div className="station-orders-grid">
                {st.research.map((res) => {
                  const canAfford = res.nextCost !== null && st.orbitAlloy >= res.nextCost;
                  return (
                    <div key={res.id} className="starship-route-card" data-station-research-card={res.id}>
                      <div className="starship-route-top">
                        <strong>{isEn ? res.nameEn : res.name}</strong>
                        <span className="floor-code is-emerald">Lv.{res.level}/{res.maxLevel}</span>
                      </div>
                      <div className="starship-route-sub">{isEn ? res.descEn : res.desc}</div>
                      <div className="starship-route-foot">
                        <span className="starship-route-loot is-emerald">{isEn ? res.effectEn : res.effectTag}</span>
                        {res.activeJob && onSpeedupJob ? (
                          res.activeJob.freeFinish ? (
                            <button
                              type="button"
                              className="action-btn is-gold is-sm"
                              data-station-res-free={res.activeJob.id}
                              disabled={busyAction}
                              onClick={() => onSpeedupJob(res.activeJob!.id, "free")}
                            >
                              {t("免费秒完", "Free")}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`action-btn is-sm ${speedupSec > 0 ? "is-cyan" : "is-ghost"}`}
                              data-station-res-speedup={res.activeJob.id}
                              disabled={busyAction || speedupSec <= 0}
                              onClick={() => onSpeedupJob(res.activeJob!.id, "speedup")}
                            >
                              {t("加速", "Boost")} · {fmtCompactDuration(res.activeJob.remainingSec, isEn)}
                            </button>
                          )
                        ) : res.nextCost !== null ? (
                          <button
                            type="button"
                            className={`action-btn is-sm ${canAfford ? "is-emerald" : "is-ghost"}`}
                            data-station-research={res.id}
                            disabled={!canAfford || busyAction}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeResearch(res.id, e.currentTarget)}
                          >
                            {t("研发", "Research")} · {res.nextCost.toLocaleString()} {alloyUnit}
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
      )}
    </section>
  );
}
