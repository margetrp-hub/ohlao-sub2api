import { useMemo, useState, type MouseEvent } from "react";
import { OVERCLOCK_TIERS } from "../catalog";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, ChipSetId, OverclockState } from "../types";
import { chipRankForItem, fmtTokens, type CodexTab } from "../utils";
import { BunkerIcon, ItemArt } from "./BunkerIcon";
import { KineticRing, MilestoneRail, SpringSegmentedControl, YieldWaterfall } from "./KineticWidgets";

export function CodexPanel({
  data,
  overclock,
  tab,
  siteLabel,
  posterDataUrl,
  lastFlashKey,
  onTabChange,
  onClaimAirdrop,
  onNavigateHost,
  onUpgradeChip,
  onForgeChip,
  onForgeChipsBatch,
  onAutoEquipAllChips,
  onCopyPoster,
}: {
  data: BunkerAppData;
  overclock: OverclockState;
  tab: CodexTab;
  siteLabel: string;
  posterDataUrl: string;
  lastFlashKey: string;
  onTabChange: (tab: CodexTab) => void;
  onClaimAirdrop: (anchor: HTMLElement) => void;
  onNavigateHost: (path: string) => void;
  onUpgradeChip: (chipId: string, anchor: HTMLElement) => void;
  onForgeChip: (chipId: string, anchor: HTMLElement) => void;
  onForgeChipsBatch: (opts: { setId?: ChipSetId | ""; includeSsr?: boolean }, anchor: HTMLElement) => void;
  onAutoEquipAllChips: (anchor: HTMLElement) => void;
  onCopyPoster: () => void;
}) {
  const { t, isEn, chipText, chipSetText, overclockBadge } = useBunkerI18n();
  const [includeSsrForge, setIncludeSsrForge] = useState(false);
  const b = data.bunker;
  const ad = b.tokenAirdrop;
  const hasAnyOwnedChip = b.chips.some((c) => c.owned);

  const forgeableBySet = useMemo(() => {
    const counts: Record<string, number> = { all: 0, cryo: 0, slacker: 0, singularity: 0 };
    for (const ch of b.chips) {
      if (!ch.owned || ch.count < 3) continue;
      if (ch.rarity === "SSR" && !includeSsrForge) continue;
      const pairs = Math.floor((ch.count - 1) / 2);
      counts.all += pairs;
      counts[ch.setId] = (counts[ch.setId] || 0) + pairs;
    }
    return counts;
  }, [b.chips, includeSsrForge]);

  const baseFloorYield = useMemo(
    () =>
      b.floors
        .filter((f) => f.unlocked)
        .reduce((sum, f) => sum + f.level * f.yieldPerLevel * (f.milestoneMult ?? 1), 0),
    [b.floors],
  );
  const preOcYield = b.preOverclockHourlyYield ?? b.hourlyYield;
  const finalHourly = b.overclock ? b.hourlyYield : Math.round(b.hourlyYield * overclock.totalMultiplier);
  const floorBonusDelta = Math.max(0, preOcYield - baseFloorYield);
  const ocBonusDelta = Math.max(0, finalHourly - preOcYield);
  const codexShare = Math.min(floorBonusDelta, Math.round((baseFloorYield * b.codex.permanentBonusPct) / 100));
  const infraBonus = Math.max(0, floorBonusDelta - codexShare);
  const softCapNote =
    b.rawBonusPct && b.effectiveBonusPct && b.rawBonusPct > b.effectiveBonusPct
      ? isEn
        ? ` · Soft-Cap ${b.rawBonusPct}% → ${b.effectiveBonusPct}%`
        : ` · 软上限平衡 ${b.rawBonusPct}% → ${b.effectiveBonusPct}%`
      : "";

  const ocRailNodes = useMemo(
    () =>
      OVERCLOCK_TIERS.slice(1).map((tier) => ({
        id: `oc-${tier.tokens}`,
        shortLabel: fmtTokens(tier.tokens),
        title: overclockBadge(tier.badge),
        target: tier.tokens,
        reward: isEn ? `Base Overclock ${tier.multiplier}x` : `基础超频 ${tier.multiplier}x`,
        status: (overclock.personalTokens >= tier.tokens ? "claimed" : "locked") as "claimed" | "claimable" | "locked",
      })),
    [overclock.personalTokens, isEn, overclockBadge],
  );

  const waterfallSteps = useMemo(
    () => [
      { id: "base", label: t("基础楼层", "Base Floors"), value: Math.round(baseFloorYield), formattedValue: `+${Math.round(baseFloorYield)}`, detail: t("已开挖楼层等级与 5 级质变产速", "Unlocked floor levels & milestone boosts"), color: "#d9a44e" },
      { id: "infra", label: t("船员科技", "Crew & Tech"), value: Math.round(infraBonus), formattedValue: `+${Math.round(infraBonus)}`, detail: t("小马派驻、楼层芯片、科技与奇观增幅", "Crew, floor chips, tech & wonder bonuses"), color: "#57d68d" },
      { id: "codex", label: t("图鉴星核", "Codex & Cores"), value: Math.round(codexShare), formattedValue: `+${Math.round(codexShare)}`, detail: isEn ? `Permanent Codex +${b.codex.permanentBonusPct}% & Star Cores` : `永久图鉴 +${b.codex.permanentBonusPct}% 与星核加成`, color: "#c792ff" },
      { id: "oc", label: t("Token超频", "Overclock"), value: Math.round(ocBonusDelta), formattedValue: `+${Math.round(ocBonusDelta)}`, detail: isEn ? `${overclock.totalMultiplier}x live API Token multiplier` : `${overclock.totalMultiplier}x 纯正向算力倍增`, color: "#5ce6ff" },
      { id: "final", label: t("最终时产", "Final /h"), value: finalHourly, formattedValue: `+${finalHourly}/${t("时", "h")}`, detail: t("全堡每小时实时产出积分", "Total live bunker yield per hour"), isTotal: true, color: "#e0a334" },
    ],
    [baseFloorYield, infraBonus, codexShare, b.codex.permanentBonusPct, ocBonusDelta, overclock.totalMultiplier, finalHourly, t, isEn],
  );

  const crewBonus = b.codex.crewCollected + (b.codex.crewCollected >= b.codex.crewTotal ? 8 : 0);
  const chipBonusPct = b.codex.chipsCollected + (b.codex.chipsCollected >= b.codex.chipsTotal ? 8 : 0);
  const vipBonusPct = b.codex.vipsMet + (b.codex.vipsMet >= b.codex.vipsTotal ? 10 : 0);
  const alchBonusPct = b.alchemy.discoveredCount;
  const metaAuraPct = Math.max(0, b.codex.permanentBonusPct - (crewBonus + chipBonusPct + vipBonusPct + alchBonusPct));
  const totalCollectedItems = b.codex.crewCollected + b.codex.chipsCollected + b.codex.vipsMet + b.alchemy.discoveredCount;
  const totalCatalogItems = b.codex.crewTotal + b.codex.chipsTotal + b.codex.vipsTotal + b.alchemy.totalRecipes;

  const ringSlices = useMemo(
    () => [
      { id: "crew", label: t("3A 小马船员", "3A Pony Crew"), value: b.codex.crewCollected, maxValue: b.codex.crewTotal, countText: `${b.codex.crewCollected}/${b.codex.crewTotal}`, bonusText: `+${crewBonus}%`, color: "#e8b55c" },
      { id: "chips", label: t("楼层增益芯片", "Boost Chips"), value: b.codex.chipsCollected, maxValue: b.codex.chipsTotal, countText: `${b.codex.chipsCollected}/${b.codex.chipsTotal}`, bonusText: `+${chipBonusPct}%`, color: "#5ce6ff" },
      { id: "vips", label: t("AI 天团访客", "AI Squad VIPs"), value: b.codex.vipsMet, maxValue: b.codex.vipsTotal, countText: `${b.codex.vipsMet}/${b.codex.vipsTotal}`, bonusText: `+${vipBonusPct}%`, color: "#c792ff" },
      { id: "alchemy", label: t("B6 炼丹丹方", "Alchemy Codex"), value: b.alchemy.discoveredCount, maxValue: b.alchemy.totalRecipes, countText: `${b.alchemy.discoveredCount}/${b.alchemy.totalRecipes}`, bonusText: `+${alchBonusPct}%`, color: "#57d68d" },
      ...(metaAuraPct > 0
        ? [{ id: "meta", label: t("羁绊成就星核", "Bonds & Cores"), value: metaAuraPct, maxValue: Math.max(metaAuraPct, 20), countText: t("常驻光环", "Permanent"), bonusText: `+${metaAuraPct}%`, color: "#f59e0b" }]
        : []),
    ],
    [b.codex, b.alchemy, crewBonus, chipBonusPct, vipBonusPct, alchBonusPct, metaAuraPct, t],
  );

  return (
    <>
      <SpringSegmentedControl<CodexTab>
        id="codex"
        value={tab}
        onChange={onTabChange}
        options={[
          { value: "overclock", label: <><BunkerIcon name="bolt" size={13} /><span>{t("Token 超频", "Overclock")}</span></>, dataAttr: { "data-xtab": "overclock" } },
          { value: "chips", label: <><BunkerIcon name="chip" size={13} /><span>{t("芯片与套装", "Chips & Sets")} ({b.codex.chipsCollected}/{b.codex.chipsTotal})</span></>, dataAttr: { "data-xtab": "chips" } },
          { value: "collection", label: <><BunkerIcon name="star" size={13} /><span>{t("图鉴加成", "Codex")} (+{b.codex.permanentBonusPct}%)</span></>, dataAttr: { "data-xtab": "collection" } },
          { value: "poster", label: <><BunkerIcon name="poster" size={13} /><span>{t("极客战报卡", "Report Card")}</span></>, dataAttr: { "data-xtab": "poster" } },
        ]}
      />

      {tab === "overclock" && (
        <div key="codex:overclock" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="hairline-ledger">
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("荣誉工牌", "Honor Badge")}</span>
              <span className="hairline-ledger-val is-gold">{overclockBadge(overclock.badgeTitle)}</span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("总超频倍率", "Total Overclock")}</span>
              <span className="hairline-ledger-val is-cyan">
                {overclock.totalMultiplier}x{overclock.chipBonus > 0 ? ` (+${overclock.chipBonus}x ${t("芯片", "Chip")})` : ""}
              </span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("离线蓄能上限", "Offline Cap")}</span>
              <span className="hairline-ledger-val">{isEn ? `${b.offlineCapHours}h` : `${b.offlineCapHours} 小时`}</span>
            </div>
          </div>

          {ad && (
            <div className="sub2api-bridge-bar">
              <div className="sub2api-bridge-info">
                <span className="floor-code">{siteLabel} {t("真实用量空投", "Live Usage Airdrop")}</span>
                <strong>
                  {ad.ready
                    ? isEn
                      ? `Ready Crates ×${ad.claimableCrates} (Est. +${ad.claimableCrates * ad.pointsPerCrate} pts)`
                      : `待拆补给箱 ×${ad.claimableCrates}（预计 +${ad.claimableCrates * ad.pointsPerCrate} 积分）`
                    : isEn
                      ? `Crate charge ${ad.nextCratePct}% (1 crate per ${fmtTokens(ad.tokensPerCrate)} Tokens)`
                      : `当前充能 ${ad.nextCratePct}%（每消耗 ${fmtTokens(ad.tokensPerCrate)} Token 得 1 箱）`}
                </strong>
                <span className="row-meta">
                  {isEn
                    ? `Lifetime ${fmtTokens(ad.lifetimeTokens)} Tokens · Today ${ad.claimedToday}/${ad.maxDailyCrates} crates (bonus ticket at 3, invite at 6)`
                    : `累计已用 ${fmtTokens(ad.lifetimeTokens)} Token · 今日已拆 ${ad.claimedToday}/${ad.maxDailyCrates} 箱（满 3 箱额外送扭蛋币，满 6 箱送邀请函）`}
                </span>
              </div>
              <div className="sub2api-bridge-actions">
                <button
                  type="button"
                  className="action-btn is-cyan is-sm"
                  data-codex-airdrop
                  disabled={!ad.ready}
                  onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimAirdrop(e.currentTarget)}
                >
                  {ad.ready
                    ? isEn
                      ? `Open ×${ad.claimableCrates}`
                      : `拆箱 ×${ad.claimableCrates}`
                    : `${ad.nextCratePct}%`}
                </button>
                <button
                  type="button"
                  className="action-btn is-ghost is-sm"
                  data-host-nav="/keys"
                  onClick={() => onNavigateHost("/keys")}
                >
                  {t("密钥", "Keys")}
                </button>
                <button
                  type="button"
                  className="action-btn is-ghost is-sm"
                  data-host-nav="/activities?tab=checkin"
                  onClick={() => onNavigateHost("/activities?tab=checkin")}
                >
                  {t("兑换", "Redeem")}
                </button>
              </div>
            </div>
          )}

          <MilestoneRail
            nodes={ocRailNodes}
            currentVal={overclock.personalTokens}
            maxVal={OVERCLOCK_TIERS[OVERCLOCK_TIERS.length - 1].tokens}
            summaryLeft={isEn ? `Personal 7d Burn ${fmtTokens(overclock.personalTokens)} Tokens` : `个人 7 日算力 ${fmtTokens(overclock.personalTokens)} Token`}
            summaryRight={
              overclock.nextTierTokens
                ? isEn
                  ? `${fmtTokens(Math.max(0, overclock.nextTierTokens - overclock.personalTokens))} to "${overclockBadge(overclock.nextBadgeTitle || "")}"`
                  : `距「${overclock.nextBadgeTitle}」差 ${fmtTokens(Math.max(0, overclock.nextTierTokens - overclock.personalTokens))}`
                : t("已登顶星际母港传奇", "Max Tier: Starport Legend")
            }
          />

          <YieldWaterfall
            steps={waterfallSteps}
            title={t("全堡时产算力拆解瀑布图", "Hourly Yield Breakdown")}
            defaultNote={
              isEn
                ? `Live Yield +${finalHourly}/h (includes Overclock${softCapNote})`
                : `当前实际时产 +${finalHourly}/时（服务器真实结算含超频${softCapNote}）`
            }
          />
        </div>
      )}

      {tab === "chips" && (
        <div key="codex:chips" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
                <span>{t("富余 SSR (≥3) 熔铸星核", "Melt surplus SSR (≥3) to Cores")}</span>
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

          <div className="grouped-list">
            {b.chipSets.map((cs) => {
              const setForgeable = forgeableBySet[cs.id] || 0;
              const cst = chipSetText(cs);
              return (
                <div key={cs.id} className={`grouped-row${cs.tier2Active ? " is-highlight" : ""}`}>
                  <div>
                    <div className="row-title">
                      <span className="floor-code">{cst.name}</span>
                      <span style={{ fontSize: 12, color: cs.tier2Active ? "var(--ui-accent-cyan)" : "var(--ui-text-secondary)" }}>
                        {isEn ? `${cs.equippedCount}/4 equipped` : `已插装 ${cs.equippedCount}/4 件`}
                      </span>
                    </div>
                    <div className="row-meta">{cst.bonusSummary}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {setForgeable > 0 && (
                      <button
                        type="button"
                        className="action-btn is-cyan is-sm"
                        data-chip-forge-set={cs.id}
                        onClick={(e: MouseEvent<HTMLButtonElement>) =>
                          onForgeChipsBatch({ setId: cs.id, includeSsr: includeSsrForge }, e.currentTarget)
                        }
                      >
                        {isEn ? `Forge (${setForgeable})` : `重铸 (${setForgeable})`}
                      </button>
                    )}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: cs.tier4Active ? "var(--ui-accent-gold)" : cs.tier2Active ? "var(--ui-state-ok)" : "var(--ui-text-secondary)",
                      }}
                    >
                      {cs.tier4Active ? t("4件满共鸣", "4pc Full") : cs.tier2Active ? t("2件已激活", "2pc Active") : t("未激活", "Inactive")}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grouped-list">
            {b.chips.map((ch) => {
              const cht = chipText(ch);
              const rank = chipRankForItem(ch.rarity, ch.level, ch.owned);
              return (
                <div
                  key={ch.id}
                  className={`grouped-row${ch.equippedOn.length > 0 ? " is-highlight" : ""}${lastFlashKey === `chip:${ch.id}` ? " is-just-upgraded" : ""}`}
                  data-flash-key={`chip:${ch.id}`}
                >
                  <div>
                    <div className="row-title">
                      <ItemArt rel={`bunker-aaa/items/chip-${ch.id}.webp`} dim={!ch.owned} />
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
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {ch.owned && ch.count >= 3 && (
                      <button
                        type="button"
                        className="action-btn is-cyan is-sm"
                        data-chip-forge={ch.id}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => onForgeChip(ch.id, e.currentTarget)}
                      >
                        {t("重铸", "Forge")}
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

      {tab === "poster" && (
        <div key="codex:poster" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          {posterDataUrl && (
            <img
              src={posterDataUrl}
              alt={t("地堡极客战报海报", "Compute Bunker Report Poster")}
              style={{ width: "100%", borderRadius: 8, border: "1px solid var(--ui-border-brass)" }}
            />
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            <a
              href={posterDataUrl}
              download={`compute-bunker-${data.day}.png`}
              className="action-btn is-gold"
              style={{ textDecoration: "none" }}
            >
              <BunkerIcon name="poster" size={14} />
              <span>{t("保存高清 PNG 战报", "Save HD PNG")}</span>
            </a>
            <button type="button" className="action-btn is-cyan" data-copy-poster onClick={onCopyPoster}>
              <BunkerIcon name="spark" size={14} />
              <span>{t("复制战报图片发群", "Copy Poster")}</span>
            </button>
          </div>
        </div>
      )}

      {tab === "collection" && (
        <div key="codex:collection" className="modal-pane-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <KineticRing
            slices={ringSlices}
            centerTitle={t("常驻图鉴光环", "Codex Aura")}
            centerValue={`+${b.codex.permanentBonusPct}%`}
            centerSub={isEn ? `${totalCollectedItems}/${totalCatalogItems} Found` : `${totalCollectedItems}/${totalCatalogItems} 项收录`}
          />
          <div className="hairline-ledger">
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("图鉴总收集度", "Completion")}</span>
              <span className="hairline-ledger-val is-gold">
                {Math.round((totalCollectedItems / Math.max(1, totalCatalogItems)) * 100)}% ({totalCollectedItems}/{totalCatalogItems})
              </span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("当前永久常驻光环", "Permanent Aura")}</span>
              <span className="hairline-ledger-val is-cyan">+{b.codex.permanentBonusPct}%</span>
            </div>
            <div className="hairline-ledger-cell">
              <span className="hairline-ledger-lbl">{t("齐套隐藏奖励", "Full-Set Bonuses")}</span>
              <span className="hairline-ledger-val is-ok is-compact">
                {t("马+8% 芯+8% 团+10%", "Crew+8% Chip+8% VIP+10%")}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
