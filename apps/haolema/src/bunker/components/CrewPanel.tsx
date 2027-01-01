import { useMemo, useState, type MouseEvent } from "react";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, BunkerRankingSnapshot, ChipSetId, UndergroundFloorId } from "../types";
import {
  POWER_RANK_ORDER,
  chipRankForItem,
  computeBunkerCultivationSummary,
  crewRankForStars,
  vipRankForAffinity,
  type BunkerRulesResolved,
  type CrewTab,
} from "../utils";
import { BunkerIcon, ItemArt } from "./BunkerIcon";
import { SpringSegmentedControl } from "./KineticWidgets";

export function CrewPanel({
  data,
  ranking,
  tab,
  rules,
  lastFlashKey,
  resolveAssetUrl,
  onTabChange,
  onOpenBuild,
  onRecruitCrew,
  onAssignCrew,
  onAutoAssignCrew,
  onStarUpCrew,
  onUpgradeChip,
  onForgeChip,
  onForgeChipsBatch,
  onAutoEquipAllChips,
  onGiftVip,
  onSummonVip,
  onBatchInviteVip,
  onSetAdvisorVip,
  onStartExpedition,
  onClaimExpedition,
  onClaimAllExpeditions,
}: {
  data: BunkerAppData;
  ranking: BunkerRankingSnapshot | null;
  tab: CrewTab;
  rules: BunkerRulesResolved;
  lastFlashKey: string;
  resolveAssetUrl: (rel: string) => string;
  onTabChange: (tab: CrewTab) => void;
  onOpenBuild: () => void;
  onRecruitCrew: (crewId: string, anchor: HTMLElement) => void;
  onAssignCrew: (crewId: string, floorId: UndergroundFloorId | "") => void;
  onAutoAssignCrew: (anchor: HTMLElement) => void;
  onStarUpCrew: (crewId: string, anchor: HTMLElement) => void;
  onUpgradeChip: (chipId: string, anchor: HTMLElement) => void;
  onForgeChip: (chipId: string, anchor: HTMLElement) => void;
  onForgeChipsBatch: (opts: { setId?: ChipSetId | ""; includeSsr?: boolean }, anchor: HTMLElement) => void;
  onAutoEquipAllChips: (anchor: HTMLElement) => void;
  onGiftVip: (vipId: string, anchor: HTMLElement) => void;
  onSummonVip: (vipId: string) => void;
  onBatchInviteVip: (vipId: string, count: number, anchor: HTMLElement) => void;
  onSetAdvisorVip: (vipId: string, anchor: HTMLElement) => void;
  onStartExpedition: (missionId: string, crewId: string, anchor: HTMLElement) => void;
  onClaimExpedition: (expId: string, anchor: HTMLElement) => void;
  onClaimAllExpeditions: (anchor: HTMLElement) => void;
}) {
  const { t, isEn, fmtDur, crewText, synergyText, chipText, chipSetText, vipText, expeditionText, crewNameById } =
    useBunkerI18n();
  const [selectedExpCrew, setSelectedExpCrew] = useState<Record<string, string>>({});
  const [batchBusyId, setBatchBusyId] = useState("");
  const [includeSsrForge, setIncludeSsrForge] = useState(false);
  const [rankDrawerOpen, setRankDrawerOpen] = useState(false);
  const [showAllSynergies, setShowAllSynergies] = useState(false);

  const b = data.bunker;
  const cult = useMemo(() => computeBunkerCultivationSummary(data), [data]);
  const unlockedFloors = b.floors.filter((f) => f.unlocked && f.id !== "surface");
  const exp = b.expeditions;
  const idleCrew = b.crew.filter((c) => c.owned && !c.onExpedition);
  const ownedCrewCount = b.crew.filter((c) => c.owned).length;
  const activeSynCount = b.synergies.filter((s) => s.active).length;
  const hasAnyOwnedChip = b.chips.some((c) => c.owned);
  const favVip = ranking?.favoriteVipId ? b.vips.find((x) => x.id === ranking.favoriteVipId) : null;
  const favVipName = favVip ? vipText(favVip).name : "";

  const forgeableBySet = useMemo(() => {
    const counts: Record<string, number> = { all: 0, cryo: 0, slacker: 0, singularity: 0 };
    for (const ch of b.chips) {
      if (!ch.owned) continue;
      if (ch.rarity === "SSR") {
        if (!includeSsrForge || ch.count < 5) continue;
        const pairs = Math.floor((ch.count - 1) / 4);
        counts.all += pairs;
        counts[ch.setId] = (counts[ch.setId] || 0) + pairs;
      } else if (ch.count >= 3) {
        const pairs = Math.floor((ch.count - 1) / 2);
        counts.all += pairs;
        counts[ch.setId] = (counts[ch.setId] || 0) + pairs;
      }
    }
    return counts;
  }, [b.chips, includeSsrForge]);

  const curRankIdx = POWER_RANK_ORDER.indexOf(cult.overall.tier);
  const visibleSynergies = showAllSynergies ? b.synergies : b.synergies.filter((s) => s.active);

  return (
    <>
      <div className="panel-toolbar">
        <SpringSegmentedControl<CrewTab>
          id="crew"
          value={tab}
          onChange={onTabChange}
          options={[
            { value: "roster", label: <><BunkerIcon name="crew" size={13} /><span>{t("小马", "Crew")} ({b.codex.crewCollected}/{b.codex.crewTotal})</span></>, dataAttr: { "data-ctab": "roster" } },
            { value: "chips", label: <><BunkerIcon name="chip" size={13} /><span>{t("芯片", "Chips")} ({b.codex.chipsCollected}/{b.codex.chipsTotal})</span></>, dataAttr: { "data-ctab": "chips" } },
            { value: "vips", label: <><BunkerIcon name="spark" size={13} /><span>{t("天团", "Squad")} ({b.vipInvites})</span></>, dataAttr: { "data-ctab": "vips" } },
            { value: "expeditions", label: <><BunkerIcon name="pickaxe" size={13} /><span>{t("远征", "Exps")} ({exp.active.length}/{exp.maxSlots})</span></>, dataAttr: { "data-ctab": "expeditions" } },
          ]}
        />
      </div>

      {/* Compact 1-Row Rank Strip + Expandable C -> EX Ladder & 4-Pillar Drawer */}
      <div className={`cultivation-strip craft-surface${rankDrawerOpen ? " is-open" : ""}`} data-cultivation-strip>
        <button
          type="button"
          className="cult-strip-toggle"
          aria-expanded={rankDrawerOpen}
          data-cult-toggle
          onClick={() => setRankDrawerOpen((v) => !v)}
        >
          <span className={`rank-badge is-${cult.overall.tier.toLowerCase()}`}>{cult.overall.tier}</span>
          <span className="cult-strip-main">
            <strong>{isEn ? `Power ${cult.overall.score}` : `综合战力 ${cult.overall.score}`}</strong>
            <span className="cult-strip-sub">
              {cult.overall.nextTier
                ? isEn
                  ? `${cult.overall.missingScore} to ${cult.overall.nextTier}`
                  : `距 ${cult.overall.nextTier} 级差 ${cult.overall.missingScore}`
                : t("EX 巅峰满阶", "EX Apex")}
            </span>
          </span>
          <span className="cult-strip-bar" aria-hidden="true">
            <span className="cult-strip-bar-fill" style={{ width: `${cult.overall.progressPct}%` }} />
          </span>
          <span className="cult-strip-chevron">
            <BunkerIcon name={rankDrawerOpen ? "chevronUp" : "chevronDown"} size={14} />
          </span>
        </button>

        {rankDrawerOpen && (
          <div className="cult-strip-drawer modal-pane-enter">
            <div className="rank-ladder-rail" aria-label={t("C 至 EX 跃升阶梯", "C to EX Rank Ladder")}>
              {POWER_RANK_ORDER.map((rk, idx) => (
                <span
                  key={rk}
                  className={`rank-ladder-step${idx === curRankIdx ? ` is-current is-${rk.toLowerCase()}` : idx < curRankIdx ? " is-passed" : ""}`}
                >
                  {rk}
                </span>
              ))}
            </div>
            <div className="cultivation-pillars">
              {(
                [
                  { key: "infra", tabKey: null, label: t("基建", "Infra"), p: cult.pillars.infra, onClick: onOpenBuild },
                  { key: "crew", tabKey: "roster", label: t("小马", "Crew"), p: cult.pillars.crew, onClick: () => onTabChange("roster") },
                  { key: "chips", tabKey: "chips", label: t("芯片", "Chips"), p: cult.pillars.chips, onClick: () => onTabChange("chips") },
                  { key: "squad", tabKey: "vips", label: t("天团", "Squad"), p: cult.pillars.squad, onClick: () => onTabChange("vips") },
                ] as const
              ).map((item) => {
                const isTabActive = item.tabKey === tab;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`pillar-mini-card${isTabActive ? " is-active-tab" : ""}`}
                    onClick={item.onClick}
                  >
                    <div className="pillar-mini-head">
                      <span>{item.label}</span>
                      <span className={`rank-badge is-${item.p.tier.toLowerCase()}`}>{item.p.tier}</span>
                    </div>
                    <div className="pillar-mini-sub">{isEn ? item.p.detailEn : item.p.detailZh}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* TAB 1: Crew Roster + Compact Collapsible Synergy Strip */}
      {tab === "roster" && (
        <div key="crew:roster" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="qol-action-strip">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="row-title">
                <span>{t("羁绊共鸣", "Synergies")} {activeSynCount}/{b.synergies.length}</span>
                <button
                  type="button"
                  className="micro-pill is-link"
                  data-synergy-toggle
                  onClick={() => setShowAllSynergies((v) => !v)}
                >
                  {showAllSynergies
                    ? t("收起未激活", "Hide Locked")
                    : t(`查看全部 (${b.synergies.length})`, `All (${b.synergies.length})`)}
                </button>
              </div>
              {visibleSynergies.length > 0 ? (
                <div className="synergy-pill-row">
                  {visibleSynergies.map((syn) => {
                    const st = synergyText(syn);
                    return (
                      <span
                        key={syn.id}
                        className={`micro-pill${syn.active ? " is-ok" : ""}`}
                        title={`${st.crewNames[0]} + ${st.crewNames[1]} · ${st.desc}`}
                      >
                        {syn.active ? <BunkerIcon name="check" size={12} /> : null}{st.name}
                      </span>
                    );
                  })}
                </div>
              ) : (
                <div className="row-meta">
                  {t("招募并派驻成对搭档小马即可激活额外产速羁绊", "Recruit & deploy paired crew to activate synergy bonuses")}
                </div>
              )}
            </div>
            <button
              type="button"
              className="action-btn is-gold is-sm"
              data-crew-auto-assign
              disabled={ownedCrewCount === 0}
              onClick={(e: MouseEvent<HTMLButtonElement>) => onAutoAssignCrew(e.currentTarget)}
            >
              <BunkerIcon name="bolt" size={13} />
              <span>{t("一键最优派驻", "Auto-Assign")}</span>
            </button>
          </div>

          <div className="grouped-list">
            {b.crew.map((c) => {
              const ct = crewText(c);
              const rank = crewRankForStars(c.stars, c.owned);
              const canStar = Boolean(c.owned && c.nextStarShards !== null && c.shards >= c.nextStarShards);
              const starPct = c.nextStarShards ? Math.min(100, Math.round((c.shards / c.nextStarShards) * 100)) : 100;
              return (
                <div
                  key={c.id}
                  className={`grouped-row${c.resonating || canStar ? " is-highlight" : ""}${lastFlashKey === `crew:${c.id}` ? " is-just-upgraded" : ""}`}
                  data-flash-key={`crew:${c.id}`}
                >
                  <div style={{ minWidth: 0, display: "flex", gap: 10, alignItems: "center" }}>
                    <span className={`crew-avatar-frame${c.owned ? "" : " is-locked"}`}>
                      <img
                        src={resolveAssetUrl(`bunker-aaa/crew/${c.id}.webp`)}
                        alt={ct.name}
                        width={44}
                        height={44}
                        loading="lazy"
                      />
                    </span>
                    <div style={{ minWidth: 0 }}>
                    <div className="row-title">
                      <span className={`rank-badge is-${rank.toLowerCase()}`}>{rank}</span>
                      <span>{ct.name}</span>
                      <span className="row-lv-tag">
                        {c.owned ? <><BunkerIcon name="star" size={12} /> {c.stars}/5</> : t("未招募", "Locked")}
                      </span>
                      {c.onExpedition && <span className="tier-pill is-t2">{t("远征", "Mission")}</span>}
                    </div>
                    <div className="row-meta row-meta-tokens">
                      <span>{t("专精", "Spec")} {c.specialtyFloor.toUpperCase()}</span>
                      <span>· +{c.owned ? c.powerPct : c.specialtyBonus}%{c.resonating ? t(" 共鸣", " Sync") : ""}</span>
                      {c.owned && c.nextStarShards !== null && (
                        <span>· {t("碎片", "Shards")} {c.shards}/{c.nextStarShards}</span>
                      )}
                    </div>
                    {c.owned && (
                      <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 220 }}>
                        <div className="hairline-fill" style={{ width: `${starPct}%` }} />
                      </div>
                    )}
                    </div>
                  </div>
                  <div>
                    {!c.owned ? (
                      <button
                        type="button"
                        className="action-btn is-tonal is-sm"
                        data-crew-recruit={c.id}
                        disabled={data.points < c.recruitCost}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onRecruitCrew(c.id, e.currentTarget)}
                      >
                        {t("招募", "Recruit")} ({c.recruitCost})
                      </button>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                        <select
                          className="slot-select"
                          data-crew-assign={c.id}
                          aria-label={isEn ? `Assign ${ct.name}` : `指派 ${ct.name}`}
                          value={c.assignedFloor || ""}
                          onChange={(e) => onAssignCrew(c.id, e.target.value as UndergroundFloorId | "")}
                        >
                          <option value="">{t("待命", "Idle")}</option>
                          {unlockedFloors.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.code}{f.id === c.specialtyFloor || c.id === "star_admiral" ? t(" 专精", " Spec") : ""}
                            </option>
                          ))}
                        </select>
                        {c.nextStarShards !== null ? (
                          <button
                            type="button"
                            className={`action-btn is-sm crew-star-slot ${canStar ? "is-tonal" : "is-ghost"}`}
                            data-crew-star={c.id}
                            disabled={!canStar}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => onStarUpCrew(c.id, e.currentTarget)}
                          >
                            {t("升星", "Star")} {c.shards}/{c.nextStarShards}
                          </button>
                        ) : (
                          <span className="row-max-label crew-star-slot is-max-star"><BunkerIcon name="star" size={12} /> {t("满星 5", "MAX 5")}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Chips & Set Resonance (Promoted into Main Cultivation Hub!) */}
      {tab === "chips" && (
        <div key="crew:chips" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="chip-forge-bar">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row-title">
                <span>{t("芯片配装与级联重铸", "Chip Loadout & Cascade Forge")}</span>
              </div>
              <label className="chip-forge-toggle">
                <input
                  type="checkbox"
                  checked={includeSsrForge}
                  data-forge-include-ssr
                  onChange={(e) => setIncludeSsrForge(e.target.checked)}
                />
                <span>{t("富余 SSR (≥5，4合1，每周限3核) 熔铸星核", "Melt surplus SSR (≥5, 4→1 Core, max 3/wk)")}</span>
              </label>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="action-btn is-gold is-sm"
                data-chip-auto-equip-all
                disabled={!hasAnyOwnedChip}
                onClick={(e: MouseEvent<HTMLButtonElement>) => onAutoEquipAllChips(e.currentTarget)}
              >
                <BunkerIcon name="spark" size={13} />
                <span>{t("全堡一键配装", "Auto-Equip All")}</span>
              </button>
              <button
                type="button"
                className="action-btn is-cyan is-sm"
                data-chip-forge-all
                disabled={forgeableBySet.all <= 0}
                onClick={(e: MouseEvent<HTMLButtonElement>) =>
                  onForgeChipsBatch({ setId: "", includeSsr: includeSsrForge }, e.currentTarget)
                }
              >
                <BunkerIcon name="bolt" size={13} />
                <span>
                  {forgeableBySet.all > 0
                    ? isEn
                      ? `Forge All (${forgeableBySet.all})`
                      : `一键重铸 (${forgeableBySet.all})`
                    : t("无富余", "No Surplus")}
                </span>
              </button>
            </div>
          </div>

          <div className="chip-set-grid">
            {b.chipSets.map((cs) => {
              const cst = chipSetText(cs);
              const setForge = forgeableBySet[cs.id] || 0;
              return (
                <div key={cs.id} className={`chip-set-card${cs.tier4Active ? " is-full" : cs.tier2Active ? " is-active" : ""}`}>
                  <div className="chip-set-head">
                    <strong>{cst.name}</strong>
                    <span className="row-lv-tag">{cs.equippedCount}/4</span>
                  </div>
                  <div className="chip-set-meta">{cst.bonusSummary.replace(/\s+([+-]\d)/g, "\u00A0$1")}</div>
                  {setForge > 0 && (
                    <button
                      type="button"
                      className="action-btn is-cyan is-sm"
                      style={{ marginTop: 6, width: "100%" }}
                      data-chip-forge-set={cs.id}
                      onClick={(e: MouseEvent<HTMLButtonElement>) =>
                        onForgeChipsBatch({ setId: cs.id, includeSsr: includeSsrForge }, e.currentTarget)
                      }
                    >
                      {isEn ? `Forge (${setForge})` : `重铸 (${setForge})`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grouped-list">
            {b.chips.map((ch) => {
              const cht = chipText(ch);
              const rank = chipRankForItem(ch.rarity, ch.level, ch.owned);
              const lvPct = ch.owned ? Math.min(100, Math.round((ch.level / Math.max(1, ch.maxLevel)) * 100)) : 0;
              return (
                <div
                  key={ch.id}
                  className={`grouped-row${ch.equippedOn.length > 0 ? " is-highlight" : ""}${lastFlashKey === `chip:${ch.id}` ? " is-just-upgraded" : ""}`}
                  data-flash-key={`chip:${ch.id}`}
                >
                  <div style={{ minWidth: 0, display: "flex", gap: 10, alignItems: "center" }}>
                    <ItemArt rel={`bunker-aaa/items/chip-${ch.id}.webp`} size={36} dim={!ch.owned} />
                    <div style={{ minWidth: 0 }}>
                    <div className="row-title">
                      <span className={`rank-badge is-${rank.toLowerCase()}`}>{rank}</span>
                      <span>{cht.name}</span>
                      <span className="row-lv-tag">
                        {ch.owned ? `Lv.${ch.level}/${ch.maxLevel} · ×${ch.count}` : t("未拥有", "Locked")}
                      </span>
                    </div>
                    <div className="row-meta row-meta-tokens">
                      <span>{cht.effectLabel}</span>
                      <span>· {cht.setName}</span>
                      {ch.equippedOn.length > 0 && (
                        <span>· {ch.equippedOn.map((e) => e.floorId.toUpperCase()).join("/")}</span>
                      )}
                    </div>
                    {ch.owned && (
                      <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 220 }}>
                        <div className="hairline-fill" style={{ width: `${lvPct}%` }} />
                      </div>
                    )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {ch.owned && (ch.rarity === "SSR" ? ch.count >= 5 : ch.count >= 3) && (
                      <button
                        type="button"
                        className="action-btn is-cyan is-sm"
                        data-chip-forge={ch.id}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onForgeChip(ch.id, e.currentTarget)}
                      >
                        {ch.rarity === "SSR" ? t("熔核", "Melt") : t("重铸", "Forge")}
                      </button>
                    )}
                    {!ch.owned ? (
                      <span className="row-locked-pill">{t("扭蛋获取", "Gacha")}</span>
                    ) : ch.upgradeCost !== null ? (
                      <button
                        type="button"
                        className="action-btn is-tonal is-sm"
                        data-chip-up={ch.id}
                        disabled={data.points < ch.upgradeCost}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeChip(ch.id, e.currentTarget)}
                      >
                        {isEn ? `Lv.${ch.level + 1} (${ch.upgradeCost})` : `Lv.${ch.level + 1} (${ch.upgradeCost})`}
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

      {/* TAB 3: AI Squad Bonds & Chief Advisor */}
      {tab === "vips" && (
        <div key="crew:vips" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="qol-action-strip">
            <div className="row-title" style={{ gap: 8 }}>
              <span className="floor-code">{isEn ? `${b.vipInvites} Invites` : `邀请函 ${b.vipInvites}`}</span>
              <span className="row-lv-tag">{isEn ? `Treats ${b.vipGiftsToday}/${b.maxDailyVipGifts}` : `投喂 ${b.vipGiftsToday}/${b.maxDailyVipGifts}`}</span>
              {favVip && (
                <span className="tier-pill is-t3">
                  {isEn ? `Top Model · ${favVipName} +50%` : `主力模型 · ${favVipName} +50%`}
                </span>
              )}
            </div>
          </div>

          <div className="grouped-list">
            {b.vips.map((v) => {
              const vt = vipText(v);
              const rank = vipRankForAffinity(v.affinityLevel);
              const maxBatch = Math.min(b.vipInvites, rules.vipMaxBatchInvite);
              const affPct = Math.min(100, Math.round((v.affinityLevel / 10) * 100));
              return (
                <div
                  key={v.id}
                  className={`vip-card${v.isAdvisor || v.id === ranking?.favoriteVipId ? " is-highlight" : ""}${lastFlashKey === `vip:${v.id}` ? " is-just-upgraded" : ""}`}
                  data-flash-key={`vip:${v.id}`}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
                    <img
                      src={resolveAssetUrl(`bunker-aaa/troupe/${v.id}.webp`)}
                      alt={vt.name}
                      className="vip-avatar"
                      style={{ borderColor: v.accentColor }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="row-title">
                        <span className={`rank-badge is-${rank.toLowerCase()}`}>{rank}</span>
                        <span style={{ color: v.accentColor, fontWeight: 600 }}>{vt.name}</span>
                        <span className="row-lv-tag">Lv.{v.affinityLevel}/10</span>
                        {v.isAdvisor ? (
                          <span className="tier-pill is-t2">{t("首席顾问", "Advisor")}</span>
                        ) : !v.canSignAdvisor ? (
                          <span className="row-lv-tag">{t("· Lv.3 解锁顾问", "· Advisor @Lv.3")}</span>
                        ) : null}
                      </div>
                      <div className="row-meta">{vt.advisorPassive}</div>
                      <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 220 }}>
                        <div className="hairline-fill" style={{ width: `${affPct}%` }} />
                      </div>
                    </div>
                  </div>
                  <div className="vip-actions-col">
                    <div style={{ display: "flex", gap: 5 }}>
                      <button
                        type="button"
                        className="action-btn is-ghost is-sm"
                        data-vip-gift={v.id}
                        disabled={b.vipGiftsToday >= b.maxDailyVipGifts || data.points < b.vipGiftCost}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onGiftVip(v.id, e.currentTarget)}
                      >
                        {b.vipGiftsToday >= b.maxDailyVipGifts ? t("已满", "Max") : `${vt.favShort} (${b.vipGiftCost})`}
                      </button>
                      <button
                        type="button"
                        className="action-btn is-tonal is-sm"
                        data-vip-summon={v.id}
                        disabled={b.vipInvites <= 0}
                        onClick={() => onSummonVip(v.id)}
                      >
                        {t("邀请", "Invite")}
                      </button>
                      {b.vipInvites >= 2 && maxBatch >= 2 && (
                        <button
                          type="button"
                          className="action-btn is-cyan is-sm"
                          data-vip-batch={v.id}
                          data-count={String(maxBatch)}
                          title={isEn ? `Batch invite ×${maxBatch} (daily cap 10)` : `批量一键邀请 ×${maxBatch}（每日上限 10 次）`}
                          disabled={batchBusyId === v.id}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            setBatchBusyId(v.id);
                            onBatchInviteVip(v.id, maxBatch, e.currentTarget);
                            window.setTimeout(() => setBatchBusyId(""), 350);
                          }}
                        >
                          ×{maxBatch}
                        </button>
                      )}
                    </div>
                    {(v.isAdvisor || v.canSignAdvisor) && (
                      <button
                        type="button"
                        className={`action-btn is-sm ${v.isAdvisor ? "is-cyan" : "is-tonal"}`}
                        style={{ width: "100%" }}
                        data-vip-advisor={v.id}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onSetAdvisorVip(v.id, e.currentTarget)}
                      >
                        {v.isAdvisor ? t("卸任顾问", "Unassign") : t("签约 B1 顾问", "Sign Advisor")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: Expeditions */}
      {tab === "expeditions" && (
        <div key="crew:expeditions" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="qol-action-strip">
            <div className="row-title">
              <span>{t("远征队列", "Active Missions")} {exp.active.length}/{exp.maxSlots}</span>
              <span className="row-lv-tag">{t("大成功率 = 星级×14%（上限 75%，大成功 1.5x 战利品）", "Great-success = stars×14% (cap 75%, 1.5× loot)")}</span>
            </div>
            {exp.readyCount > 0 && (
              <button
                type="button"
                className="action-btn is-gold is-sm"
                data-exp-claim-all
                onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAllExpeditions(e.currentTarget)}
              >
                <BunkerIcon name="spark" size={13} />
                <span>{isEn ? `Claim All (${exp.readyCount})` : `一键全收 (${exp.readyCount})`}</span>
              </button>
            )}
          </div>

          {exp.active.length > 0 && (
            <div className="grouped-list">
              {exp.active.map((a) => {
                const mDef = exp.catalog.find((x) => x.id === a.missionId);
                const mt = mDef ? expeditionText(mDef) : { name: a.missionName };
                return (
                  <div key={a.id} className={`grouped-row${a.ready ? " is-highlight" : ""}`}>
                    <div>
                      <div className="row-title">
                        <span className="floor-code">{crewNameById(a.crewId, a.crewName)}</span>
                        <span>{mt.name}</span>
                      </div>
                      <div className="row-meta">
                        {a.ready ? t("已返航，可开启战利品", "Ready to claim") : `${t("剩余", "ETA")} ${fmtDur(a.remainingSec)}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`action-btn is-sm ${a.ready ? "is-tonal" : "is-ghost"}`}
                      data-exp-claim={a.id}
                      disabled={!a.ready}
                      onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimExpedition(a.id, e.currentTarget)}
                    >
                      {a.ready ? t("领取", "Claim") : fmtDur(a.remainingSec)}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grouped-list">
            {exp.catalog.map((m) => {
              const mt = expeditionText(m);
              const canStart = exp.active.length < exp.maxSlots && idleCrew.length > 0;
              const pickedCrewId =
                idleCrew.find((c) => c.id === selectedExpCrew[m.id])?.id ?? idleCrew[0]?.id ?? "";
              return (
                <div key={m.id} className="grouped-row">
                  <div>
                    <div className="row-title">
                      <span className="floor-code">{mt.durationLabel}</span>
                      <span>{mt.name}</span>
                    </div>
                    <div className="row-meta">{mt.summary}</div>
                    <div className="row-meta">{(() => { const picked = idleCrew.find((c) => c.id === pickedCrewId); const rate = picked ? Math.min(75, picked.stars * 14) : 0; return t(`预计大成功 ${rate}%`, `Est. great-success ${rate}%`); })()}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <select
                      className="slot-select"
                      data-exp-crew={m.id}
                      disabled={!canStart}
                      value={pickedCrewId}
                      onChange={(e) => setSelectedExpCrew((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    >
                      {idleCrew.length > 0 ? (
                        idleCrew.map((c) => {
                          const ct = crewText(c);
                          return (
                            <option key={c.id} value={c.id}>
                              {ct.name} {isEn ? `${c.stars}-star` : `${c.stars}星`}
                            </option>
                          );
                        })
                      ) : (
                        <option value="">{t("无空闲", "None")}</option>
                      )}
                    </select>
                    <button
                      type="button"
                      className="action-btn is-tonal is-sm"
                      data-exp-start={m.id}
                      disabled={!canStart || !pickedCrewId}
                      onClick={(e: MouseEvent<HTMLButtonElement>) => onStartExpedition(m.id, pickedCrewId, e.currentTarget)}
                    >
                      {t("派遣", "Send")}
                    </button>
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
