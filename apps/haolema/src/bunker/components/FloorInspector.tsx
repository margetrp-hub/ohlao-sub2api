import type { MouseEvent } from "react";
import { getFloorVisualTier } from "../BunkerCanvas";
import { deduplicateActiveModelsByVip } from "../bunkerResidents";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, FloorId, UndergroundFloorId } from "../types";
import { crewRankForStars, floorRankForLevel, fmtTokens, previewFloorUpgrade, type ActivePanel } from "../utils";
import { fmtCompactDuration } from "../v2Helpers";
import { BunkerIcon } from "./BunkerIcon";

export function FloorInspector({
  selectedFloor,
  closing,
  flashPulse,
  justEvolvedTier,
  appData,
  busyAction,
  resolveAssetUrl,
  onClose,
  onOpenPanel,
  onOpenPrestige,
  onNavigate,
  onUnlock,
  onUpgrade,
  onSpeedupJob,
  onEquipChip,
  onAutoEquipChips,
}: {
  selectedFloor: FloorId | null;
  closing: boolean;
  flashPulse: boolean;
  justEvolvedTier: boolean;
  appData: BunkerAppData | null;
  busyAction: boolean;
  resolveAssetUrl: (rel: string) => string;
  onClose: () => void;
  onOpenPanel: (panel: ActivePanel) => void;
  onOpenPrestige: () => void;
  onNavigate: (path: string) => void;
  onUnlock: (floorId: FloorId, anchor: HTMLElement) => void;
  onUpgrade: (floorId: FloorId, anchor: HTMLElement) => void;
  onSpeedupJob?: (jobId: string, mode: "free" | "speedup") => void;
  onEquipChip: (floorId: UndergroundFloorId, slotIdx: number, chipId: string) => void;
  onAutoEquipChips: (floorId: UndergroundFloorId, anchor: HTMLElement) => void;
}) {
  const { t, isEn, floorText, crewText, chipText, visualTierLabel, statusText, vipNameById } = useBunkerI18n();
  const floor = selectedFloor && appData ? appData.bunker.floors.find((f) => f.id === selectedFloor) : null;
  if (!floor || !appData) {
    return <aside className="brass-panel craft-surface floor-inspector" data-floor-inspector hidden />;
  }

  const fl = floorText(floor);
  const pts = appData.points;
  const eraLocked = Boolean(floor.eraLocked || (floor.minEra ?? 1) > appData.bunker.prestige.era);
  const canUnlock = !floor.unlocked && !eraLocked && pts >= floor.discountedUnlockCost && !busyAction;
  const canUpgrade =
    floor.unlocked && floor.nextUpgradeCost !== null && pts >= floor.nextUpgradeCost && !busyAction;
  const ownedChips = appData.bunker.chips.filter((c) => c.owned);
  const assignedCrew = appData.bunker.crew.filter((c) => c.assignedFloor === floor.id);
  const activeModels = deduplicateActiveModelsByVip(appData.bunker.activeModels ?? [], 5);
  const modelHubBonusPct = appData.bunker.modelHubBonusPct ?? 0;
  const visualTier = getFloorVisualTier(floor.id, floor.level);
  const rank = floorRankForLevel(floor.level, floor.unlocked);
  const pv = floor.unlocked && floor.nextUpgradeCost !== null ? previewFloorUpgrade(floor) : null;

  return (
    <aside
      className={`brass-panel craft-surface floor-inspector${closing ? " is-closing" : ""}${flashPulse ? " is-just-upgraded" : ""}`}
      data-floor-inspector
    >
      {/* Zone 1: Compact Architectural Header */}
      <div className="inspector-head">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span className="floor-code">{fl.code}</span>
            {floor.unlocked && floor.id !== "surface" && (
              <span className={`rank-badge is-${rank.tier.toLowerCase()}`}>{rank.tier}</span>
            )}
            <span style={{ fontSize: 11.5, color: "var(--ui-text-secondary)", fontWeight: 500 }}>
              {floor.unlocked ? `Lv.${floor.level}/${floor.maxLevel}` : t("未开挖", "Locked")}
              {floor.unlocked && floor.id !== "surface" ? ` · ${visualTierLabel(visualTier)}` : ""}
            </span>
          </div>
          <div className="inspector-title">{fl.name}</div>
        </div>
        <button type="button" className="close-btn" data-close-inspector aria-label={t("关闭", "Close")} onClick={onClose}>
          <BunkerIcon name="close" size={13} />
        </button>
      </div>

      {/* Zone 2: Unified Metric + Rank-Leap Progress Strip */}
      <div className={`inspector-metrics${justEvolvedTier ? " is-just-reached" : ""}`}>
        <div className="inspector-metric-row">
          <div className="inspector-metric-cell">
            <span className="hairline-ledger-lbl">{t("当前时产", "Hourly Yield")}</span>
            <strong className="inspector-metric-val is-gold">
              +{floor.unlocked ? floor.effectiveYield : floor.yieldPerLevel}/{t("时", "h")}
            </strong>
          </div>
          <div className="inspector-metric-cell">
            <span className="hairline-ledger-lbl">{pv ? (isEn ? `Lv.${floor.level + 1} Yield` : `升至 Lv.${floor.level + 1}`) : t("当前阶位", "Grade")}</span>
            {pv ? (
              <strong className="inspector-metric-val is-ok">
                → +{floor.effectiveYield + pv.deltaYield}/{t("时", "h")} (+{pv.deltaYield})
                {pv.hitsMilestone ? ` · ×${pv.nextMult}` : ""}
              </strong>
            ) : (
              <strong className="inspector-metric-val is-cyan">{t("已满级", "MAX")}</strong>
            )}
          </div>
        </div>
        {floor.unlocked && floor.id !== "surface" && (
          <div className="inspector-leap-bar">
            <div className="inspector-leap-meta">
              <span>{fl.tierName}</span>
              <span>
                {rank.nextTier && rank.nextLevel
                  ? isEn
                    ? `Lv.${rank.nextLevel} → ${rank.nextTier}`
                    : `Lv.${rank.nextLevel} 跃升 ${rank.nextTier} 级`
                  : t("已达 SSS 阶位", "SSS Max Grade")}
              </span>
            </div>
            <div className="hairline-bar">
              <div className="hairline-fill" style={{ width: `${rank.pct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* M1 Live Sub2API Model Studio Roster */}
      {floor.unlocked && floor.id === "m1" && (
        <div className="m1-coder-box" data-m1-coder-roster>
          <div className="m1-coder-head">
            <span>{isEn ? `Active AI Room (${Math.min(5, activeModels.length)}/5)` : `实况工位 (${Math.min(5, activeModels.length)}/5)`}</span>
            <strong style={{ color: "var(--ui-accent-cyan)" }}>+{modelHubBonusPct}%</strong>
          </div>
          {activeModels.length > 0 ? (
            <div className="m1-coder-list">
              {activeModels.slice(0, 5).map((m) => {
                const vName = vipNameById(m.vipId, m.vipName);
                const modelTooltip = m.models && m.models.length > 1 ? m.models.join(" · ") : m.model;
                return (
                  <div key={m.vipId || m.model} className="m1-coder-row">
                    <img
                      className="m1-coder-avatar"
                      src={resolveAssetUrl(`bunker-aaa/troupe/${m.vipId}.webp`)}
                      alt={vName}
                      style={{ borderColor: m.accentColor }}
                    />
                    <div className="m1-coder-info">
                      <div className="m1-coder-top">
                        <span style={{ color: m.accentColor, fontWeight: 600 }}>{vName}</span>
                        <span className={`m1-status-dot${m.activeNow ? " is-live" : ""}`}>
                          {statusText(m.statusText, m.activeNow)}
                        </span>
                      </div>
                      <div className="m1-coder-model" title={modelTooltip}>{m.displayName}</div>
                    </div>
                    <div className="m1-coder-tokens">
                      <span>{fmtTokens(m.tokens24h > 0 ? m.tokens24h : m.tokens7d)}</span>
                      <small>{m.tokens24h > 0 ? "24h" : "7d"}</small>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="row-meta">{t("调用任意 API 模型后对应天团角色即入驻本房", "Call any API model to spawn its AI Squad character here")}</div>
          )}
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="action-btn is-ghost is-sm" style={{ flex: 1 }} onClick={() => onNavigate("/usage")}>
              {t("调用日志", "Usage")}
            </button>
            <button type="button" className="action-btn is-ghost is-sm" style={{ flex: 1 }} onClick={() => onNavigate("/model-plaza")}>
              {t("模型广场", "Models")}
            </button>
          </div>
        </div>
      )}

      {/* Zone 3: Crew & Chip Loadout Dock */}
      {floor.unlocked && floor.id !== "surface" && (() => {
        const slotsFull = floor.equippedChipIds.filter(Boolean).length >= floor.chipSlots;
        return (
        <div className="inspector-loadout">
          <div className="inspector-subhead">
            <span>{t("岗位小马", "Stationed Crew")}</span>
            <button type="button" className="inspector-inline-link" data-insp-crew onClick={() => onOpenPanel("crew")}>
              {t("调配 →", "Manage →")}
            </button>
          </div>
          <div className="slot-pills">
            <span className={`slot-chip${assignedCrew.length > 0 ? " is-filled" : ""}`}>
              {t("工位", "Slots")} {assignedCrew.length}/{floor.crewSlots}
            </span>
            {assignedCrew.map((c) => {
              const ct = crewText(c);
              const cr = crewRankForStars(c.stars, true);
              return (
                <span key={c.id} className="slot-chip is-filled">
                  {ct.name} {cr}
                </span>
              );
            })}
          </div>
          <div className="inspector-subhead" style={{ marginTop: 2 }}>
            <span>{t("芯片插槽", "Chip Slots")}</span>
            <span className="row-lv-tag">{floor.equippedChipIds.filter(Boolean).length}/{floor.chipSlots}</span>
          </div>
          <div className="inspector-chip-dock">
            <div className="inspector-chip-selects">
              {Array.from({ length: floor.chipSlots }, (_, slotIdx) => {
                const curId = floor.equippedChipIds[slotIdx] || "";
                return (
                  <select
                    key={`${floor.id}-${slotIdx}`}
                    className="slot-select"
                    data-insp-chip={`${floor.id}:${slotIdx}`}
                    aria-label={isEn ? `Chip Slot ${slotIdx + 1}` : `芯片槽 ${slotIdx + 1}`}
                    value={curId}
                    onChange={(e) => onEquipChip(floor.id as UndergroundFloorId, slotIdx, e.target.value)}
                  >
                    <option value="">
                      {isEn ? `Chip Slot ${slotIdx + 1} (Empty)` : `芯片槽 ${slotIdx + 1}（空）`}
                    </option>
                    {ownedChips.map((c) => {
                      const cht = chipText(c);
                      return (
                        <option key={c.id} value={c.id}>
                          [{c.rarity}] {cht.name} Lv.{c.level}
                        </option>
                      );
                    })}
                  </select>
                );
              })}
            </div>
            <button
              type="button"
              className={`action-btn ${slotsFull ? "is-ghost" : "is-cyan"} inspector-auto-equip-btn`}
              data-insp-auto-equip={floor.id}
              disabled={ownedChips.length === 0 || busyAction}
              title={t("自动装入本层最优芯片组合", "Auto-equip optimal chips for this floor")}
              onClick={(e: MouseEvent<HTMLButtonElement>) =>
                onAutoEquipChips(floor.id as UndergroundFloorId, e.currentTarget)
              }
            >
              <BunkerIcon name="bolt" size={14} />
              <span>{slotsFull ? t("优化槽位", "Optimize") : t("一键放入", "Auto-Slot")}</span>
            </button>
          </div>
        </div>
        );
      })()}

      {/* Zone 4: Single Primary CTA + Active Build Queue Controls */}
      {floor.activeJob ? (
        <div className="inspector-job-box" data-insp-active-job={floor.activeJob.id}>
          <div className="inspector-leap-meta">
            <strong style={{ color: floor.activeJob.freeFinish ? "var(--ui-state-ok)" : "var(--ui-accent-gold-strong)" }}>
              {isEn
                ? `Building Lv.${floor.activeJob.targetLevel}`
                : `正在施工 Lv.${floor.activeJob.targetLevel}`}
            </strong>
            <span>{fmtCompactDuration(floor.activeJob.remainingSec, isEn)} · {floor.activeJob.progressPct}%</span>
          </div>
          <div className="hairline-bar">
            <div className="hairline-fill" style={{ width: `${floor.activeJob.progressPct}%` }} />
          </div>
          {onSpeedupJob && (
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              {floor.activeJob.freeFinish ? (
                <button
                  type="button"
                  className="action-btn is-gold is-sm"
                  style={{ flex: 1 }}
                  data-insp-free-finish={floor.activeJob.id}
                  disabled={busyAction}
                  onClick={() => onSpeedupJob(floor.activeJob!.id, "free")}
                >
                  <BunkerIcon name="bolt" size={13} />
                  <span>{t("免费秒完 (≤5分)", "Free Finish")}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`action-btn is-sm ${(appData.bunker.engineeringQueue?.speedupSeconds ?? 0) > 0 ? "is-cyan" : "is-ghost"}`}
                  style={{ flex: 1 }}
                  data-insp-speedup={floor.activeJob.id}
                  disabled={busyAction || (appData.bunker.engineeringQueue?.speedupSeconds ?? 0) <= 0}
                  onClick={() => onSpeedupJob(floor.activeJob!.id, "speedup")}
                >
                  <BunkerIcon name="bolt" size={13} />
                  <span>
                    {(appData.bunker.engineeringQueue?.speedupSeconds ?? 0) > 0
                      ? isEn
                        ? `Compute Speedup (${fmtCompactDuration(appData.bunker.engineeringQueue!.speedupSeconds, true)})`
                        : `算力加速（存 ${fmtCompactDuration(appData.bunker.engineeringQueue!.speedupSeconds)}）`
                      : t("调 API 攒算力加速", "Use API for Speedup")}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : !floor.unlocked ? (
        eraLocked ? (
          <button type="button" className="action-btn is-cyan" data-do-era-gate={floor.id} onClick={onOpenPrestige}>
            <BunkerIcon name="spark" size={14} />
            <span>{isEn ? `Era ${floor.minEra} Required` : `需纪元 ${floor.minEra} 解锁`}</span>
          </button>
        ) : (
          <button
            type="button"
            className="action-btn is-gold"
            data-do-unlock={floor.id}
            disabled={!canUnlock}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onUnlock(floor.id, e.currentTarget)}
          >
            <BunkerIcon name="pickaxe" size={14} />
            <span>
              {pts >= floor.discountedUnlockCost
                ? isEn
                  ? `Dig ${fl.code} · ${floor.discountedUnlockCost} TC${floor.nextBuildSec ? ` (${fmtCompactDuration(floor.nextBuildSec, true)})` : ""}`
                  : `排程开挖 ${fl.code} · ${floor.discountedUnlockCost} 词元币${floor.nextBuildSec ? ` (${fmtCompactDuration(floor.nextBuildSec)})` : ""}`
                : isEn
                  ? `Need ${floor.discountedUnlockCost} TC`
                  : `需 ${floor.discountedUnlockCost} 词元币`}
            </span>
          </button>
        )
      ) : floor.nextUpgradeCost !== null ? (
        <button
          type="button"
          className="action-btn is-gold"
          data-do-upgrade={floor.id}
          disabled={!canUpgrade}
          onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgrade(floor.id, e.currentTarget)}
        >
          <BunkerIcon name="upgrade" size={14} />
          <span>
            {pts >= floor.nextUpgradeCost
              ? isEn
                ? `Upgrade Lv.${floor.level + 1} · ${floor.nextUpgradeCost} TC${floor.nextBuildSec ? ` (${fmtCompactDuration(floor.nextBuildSec, true)})` : ""}`
                : `排程升级 Lv.${floor.level + 1} · ${floor.nextUpgradeCost} 词元币${floor.nextBuildSec ? ` (${fmtCompactDuration(floor.nextBuildSec)})` : ""}`
              : isEn
                ? `Need ${floor.nextUpgradeCost} TC`
                : `需 ${floor.nextUpgradeCost} 词元币`}
          </span>
        </button>
      ) : (
        <button type="button" className="action-btn is-cyan" disabled>
          <BunkerIcon name="spark" size={14} />
          <span>{isEn ? `MAX Lv.${floor.maxLevel}` : `已满级 Lv.${floor.maxLevel}`}</span>
        </button>
      )}

      {floor.id === "b3" && floor.unlocked && (
        <button type="button" className="action-btn is-ghost is-sm" style={{ width: "100%" }} data-insp-gacha onClick={() => onOpenPanel("gacha")}>
          <BunkerIcon name="gacha" size={13} />
          <span>{t("打开 B3 幸运扭蛋机", "Open B3 Gacha")}</span>
        </button>
      )}
    </aside>
  );
}
