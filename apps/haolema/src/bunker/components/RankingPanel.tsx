import { useMemo, type MouseEvent } from "react";
import { STRESS_GRADE_TABLE, buildStationMilestones, stressGradeForScore } from "../catalog";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, BunkerRankingSnapshot, RankingPeriod } from "../types";
import { fmtTokens, type BunkerRulesResolved, type RankTab } from "../utils";
import { BunkerIcon } from "./BunkerIcon";
import { MilestoneRail, SpringSegmentedControl } from "./KineticWidgets";

export function RankingPanel({
  data,
  ranking,
  weeklyStationTokens,
  tab,
  period,
  rules,
  lastFlashKey,
  onTabChange,
  onPeriodChange,
  onVisitNeighbor,
  onSendKudos,
  onStartPracticeDrill,
  onContributeWonder,
  onClaimWonderTier,
  onClaimAllWonder,
  onClaimMilestone,
  onClaimAllMilestones,
}: {
  data: BunkerAppData;
  ranking: BunkerRankingSnapshot | null;
  weeklyStationTokens: number;
  tab: RankTab;
  period: RankingPeriod;
  rules: BunkerRulesResolved;
  lastFlashKey: string;
  onTabChange: (tab: RankTab) => void;
  onPeriodChange: (period: RankingPeriod) => void;
  onVisitNeighbor: (userId: number | string, name: string) => void;
  onSendKudos: (userId: number | string, anchor: HTMLElement) => void;
  onStartPracticeDrill: (anchor: HTMLElement) => void;
  onContributeWonder: (stationTotal: number, all: boolean, anchor: HTMLElement) => void;
  onClaimWonderTier: (tier: number, stationTotal: number, anchor: HTMLElement) => void;
  onClaimAllWonder: (stationTotal: number, anchor: HTMLElement) => void;
  onClaimMilestone: (milestoneId: string, stationTotal: number, anchor: HTMLElement) => void;
  onClaimAllMilestones: (stationTotal: number, anchor: HTMLElement) => void;
}) {
  const { t, isEn, rewardSummary, milestoneText } = useBunkerI18n();
  const doneKudos = Boolean(data.kudosGivenToday);
  const stationTotal = weeklyStationTokens || ranking?.totalTokens || 0;
  const milestones = useMemo(
    () => buildStationMilestones(stationTotal, data.bunker.claimedMilestones, data.bunker.prosperity),
    [stationTotal, data.bunker.claimedMilestones, data.bunker.prosperity],
  );
  const wd = data.bunker.wonder;
  const soc = data.bunker.social;

  const claimableWonderCount = wd.tiers.filter((wt) => wt.claimable && !wt.claimed).length;
  const claimableMsCount = milestones.filter((m) => m.claimable && !m.claimed).length;
  const remainingContribs = Math.max(0, wd.maxDailyContributes - wd.contributesToday);
  const affordableContribs = wd.contributeCost > 0 ? Math.min(remainingContribs, Math.floor(data.points / wd.contributeCost)) : 0;

  const wonderNodes = useMemo(
    () =>
      wd.tiers.map((wt) => ({
        id: `wd-${wt.tier}`,
        shortLabel: String(wt.target),
        title: isEn
          ? `Wonder Stage ${wt.tier} (req ${wt.minContrib} contrib)`
          : `奇观阶段 ${wt.tier} (需投料 ${wt.minContrib})`,
        target: wt.target,
        reward: rewardSummary(wt.rewardSummary),
        status: (wt.claimed ? "claimed" : wt.claimable ? "claimable" : "locked") as "claimed" | "claimable" | "locked",
      })),
    [wd.tiers, isEn, rewardSummary],
  );

  const msNodes = useMemo(
    () =>
      milestones.map((m) => {
        const mt = milestoneText(m);
        return {
          id: m.id,
          shortLabel: fmtTokens(m.targetTokens),
          title: isEn ? `${mt.label} (req ${m.minProsperity} prosp)` : `${mt.label} (需繁荣 ${m.minProsperity})`,
          target: m.targetTokens,
          reward: mt.rewardSummary,
          status: (m.claimed ? "claimed" : m.claimable ? "claimable" : "locked") as "claimed" | "claimable" | "locked",
        };
      }),
    [milestones, isEn, milestoneText],
  );

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <SpringSegmentedControl<RankTab>
          id="ranking"
          value={tab}
          onChange={onTabChange}
          options={[
            {
              value: "tokens",
              label: (
                <>
                  <BunkerIcon name="trophy" size={13} />
                  <span>{t("算力 TOP 10", "Compute Top 10")}</span>
                </>
              ),
              dataAttr: { "data-rtab": "tokens" },
            },
            {
              value: "practice",
              label: (
                <>
                  <BunkerIcon name="flame" size={13} />
                  <span>{t("压测周榜", "Drill")}</span>
                </>
              ),
              dataAttr: { "data-rtab": "practice" },
            },
            {
              value: "bunker",
              label: (
                <>
                  <BunkerIcon name="layers" size={13} />
                  <span>{t("繁荣串门榜", "Bunkers")}</span>
                </>
              ),
              dataAttr: { "data-rtab": "bunker" },
            },
            {
              value: "wonder",
              label: (
                <>
                  <BunkerIcon name="spark" size={13} />
                  <span>{t("奇观共建", "Wonder")}</span>
                </>
              ),
              dataAttr: { "data-rtab": "wonder" },
            },
            {
              value: "milestones",
              label: (
                <>
                  <BunkerIcon name="gift" size={13} />
                  <span>{t("周耗空投", "Airdrops")}</span>
                </>
              ),
              dataAttr: { "data-rtab": "milestones" },
            },
          ]}
        />
        {tab === "tokens" ? (
          <SpringSegmentedControl<RankingPeriod>
            id="rank-period"
            tone="cyan"
            value={period}
            onChange={onPeriodChange}
            options={[
              { value: "today", label: t("日", "D"), compact: true, dataAttr: { "data-rperiod": "today" } },
              { value: "week", label: t("周", "W"), compact: true, dataAttr: { "data-rperiod": "week" } },
              { value: "month", label: t("月", "M"), compact: true, dataAttr: { "data-rperiod": "month" } },
            ]}
          />
        ) : (
          <span style={{ fontSize: 12, color: "var(--ui-accent-cyan)" }}>
            {isEn
              ? `Neighbor Helps ${soc.helpsToday}/${soc.maxDailyHelps}`
              : `今日串门互助 ${soc.helpsToday}/${soc.maxDailyHelps}`}
          </span>
        )}
      </div>

      {tab === "wonder" && (
        <div key="ranking:wonder" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="hairline-ledger">
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("全站奇观总进度", "Server Progress")}</span>
              <span className="hairline-ledger-val is-cyan">{wd.progress}</span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("我已投料", "My Contrib")}</span>
              <span className="hairline-ledger-val is-gold">{wd.myContributed}</span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("全服产速增益", "Server Yield Buff")}</span>
              <span className="hairline-ledger-val is-ok">+{wd.globalYieldPct}%</span>
            </div>
          </div>

          {(() => {
            const nextTier = wd.tiers.find((x) => !x.reached);
            const share = wd.progress > 0 ? Math.round((wd.myContributed / wd.progress) * 1000) / 10 : 0;
            return (
              <div className="row-meta" data-wonder-next>
                {nextTier
                  ? isEn
                    ? `Next stage ${nextTier.tier}: ${Math.max(0, nextTier.target - wd.progress)} progress to go · your share ${share}%`
                    : `下一阶段 ${nextTier.tier}：还差 ${Math.max(0, nextTier.target - wd.progress)} 进度 · 我的投料占比 ${share}%`
                  : isEn
                    ? `All stages reached · your share ${share}%`
                    : `全部阶段已达成 · 我的投料占比 ${share}%`}
              </div>
            );
          })()}

          <MilestoneRail
            nodes={wonderNodes}
            currentVal={wd.progress}
            maxVal={wd.tiers[wd.tiers.length - 1]?.target ?? 40000}
            summaryLeft={isEn ? `Weekly Wonder Progress ${wd.progress}` : `周度星际奇观总进度 ${wd.progress}`}
            summaryRight={isEn ? `Weekly Server Yield +${wd.globalYieldPct}%` : `全服本周产速 +${wd.globalYieldPct}%`}
          />

          {claimableWonderCount > 0 && (
            <div className="qol-action-strip">
              <div className="row-title">
                <span className="floor-code">{t("一键领宝箱", "Claim All")}</span>
                <span>
                  {isEn
                    ? `${claimableWonderCount} Wonder chests unlocked`
                    : `已有 ${claimableWonderCount} 个奇观阶段宝箱可领取`}
                </span>
              </div>
              <button
                type="button"
                className="action-btn is-gold"
                data-wonder-claim-all
                onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAllWonder(stationTotal, e.currentTarget)}
              >
                <BunkerIcon name="gift" size={14} />
                <span>{isEn ? `Claim All (${claimableWonderCount})` : `一键全领 (${claimableWonderCount})`}</span>
              </button>
            </div>
          )}

          <div className="grouped-list">
            <div className={`grouped-row is-highlight${lastFlashKey === "wonder:contrib" ? " is-just-upgraded" : ""}`}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row-title">
                  <span className="floor-code">{t("投料共建", "Contribute")}</span>
                  <span>
                    {isEn
                      ? `Today ${wd.contributesToday}/${wd.maxDailyContributes}`
                      : `今日 ${wd.contributesToday}/${wd.maxDailyContributes} 次`}
                  </span>
                </div>
                <div className="row-meta">
                  {t("全站流量与投料共同推进 · 每次 +15 赛季经验", "Server traffic & contribs advance Wonder · +15 XP each")}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="action-btn is-tonal is-sm"
                  data-wonder-contrib
                  disabled={remainingContribs <= 0 || data.points < wd.contributeCost}
                  onClick={(e: MouseEvent<HTMLButtonElement>) => onContributeWonder(stationTotal, false, e.currentTarget)}
                >
                  {remainingContribs <= 0
                    ? t("今日已满", "Maxed")
                    : isEn
                      ? `Add (${wd.contributeCost})`
                      : `投料 (${wd.contributeCost})`}
                </button>
                {remainingContribs > 1 && affordableContribs >= 2 && (
                  <button
                    type="button"
                    className="action-btn is-gold is-sm"
                    data-wonder-contrib-all
                    onClick={(e: MouseEvent<HTMLButtonElement>) => onContributeWonder(stationTotal, true, e.currentTarget)}
                  >
                    {isEn ? `Max ×${affordableContribs}` : `一键投满 ×${affordableContribs}`}
                  </button>
                )}
              </div>
            </div>

            {wd.tiers.map((wt) => (
              <div
                key={wt.tier}
                className={`grouped-row${wt.claimable ? " is-highlight" : ""}${lastFlashKey === `wonder:${wt.tier}` ? " is-just-upgraded" : ""}`}
              >
                <div>
                  <div className="row-title">
                    <span className="floor-code">
                      {isEn ? `Stage ${wt.tier} (${wt.target})` : `阶段 ${wt.tier}（进度 ${wt.target}）`}
                    </span>
                    <span>{rewardSummary(wt.rewardSummary)}</span>
                  </div>
                  <div className="row-meta">
                    {isEn
                      ? `Requires weekly personal contribution ${wt.minContrib} (${wd.myContributed}/${wt.minContrib})`
                      : `领取门槛：个人本周累计投料满 ${wt.minContrib}（当前 ${wd.myContributed}/${wt.minContrib}）`}
                  </div>
                </div>
                <div>
                  {wt.claimed ? (
                    <span style={{ fontSize: 11, color: "var(--ui-state-ok)", fontWeight: 600 }}>{t("本周已领", "Claimed")}</span>
                  ) : wt.claimable ? (
                    <button
                      type="button"
                      className="action-btn is-tonal is-sm"
                      data-wonder-claim={wt.tier}
                      onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimWonderTier(wt.tier, stationTotal, e.currentTarget)}
                    >
                      {t("领取", "Claim")}
                    </button>
                  ) : wt.reached ? (
                    <span style={{ fontSize: 11, color: "var(--ui-accent-gold)" }}>
                      {isEn ? `Need +${Math.max(0, wt.minContrib - wd.myContributed)}` : `差投料 ${Math.max(0, wt.minContrib - wd.myContributed)}`}
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: "var(--ui-text-secondary)" }}>
                      {wd.progress}/{wt.target}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {soc.recentLogs.length > 0 && (
              <div className="grouped-row">
                <div>
                  <div className="row-title">{t("邻里串门留言簿", "Neighbor Guestbook")}</div>
                  {soc.recentLogs.map((lg, idx) => (
                    <div key={idx} className="row-meta">
                      {lg}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "milestones" && (
        <div key="ranking:milestones" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {claimableMsCount > 0 && (
            <div className="qol-action-strip">
              <div className="row-title">
                <span className="floor-code">{t("一键领空投", "Claim All")}</span>
                <span>
                  {isEn
                    ? `${claimableMsCount} station weekly airdrops ready`
                    : `当前有 ${claimableMsCount} 档全站周耗空投待领取`}
                </span>
              </div>
              <button
                type="button"
                className="action-btn is-gold"
                data-ms-claim-all
                onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAllMilestones(stationTotal, e.currentTarget)}
              >
                <BunkerIcon name="gift" size={14} />
                <span>{isEn ? `Claim All (${claimableMsCount})` : `一键全领 (${claimableMsCount})`}</span>
              </button>
            </div>
          )}

          <MilestoneRail
            nodes={msNodes}
            currentVal={stationTotal}
            maxVal={milestones[milestones.length - 1]?.targetTokens ?? 80_000_000_000}
            summaryLeft={isEn ? `Station Weekly ${fmtTokens(stationTotal)}` : `全站本周累计消耗 ${fmtTokens(stationTotal)}`}
            summaryRight={isEn ? `Prosperity ${data.bunker.prosperity}` : `当前个人繁荣度 ${data.bunker.prosperity}`}
          />
          <div className="grouped-list">
            {milestones.map((m) => {
              const pct = Math.min(100, Math.round((stationTotal / m.targetTokens) * 100));
              const mt = milestoneText(m);
              return (
                <div
                  key={m.id}
                  className={`grouped-row${m.claimable ? " is-highlight" : ""}${lastFlashKey === `ms:${m.id}` ? " is-just-upgraded" : ""}`}
                >
                  <div>
                    <div className="row-title">
                      <span>{mt.label}</span>
                      <span className="floor-code">{mt.rewardSummary}</span>
                    </div>
                    <div className="row-meta">
                      {isEn
                        ? `Requires station goal & personal Prosperity ${m.minProsperity} (current ${data.bunker.prosperity})`
                        : `领取门槛：全站达标且个人地堡繁荣度满 ${m.minProsperity}（当前 ${data.bunker.prosperity}）`}
                    </div>
                    <div className="hairline-bar" style={{ marginTop: 6 }}>
                      <div className="hairline-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div>
                    {m.claimed ? (
                      <span style={{ fontSize: 11, color: "var(--ui-state-ok)", fontWeight: 600 }}>{t("本周已领", "Claimed")}</span>
                    ) : m.claimable ? (
                      <button
                        type="button"
                        className="action-btn is-tonal is-sm"
                        data-claim-ms={m.id}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimMilestone(m.id, stationTotal, e.currentTarget)}
                      >
                        {t("领取", "Claim")}
                      </button>
                    ) : m.reached ? (
                      <span style={{ fontSize: 11, color: "var(--ui-accent-gold)" }}>
                        {isEn ? `Need ${m.minProsperity} Prosp` : `需繁荣 ${m.minProsperity}`}
                      </span>
                    ) : (
                      <span style={{ fontSize: 11, color: "var(--ui-text-secondary)" }}>{pct}%</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "practice" && (
        <div key="ranking:practice" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="hairline-ledger">
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("本周最高分", "Weekly Best")}</span>
              <span className="hairline-ledger-val is-gold">{data.myPracticeWeekBest ?? 0}</span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("历史巅峰纪录", "All-Time Best")}</span>
              <span className="hairline-ledger-val is-cyan">{data.myPracticeBest ?? 0}</span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">
                {isEn ? `${STRESS_GRADE_TABLE[0].grade} Threshold` : `${STRESS_GRADE_TABLE[0].grade} 评级门槛`}
              </span>
              <span className="hairline-ledger-val is-ok">
                {rules.stressMaxScore}+ ({STRESS_GRADE_TABLE[0].feverMult.toFixed(1)}x Fever)
              </span>
            </div>
          </div>

          <div className="grouped-list">
            <div className="grouped-row is-highlight">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row-title">
                  <span className="floor-code">{t("30s 压测抢修赛", "30s Stress Drill")}</span>
                  <span>
                    {t("评级倍率：", "Grades: ")}
                    {STRESS_GRADE_TABLE.map((g) => `${g.grade}(${g.feverMult}x)`).join(" · ")}
                  </span>
                </div>
                <div className="row-meta">
                  {t("每日拉闸按评级升 10 分钟 Fever · 练习冲榜无限次", "Daily drills boost 10m Fever by grade · unlimited free practice.")}
                </div>
              </div>
              <button
                type="button"
                className="action-btn is-gold"
                data-start-practice-drill
                onClick={(e: MouseEvent<HTMLButtonElement>) => onStartPracticeDrill(e.currentTarget)}
              >
                <BunkerIcon name="flame" size={14} />
                <span>
                  {data.bunker.fever.nextCost !== null
                    ? t("开战冲榜", "Start Drill")
                    : t("免费练习冲榜", "Free Practice")}
                </span>
              </button>
            </div>
          </div>

          <div className="grouped-list">
            {(data.practiceLeaderboard ?? []).length > 0 ? (
              (data.practiceLeaderboard ?? []).map((pr) => {
                const gs = stressGradeForScore(pr.score);
                return (
                  <div key={`${pr.rank}-${pr.name}`} className={`rank-row${pr.self ? " is-self" : ""}`}>
                    <span className={`rank-num${pr.rank <= 3 ? ` top-${pr.rank}` : ""}`}>{pr.rank}</span>
                    <div>
                      <div className="row-title">
                        <span className={`rank-badge is-${gs.grade.toLowerCase()}`}>{gs.grade}</span>
                        <span>
                          {pr.name}
                          {pr.self ? t(" (我)", " (You)") : ""}
                        </span>
                      </div>
                      <div className="row-meta">{t("本周 30s 压测抢修战", "Weekly 30s 429 Drill")}</div>
                    </div>
                    <span style={{ color: "var(--ui-accent-gold)", fontWeight: 600 }}>
                      {isEn ? `${pr.score} pts` : `${pr.score} 分`}
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="grouped-row">
                <div className="row-meta">
                  {t("本周暂无压测成绩，点击上方按钮抢占榜首！", "No drill scores this week yet — launch a drill to take #1!")}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "tokens" && (
        <div key="ranking:tokens" className="grouped-list modal-pane-enter">
          {(ranking?.players ?? []).map((p) => (
            <div key={`${p.rank}-${p.userId ?? p.name}`} className={`rank-row${p.self ? " is-self" : ""}`}>
              <span className={`rank-num${p.rank <= 3 ? ` top-${p.rank}` : ""}`}>{p.rank}</span>
              <div>
                <div className="row-title">
                  {p.name}
                  {p.self ? t(" (我)", " (You)") : ""}
                </div>
                <div className="row-meta">
                  {p.title} · {isEn ? `${p.requests} reqs` : `${p.requests} 次`}
                </div>
              </div>
              <div className="rank-row-actions">
                <span style={{ color: "var(--ui-accent-cyan)", fontWeight: 600 }}>{fmtTokens(p.tokens)}</span>
                {!p.self && p.userId !== undefined && (
                  <>
                    <button
                      type="button"
                      className="action-btn is-tonal is-sm"
                      data-visit-uid={String(p.userId)}
                      onClick={() => onVisitNeighbor(p.userId!, p.name)}
                    >
                      <BunkerIcon name="visit" size={12} />
                      <span>{t("串门", "Visit")}</span>
                    </button>
                    <button
                      type="button"
                      className="action-btn is-ghost is-sm"
                      data-kudos-uid={String(p.userId)}
                      disabled={doneKudos}
                      onClick={(e: MouseEvent<HTMLButtonElement>) => onSendKudos(p.userId!, e.currentTarget)}
                    >
                      <BunkerIcon name="coffee" size={12} />
                      <span>{doneKudos ? t("已请", "Sent") : "+5"}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "bunker" && (
        <div key="ranking:bunker" className="grouped-list modal-pane-enter">
          {data.bunker.leaderboard.map((r) => (
            <div key={`${r.rank}-${r.userId}`} className={`rank-row${r.self ? " is-self" : ""}`}>
              <span className={`rank-num${r.rank <= 3 ? ` top-${r.rank}` : ""}`}>{r.rank}</span>
              <div>
                <div className="row-title">
                  {r.name}
                  {r.self ? t(" (我)", " (You)") : ""}
                  {r.coreOverdriveRank && r.coreOverdriveRank > 0 ? (
                    <>
                      {" "}
                      <span className="floor-code">{isEn ? `OC +${r.coreOverdriveRank}` : `超频 +${r.coreOverdriveRank}`}</span>
                    </>
                  ) : null}
                </div>
                <div className="row-meta">
                  {isEn
                    ? `Era ${r.era ?? 1} · Depth ${r.deepestCode} · Total Lv.${r.totalLevel}`
                    : `纪元 ${r.era ?? 1} 深度 ${r.deepestCode} 总等级 Lv.${r.totalLevel}`}
                </div>
              </div>
              <div className="rank-row-actions">
                <span style={{ color: "var(--ui-accent-gold)", fontWeight: 600 }}>{r.prosperity}</span>
                {!r.self && (
                  <button
                    type="button"
                    className="action-btn is-tonal is-sm"
                    data-visit-uid={String(r.userId)}
                    onClick={() => onVisitNeighbor(r.userId, r.name)}
                  >
                    <BunkerIcon name="visit" size={12} />
                    <span>{t("串门", "Visit")}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
