import { useMemo, useState, type MouseEvent } from "react";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, BunkerRankingSnapshot, ChipSetId, UndergroundFloorId } from "../types";
import { fmtCompactDuration } from "../v2Helpers";
import {
  POWER_RANK_ORDER,
  chipRankForItem,
  computeBunkerCultivationSummary,
  computeEmpireProgress,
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
  onTrainCrew,
  onJumpToMaterial,
  onSpeedupJob,
  onUpgradeChip,
  onDismantleChip,
  onForgeChip,
  onForgeChipsBatch,
  onAutoEquipAllChips,
  onGiftVip,
  onSummonVip,
  onBatchInviteVip,
  onSetAdvisorVip,
  onBreakthroughVip,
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
  onTrainCrew?: (crewId: string, steps: number, anchor: HTMLElement) => void;
  onJumpToMaterial?: (matKey: string) => void;
  onSpeedupJob?: (jobId: string, mode: "free" | "speedup") => void;
  onUpgradeChip: (chipId: string, anchor: HTMLElement) => void;
  onDismantleChip?: (chipId: string, batchAll: boolean, anchor: HTMLElement) => void;
  onForgeChip: (chipId: string, anchor: HTMLElement) => void;
  onForgeChipsBatch: (opts: { setId?: ChipSetId | ""; includeSsr?: boolean }, anchor: HTMLElement) => void;
  onAutoEquipAllChips: (anchor: HTMLElement) => void;
  onGiftVip: (vipId: string, anchor: HTMLElement) => void;
  onSummonVip: (vipId: string) => void;
  onBatchInviteVip: (vipId: string, count: number, anchor: HTMLElement) => void;
  onSetAdvisorVip: (vipId: string, anchor: HTMLElement) => void;
  onBreakthroughVip?: (vipId: string, anchor: HTMLElement) => void;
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
  const mats = b.materials;
  const speedupSec = b.engineeringQueue?.speedupSeconds ?? 0;
  const cult = useMemo(() => computeBunkerCultivationSummary(data), [data]);
  const empireProg = useMemo(() => computeEmpireProgress(data), [data]);
  const unlockedFloors = b.floors.filter((f) => f.unlocked && f.id !== "surface");
  const exp = b.expeditions;
  const idleCrew = b.crew.filter((c) => c.owned && !c.onExpedition);
  const ownedCrewCount = b.crew.filter((c) => c.owned).length;
  const activeSynCount = b.synergies.filter((s) => s.active).length;
  const hasAnyOwnedChip = b.chips.some((c) => c.owned);
  const favVip = ranking?.favoriteVipId ? b.vips.find((x) => x.id === ranking.favoriteVipId) : null;
  const favVipName = favVip ? vipText(favVip).name : "";

  const totalSurplusDust = useMemo(() => {
    let sum = 0;
    for (const ch of b.chips) {
      if (ch.owned && ch.count > 1) {
        sum += (ch.count - 1) * (ch.dismantleDust ?? (ch.rarity === "SSR" ? 150 : ch.rarity === "SR" ? 45 : 15));
      }
    }
    return sum;
  }, [b.chips]);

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
            <strong>
              {isEn
                ? `Stage ${empireProg.currentStage.code} ${empireProg.currentStage.nameEn} · Power ${cult.overall.score}`
                : `阶段 ${empireProg.currentStage.code}·${empireProg.currentStage.nameZh} · 综合战力 ${cult.overall.score}`}
            </strong>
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
                  { key: "empire", tabKey: null, label: t("四域", "Realms"), p: cult.pillars.empire, onClick: () => onJumpToMaterial?.("starDust") },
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

      {/* Compact 5-Core Strategic Materials Bar + Star Cores (Click any material to jump to its source) */}
      {mats && (
        <div className="materials-strip" data-materials-strip>
          {(
            [
              { key: "chipDust", label: t("芯片粉尘", "Dust"), val: mats.chipDust, tip: t("分解富余芯片或地堡远征获取，用于强化芯片", "Jump to Chip Dismantle for Dust") },
              { key: "promoBadges", label: t("轨道精材", "Forgings"), val: mats.promoBadges, tip: t("太空站工坊锻造，通用小马升星、芯片突破、舰体升阶与星球占领", "Jump to Station Foundry for Orbit Forgings") },
              { key: "computeBeacons", label: t("深空航标", "Beacons"), val: mats.computeBeacons, tip: t("星舰深空航线掉落，用于 AI 天团突破与星球勘测", "Jump to Starship Voyages for Warp Beacons") },
              { key: "xenoGenes", label: t("异星源质", "Essence"), val: mats.xenoGenes, tip: t("P2–P5 星球直产或太空站工坊提纯，用于 UR/EX 觉醒与高阶舰体", "Jump to Colony/Foundry for Xeno Essence") },
              { key: "gaiaCores", label: t("盖亚源核", "Gaia"), val: mats.gaiaCores, tip: t("P6 盖亚母星终局核心，可在太空站 O6 熔铸奇点星核 + 扭蛋币", "Jump to P6 Gaia / Station O6 Transmute") },
              { key: "starCores", label: t("奇点星核", "Cores"), val: b.prestige.starCores, tip: t("纪元飞升、远征与盖亚熔核获取的终极稀缺核", "Jump to Ascension for Star Cores"), gold: true },
            ] as Array<{ key: string; label: string; val: number; tip: string; gold?: boolean }>
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              className={`mat-chip${item.gold ? " is-gold" : ""}${onJumpToMaterial ? " is-jumpable" : ""}`}
              data-mat-jump={item.key}
              title={item.tip}
              onClick={() => onJumpToMaterial?.(item.key)}
            >
              <span>{item.label}</span>
              <strong>{item.val}</strong>
              {onJumpToMaterial && <span style={{ opacity: 0.55, fontSize: 10 }}>↗</span>}
            </button>
          ))}
        </div>
      )}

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
              const req = c.nextStarReq;
              const trainReq = c.nextTrainReq;
              const crewLv = c.level ?? 1;
              const crewCap = c.levelCap ?? 20;
              const needShards = req?.shards ?? c.nextStarShards;
              const missingBadges = Boolean(req && req.promoBadges > 0 && (mats?.promoBadges ?? 0) < req.promoBadges);
              const missingGenes = Boolean(req && req.xenoGenes > 0 && (mats?.xenoGenes ?? 0) < req.xenoGenes);
              const missingCores = Boolean(req && req.starCores > 0 && b.prestige.starCores < req.starCores);
              const missingTrainDust = Boolean(trainReq?.starDust && (data.starship?.starDust ?? 0) < trainReq.starDust);
              const missingTrainAlloy = Boolean(trainReq?.orbitAlloy && (data.station?.orbitAlloy ?? 0) < trainReq.orbitAlloy);
              const missingTrainHe3 = Boolean(trainReq?.helium3 && (data.colony?.helium3 ?? 0) < trainReq.helium3);
              const canStar = Boolean(
                c.owned &&
                  needShards !== null &&
                  c.shards >= needShards &&
                  (!req || (!missingBadges && !missingGenes && !missingCores)),
              );
              const canTrain = Boolean(
                c.owned &&
                  trainReq &&
                  data.points >= trainReq.points &&
                  !missingTrainDust &&
                  !missingTrainAlloy &&
                  !missingTrainHe3,
              );
              const synthTarget = c.synthShards ?? (c.rarity === "SSR" ? 60 : c.rarity === "SR" ? 30 : 15);
              const starPct = c.owned
                ? needShards
                  ? Math.min(100, Math.round((c.shards / needShards) * 100))
                  : 100
                : Math.min(100, Math.round((c.shards / Math.max(1, synthTarget)) * 100));
              const effRar = c.effectiveRarity ?? c.rarity;
              const reqParts: string[] = [];
              if (req) {
                reqParts.push(`${c.shards}/${req.shards}${t("片", "sh")}`);
                if (req.promoBadges > 0) reqParts.push(`${req.promoBadges}${t("轨道精材", "Forg")}`);
                if (req.xenoGenes > 0) reqParts.push(`${req.xenoGenes}${t("异星源质", "Ess")}`);
                if (req.starCores > 0) reqParts.push(`${req.starCores}${t("星核", "Core")}`);
              }
              const trainCostParts: string[] = [];
              if (trainReq) {
                trainCostParts.push(`${trainReq.points}${t("币", "TC")}`);
                if (trainReq.starDust) trainCostParts.push(`${trainReq.starDust}${t("星尘", "Dust")}`);
                if (trainReq.orbitAlloy) trainCostParts.push(`${trainReq.orbitAlloy}${t("晶圆", "Alloy")}`);
                if (trainReq.helium3) trainCostParts.push(`${trainReq.helium3}${t("氦-3", "He-3")}`);
              }
              return (
                <div
                  key={c.id}
                  className={`grouped-row${c.resonating || canStar || canTrain || c.canSynthesize ? " is-highlight" : ""}${lastFlashKey === `crew:${c.id}` ? " is-just-upgraded" : ""}`}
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
                      <span className={`rarity-tag rarity-${effRar === "UR" ? "SSR" : effRar}`}>{effRar}</span>
                      <span>{ct.name}</span>
                      <span className="row-lv-tag">
                        {c.owned ? <><BunkerIcon name="star" size={12} /> {c.stars}/6</> : t("未拥有", "Locked")}
                      </span>
                      {c.owned && (
                        <span className={`crew-lv-pill${trainReq?.isMilestone ? " is-milestone" : ""}`} data-crew-level={c.id}>
                          Lv.{crewLv}/{crewCap}
                        </span>
                      )}
                      {c.awakened && <span className="tier-pill is-t3">{t("EX觉醒", "EX")}</span>}
                      {c.crossBaseUnlocked && !c.awakened && <span className="tier-pill is-t2">{t("可外派", "Station")}</span>}
                      {c.onExpedition && <span className="tier-pill is-t2">{t("远征", "Mission")}</span>}
                    </div>
                    <div className="row-meta row-meta-tokens">
                      <span>{t("专精", "Spec")} {c.specialtyFloor.toUpperCase()}</span>
                      <span>· +{c.owned ? c.powerPct : c.specialtyBonus}%{c.resonating ? t(" 共鸣", " Sync") : ""}</span>
                    </div>
                    {c.owned && trainReq && (
                      <div className="crew-train-strip">
                        <span className="row-meta" style={{ color: trainReq.isMilestone ? "var(--ui-accent-gold-strong)" : undefined }}>
                          {trainReq.isMilestone
                            ? isEn
                              ? `Lv.${trainReq.targetLevel} Leap (+8%): ${trainCostParts.join(" + ")}`
                              : `Lv.${trainReq.targetLevel} 质变 (+8%)：${trainCostParts.join(" + ")}`
                            : isEn
                              ? `Train +${trainReq.nextGainPct}%: ${trainCostParts.join(" + ")}`
                              : `特训下级 +${trainReq.nextGainPct}%：${trainCostParts.join(" + ")}`}
                        </span>
                        {onJumpToMaterial && missingTrainDust && (
                          <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("starDust")}>
                            {t("缺星尘 → 星舰", "Get Dust →")}
                          </button>
                        )}
                        {onJumpToMaterial && missingTrainAlloy && (
                          <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("orbitAlloy")}>
                            {t("缺晶圆 → 太空站", "Get Alloy →")}
                          </button>
                        )}
                        {onJumpToMaterial && missingTrainHe3 && (
                          <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("helium3")}>
                            {t("缺氦-3 → 殖民", "Get He-3 →")}
                          </button>
                        )}
                      </div>
                    )}
                    {c.owned && c.levelLockedByStar && (
                      <div className="row-meta" style={{ color: "var(--ui-accent-gold-strong)" }}>
                        {isEn
                          ? `Lv.${crewLv} at ${c.stars}★ cap — promote to ${c.stars + 1}★ to unlock higher training`
                          : `已达 ${c.stars}★ 等级上限 Lv.${crewLv} · 晋升 ${c.stars + 1}★ 解锁更高特训`}
                      </div>
                    )}
                    {c.owned && reqParts.length > 0 && (
                      <div className="crew-train-strip" style={{ marginTop: 2 }}>
                        <span className="row-meta">
                          {t("升星需", "Star")}: {reqParts.join(" + ")}
                        </span>
                        {onJumpToMaterial && missingBadges && (
                          <button type="button" className="mat-jump-pill" data-missing-jump="promoBadges" onClick={() => onJumpToMaterial("promoBadges")}>
                            {t("缺轨道精材 → 工坊", "Foundry →")}
                          </button>
                        )}
                        {onJumpToMaterial && missingGenes && (
                          <button type="button" className="mat-jump-pill" data-missing-jump="xenoGenes" onClick={() => onJumpToMaterial("xenoGenes")}>
                            {t("缺异星源质 → 殖民/工坊", "Essence →")}
                          </button>
                        )}
                        {onJumpToMaterial && missingCores && (
                          <button type="button" className="mat-jump-pill" data-missing-jump="starCores" onClick={() => onJumpToMaterial("starCores")}>
                            {t("缺星核 → 飞升", "Cores →")}
                          </button>
                        )}
                      </div>
                    )}
                    {!c.owned && c.recruitCost === 0 && (
                      <div className="row-meta">
                        {t("碎片合成", "Synth")}: {c.shards}/{synthTarget}
                      </div>
                    )}
                    {c.passive2Label && (
                      <div className="row-meta" style={{ color: c.passive2Unlocked ? "var(--ui-accent-cyan)" : "var(--ui-text-muted)" }}>
                        {c.passive2Unlocked ? "★3 " : "☆3 "}
                        {isEn ? (c.passive2LabelEn || c.passive2Label) : c.passive2Label}
                        {c.awakened ? t(" · ★6 全四基地产速 +5%", " · ★6 All-4-Realms +5%") : ""}
                      </div>
                    )}
                    {(c.owned || c.shards > 0) && (
                      <div className="hairline-bar" style={{ marginTop: 5, maxWidth: 220 }}>
                        <div className="hairline-fill" style={{ width: `${starPct}%` }} />
                      </div>
                    )}
                    </div>
                  </div>
                  <div>
                    {!c.owned ? (
                      c.canSynthesize ? (
                        <button
                          type="button"
                          className="action-btn is-gold is-sm"
                          data-crew-recruit={c.id}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => onRecruitCrew(c.id, e.currentTarget)}
                        >
                          {t("碎片合成", "Synthesize")} ({c.shards}/{synthTarget})
                        </button>
                      ) : c.recruitCost > 0 ? (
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
                        <button
                          type="button"
                          className="action-btn is-ghost is-sm"
                          data-crew-recruit={c.id}
                          disabled
                        >
                          {t("碎片", "Shards")} {c.shards}/{synthTarget}
                        </button>
                      )
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", justifyContent: "flex-end" }}>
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
                        {onTrainCrew && trainReq && (
                          <span className="crew-train-btn-group">
                            <button
                              type="button"
                              className={`action-btn is-sm ${canTrain ? (trainReq.isMilestone ? "is-gold" : "is-cyan") : "is-ghost"}`}
                              data-crew-train={c.id}
                              disabled={!canTrain}
                              onClick={(e: MouseEvent<HTMLButtonElement>) => onTrainCrew(c.id, 1, e.currentTarget)}
                            >
                              {trainReq.isMilestone ? t("突破", "Break") : t("特训", "Train")} +1
                            </button>
                            {crewCap - crewLv >= 2 && (
                              <button
                                type="button"
                                className={`action-btn is-sm ${canTrain ? "is-tonal" : "is-ghost"}`}
                                data-crew-train-batch={c.id}
                                disabled={!canTrain}
                                title={t("连续特训最多 +5 级", "Batch train up to +5 levels")}
                                onClick={(e: MouseEvent<HTMLButtonElement>) => onTrainCrew(c.id, 5, e.currentTarget)}
                              >
                                +5
                              </button>
                            )}
                          </span>
                        )}
                        {needShards !== null ? (
                          <button
                            type="button"
                            className={`action-btn is-sm crew-star-slot ${canStar ? (c.stars >= 5 ? "is-gold" : "is-tonal") : "is-ghost"}`}
                            data-crew-star={c.id}
                            disabled={!canStar}
                            onClick={(e: MouseEvent<HTMLButtonElement>) => onStarUpCrew(c.id, e.currentTarget)}
                          >
                            {c.stars >= 5 ? t("EX觉醒", "EX Awaken") : t("晋升", "Star")} {c.stars + 1}★
                          </button>
                        ) : (
                          <span className="row-max-label crew-star-slot is-max-star"><BunkerIcon name="star" size={12} /> {t("EX 满星 6★", "EX MAX 6★")}</span>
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
              {onDismantleChip && (
                <button
                  type="button"
                  className={`action-btn is-sm ${totalSurplusDust > 0 ? "is-tonal" : "is-ghost"}`}
                  data-chip-dismantle-all
                  disabled={totalSurplusDust <= 0}
                  onClick={(e: MouseEvent<HTMLButtonElement>) => onDismantleChip("", true, e.currentTarget)}
                >
                  <BunkerIcon name="pickaxe" size={13} />
                  <span>
                    {totalSurplusDust > 0
                      ? isEn
                        ? `Dust All (+${totalSurplusDust})`
                        : `一键分解 (+${totalSurplusDust}粉尘)`
                      : t("无可分解", "No Surplus")}
                  </span>
                </button>
              )}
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
              const gradeLabel = ch.isUr ? "UR" : (ch.grade ?? rank);
              const lvPct = ch.owned ? Math.min(100, Math.round((ch.level / Math.max(1, ch.maxLevel)) * 100)) : 0;
              const uReq = ch.nextUpgradeReq;
              const canUpgradeChip = Boolean(
                ch.owned &&
                  uReq &&
                  (mats?.chipDust ?? 0) >= uReq.dust &&
                  ch.count - 1 >= uReq.duplicates &&
                  (mats?.promoBadges ?? 0) >= uReq.latticeCores &&
                  (mats?.xenoGenes ?? 0) >= uReq.cryoCrystals &&
                  b.prestige.starCores >= uReq.starCores,
              );
              const reqTags: string[] = [];
              if (uReq) {
                reqTags.push(`${uReq.dust}${t("粉尘", "D")}`);
                if (uReq.duplicates > 0) reqTags.push(`${uReq.duplicates}${t("副本", "Dup")}`);
                if (uReq.latticeCores > 0) reqTags.push(`${uReq.latticeCores}${t("轨道精材", "Forg")}`);
                if (uReq.cryoCrystals > 0) reqTags.push(`${uReq.cryoCrystals}${t("异星源质", "Ess")}`);
                if (uReq.starCores > 0) reqTags.push(`${uReq.starCores}${t("星核", "Core")}`);
              }
              return (
                <div
                  key={ch.id}
                  className={`grouped-row${ch.equippedOn.length > 0 || canUpgradeChip ? " is-highlight" : ""}${lastFlashKey === `chip:${ch.id}` ? " is-just-upgraded" : ""}`}
                  data-flash-key={`chip:${ch.id}`}
                >
                  <div style={{ minWidth: 0, display: "flex", gap: 10, alignItems: "center" }}>
                    <ItemArt rel={`bunker-aaa/items/chip-${ch.id}.webp`} size={36} dim={!ch.owned} />
                    <div style={{ minWidth: 0 }}>
                    <div className="row-title">
                      <span className={`rank-badge is-${rank.toLowerCase()}`}>{gradeLabel}</span>
                      <span>{cht.name}</span>
                      <span className="row-lv-tag">
                        {ch.owned ? `Lv.${ch.level}/${ch.maxLevel} · ×${ch.count}` : t("未拥有", "Locked")}
                      </span>
                      {ch.isUr && <span className="tier-pill is-t3">{t("UR光环+5%", "UR +5%")}</span>}
                    </div>
                    <div className="row-meta row-meta-tokens">
                      <span>{cht.effectLabel}</span>
                      <span>· {cht.setName}</span>
                      {ch.equippedOn.length > 0 && (
                        <span>· {ch.equippedOn.map((e) => e.floorId.toUpperCase()).join("/")}</span>
                      )}
                    </div>
                    {ch.owned && (ch.subStat1 || ch.subStat2) && (
                      <div className="row-meta" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                        {ch.subStat1 && (
                          <span style={{ color: ch.subStat1Unlocked ? "var(--ui-accent-cyan)" : "var(--ui-text-muted)" }}>
                            {ch.subStat1Unlocked ? "✓ " : "○ "}
                            {isEn ? (ch.subStat1En || ch.subStat1) : ch.subStat1}
                          </span>
                        )}
                        {ch.subStat2 && (
                          <span style={{ color: ch.subStat2Unlocked ? "var(--ui-accent-gold-strong)" : "var(--ui-text-muted)" }}>
                            {ch.subStat2Unlocked ? "✓ " : "○ "}
                            {isEn ? (ch.subStat2En || ch.subStat2) : ch.subStat2}
                          </span>
                        )}
                      </div>
                    )}
                    {ch.owned && uReq && (
                      <div className="crew-train-strip" style={{ marginTop: 2 }}>
                        <span className="row-meta">
                          {uReq.isBreakthrough ? (
                            <strong style={{ color: "var(--ui-accent-gold-strong)" }}>
                              {uReq.targetTierTag} · {reqTags.join(" + ")}
                            </strong>
                          ) : (
                            <span>{t("强化需", "Cost")}: {reqTags.join(" + ")}</span>
                          )}
                        </span>
                        {onJumpToMaterial && uReq.latticeCores > 0 && (mats?.promoBadges ?? 0) < uReq.latticeCores && (
                          <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("promoBadges")}>
                            {t("缺轨道精材 → 工坊", "Foundry →")}
                          </button>
                        )}
                        {onJumpToMaterial && uReq.cryoCrystals > 0 && (mats?.xenoGenes ?? 0) < uReq.cryoCrystals && (
                          <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("xenoGenes")}>
                            {t("缺异星源质 → 殖民/工坊", "Essence →")}
                          </button>
                        )}
                        {onJumpToMaterial && uReq.starCores > 0 && b.prestige.starCores < uReq.starCores && (
                          <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("starCores")}>
                            {t("缺星核 → 飞升", "Cores →")}
                          </button>
                        )}
                      </div>
                    )}
                    {ch.owned && (
                      <div className="hairline-bar" style={{ marginTop: 5, maxWidth: 220 }}>
                        <div className="hairline-fill" style={{ width: `${lvPct}%` }} />
                      </div>
                    )}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {ch.owned && ch.count > 1 && onDismantleChip && (
                      <button
                        type="button"
                        className="action-btn is-ghost is-sm"
                        data-chip-dismantle={ch.id}
                        title={isEn ? `Dismantle 1 copy for +${ch.dismantleDust ?? 15} Dust` : `分解 1 枚富余副本换 +${ch.dismantleDust ?? 15} 粉尘`}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onDismantleChip(ch.id, false, e.currentTarget)}
                      >
                        {t("分解", "Dust")} +{ch.dismantleDust ?? 15}
                      </button>
                    )}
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
                    ) : uReq ? (
                      <button
                        type="button"
                        className={`action-btn is-sm ${canUpgradeChip ? (uReq.isBreakthrough ? "is-gold" : "is-tonal") : "is-ghost"}`}
                        data-chip-up={ch.id}
                        disabled={!canUpgradeChip}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onUpgradeChip(ch.id, e.currentTarget)}
                      >
                        {uReq.isBreakthrough
                          ? isEn
                            ? `Break Lv.${ch.level + 1}`
                            : `突破 Lv.${ch.level + 1}`
                          : `Lv.${ch.level + 1} (${uReq.dust})`}
                      </button>
                    ) : (
                      <span className="row-max-label">{t("UR 满级", "UR MAX")}</span>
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
              const vRank = v.rank ?? 0;
              const rank = vipRankForAffinity(v.affinityLevel, vRank);
              const maxBatch = Math.min(b.vipInvites, rules.vipMaxBatchInvite);
              const combatLv = v.combatLevel ?? 1;
              const combatCap = v.combatLevelCap ?? 10;
              const combatPct = v.combatNextXp
                ? Math.min(100, Math.round(((v.combatLevelXp ?? 0) / Math.max(1, v.combatNextXp)) * 100))
                : 100;
              const bReq = v.breakthroughReq;
              const bReqParts: string[] = [];
              if (bReq) {
                if (bReq.computeBeacons > 0) bReqParts.push(`${bReq.computeBeacons}${t("深空航标", "Bcn")}`);
                if (bReq.xenoGenes > 0) bReqParts.push(`${bReq.xenoGenes}${t("异星源质", "Ess")}`);
                if (bReq.starCores > 0) bReqParts.push(`${bReq.starCores}${t("星核", "Core")}`);
              }
              return (
                <div
                  key={v.id}
                  className={`vip-card${v.isAdvisor || v.canBreakthrough || v.id === ranking?.favoriteVipId ? " is-highlight" : ""}${lastFlashKey === `vip:${v.id}` ? " is-just-upgraded" : ""}`}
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
                        <span className="tier-pill is-t3">
                          {isEn ? (v.rankTitleEn || "Trainee") : (v.rankTitle || "见习")}
                        </span>
                        <span className="row-lv-tag">
                          {t("实战", "Combat")} Lv.{combatLv}/{combatCap} · {t("羁绊", "Bond")} {v.affinityLevel}/10
                        </span>
                        {v.isAdvisor ? (
                          <span className="tier-pill is-t2">{t("首席顾问", "Advisor")}</span>
                        ) : !v.canSignAdvisor ? (
                          <span className="row-lv-tag">{t("· 羁绊Lv.3可签", "· Bond Lv.3")}</span>
                        ) : null}
                      </div>
                      <div className="row-meta">{vt.advisorPassive}</div>
                      {v.atRankCap && bReq && (
                        <div className="crew-train-strip" style={{ marginTop: 2 }}>
                          <span className="row-meta" style={{ color: "var(--ui-accent-gold-strong)" }}>
                            {isEn
                              ? `Breakthrough → ${bReq.nextRankTitleEn}: ${bReqParts.join(" + ")}`
                              : `位阶瓶颈 → 晋升「${bReq.nextRankTitle}」需：${bReqParts.join(" + ")}`}
                          </span>
                          {onJumpToMaterial && bReq.computeBeacons > 0 && (mats?.computeBeacons ?? 0) < bReq.computeBeacons && (
                            <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("computeBeacons")}>
                              {t("缺航标 → 星舰航线", "Voyages →")}
                            </button>
                          )}
                          {onJumpToMaterial && bReq.xenoGenes > 0 && (mats?.xenoGenes ?? 0) < bReq.xenoGenes && (
                            <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("xenoGenes")}>
                              {t("缺异星源质 → 殖民/工坊", "Essence →")}
                            </button>
                          )}
                          {onJumpToMaterial && bReq.starCores > 0 && b.prestige.starCores < bReq.starCores && (
                            <button type="button" className="mat-jump-pill" onClick={() => onJumpToMaterial("starCores")}>
                              {t("缺星核 → 飞升", "Cores →")}
                            </button>
                          )}
                        </div>
                      )}
                      <div className="hairline-bar" style={{ marginTop: 6, maxWidth: 220 }}>
                        <div className="hairline-fill" style={{ width: `${v.atRankCap ? 100 : combatPct}%` }} />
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
                    {v.atRankCap && bReq && onBreakthroughVip && (
                      <button
                        type="button"
                        className={`action-btn is-sm ${v.canBreakthrough ? "is-gold" : "is-ghost"}`}
                        style={{ width: "100%" }}
                        data-vip-breakthrough={v.id}
                        disabled={!v.canBreakthrough}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onBreakthroughVip(v.id, e.currentTarget)}
                      >
                        <BunkerIcon name="bolt" size={12} />
                        <span>
                          {isEn ? `Promote → ${bReq.nextRankTitleEn}` : `突破 → ${bReq.nextRankTitle}`}
                        </span>
                      </button>
                    )}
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
              <span className="row-lv-tag">{t("大成功率 = 星级×14% + 每10级×3%（上限 85%）", "Great-success = stars×14% + 3%/10lv (cap 85%)")}</span>
              {speedupSec > 0 && (
                <span className="tier-pill is-t2">
                  {t(`超频池 ${fmtCompactDuration(speedupSec)}`, `Boost Pool ${fmtCompactDuration(speedupSec, true)}`)}
                </span>
              )}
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
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row-title">
                        <span className="floor-code">{crewNameById(a.crewId, a.crewName)}</span>
                        <span>{mt.name}</span>
                      </div>
                      <div className="row-meta">
                        {a.ready ? t("已返航，可开启战利品", "Ready to claim") : `${t("剩余", "ETA")} ${fmtDur(a.remainingSec)}`}
                      </div>
                      {!a.ready && typeof a.progressPct === "number" && (
                        <div className="hairline-bar" style={{ marginTop: 5, maxWidth: 220 }}>
                          <div className="hairline-fill" style={{ width: `${a.progressPct}%` }} />
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {!a.ready && a.freeFinish && onSpeedupJob && (
                        <button
                          type="button"
                          className="action-btn is-gold is-sm"
                          data-exp-free={a.id}
                          onClick={() => onSpeedupJob(a.id, "free")}
                        >
                          {t("免费秒完", "Free")}
                        </button>
                      )}
                      {!a.ready && !a.freeFinish && onSpeedupJob && speedupSec > 0 && (
                        <button
                          type="button"
                          className="action-btn is-cyan is-sm"
                          data-exp-speedup={a.id}
                          onClick={() => onSpeedupJob(a.id, "speedup")}
                        >
                          <BunkerIcon name="bolt" size={12} />
                          <span>{t("算力加速", "Boost")}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className={`action-btn is-sm ${a.ready ? "is-gold" : "is-ghost"}`}
                        data-exp-claim={a.id}
                        disabled={!a.ready}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimExpedition(a.id, e.currentTarget)}
                      >
                        {a.ready ? t("领取", "Claim") : fmtDur(a.remainingSec)}
                      </button>
                    </div>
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
                    <div className="row-meta">{(() => { const picked = idleCrew.find((c) => c.id === pickedCrewId); const rate = picked ? Math.min(85, picked.stars * 14 + Math.floor((picked.level ?? 1) / 10) * 3) : 0; return t(`预计大成功 ${rate}%`, `Est. great-success ${rate}%`); })()}</div>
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
