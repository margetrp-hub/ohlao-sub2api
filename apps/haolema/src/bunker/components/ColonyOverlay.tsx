import { useState, type MouseEvent } from "react";
import { COLONY_STAGE_CATALOG, COLONY_STARTER_HELIUM3 } from "../colonyCatalog";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, ColonyDirectiveId, ColonyOutpostId, ColonyShipmentId } from "../types";
import { fmtCompactDuration } from "../v2Helpers";
import { BunkerIcon } from "./BunkerIcon";
import { RollingNumber, SpringSegmentedControl } from "./KineticWidgets";

export type ColonyTab = "outposts" | "directives" | "shipments";

export function ColonyOverlay({
  data,
  selectedOutpost,
  busyAction,
  expanded,
  onExpandedChange,
  resolveAssetUrl,
  onSelectOutpost,
  onBackToBunker,
  onSwitchToStation,
  onLaunch,
  onUnlockOutpost,
  onUpgradeOutpost,
  onCollectYield,
  onRunShipment,
  onUpgradeDirective,
  onSpeedupJob,
}: {
  data: BunkerAppData;
  selectedOutpost: ColonyOutpostId | null;
  busyAction: boolean;
  expanded: boolean;
  onExpandedChange: (next: boolean) => void;
  resolveAssetUrl: (rel: string) => string;
  onSelectOutpost: (outpostId: ColonyOutpostId) => void;
  onBackToBunker: () => void;
  onSwitchToStation: () => void;
  onLaunch: (anchor: HTMLElement) => void;
  onUnlockOutpost: (outpostId: ColonyOutpostId, anchor: HTMLElement) => void;
  onUpgradeOutpost: (outpostId: ColonyOutpostId, anchor: HTMLElement) => void;
  onCollectYield: (anchor: HTMLElement) => void;
  onRunShipment: (shipmentId: ColonyShipmentId, anchor: HTMLElement) => void;
  onUpgradeDirective: (directiveId: ColonyDirectiveId, anchor: HTMLElement) => void;
  onSpeedupJob?: (jobId: string, mode: "free" | "speedup") => void;
}) {
  const { t, isEn } = useBunkerI18n();
  const [tab, setTab] = useState<ColonyTab>("outposts");
  const collapsed = !expanded;
  const setCollapsed = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === "function" ? next(collapsed) : next;
    onExpandedChange(!val);
  };

  const col = data.colony;
  if (!col) return null;

  const ptsUnit = isEn && (data.pointsLabel === "积分" || data.pointsLabel === "词元币") ? "TC" : data.pointsLabel;
  const speedupSec = data.bunker.engineeringQueue?.speedupSeconds ?? 0;
  const dustUnit = t("星尘", "Dust");
  const alloyUnit = t("晶圆", "Alloy");
  const he3Unit = t("氦-3", "He-3");
  const shipDust = data.starship?.starDust ?? 0;
  const stationAlloy = data.station?.orbitAlloy ?? 0;

  // Pre-launch Planetary Landing Zone card
  if (!col.launched) {
    const stationOk =
      Boolean(data.station?.launched) &&
      (col.curStationTotalLevel >= col.reqStationTotalLevel ||
        col.curStationUnlocked >= col.reqStationUnlocked ||
        col.curColonySurveyLevel >= col.reqColonySurveyLevel);
    const dustOk = shipDust >= col.launchStarDustCost;
    const alloyOk = stationAlloy >= col.launchOrbitAlloyCost;
    return (
      <section className="starship-drydock-card colony-drydock-card brass-panel craft-surface" data-colony-drydock>
        <div className="starship-drydock-head">
          <div>
            <span className="starship-kicker is-colony">
              {t("终极独立基地 · 系外行星前哨", "ULTIMATE BASE · PLANETARY COLONY")}
            </span>
            <h2>{t("OH-COLONY 01 号星际殖民地", "OH-COLONY 01 · Planetary Colony")}</h2>
            <p className="row-meta">
              {t(
                `以纯深空货币「氦-3」运转（着陆赠 ${COLONY_STARTER_HELIUM3} 氦-3）：6 处地貌前哨 + 4 阶段行星生态演化（赤岩荒原→极光大气→蓝海绿洲→盖亚星城），最高永久反哺全文明四基地 +25% 产速与 +4h 蓄能！`,
                `Operates on native Helium-3 (+${COLONY_STARTER_HELIUM3} starter): 6 planetary outposts + 4-stage Terraforming Evolution (Red Dust → Aurora → Azure Oasis → Gaia Paradise), permanently buffing all 4 bases up to +25% yield & +4h cap!`,
              )}
            </p>
          </div>
          <button type="button" className="action-btn is-ghost is-sm" onClick={onBackToBunker}>
            {t("← 返回地堡", "← Bunker")}
          </button>
        </div>

        <div className="station-gate-grid">
          <div className={`starship-gate-item${stationOk ? " is-done" : ""}`}>
            <span>{t("太空站航标门槛", "Station Beacon Gate")}</span>
            <strong>
              {stationOk
                ? t("已达标", "Ready")
                : isEn
                  ? `Station Lv.${col.curStationTotalLevel}/${col.reqStationTotalLevel} (or Survey Lv.${col.curColonySurveyLevel}/${col.reqColonySurveyLevel})`
                  : `太空站总级 ${col.curStationTotalLevel}/${col.reqStationTotalLevel}（或测绘 Lv.${col.curColonySurveyLevel}/${col.reqColonySurveyLevel}）`}
            </strong>
          </div>
          <div className={`starship-gate-item${dustOk ? " is-done" : ""}`}>
            <span>{t("曲率星尘投入", "Starship StarDust")}</span>
            <strong>
              {shipDust.toLocaleString()} / {col.launchStarDustCost.toLocaleString()} {dustUnit}
            </strong>
          </div>
          <div className={`starship-gate-item${alloyOk ? " is-done" : ""}`}>
            <span>{t("轨道晶圆投入", "Station Orbit Alloy")}</span>
            <strong>
              {stationAlloy.toLocaleString()} / {col.launchOrbitAlloyCost.toLocaleString()} {alloyUnit}
            </strong>
          </div>
        </div>

        <div className="starship-drydock-actions">
          <button
            type="button"
            className="action-btn is-gold"
            data-colony-launch
            disabled={!col.canLaunch || busyAction}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onLaunch(e.currentTarget)}
          >
            <BunkerIcon name="spark" size={14} />
            <span>
              {col.canLaunch
                ? isEn
                  ? `Land Colony (+${COLONY_STARTER_HELIUM3} He-3)`
                  : `启动降落舱 · 建立殖民地（赠 ${COLONY_STARTER_HELIUM3} 氦-3）`
                : t("条件未达标 · 请先强化太空站与深空储备", "Requirements Not Met")}
            </span>
          </button>
          {(!stationOk || !alloyOk) && (
            <button type="button" className="action-btn is-emerald" onClick={onSwitchToStation}>
              {t("前往太空站筹备晶圆与测绘 →", "Go to Space Station →")}
            </button>
          )}
        </div>
      </section>
    );
  }

  const pendingCompact =
    col.pendingCollect >= 10000 ? `${(col.pendingCollect / 1000).toFixed(1)}K` : String(col.pendingCollect);
  const openQuickTab = (next: ColonyTab) => {
    setTab(next);
    onExpandedChange(true);
  };
  const availableShipments = col.shipments.filter((s) => s.canRun).length;
  const stageTitle = isEn ? col.ecoStageNameEn : col.ecoStageName;

  return (
    <section
      className={`starship-console colony-console brass-panel craft-surface${collapsed ? " is-collapsed" : ""}`}
      data-colony-console
    >
      {/* Top telemetry, quick-tabs (when collapsed) & quick-collect strip */}
      <div className="starship-console-bar">
        <div className="starship-console-metrics">
          <span
            className="starship-metric-pill is-colony-glow"
            title={t("行星殖民地专属货币：氦-3（前哨扩建、行星生态改造与天梯货运）", "Native Planetary Colony currency: Helium-3")}
          >
            <BunkerIcon name="spark" size={13} />
            <span className="starship-metric-lbl">{he3Unit}</span>
            <RollingNumber
              value={col.helium3.toLocaleString()}
              className="starship-metric-val is-colony"
              dataAttrs={{ "data-colony-helium3": "" }}
            />
          </span>
          <span className="starship-metric-pill">
            <BunkerIcon name="bolt" size={13} />
            <RollingNumber
              value={`+${col.hourlyYield}/${t("时", "hr")}`}
              className="starship-metric-val is-colony"
              dataAttrs={{ "data-colony-yield": "" }}
            />
          </span>
          <span
            className={`starship-metric-pill ${col.ecoStage >= 2 ? "is-emerald-glow" : "is-gold"}`}
            data-colony-eco-pill
          >
            <BunkerIcon name="star" size={13} />
            <strong className="starship-metric-val">
              S{col.ecoStage} {stageTitle} · {col.terraformingPct}%
            </strong>
          </span>
          {col.bunkerSynergyPct > 0 && (
            <span className="starship-metric-pill is-ok starship-hide-sm">
              <span className="starship-metric-lbl">{t("四域反哺", "Quad")}</span>
              <strong className="starship-metric-val">+{col.bunkerSynergyPct}%</strong>
            </span>
          )}
        </div>

        {collapsed && (
          <div className="console-quick-tabs" data-colony-quick-tabs>
            <button type="button" className="console-qtab" data-cqtab="outposts" onClick={() => openQuickTab("outposts")}>
              {t("前哨", "Outposts")}
            </button>
            <button type="button" className="console-qtab" data-cqtab="directives" onClick={() => openQuickTab("directives")}>
              {t("生态改造", "Terraform")}
            </button>
            <button
              type="button"
              className={`console-qtab${availableShipments > 0 ? " is-ready" : ""}`}
              data-cqtab="shipments"
              onClick={() => openQuickTab("shipments")}
            >
              {availableShipments > 0 ? t(`天梯货运 (${availableShipments})`, `Elevator (${availableShipments})`) : t("天梯货运", "Elevator")}
            </button>
          </div>
        )}

        <div className="starship-console-right">
          <button
            type="button"
            className={`collect-btn starship-collect-btn colony-collect-btn${col.pendingCollect > 0 ? " is-ready is-primary-pulse" : ""}`}
            data-colony-collect
            disabled={col.pendingCollect <= 0 || busyAction}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onCollectYield(e.currentTarget)}
          >
            <BunkerIcon name="crate" size={14} />
            <span>
              {col.pendingCollect > 0
                ? isEn
                  ? `+${pendingCompact} He-3`
                  : `收氦-3 +${pendingCompact}`
                : t("开采中", "Mining")}
            </span>
          </button>
          <button
            type="button"
            className="starship-collapse-icon-btn"
            data-colony-collapse
            title={collapsed ? t("展开殖民中控", "Expand Colony Console") : t("收起殖民中控", "Collapse Colony Console")}
            aria-label={collapsed ? t("展开殖民中控", "Expand Colony Console") : t("收起殖民中控", "Collapse Colony Console")}
            onClick={() => setCollapsed((c) => !c)}
          >
            <BunkerIcon name={collapsed ? "chevronUp" : "chevronDown"} size={15} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="starship-tab-row">
            <SpringSegmentedControl<ColonyTab>
              id="colony"
              value={tab}
              onChange={(next) => setTab(next)}
              options={[
                {
                  value: "outposts",
                  label: (
                    <>
                      <BunkerIcon name="layers" size={13} />
                      <span>{t(`前哨 C1–C6 (${col.unlockedOutpostCount}/${col.totalOutposts})`, `Outposts (${col.unlockedOutpostCount}/${col.totalOutposts})`)}</span>
                    </>
                  ),
                  dataAttr: { "data-ctab": "outposts" },
                },
                {
                  value: "directives",
                  label: (
                    <>
                      <BunkerIcon name="star" size={13} />
                      <span>{t(`生态改造 (${col.terraformingPct}%)`, `Terraform (${col.terraformingPct}%)`)}</span>
                    </>
                  ),
                  dataAttr: { "data-ctab": "directives" },
                },
                {
                  value: "shipments",
                  label: (
                    <>
                      <BunkerIcon name="gift" size={13} />
                      <span>
                        {availableShipments > 0
                          ? t(`天梯货运 (${availableShipments})`, `Elevator (${availableShipments})`)
                          : t("天梯货运", "Elevator")}
                      </span>
                    </>
                  ),
                  dataAttr: { "data-ctab": "shipments" },
                },
              ]}
            />
            <span className="starship-cap-hint">
              {t(
                `离线蓄能 ${col.offlineCapHours.toFixed(1)}h · 反哺地堡 +${col.bunkerSynergyPct}% · 星舰 +${col.starshipSynergyPct}% · 太空站 +${col.stationSynergyPct}%`,
                `Cap ${col.offlineCapHours.toFixed(1)}h · Bunker +${col.bunkerSynergyPct}% · Ship +${col.starshipSynergyPct}% · Station +${col.stationSynergyPct}%`,
              )}
            </span>
          </div>

          {/* TAB 1: 6 Planetary Outposts C1-C6 (Native Helium-3 Economy) */}
          {tab === "outposts" && (
            <div className="starship-deck-grid" data-colony-outposts-pane>
              {col.outposts.map((op) => {
                const isSel = selectedOutpost === op.id;
                const canAffordUnlock = !op.unlocked && col.helium3 >= op.unlockCost;
                const canAffordUpgrade = op.unlocked && op.nextUpgradeCost !== null && col.helium3 >= op.nextUpgradeCost;
                return (
                  <div
                    key={op.id}
                    className={`starship-deck-card colony-outpost-card${isSel ? " is-selected" : ""}${!op.unlocked ? " is-locked" : ""}`}
                    data-colony-outpost={op.id}
                    onClick={() => onSelectOutpost(op.id)}
                  >
                    <img
                      className="starship-deck-thumb"
                      src={resolveAssetUrl(`bunker-aaa/${op.artFile}`)}
                      alt={isEn ? op.nameEn : op.name}
                      loading="lazy"
                    />
                    <div className="starship-deck-info">
                      <div className="starship-deck-top">
                        <span className="floor-code is-colony">{op.code}</span>
                        <strong>{isEn ? op.nameEn : op.name}</strong>
                      </div>
                      <div className="starship-deck-sub">
                        <span className="starship-deck-lv-inline">
                          {op.unlocked ? `Lv.${op.level}` : t("待启", "Locked")}
                        </span>
                        {" · "}
                        {op.unlocked ? `+${op.effectiveYield}/${t("时", "h")}` : isEn ? op.effectTagEn : op.effectTag}
                      </div>
                    </div>
                    <div className="starship-deck-act">
                      {op.activeJob && onSpeedupJob ? (
                        op.activeJob.freeFinish ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            data-colony-op-free={op.activeJob.id}
                            disabled={busyAction}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => {
                              e.stopPropagation();
                              onSpeedupJob(op.activeJob!.id, "free");
                            }}
                          >
                            {t("免费秒完", "Free")} ({fmtCompactDuration(op.activeJob.remainingSec, isEn)})
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`action-btn is-sm ${speedupSec > 0 ? "is-cyan" : "is-ghost"}`}
                            data-colony-op-speedup={op.activeJob.id}
                            disabled={busyAction || speedupSec <= 0}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => {
                              e.stopPropagation();
                              onSpeedupJob(op.activeJob!.id, "speedup");
                            }}
                          >
                            {t("加速", "Boost")} · {fmtCompactDuration(op.activeJob.remainingSec, isEn)}
                          </button>
                        )
                      ) : !op.unlocked ? (
                        <button
                          type="button"
                          className="action-btn is-colony is-sm"
                          data-colony-outpost-unlock={op.id}
                          disabled={!canAffordUnlock || busyAction}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            e.stopPropagation();
                            onUnlockOutpost(op.id, e.currentTarget);
                          }}
                        >
                          {t("排程", "Build")} · {op.unlockCost} {he3Unit}
                        </button>
                      ) : op.nextUpgradeCost !== null ? (
                        <button
                          type="button"
                          className={`action-btn is-sm ${canAffordUpgrade ? "is-tonal" : "is-ghost"}`}
                          data-colony-outpost-upgrade={op.id}
                          disabled={!canAffordUpgrade || busyAction}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            e.stopPropagation();
                            onUpgradeOutpost(op.id, e.currentTarget);
                          }}
                        >
                          {t("升级", "Up")} · {op.nextUpgradeCost.toLocaleString()} {he3Unit}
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

          {/* TAB 2: Planetary Ecological Evolution Rail + 4 Helium-3 Directives */}
          {tab === "directives" && (
            <div className="station-research-wrap" data-colony-directives-pane>
              <div className="colony-eco-rail-box">
                <div className="colony-eco-rail-head">
                  <span>
                    {t(
                      `行星生态演化 ${col.terraformingPct}% · 当前：S${col.ecoStage} ${col.ecoStageName}（全域 +${col.ecoGlobalYieldPct}%${col.ecoGlobalOfflineHours > 0 ? ` · 蓄能 +${col.ecoGlobalOfflineHours}h` : ""}）`,
                      `Terraforming ${col.terraformingPct}% · S${col.ecoStage} ${col.ecoStageNameEn} (+${col.ecoGlobalYieldPct}% All${col.ecoGlobalOfflineHours > 0 ? ` · +${col.ecoGlobalOfflineHours}h Cap` : ""})`,
                    )}
                  </span>
                  <div className="colony-eco-pills">
                    {COLONY_STAGE_CATALOG.map((st) => {
                      const reached = col.ecoStage >= st.stage;
                      const current = col.ecoStage === st.stage;
                      return (
                        <span
                          key={st.stage}
                          className={`colony-stage-chip${reached ? " is-reached" : ""}${current ? " is-current" : ""}`}
                        >
                          S{st.stage} {isEn ? st.nameEn.split(" ")[0] : st.name}
                          {st.globalYieldPct > 0 ? ` +${st.globalYieldPct}%` : ""}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div className="hairline-bar">
                  <div className="hairline-fill is-colony" style={{ width: `${col.terraformingPct}%` }} />
                </div>
              </div>

              <div className="station-orders-grid">
                {col.directives.map((dir) => {
                  const canAfford = dir.nextCost !== null && col.helium3 >= dir.nextCost;
                  return (
                    <div key={dir.id} className="starship-route-card station-order-card" data-colony-directive-card={dir.id}>
                      <div className="starship-route-top">
                        <strong>{isEn ? dir.nameEn : dir.name}</strong>
                        <span className="floor-code is-colony">Lv.{dir.level}/{dir.maxLevel}</span>
                      </div>
                      <div className="starship-route-sub">{isEn ? dir.descEn : dir.desc}</div>
                      <div className="starship-route-foot">
                        <span className="starship-route-loot is-colony">{isEn ? dir.effectEn : dir.effectTag}</span>
                        {dir.activeJob && onSpeedupJob ? (
                          dir.activeJob.freeFinish ? (
                            <button
                              type="button"
                              className="action-btn is-gold is-sm"
                              data-colony-dir-free={dir.activeJob.id}
                              disabled={busyAction}
                              onClick={() => onSpeedupJob(dir.activeJob!.id, "free")}
                            >
                              {t("免费秒完", "Free")}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`action-btn is-sm ${speedupSec > 0 ? "is-cyan" : "is-ghost"}`}
                              data-colony-dir-speedup={dir.activeJob.id}
                              disabled={busyAction || speedupSec <= 0}
                              onClick={() => onSpeedupJob(dir.activeJob!.id, "speedup")}
                            >
                              {t("加速", "Boost")} · {fmtCompactDuration(dir.activeJob.remainingSec, isEn)}
                            </button>
                          )
                        ) : dir.nextCost !== null ? (
                          <button
                            type="button"
                            className={`action-btn is-sm ${canAfford ? "is-colony" : "is-ghost"}`}
                            data-colony-directive={dir.id}
                            disabled={!canAfford || busyAction}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeDirective(dir.id, e.currentTarget)}
                          >
                            {t("推进", "Enact")} · {dir.nextCost.toLocaleString()} {he3Unit}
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

          {/* TAB 3: 3 Space-Elevator Cross-Base Shipments */}
          {tab === "shipments" && (
            <div className="starship-system-grid" data-colony-shipments-pane>
              {col.shipments.map((s) => {
                const costParts: string[] = [];
                if (s.costHelium3) costParts.push(`${s.costHelium3} ${he3Unit}`);
                if (s.costOrbitAlloy) costParts.push(`${s.costOrbitAlloy} ${alloyUnit}`);
                const rewardParts: string[] = [];
                if (s.effectiveRewardHelium3) rewardParts.push(`+${s.effectiveRewardHelium3} ${he3Unit}`);
                if (s.effectiveRewardPoints) rewardParts.push(`+${s.effectiveRewardPoints} ${ptsUnit}`);
                if (s.effectiveRewardStarDust) rewardParts.push(`+${s.effectiveRewardStarDust} ${dustUnit}`);
                if (s.rewardTickets) rewardParts.push(`+${s.rewardTickets} ${t("币", "Tkt")}`);
                if (s.rewardShards) rewardParts.push(`+${s.rewardShards} ${t("碎片", "Shard")}`);
                if (s.rewardStarCores) rewardParts.push(`+${s.rewardStarCores} ${t("星核", "Core")}`);
                const periodLbl = s.limitPeriod === "weekly" ? t("本周", "Wk") : t("今日", "Day");

                return (
                  <div
                    key={s.id}
                    className={`starship-route-card station-order-card${!s.unlocked ? " is-locked" : ""}`}
                    data-colony-shipment-card={s.id}
                  >
                    <div className="starship-route-top">
                      <strong>{isEn ? s.nameEn : s.name}</strong>
                      <span className="floor-code is-colony">
                        {periodLbl} {s.remainingRuns}/{s.maxRuns}
                      </span>
                    </div>
                    <div className="starship-route-sub">{isEn ? s.subtitleEn : s.subtitle}</div>
                    <div className="station-order-flow">
                      <span className="station-order-cost">{costParts.join(" + ")}</span>
                      <span className="station-order-arrow">→</span>
                      <span className="station-order-reward is-colony">{rewardParts.join(" · ")}</span>
                    </div>
                    <div className="starship-route-foot">
                      {s.lockReason ? (
                        <span className="starship-route-lock">{s.lockReason}</span>
                      ) : (
                        <span className="row-meta">{t("天梯即时交割", "Elevator express")}</span>
                      )}
                      <button
                        type="button"
                        className={`action-btn is-sm ${s.canRun ? "is-colony" : "is-ghost"}`}
                        data-colony-shipment={s.id}
                        disabled={!s.canRun || busyAction}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onRunShipment(s.id, e.currentTarget)}
                      >
                        {s.canRun ? t("发射货运", "Dispatch") : !s.unlocked ? t("待解锁", "Locked") : s.remainingRuns <= 0 ? t("已满", "Maxed") : t("资源不足", "Short")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
