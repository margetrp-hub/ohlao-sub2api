import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { AI_SQUAD_CATALOG } from "../catalog";
import { useBunkerI18n } from "../i18n";
import type { BunkerAppData, StarshipDeckId, StarshipRouteId } from "../types";
import { BunkerIcon } from "./BunkerIcon";
import { RollingNumber, SpringSegmentedControl } from "./KineticWidgets";

export type StarshipTab = "decks" | "seats" | "voyages";

const STARSHIP_DECK_ORDER: readonly StarshipDeckId[] = [
  "warp_core",
  "observatory",
  "bridge",
  "cargo_bay",
  "hydroponics",
  "hangar",
];

export function StarshipOverlay({
  data,
  selectedDeck,
  busyAction,
  portalTarget,
  resolveAssetUrl,
  onSelectDeck,
  onBackToBunker,
  onLaunch,
  onUnlockDeck,
  onUpgradeDeck,
  onAssignSeat,
  onCollectYield,
  onStartVoyage,
  onClaimVoyage,
}: {
  data: BunkerAppData;
  selectedDeck: StarshipDeckId | null;
  busyAction: boolean;
  portalTarget?: HTMLElement | null;
  resolveAssetUrl: (rel: string) => string;
  onSelectDeck: (deckId: StarshipDeckId) => void;
  onBackToBunker: () => void;
  onLaunch: (anchor: HTMLElement) => void;
  onUnlockDeck: (deckId: StarshipDeckId, anchor: HTMLElement) => void;
  onUpgradeDeck: (deckId: StarshipDeckId, anchor: HTMLElement) => void;
  onAssignSeat: (seatIndex: number, vipId: string, anchor: HTMLElement) => void;
  onCollectYield: (anchor: HTMLElement) => void;
  onStartVoyage: (routeId: StarshipRouteId, anchor: HTMLElement) => void;
  onClaimVoyage: (anchor: HTMLElement) => void;
}) {
  const { t, isEn, fmtDur } = useBunkerI18n();
  const [tab, setTab] = useState<StarshipTab>("decks");
  const [collapsed, setCollapsed] = useState(false);
  const [pickingSeat, setPickingSeat] = useState<number | null>(null);
  const [hoverVipId, setHoverVipId] = useState<string | null>(null);

  useEffect(() => {
    if (pickingSeat === null) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPickingSeat(null);
      }
    };
    window.addEventListener("keydown", onEsc, true);
    return () => window.removeEventListener("keydown", onEsc, true);
  }, [pickingSeat]);

  const st = data.starship;
  const orderedSeats = useMemo(() => {
    if (!st) return [];
    return [...st.seats].sort(
      (a, b) => STARSHIP_DECK_ORDER.indexOf(a.deckId) - STARSHIP_DECK_ORDER.indexOf(b.deckId),
    );
  }, [st]);
  if (!st) return null;

  const unitLabel = isEn && data.pointsLabel === "积分" ? "pts" : data.pointsLabel;

  // Pre-launch Orbital Drydock onboarding panel
  if (!st.launched) {
    const depthOk = st.curUnderground >= st.reqUnderground || data.bunker.prestige.era >= 2;
    const ptsOk = data.points >= st.launchCost;
    return (
      <section className="starship-drydock-card brass-panel craft-surface" data-starship-drydock>
        <div className="starship-drydock-head">
          <div>
            <span className="starship-kicker">{t("独立基地 · 轨道船坞", "INDEPENDENT BASE · ORBITAL DRYDOCK")}</span>
            <h2>{t("OH-STARSHIP 01 号独立星舰", "OH-STARSHIP 01 · Independent Starship")}</h2>
            <p className="row-meta">
              {t(
                "启航后与地下算力地堡并行运作：双线离线产速互不冲突，支持 6 大独立舱室、AI 天团驻舰 6 席（1 舱 1 席）与深空曲率航线。",
                "Runs in parallel with your Underground Bunker: dual idle timers, 6 independent decks, 6 AI Bridge Officers (1 per bay), and deep-space Warp Voyages.",
              )}
            </p>
          </div>
          <button
            type="button"
            className="action-btn is-ghost is-sm"
            onClick={onBackToBunker}
          >
            {t("← 返回地堡", "← Bunker")}
          </button>
        </div>

        <div className="starship-gate-grid">
          <div className={`starship-gate-item${depthOk ? " is-done" : ""}`}>
            <span>{t("地堡基建门槛", "Bunker Depth Gate")}</span>
            <strong>
              {depthOk
                ? t("已达标", "Ready")
                : isEn
                  ? `${st.curUnderground}/${st.reqUnderground} strata (or Era II)`
                  : `已掘 ${st.curUnderground}/${st.reqUnderground} 层（或纪元 II）`}
            </strong>
          </div>
          <div className={`starship-gate-item${ptsOk ? " is-done" : ""}`}>
            <span>{t("船坞启航造价", "Launch Cost")}</span>
            <strong>
              {data.points.toLocaleString()} / {st.launchCost} {unitLabel}
            </strong>
          </div>
        </div>

        <div className="starship-drydock-actions">
          <button
            type="button"
            className="action-btn is-gold"
            data-starship-launch
            disabled={!st.canLaunch || busyAction}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onLaunch(e.currentTarget)}
          >
            <BunkerIcon name="spark" size={14} />
            <span>
              {st.canLaunch
                ? isEn
                  ? `Launch Starship (${st.launchCost} ${unitLabel})`
                  : `点火启航 · 建造独立星舰 (${st.launchCost} ${unitLabel})`
                : t("条件未达标 · 请先在地堡积蓄战力", "Requirements Not Met")}
            </span>
          </button>
          {!depthOk && (
            <button type="button" className="action-btn is-tonal" onClick={onBackToBunker}>
              {t("前往地堡继续掘进 →", "Dig Deeper in Bunker →")}
            </button>
          )}
        </div>
      </section>
    );
  }

  const seatedVipIds = new Set(st.seats.map((s) => s.vipId).filter(Boolean));
  const pendingCompact =
    st.pendingCollect >= 10000 ? `${(st.pendingCollect / 1000).toFixed(1)}K` : String(st.pendingCollect);

  return (
    <section
      className={`starship-console brass-panel craft-surface${collapsed ? " is-collapsed" : ""}`}
      data-starship-console
    >
      {/* Top telemetry & quick-collect strip */}
      <div className="starship-console-bar">
        <div className="starship-console-metrics">
          <span className="starship-metric-pill">
            <BunkerIcon name="bolt" size={13} />
            <span className="starship-metric-lbl">{t("星舰时产", "Ship Yield")}</span>
            <RollingNumber
              value={`+${st.hourlyYield}/${t("时", "hr")}`}
              className="starship-metric-val is-cyan"
              dataAttrs={{ "data-starship-yield": "" }}
            />
          </span>
          <span className={`starship-metric-pill${st.fullCrewSynergyActive ? " is-gold" : st.seatedCount >= 4 ? " is-cyan-glow" : ""}`}>
            <BunkerIcon name="crew" size={13} />
            <span className="starship-metric-lbl">{t("驻舰", "Bridge")}</span>
            <strong className="starship-metric-val" data-starship-seats-count>
              {st.seatedCount}/6
              {st.fullCrewSynergyActive
                ? t(" · 满编 +20%", " · Full +20%")
                : st.seatedCount >= 4
                  ? t(" · 编队 +12%", " · Squad +12%")
                  : ""}
            </strong>
          </span>
          {st.bunkerSynergyBonusPct > 0 && (
            <span className="starship-metric-pill is-ok">
              <span className="starship-metric-lbl">{t("反哺地堡", "Bunker Buff")}</span>
              <strong className="starship-metric-val">+{st.bunkerSynergyBonusPct}%</strong>
            </span>
          )}
          <span className="starship-metric-pill starship-hide-sm">
            <span className="starship-metric-lbl">{t("舱室", "Decks")}</span>
            <strong className="starship-metric-val">
              {st.unlockedDeckCount}/{st.totalDecks}
            </strong>
          </span>
        </div>

        <div className="starship-console-right">
          {st.activeVoyage && (
            <button
              type="button"
              className={`action-btn is-sm ${st.activeVoyage.ready ? "is-gold" : "is-cyan"}`}
              data-starship-voyage-pill
              onClick={(e: MouseEvent<HTMLButtonElement>) => {
                if (st.activeVoyage?.ready) {
                  onClaimVoyage(e.currentTarget);
                } else {
                  setCollapsed(false);
                  setTab("voyages");
                }
              }}
            >
              {st.activeVoyage.ready
                ? t("航线返航 · 领奖", "Voyage Ready · Claim")
                : `${t("巡航", "Warp")} ${fmtDur(st.activeVoyage.remainingSec)}`}
            </button>
          )}
          <button
            type="button"
            className={`collect-btn starship-collect-btn${st.pendingCollect > 0 ? " is-ready is-primary-pulse" : ""}`}
            data-starship-collect
            disabled={st.pendingCollect <= 0 || busyAction}
            onClick={(e: MouseEvent<HTMLButtonElement>) => onCollectYield(e.currentTarget)}
          >
            <BunkerIcon name="crate" size={14} />
            <span>
              {st.pendingCollect > 0
                ? isEn
                  ? `Ship +${pendingCompact}`
                  : `收星舰 +${pendingCompact}`
                : t("蓄能中", "Charging")}
            </span>
          </button>
          <button
            type="button"
            className="starship-collapse-icon-btn"
            data-starship-collapse
            title={collapsed ? t("展开指挥台", "Expand Console") : t("收起指挥台", "Collapse Console")}
            aria-label={collapsed ? t("展开指挥台", "Expand Console") : t("收起指挥台", "Collapse Console")}
            onClick={() => {
              setCollapsed((c) => !c);
              setPickingSeat(null);
            }}
          >
            <BunkerIcon name={collapsed ? "chevronUp" : "chevronDown"} size={15} />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="starship-tab-row">
            <SpringSegmentedControl<StarshipTab>
              id="starship"
              value={tab}
              onChange={(next) => {
                setTab(next);
                setPickingSeat(null);
              }}
              options={[
                {
                  value: "decks",
                  label: (
                    <>
                      <BunkerIcon name="layers" size={13} />
                      <span>{t(`舱室 S1–S6 (${st.unlockedDeckCount}/${st.totalDecks})`, `Decks (${st.unlockedDeckCount}/${st.totalDecks})`)}</span>
                    </>
                  ),
                  dataAttr: { "data-stab": "decks" },
                },
                {
                  value: "seats",
                  label: (
                    <>
                      <BunkerIcon name="crew" size={13} />
                      <span>{t(`驻舰 6 席 (${st.seatedCount}/6)`, `Bridge (${st.seatedCount}/6)`)}</span>
                    </>
                  ),
                  dataAttr: { "data-stab": "seats" },
                },
                {
                  value: "voyages",
                  label: (
                    <>
                      <BunkerIcon name="spark" size={13} />
                      <span>
                        {st.activeVoyage?.ready
                          ? t("星际航线 · 可领", "Voyages · Ready")
                          : t(`星际航线 (${st.voyagesCompleted})`, `Voyages (${st.voyagesCompleted})`)}
                      </span>
                    </>
                  ),
                  dataAttr: { "data-stab": "voyages" },
                },
              ]}
            />
            <span className="starship-cap-hint">
              {t(`独立离线蓄能上限 ${st.offlineCapHours.toFixed(1)}h · 全舰总加成 +${st.bonusPct}%`, `Offline cap ${st.offlineCapHours.toFixed(1)}h · Ship bonus +${st.bonusPct}%`)}
            </span>
          </div>

          {/* TAB 1: 6 Independent Decks S1-S6 */}
          {tab === "decks" && (
            <div className="starship-deck-grid" data-starship-decks-pane>
              {st.decks.map((d) => {
                const isSel = selectedDeck === d.id;
                const canAffordUnlock = !d.unlocked && data.points >= d.unlockCost;
                const canAffordUpgrade = d.unlocked && d.nextUpgradeCost !== null && data.points >= d.nextUpgradeCost;
                return (
                  <div
                    key={d.id}
                    className={`starship-deck-card${isSel ? " is-selected" : ""}${!d.unlocked ? " is-locked" : ""}`}
                    data-starship-deck={d.id}
                    onClick={() => onSelectDeck(d.id)}
                  >
                    <img
                      className="starship-deck-thumb"
                      src={resolveAssetUrl(`bunker-aaa/room-${d.artBase}.webp`)}
                      alt={isEn ? d.nameEn : d.name}
                      loading="lazy"
                    />
                    <div className="starship-deck-info">
                      <div className="starship-deck-top">
                        <span className="floor-code">{d.code}</span>
                        <strong>{isEn ? d.nameEn : d.name}</strong>
                        <span className="starship-deck-lv">
                          {d.unlocked ? `Lv.${d.level}/${d.maxLevel}` : t("待启", "Locked")}
                        </span>
                      </div>
                      <div className="starship-deck-sub">
                        {isEn ? d.effectTagEn : d.effectTag}
                        {d.unlocked ? ` · +${d.effectiveYield}/${t("时", "h")}` : ""}
                      </div>
                    </div>
                    <div className="starship-deck-act">
                      {!d.unlocked ? (
                        <button
                          type="button"
                          className="action-btn is-gold is-sm"
                          data-deck-unlock={d.id}
                          disabled={!canAffordUnlock || busyAction}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            e.stopPropagation();
                            onUnlockDeck(d.id, e.currentTarget);
                          }}
                        >
                          {t("启用", "Open")} ({d.unlockCost})
                        </button>
                      ) : d.nextUpgradeCost !== null ? (
                        <button
                          type="button"
                          className={`action-btn is-sm ${canAffordUpgrade ? "is-tonal" : "is-ghost"}`}
                          data-deck-upgrade={d.id}
                          disabled={!canAffordUpgrade || busyAction}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            e.stopPropagation();
                            onUpgradeDeck(d.id, e.currentTarget);
                          }}
                        >
                          {t("升级", "Up")} · {d.nextUpgradeCost.toLocaleString()}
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

          {/* TAB 2: 6-Seat AI Squad Bridge Crew (1-to-1 with S1-S6 Decks) */}
          {tab === "seats" && (
            <div className="starship-seats-wrap" data-starship-seats-pane>
              <div className={`starship-synergy-banner${st.fullCrewSynergyActive ? " is-active" : ""}`}>
                <BunkerIcon name="star" size={14} />
                <span>
                  {st.fullCrewSynergyActive
                    ? t(
                        "天团 6/6 全舱满编共鸣已激活：星舰产速 +20% · 星际航线积分 +15% · 6 位角色分驻 S1–S6 全舱值守！",
                        "Full 6/6 All-Bay Synergy Active: +20% Ship Yield · +15% Voyage Points across S1–S6!",
                      )
                    : st.seatedCount >= 4
                      ? t(
                          `天团编队共鸣已生效（${st.seatedCount}/6：星舰 +12% · 航线 +8%）：再补齐剩余席位触发「6/6 全舱满编 +20%」！`,
                          `Squad Synergy Active (${st.seatedCount}/6: +12% Ship · +8% Voyage): Fill all 6 bays for +20% Full Synergy!`,
                        )
                      : t(
                          `天团驻舰 6 席 1 舱 1 席（已就位 ${st.seatedCount}/6）：4 席激活编队 +12%，6 席满编 +20%，轮机长/生态官额外反哺地堡！`,
                          `6 Bridge Officers (1 per bay, ${st.seatedCount}/6): 4+ grants +12%, 6/6 grants +20%; Engineer & Bio-Officer buff Bunker!`,
                        )}
                </span>
              </div>

              <div className="starship-seats-grid">
                {orderedSeats.map((seat) => {
                  const isOpen = pickingSeat === seat.index;
                  const deckCode = st.decks.find((d) => d.id === seat.deckId)?.code ?? "";
                  return (
                    <div
                      key={seat.id}
                      className={`starship-seat-card${seat.vipId ? " is-filled" : ""}${isOpen ? " is-picking" : ""}`}
                      data-starship-seat={seat.index}
                    >
                      <div className="starship-seat-head">
                        <span className="floor-code">
                          {deckCode ? `${deckCode} · ` : ""}
                          {isEn ? seat.roleEn : seat.role}
                        </span>
                        <button
                          type="button"
                          className="action-btn is-tonal is-sm"
                          data-pick-seat={seat.index}
                          onClick={() => {
                            setHoverVipId(null);
                            setPickingSeat(isOpen ? null : seat.index);
                          }}
                        >
                          {isOpen ? t("取消", "Close") : seat.vipId ? t("换人", "Swap") : t("指派", "Assign")}
                        </button>
                      </div>

                      {seat.vipId ? (
                        <div className="starship-seat-officer">
                          <img
                            src={resolveAssetUrl(`bunker-aaa/troupe/${seat.vipId}.webp`)}
                            alt={seat.vipName}
                            loading="lazy"
                          />
                          <div>
                            <strong>{seat.vipName}</strong>
                            <span className="starship-seat-effect">{seat.effectText}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="starship-seat-empty">
                          <span>{isEn ? seat.bonusEn : seat.bonusLabel}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Portal-rendered Floating Bridge Officer Picker (never clipped by console overflow) */}
          {pickingSeat !== null && (() => {
            const activeSeat = st.seats.find((s) => s.index === pickingSeat);
            if (!activeSeat) return null;
            const deckInfo = st.decks.find((d) => d.id === activeSeat.deckId);
            const previewVip = hoverVipId ? data.bunker.vips.find((v) => v.id === hoverVipId) : null;
            const pickerNode = (
              <div
                className="starship-picker-backdrop"
                data-vip-picker-backdrop
                onClick={(e) => {
                  if (e.target === e.currentTarget) setPickingSeat(null);
                }}
              >
                <div
                  className="brass-panel craft-surface starship-vip-picker-sheet"
                  data-vip-picker={activeSeat.index}
                  role="dialog"
                  aria-modal="true"
                  aria-label={t("指派驻舰官", "Assign Bridge Officer")}
                >
                  <div className="starship-picker-head">
                    <div style={{ minWidth: 0 }}>
                      <div className="row-title">
                        <span className="floor-code">{deckInfo?.code ?? "S"}</span>
                        <strong>{isEn ? activeSeat.roleEn : activeSeat.role}</strong>
                        <span className="row-lv-tag">{isEn ? deckInfo?.nameEn : deckInfo?.name}</span>
                      </div>
                      <div className="row-meta" style={{ marginTop: 2 }}>
                        {previewVip
                          ? isEn
                            ? `Preview: ${previewVip.name} (Bond Lv.${previewVip.affinityLevel}) · ${activeSeat.bonusEn}`
                            : `预览：${previewVip.name}（羁绊 Lv.${previewVip.affinityLevel}）· ${activeSeat.bonusLabel}`
                          : isEn
                            ? activeSeat.bonusEn
                            : activeSeat.bonusLabel}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="close-btn"
                      aria-label={t("关闭", "Close")}
                      onClick={() => setPickingSeat(null)}
                    >
                      <BunkerIcon name="close" size={14} />
                    </button>
                  </div>

                  <div className="starship-vip-picker">
                    {AI_SQUAD_CATALOG.map((vip) => {
                      const isHere = activeSeat.vipId === vip.id;
                      const otherSeat = !isHere ? st.seats.find((s) => s.vipId === vip.id) : null;
                      const otherDeckCode = otherSeat ? st.decks.find((d) => d.id === otherSeat.deckId)?.code : "";
                      const vipState = data.bunker.vips.find((v) => v.id === vip.id);
                      const affLv = vipState?.affinityLevel ?? 1;
                      return (
                        <button
                          key={vip.id}
                          type="button"
                          className={`starship-vip-chip${isHere ? " is-active" : ""}${otherSeat ? " is-elsewhere" : ""}`}
                          data-assign-vip={`${activeSeat.index}:${vip.id}`}
                          disabled={busyAction}
                          onMouseEnter={() => setHoverVipId(vip.id)}
                          onMouseLeave={() => setHoverVipId(null)}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => {
                            onAssignSeat(activeSeat.index, vip.id, e.currentTarget);
                            setPickingSeat(null);
                          }}
                        >
                          <img src={resolveAssetUrl(`bunker-aaa/troupe/${vip.id}.webp`)} alt={vip.name} />
                          <div className="starship-vip-chip-meta">
                            <strong>{vip.name}</strong>
                            <span>
                              {isHere
                                ? t("当前驻守", "Active")
                                : otherDeckCode
                                  ? isEn
                                    ? `In ${otherDeckCode} · Swap`
                                    : `在 ${otherDeckCode} · 调岗`
                                  : `Lv.${affLv}`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {activeSeat.vipId && (
                    <div className="starship-picker-foot">
                      <button
                        type="button"
                        className="action-btn is-ghost is-sm"
                        data-clear-seat={activeSeat.index}
                        disabled={busyAction}
                        onClick={(e: MouseEvent<HTMLButtonElement>) => {
                          onAssignSeat(activeSeat.index, "", e.currentTarget);
                          setPickingSeat(null);
                        }}
                      >
                        {t("撤下当前席位（可撤销）", "Clear Seat (Undoable)")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
            return portalTarget ? createPortal(pickerNode, portalTarget) : pickerNode;
          })()}

          {/* TAB 3: Deep-Space Warp Voyages */}
          {tab === "voyages" && (
            <div className="starship-voyages-wrap" data-starship-voyages-pane>
              {st.activeVoyage && (
                <div className={`starship-active-voyage${st.activeVoyage.ready ? " is-ready" : ""}`}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-title">
                      <span className="floor-code">{st.activeVoyage.ready ? t("已返航", "ARRIVED") : t("曲率巡航", "WARPING")}</span>
                      <strong>{st.activeVoyage.routeName}</strong>
                      <span className="row-meta">
                        {st.activeVoyage.ready
                          ? t("战利品已停泊星港，点击卸载入库", "Cargo docked — ready to claim")
                          : `${t("剩余", "ETA")} ${fmtDur(st.activeVoyage.remainingSec)} (${st.activeVoyage.progressPct}%)`}
                      </span>
                    </div>
                    <div className="hairline-bar" style={{ marginTop: 6 }}>
                      <div className="hairline-fill" style={{ width: `${st.activeVoyage.progressPct}%` }} />
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`action-btn is-sm ${st.activeVoyage.ready ? "is-gold" : "is-ghost"}`}
                    data-starship-claim-voyage
                    disabled={!st.activeVoyage.ready || busyAction}
                    onClick={(e: MouseEvent<HTMLButtonElement>) => onClaimVoyage(e.currentTarget)}
                  >
                    {st.activeVoyage.ready ? t("返航领奖", "Claim Loot") : t("巡航中…", "In Flight")}
                  </button>
                </div>
              )}

              <div className="starship-route-grid">
                {st.routes.map((r) => {
                  const canStart = r.unlocked && !st.activeVoyage && !busyAction;
                  return (
                    <div key={r.id} className={`starship-route-card${!r.unlocked ? " is-locked" : ""}`} data-starship-route={r.id}>
                      <div className="starship-route-top">
                        <strong>{isEn ? r.nameEn : r.name}</strong>
                        <span className="floor-code">{fmtDur(r.effectiveDurationSec)}</span>
                      </div>
                      <div className="starship-route-sub">{isEn ? r.subtitleEn : r.subtitle}</div>
                      <div className="starship-route-foot">
                        <span className="starship-route-loot">
                          +{r.effectivePoints} {unitLabel}
                          {r.ticketChance > 0 ? ` · ${Math.round(r.ticketChance * 100)}% ${t("扭蛋币", "Tkt")}` : ""}
                          {r.starCoreChance > 0 ? ` · ${Math.round(r.starCoreChance * 100)}% ${t("星核", "Core")}` : ""}
                        </span>
                        <button
                          type="button"
                          className="action-btn is-cyan is-sm"
                          data-start-voyage={r.id}
                          disabled={!canStart}
                          onClick={(e: MouseEvent<HTMLButtonElement>) => onStartVoyage(r.id, e.currentTarget)}
                        >
                          {!r.unlocked
                            ? t("待解锁", "Locked")
                            : st.activeVoyage
                              ? t("航行中", "Busy")
                              : t("曲率启航", "Warp")}
                        </button>
                      </div>
                      {!r.unlocked && r.lockReason && (
                        <div className="starship-route-lock">{r.lockReason}</div>
                      )}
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
