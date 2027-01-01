import { useMemo, type MouseEvent } from "react";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData } from "../types";
import { getQuestClaimCounts, type ActivePanel, type BunkerRulesResolved, type QuestTab } from "../utils";
import { BunkerIcon, CowBossMascot, ItemArt } from "./BunkerIcon";
import { MagneticWaffle, SpringSegmentedControl, type WaffleCellItem } from "./KineticWidgets";

const ACH_CAT_COLORS: Record<string, string> = {
  build: "#e8b55c",
  collect: "#5ce6ff",
  ops: "#57d68d",
  legend: "#c792ff",
};

const ACH_CAT_ORDER = ["build", "collect", "ops", "legend"] as const;

function mapAchBucket(rawCat: string): (typeof ACH_CAT_ORDER)[number] {
  if (rawCat === "掘进" || rawCat === "建设") return "build";
  if (rawCat === "马团" || rawCat === "芯片" || rawCat === "天团") return "collect";
  if (rawCat === "飞升") return "legend";
  return "ops";
}

export function QuestsPanel({
  data,
  tab,
  siteLabel,
  rules,
  lastFlashKey,
  resolveAssetUrl,
  onTabChange,
  onCheckin,
  onNavigateHost,
  onJumpPanel,
  onClaimSeasonReward,
  onClaimAllSeason,
  onClaimAchievement,
  onClaimAllAchievements,
}: {
  data: BunkerAppData;
  tab: QuestTab;
  siteLabel: string;
  rules: BunkerRulesResolved;
  lastFlashKey: string;
  resolveAssetUrl: (rel: string) => string;
  onTabChange: (tab: QuestTab) => void;
  onCheckin: (anchor: HTMLElement) => void;
  onNavigateHost: (path: string) => void;
  onJumpPanel?: (panel: ActivePanel, subTab?: string) => void;
  onClaimSeasonReward: (level: number, anchor: HTMLElement) => void;
  onClaimAllSeason: (anchor: HTMLElement) => void;
  onClaimAchievement: (achievementId: string, anchor: HTMLElement) => void;
  onClaimAllAchievements: (anchor: HTMLElement) => void;
}) {
  const { t, isEn, questText, achievementText, rewardSummary } = useBunkerI18n();
  const checked = data.quests.find((q) => q.key === "checkin")?.done ?? false;
  const qc = getQuestClaimCounts(data);
  const st = data.bunker.streak;
  const sp = data.bunker.season;
  const ach = data.bunker.achievements;
  const cycleDays = st.totalCheckins % 30;
  const spPct = Math.min(100, Math.round((sp.currentLevelXp / Math.max(1, sp.xpPerLevel)) * 100));

  const sortedAch = useMemo(
    () =>
      [...ach.list].sort(
        (a, b) => Number(b.claimable) - Number(a.claimable) || Number(a.claimed) - Number(b.claimed),
      ),
    [ach.list],
  );

  const attendanceCells = useMemo<WaffleCellItem[]>(
    () =>
      Array.from({ length: 30 }, (_, idx) => {
        const dayNum = idx + 1;
        const done = dayNum <= cycleDays;
        const isMilestone = dayNum % 7 === 0 || dayNum === 30;
        return {
          id: `day-${dayNum}`,
          label: isEn ? `Cycle Day ${dayNum}` : `周期第 ${dayNum} 天`,
          detail:
            dayNum === 30
              ? t("颁授永久全勤勋章 (+5% 全局产速)", "Permanent Attendance Medal (+5% global yield)")
              : dayNum % 7 === 0
                ? t("周满签额外 +2 扭蛋币 +1 邀请函", "Weekly streak bonus +2 Tickets +1 Invite")
                : t("每日签到 +词元币 +1 扭蛋币 +120 EXP", "Daily check-in +TC +1 Ticket +120 XP"),
          statusText: done
            ? t("已打卡", "Checked")
            : isMilestone
              ? t("里程碑", "Milestone")
              : t("待打卡", "Pending"),
          category: isMilestone ? "milestone" : "normal",
          state: done ? "claimed" : "locked",
          color: dayNum === 30 ? "#57d68d" : "#e8b55c",
        };
      }),
    [cycleDays, isEn, t],
  );

  const seasonCells = useMemo<WaffleCellItem[]>(
    () =>
      sp.rewards.map((r) => ({
        id: `sp-${r.level}`,
        label: isEn ? `Pass Lv.${r.level}` : `通行证 Lv.${r.level}`,
        detail: rewardSummary(r.summary),
        statusText: r.claimed
          ? t("已领取", "Claimed")
          : r.claimable
            ? t("可领取", "Claim")
            : isEn
              ? `Unlocks Lv.${r.level}`
              : `Lv.${r.level} 解锁`,
        category: r.claimed ? "claimed" : r.claimable ? "claimable" : "locked",
        state: r.claimed ? "claimed" : r.claimable ? "claimable" : "locked",
        color: r.level % 10 === 0 ? "#57d68d" : "#e8b55c",
        onClick: r.claimable ? (anchor) => onClaimSeasonReward(r.level, anchor) : undefined,
      })),
    [sp.rewards, isEn, onClaimSeasonReward, rewardSummary, t],
  );

  const achCells = useMemo<WaffleCellItem[]>(
    () =>
      ach.list.map((a) => {
        const bucket = mapAchBucket(a.category);
        const at = achievementText(a);
        return {
          id: a.id,
          label: `${at.category} · ${at.name}`,
          detail: `${at.desc} (${a.progress}/${a.target})`,
          statusText: a.claimed
            ? t("已达成 +2%", "Done +2%")
            : a.claimable
              ? t("可领取", "Claim")
              : `${Math.min(100, Math.round((a.progress / Math.max(1, a.target)) * 100))}%`,
          category: bucket,
          state: a.claimed ? "claimed" : a.claimable ? "claimable" : "locked",
          color: ACH_CAT_COLORS[bucket] ?? "#e8b55c",
          onClick: a.claimable ? (anchor) => onClaimAchievement(a.id, anchor) : undefined,
        };
      }),
    [ach.list, achievementText, onClaimAchievement, t],
  );

  const achCategories = useMemo(() => {
    const labels: Record<(typeof ACH_CAT_ORDER)[number], string> = {
      build: t("基建", "Build"),
      collect: t("收集", "Collect"),
      ops: t("经营", "Ops"),
      legend: t("传奇", "Legend"),
    };
    return ACH_CAT_ORDER.map((cat) => {
      const items = ach.list.filter((a) => mapAchBucket(a.category) === cat);
      const done = items.filter((a) => a.claimed).length;
      return { id: cat, label: labels[cat], countText: `${done}/${items.length}`, color: ACH_CAT_COLORS[cat] ?? "#e8b55c" };
    });
  }, [ach.list, t]);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <SpringSegmentedControl<QuestTab>
          id="quests"
          value={tab}
          onChange={onTabChange}
          options={[
            {
              value: "daily",
              label: (
                <>
                  <BunkerIcon name="tasks" size={13} />
                  <span>{t("每日与连签", "Daily")}{qc.daily ? ` (${qc.daily})` : ""}</span>
                </>
              ),
              dataAttr: { "data-qtab": "daily" },
            },
            {
              value: "season",
              label: (
                <>
                  <BunkerIcon name="gift" size={13} />
                  <span>{t("月度通行证", "Season")} Lv.{sp.level}{qc.season ? ` (${qc.season})` : ""}</span>
                </>
              ),
              dataAttr: { "data-qtab": "season" },
            },
            {
              value: "achievements",
              label: (
                <>
                  <BunkerIcon name="trophy" size={13} />
                  <span>{t("终身成就", "Achievements")} ({ach.claimedCount}/{ach.totalCount}){qc.achievements ? ` +${qc.achievements}` : ""}</span>
                </>
              ),
              dataAttr: { "data-qtab": "achievements" },
            },
          ]}
        />
      </div>

      {tab === "daily" && (
        <div key="quests:daily" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {typeof data.sitePoints === "number" && (
            <div className="sub2api-bridge-bar">
              <div className="sub2api-bridge-info">
                <span className="floor-code">{isEn ? `${siteLabel} Sync` : `${siteLabel} 联动`}</span>
                <strong>{isEn ? `Site Points ${data.sitePoints.toLocaleString()}` : `站内积分 ${data.sitePoints.toLocaleString()}`}</strong>
                <span className="row-meta">
                  {isEn
                    ? `Check-in, ${rules.practicePassScore}+ Drill, B5 (+${rules.siteMilestoneB5Points}) / B10 (+${rules.siteMilestoneB10Points}) & Ascension credit main ledger.`
                    : `签到、压测 ${rules.practicePassScore}+、B5 (+${rules.siteMilestoneB5Points}) / B10 (+${rules.siteMilestoneB10Points}) 与飞升直入主站账本`}
                </span>
              </div>
              <div className="sub2api-bridge-actions">
                <button
                  type="button"
                  className="action-btn is-gold is-sm"
                  data-host-nav="/activities?tab=checkin"
                  onClick={() => onNavigateHost("/activities?tab=checkin")}
                >
                  {t("去兑换余额", "Redeem")}
                </button>
                <button
                  type="button"
                  className="action-btn is-ghost is-sm"
                  data-host-nav="/usage"
                  onClick={() => onNavigateHost("/usage")}
                >
                  {t("用量", "Usage")}
                </button>
              </div>
            </div>
          )}

          <div className="mascot-bar craft-surface" data-mascot-slot="cow-boss">
            <div className="mascot-avatar">
              <CowBossMascot size={46} src={resolveAssetUrl("bunker-aaa/troupe/cow-boss.webp")} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row-title">
                <span>{isEn ? `Attendance · ${st.current}d Streak` : `连签 ${st.current} 天`}</span>
                <span className="row-lv-tag">{isEn ? `${st.totalCheckins} total` : `累计 ${st.totalCheckins} 天`}</span>
              </div>
              <div className="row-meta">
                {isEn
                  ? `7d: +2 Tix +1 Invite · 30d: Medal (${st.monthlyMedals} owned, +${st.monthlyMedals * 5}%)`
                  : `满 7 天 +2 扭蛋币 +1 邀请函 · 满 30 天永久勋章 (已获 ${st.monthlyMedals} 枚 +${st.monthlyMedals * 5}%)`}
              </div>
            </div>
            <button
              type="button"
              className={`action-btn is-sm ${checked ? "is-ghost" : "is-gold"}`}
              data-q-checkin
              disabled={checked}
              onClick={(e: MouseEvent<HTMLButtonElement>) => onCheckin(e.currentTarget)}
            >
              {checked ? (
                <>
                  <BunkerIcon name="check" size={13} />
                  <span>{t("已签到", "Checked")}</span>
                </>
              ) : (
                <span>{t("签到领奖", "Check In")}</span>
              )}
            </button>
          </div>

          <MagneticWaffle
            id="attendance"
            cols={10}
            title={t("30 天全勤印章矩阵", "30-Day Attendance Matrix")}
            heroValue={isEn ? `${cycleDays}/30 Days` : `${cycleDays}/30 天`}
            heroSub={
              isEn
                ? `Attendance Medals: ${st.monthlyMedals} (+${st.monthlyMedals * 5}% permanent yield)`
                : `已获全勤勋章 ${st.monthlyMedals} 枚 (永久产速 +${st.monthlyMedals * 5}%)`
            }
            cells={attendanceCells}
          />

          <div className="grouped-list">
            {data.quests
              .filter((q) => q.key !== "checkin")
              .map((q) => {
                const qt = questText(q);
                const jumpTarget: { panel: ActivePanel; subTab?: string } | null =
                  q.key === "gacha" || q.key.includes("roll")
                    ? { panel: "gacha" }
                    : q.key.includes("kudos") || q.key.includes("visit") || q.key.includes("wonder")
                      ? { panel: "ranking", subTab: q.key.includes("wonder") ? "wonder" : "tokens" }
                      : q.key.includes("crew") || q.key.includes("vip") || q.key.includes("exp")
                        ? { panel: "crew", subTab: q.key.includes("exp") ? "expeditions" : q.key.includes("vip") ? "vips" : "roster" }
                        : q.key.includes("upgrade") || q.key.includes("build") || q.key.includes("dig") || q.key.includes("alchemy")
                          ? { panel: "build", subTab: q.key.includes("alchemy") ? "alchemy" : "floors" }
                          : null;
                return (
                  <div key={q.key} className={`grouped-row${q.done ? " is-highlight" : ""}`}>
                    <div>
                      <div className="row-title">
                        <BunkerIcon name={q.done ? "check" : "spark"} size={14} />
                        <span>{qt.label}</span>
                      </div>
                      <div className="row-meta">{qt.description}</div>
                    </div>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span style={{ color: q.done ? "var(--ui-state-ok)" : "var(--ui-accent-gold)", fontWeight: 600, whiteSpace: "nowrap" }}>
                        {q.done
                          ? isEn
                            ? `Claimed +${q.rewardPoints}`
                            : `已领 +${q.rewardPoints}`
                          : isEn
                            ? `Auto +${q.rewardPoints}`
                            : `达成 +${q.rewardPoints}`}
                      </span>
                      {!q.done && jumpTarget && onJumpPanel && (
                        <button
                          type="button"
                          className="action-btn is-ghost is-sm"
                          onClick={() => onJumpPanel(jumpTarget.panel, jumpTarget.subTab)}
                        >
                          {t("前往 →", "Go →")}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {tab === "season" && (
        <div key="quests:season" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {qc.season > 0 && (
            <div className="qol-action-strip">
              <div>
                <div className="row-title">
                  <span className="floor-code">{t("一键全领", "Claim All")}</span>
                  <span>
                    {isEn
                      ? `${qc.season} Season Pass tiers ready to collect`
                      : `当前有 ${qc.season} 档通行证奖励待领取`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="action-btn is-gold"
                data-season-claim-all
                onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAllSeason(e.currentTarget)}
              >
                <BunkerIcon name="gift" size={14} />
                <span>{isEn ? `Claim All (${qc.season})` : `一键全领 (${qc.season})`}</span>
              </button>
            </div>
          )}

          <MagneticWaffle
            id="season"
            cols={10}
            title={
              isEn
                ? `${sp.monthKey} Season Pass${sp.completedSeasons > 0 ? ` · ${sp.completedSeasons} Trophies` : ""}`
                : `${sp.monthKey} 赛季通行证${sp.completedSeasons > 0 ? ` · 满级奖杯 ${sp.completedSeasons}` : ""}`
            }
            heroValue={`Lv.${sp.level}/${sp.maxLevel}`}
            heroSub={
              isEn
                ? `XP ${sp.currentLevelXp}/${sp.xpPerLevel} · Click cyan cells or rows below to claim`
                : `本级经验 ${sp.currentLevelXp}/${sp.xpPerLevel} EXP · 点击青色高亮格或下方档位领取`
            }
            cells={seasonCells}
          />
          <div className="hairline-bar" aria-label={t("赛季升级进度", "Season XP progress")}>
            <div className="hairline-fill" style={{ width: `${spPct}%` }} />
          </div>

          <div className="grouped-list">
            {sp.rewards.map((r) => (
              <div
                key={r.level}
                className={`grouped-row${r.claimable ? " is-highlight" : ""}${lastFlashKey === `season:${r.level}` ? " is-just-upgraded" : ""}`}
              >
                <div>
                  <div className="row-title">
                    <span className="floor-code">Lv.{r.level}</span>
                    <span>{rewardSummary(r.summary)}</span>
                  </div>
                </div>
                <div>
                  {r.claimed ? (
                    <span style={{ fontSize: 11, color: "var(--ui-state-ok)", fontWeight: 600 }}>{t("已领取", "Claimed")}</span>
                  ) : r.claimable ? (
                    <button
                      type="button"
                      className="action-btn is-tonal is-sm"
                      data-season-claim={r.level}
                      onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimSeasonReward(r.level, e.currentTarget)}
                    >
                      {t("领取", "Claim")}
                    </button>
                  ) : (
                    <span style={{ fontSize: 11, color: "var(--ui-text-secondary)" }}>
                      {isEn ? `Lv.${r.level}` : `Lv.${r.level} 解锁`}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "achievements" && (
        <div key="quests:achievements" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {qc.achievements > 0 && (
            <div className="qol-action-strip">
              <div>
                <div className="row-title">
                  <span className="floor-code">{t("一键全领", "Claim All")}</span>
                  <span>
                    {isEn
                      ? `${qc.achievements} achievements unlocked (+${qc.achievements * 2}% permanent yield)`
                      : `已有 ${qc.achievements} 项终身成就达成待领 (+${qc.achievements * 2}% 永久产速)`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="action-btn is-gold"
                data-ach-claim-all
                onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAllAchievements(e.currentTarget)}
              >
                <BunkerIcon name="trophy" size={14} />
                <span>{isEn ? `Claim All (${qc.achievements})` : `一键全领 (${qc.achievements})`}</span>
              </button>
            </div>
          )}

          <MagneticWaffle
            id="achievements"
            cols={8}
            title={isEn ? `Lifetime Achievements (${ach.totalCount} Cells)` : `终身成就 ${ach.totalCount} 格磁力矩阵`}
            heroValue={`${ach.claimedCount}/${ach.totalCount}`}
            heroSub={
              isEn
                ? `Active Aura +${ach.claimedCount * 2}% (max +${ach.totalCount * 2}%)`
                : `当前常驻成就光环 +${ach.claimedCount * 2}% (全满 +${ach.totalCount * 2}%)`
            }
            cells={achCells}
            categories={achCategories}
          />

          <div className="grouped-list">
            {sortedAch.map((a) => {
              const pct = Math.min(100, Math.round((a.progress / Math.max(1, a.target)) * 100));
              const at = achievementText(a);
              return (
                <div
                  key={a.id}
                  className={`grouped-row${a.claimable ? " is-highlight" : ""}${lastFlashKey === `ach:${a.id}` ? " is-just-upgraded" : ""}`}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-title">
                      <ItemArt rel={`bunker-aaa/items/ach-${a.id.replace("ach_", "")}.webp`} dim={!a.claimed && !a.claimable} />
                      <span className="floor-code">{at.category}</span>
                      <span>{at.name}</span>
                      <span style={{ fontSize: 11, color: "var(--ui-accent-gold)" }}>
                        +{a.points} {t("词元币", "TC")}
                        {a.tickets ? ` +${a.tickets} ${t("扭蛋币", "Tix")}` : ""}
                        {a.starCores ? ` +${a.starCores} ${t("星核", "Core")}` : ""}
                      </span>
                    </div>
                    <div className="row-meta">{at.desc}</div>
                    <div className="hairline-bar" style={{ marginTop: 6 }}>
                      <div className="hairline-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div>
                    {a.claimed ? (
                      <span style={{ fontSize: 11, color: "var(--ui-state-ok)", fontWeight: 600 }}>{t("已达成 +2%", "Done +2%")}</span>
                    ) : a.claimable ? (
                      <button
                        type="button"
                        className="action-btn is-tonal is-sm"
                        data-ach-claim={a.id}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAchievement(a.id, e.currentTarget)}
                      >
                        {t("领取", "Claim")}
                      </button>
                    ) : (
                      <span style={{ fontSize: 11, color: "var(--ui-text-secondary)" }}>
                        {a.progress}/{a.target}
                      </span>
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
