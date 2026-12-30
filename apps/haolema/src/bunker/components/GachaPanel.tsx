import type { CSSProperties } from "react";
import {
  GACHA_FIFTY_COST,
  GACHA_HUNDRED_COST,
  GACHA_SR_PITY_CAP,
  GACHA_SSR_PITY_CAP,
} from "../catalog";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, GachaRewardItem, GachaRollCount, GachaRollSummary } from "../types";
import { BunkerIcon } from "./BunkerIcon";

function computeMixedRollCost(
  count: GachaRollCount,
  tickets: number,
  totalPointsCost: number,
): { usedTickets: number; needPoints: number } {
  const usedTickets = Math.min(count, Math.max(0, tickets));
  const remain = count - usedTickets;
  const unit = totalPointsCost / count;
  return { usedTickets, needPoints: Math.round(remain * unit) };
}

export function GachaPanel({
  data,
  spinning,
  rollGeneration,
  rewards,
  summary,
  resolveAssetUrl,
  onRoll,
  onOpenChips,
}: {
  data: BunkerAppData;
  spinning: boolean;
  rollGeneration: number;
  rewards: GachaRewardItem[];
  summary: GachaRollSummary | null;
  resolveAssetUrl: (rel: string) => string;
  onRoll: (count: GachaRollCount) => void;
  onOpenChips: () => void;
}) {
  const { t, isEn, crewNameById, chipText, rewardSummary } = useBunkerI18n();
  const g = data.bunker.gacha;
  const fiftyCost = g.fiftyCost ?? GACHA_FIFTY_COST;
  const hundredCost = g.hundredCost ?? GACHA_HUNDRED_COST;
  const srRemain = Math.max(1, (g.pitySrCap ?? GACHA_SR_PITY_CAP) - g.pitySr);
  const ssrRemain = Math.max(1, (g.pitySsrCap ?? GACHA_SSR_PITY_CAP) - g.pitySsr);

  const rollOptions: Array<{
    count: GachaRollCount;
    title: string;
    totalCost: number;
    tone: "is-ghost" | "is-tonal" | "is-cyan" | "is-gold";
  }> = [
    { count: 1, title: t("单抽", "1× Pull"), totalCost: g.singleCost, tone: "is-ghost" },
    { count: 10, title: t("十连", "10× Pull"), totalCost: g.tenCost, tone: "is-tonal" },
    { count: 50, title: t("50连", "50× Pull"), totalCost: fiftyCost, tone: "is-cyan" },
    { count: 100, title: t("100连", "100× Pull"), totalCost: hundredCost, tone: "is-gold" },
  ];

  return (
    <div className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="hairline-ledger">
        <div className="hairline-ledger-cell">
          <span className="hairline-ledger-lbl">{t("扭蛋币 / 积分", "Tickets / Pts")}</span>
          <span className="hairline-ledger-val is-gold">
            {isEn ? `${g.tickets} Tix · ${data.points}` : `${g.tickets} 币 · ${data.points}`}
          </span>
        </div>
        <div className="hairline-ledger-cell">
          <span className="hairline-ledger-lbl">{t("SR 保底", "SR Pity")}</span>
          <span className="hairline-ledger-val">{isEn ? `${srRemain} left` : `${srRemain} 抽`}</span>
        </div>
        <div className="hairline-ledger-cell">
          <span className="hairline-ledger-lbl">{t("SSR 保底", "SSR Pity")}</span>
          <span className="hairline-ledger-val is-cyan">{isEn ? `${ssrRemain} left` : `${ssrRemain} 抽`}</span>
        </div>
      </div>

      <div className="row-meta" style={{ textAlign: "center", padding: "0 6px 2px", wordBreak: "keep-all" }}>
        {t("概率：SSR 4.5% · SR 17.5% · R 78% ｜ 小马 46% · 芯片 44% · 邀请函 10% ｜ 10抽保SR · 30抽保SSR（哈吉米24抽）", "Rates: SSR 4.5% · SR 17.5% · R 78% | Crew 46% · Chip 44% · Invite 10% | Pity: 10 SR · 30 SSR (Hajimi 24)")}
      </div>
      <div className="gacha-stage">
        <div className={`gacha-hero-frame${spinning ? " is-shaking" : ""}`}>
          <img
            src={resolveAssetUrl("bunker-aaa/props/gacha-hero.webp")}
            alt={t("B3 3A 扭蛋机", "B3 Gacha Machine")}
            className="gacha-hero-img"
          />
          <div className="gacha-hero-overlay">
            <span className="floor-code">B3</span>
            <span className="gacha-hero-caption">{t("小马碎片 · 增益芯片 · 天团邀请函", "Crew Shards · Boost Chips · Invites")}</span>
          </div>
        </div>

        <div className="micro-pill-strip">
          <span className="micro-pill">{t("优先扣扭蛋币", "Tickets First")}</span>
          <span className="micro-pill">{t("10 抽保 SR", "10× SR Pity")}</span>
          <span className="micro-pill is-gold">{t("30 抽保 SSR", "30× SSR Pity")}</span>
          <button type="button" className="micro-pill is-link" onClick={onOpenChips}>
            <BunkerIcon name="chip" size={11} />
            <span>{t("去重铸芯片", "Forge Chips")}</span>
          </button>
        </div>

        <div className="gacha-btn-grid">
          {rollOptions.map((opt) => {
            const { usedTickets, needPoints } = computeMixedRollCost(opt.count, g.tickets, opt.totalCost);
            const affordable = data.points >= needPoints;
            const costLabel =
              needPoints === 0
                ? isEn
                  ? `${usedTickets} Tix`
                  : `${usedTickets} 币`
                : usedTickets > 0
                  ? isEn
                    ? `${usedTickets}T+${needPoints}p`
                    : `${usedTickets}币+${needPoints}分`
                  : isEn
                    ? `${needPoints} pts`
                    : `${needPoints} 分`;
            return (
              <button
                key={opt.count}
                type="button"
                className={`action-btn gacha-roll-btn ${opt.tone}`}
                data-gacha-roll={String(opt.count)}
                disabled={!affordable || spinning}
                onClick={() => onRoll(opt.count)}
              >
                <BunkerIcon name={opt.count >= 50 ? "bolt" : opt.count === 10 ? "gift" : "spark"} size={14} />
                <span>{opt.title}</span>
                <span className="btn-cost-tag">{costLabel}</span>
              </button>
            );
          })}
        </div>

        {summary && summary.totalCount > 10 && (
          <div className="gacha-summary-bar" data-gacha-summary>
            <span>{isEn ? `${summary.totalCount}× Total` : `共 ${summary.totalCount} 抽`}</span>
            <strong style={{ color: "var(--ui-accent-gold-strong)" }}>SSR ×{summary.ssrCount}</strong>
            <strong style={{ color: "#d2a2ff" }}>SR ×{summary.srCount}</strong>
            <span style={{ color: "var(--ui-text-secondary)" }}>R ×{summary.rCount}</span>
            {summary.newCount > 0 && (
              <strong style={{ color: "var(--ui-state-ok)" }}>
                {isEn ? `New ×${summary.newCount}` : `新收录 ×${summary.newCount}`}
              </strong>
            )}
          </div>
        )}

        {rewards.length > 0 && (
          <div key={rollGeneration} className="gacha-grid">
            {rewards.map((r, idx) => {
              const itemName = !isEn
                ? r.name
                : r.kind === "chip"
                  ? chipText({ id: r.id, name: r.name, setId: "", setName: "", effectLabel: "" }).name
                  : r.kind === "crew" || r.kind === "shard"
                    ? `${crewNameById(r.id, r.name)}${r.kind === "shard" ? " Shard" : ""}`
                    : r.kind === "invite"
                      ? "AI Squad Invite"
                      : r.kind === "points"
                        ? "Compute Points"
                        : r.name;
              const itemDetail = !isEn
                ? r.detail
                : r.kind === "chip"
                  ? chipText({ id: r.id, name: r.name, setId: "", setName: "", effectLabel: r.detail }).effectLabel
                  : rewardSummary(r.detail);
              return (
                <div
                  key={`${rollGeneration}-${idx}-${r.kind}-${r.id}-${r.rarity}`}
                  className={`gacha-card craft-surface is-${r.rarity}${rollGeneration > 0 ? " is-stagger" : ""}`}
                  style={{ "--card-idx": Math.min(idx, 12) } as CSSProperties}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                    <span className={`rarity-tag rarity-${r.rarity}`}>{r.rarity}</span>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {(r.count ?? 1) > 1 && <span className="gacha-count-pill">×{r.count}</span>}
                      {r.isNew && <span style={{ fontSize: 10, color: "var(--ui-state-ok)", fontWeight: 600 }}>NEW</span>}
                    </div>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ui-text-primary)" }}>{itemName}</div>
                  <div style={{ fontSize: 11, color: "var(--ui-text-secondary)" }}>{itemDetail}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
