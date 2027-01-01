import { useEffect, useMemo, useRef, useState } from "react";
import { AFFINITY_THRESHOLDS, AI_SQUAD_CATALOG } from "../catalog";
import {
  PLANET_BUILDING_CATALOG,
  computeLocalSquadFleetPower,
  fleetPowerGrade,
  planetBuildingDefById,
} from "../galaxyCatalog";
import { GalaxyMapCanvas } from "../GalaxyMapCanvas";
import { useBunkerI18n } from "../i18n";
import { PlanetGridCanvas } from "../PlanetGridCanvas";
import type {
  BunkerAppData,
  GalaxyPlanetId,
  PlanetBuildingId,
  PlanetPlacementState,
  PlanetState,
} from "../types";
import { fmtCompactDuration } from "../v2Helpers";
import { BunkerIcon } from "./BunkerIcon";
import { RollingNumber } from "./KineticWidgets";

export type GalaxyViewMode = "map" | "city" | "legacy";

export interface GalaxyColonyOverlayProps {
  data: BunkerAppData;
  viewMode: GalaxyViewMode;
  selectedPlanetId: GalaxyPlanetId;
  busyAction: boolean;
  resolveAssetUrl: (rel: string) => string;
  onChangeViewMode: (mode: GalaxyViewMode) => void;
  onSelectPlanet: (planetId: GalaxyPlanetId) => void;
  onBackToBunker: () => void;
  onSwitchToStarship: () => void;
  onSurveyPlanet: (planetId: GalaxyPlanetId) => void;
  onStartConquest: (planetId: GalaxyPlanetId, leadVipId: string, vanguardCrewIds: string[]) => void;
  onClaimConquest: () => void;
  onSpeedupJob: (jobId: string, mode: "free" | "speedup") => void;
  onClearObstacle: (planetId: GalaxyPlanetId, x: number, y: number) => void;
  onPlaceBuilding: (planetId: GalaxyPlanetId, buildingId: PlanetBuildingId, x: number, y: number, flipped?: boolean) => void;
  onUpgradeBuilding: (planetId: GalaxyPlanetId, instanceId: string) => void;
  onMoveBuilding: (planetId: GalaxyPlanetId, instanceId: string, x: number, y: number, flipped?: boolean) => void;
  onDemolishBuilding: (planetId: GalaxyPlanetId, instanceId: string) => void;
  onAssignGovernor: (planetId: GalaxyPlanetId, actorKind: "" | "vip" | "crew", actorId: string) => void;
  onCollectPlanet: (planetId: GalaxyPlanetId | "") => void;
}

const OBSTACLE_LABELS: Record<string, [string, string]> = {
  rock: ["陨石岩障", "Meteor Boulder"],
  crystal: ["晶化矿簇", "Crystal Cluster"],
  ruins: ["古代遗迹", "Ancient Ruins"],
};

const TERRAIN_LABELS: Record<string, [string, string]> = {
  plain: ["平整地基", "Flat Ground"],
  he3_vein: ["氦-3 富矿脉（钻井 +50%）", "He-3 Rich Vein (+50% Drill)"],
  geo_rift: ["地热裂隙（反应堆 +40% 电力）", "Geothermal Rift (+40% Power)"],
  spec_vein: ["特产富矿脉（精炼厂 +50%）", "Specialty Vein (+50% Refinery)"],
};

function stripLeadingEmoji(raw: string): string {
  return raw.replace(/^[^\u4e00-\u9fa5A-Za-z0-9+\-·]+/, "").trim();
}

export function GalaxyColonyOverlay({
  data,
  viewMode,
  selectedPlanetId,
  busyAction,
  resolveAssetUrl,
  onChangeViewMode,
  onSelectPlanet,
  onBackToBunker,
  onSwitchToStarship,
  onSurveyPlanet,
  onStartConquest,
  onClaimConquest,
  onSpeedupJob,
  onClearObstacle,
  onPlaceBuilding,
  onUpgradeBuilding,
  onMoveBuilding,
  onDemolishBuilding,
  onAssignGovernor,
  onCollectPlanet,
}: GalaxyColonyOverlayProps) {
  const { t, isEn } = useBunkerI18n();
  const galaxy = data.galaxy;
  const colony = data.colony;
  const mats = data.bunker.materials;
  const speedupSec = data.bunker.engineeringQueue?.speedupSeconds ?? 0;

  // Canvas refs
  const mapCanvasElRef = useRef<HTMLCanvasElement | null>(null);
  const mapEngineRef = useRef<GalaxyMapCanvas | null>(null);
  const cityCanvasElRef = useRef<HTMLCanvasElement | null>(null);
  const cityEngineRef = useRef<PlanetGridCanvas | null>(null);

  // Conquest squad builder local selection
  const [leadVipId, setLeadVipId] = useState<string>("cmei");
  const [vanguardCrewIds, setVanguardCrewIds] = useState<string[]>([]);

  // City-builder local interactive state
  const [selectedTile, setSelectedTile] = useState<{ x: number; y: number } | null>(null);
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [placingBuildingId, setPlacingBuildingId] = useState<PlanetBuildingId | null>(null);
  const [layoutMode, setLayoutMode] = useState<boolean>(false);
  const [movingInstanceId, setMovingInstanceId] = useState<string | null>(null);
  const [confirmDemolishId, setConfirmDemolishId] = useState<string | null>(null);

  const selectedPlanet: PlanetState | null = useMemo(() => {
    if (!galaxy) return null;
    return galaxy.planets.find((p) => p.id === selectedPlanetId) ?? galaxy.planets[0] ?? null;
  }, [galaxy, selectedPlanetId]);

  const conqueredPlanets = useMemo(
    () => (galaxy?.planets ?? []).filter((p) => p.conquered),
    [galaxy],
  );

  // Reset tile selection when switching planet
  useEffect(() => {
    setSelectedTile(null);
    setSelectedInstanceId(null);
    setPlacingBuildingId(null);
    setMovingInstanceId(null);
    setConfirmDemolishId(null);
  }, [selectedPlanetId, viewMode]);

  // Seed default best vanguard crew once
  const ownedCrew = useMemo(
    () => [...data.bunker.crew].filter((c) => c.owned).sort((a, b) => b.stars - a.stars),
    [data.bunker.crew],
  );
  useEffect(() => {
    if (vanguardCrewIds.length === 0 && ownedCrew.length > 0) {
      setVanguardCrewIds(ownedCrew.slice(0, 2).map((c) => c.id));
    }
  }, [ownedCrew, vanguardCrewIds.length]);

  // Keep callback & data refs stable so canvases mount ONCE per mode and never blank on state updates
  const latestMapStateRef = useRef({ galaxy: galaxy ?? null, selectedPlanetId, isEn });
  latestMapStateRef.current = { galaxy: galaxy ?? null, selectedPlanetId, isEn };
  const onSelectPlanetRef = useRef(onSelectPlanet);
  onSelectPlanetRef.current = onSelectPlanet;
  const onChangeViewModeRef = useRef(onChangeViewMode);
  onChangeViewModeRef.current = onChangeViewMode;
  const resolveAssetUrlRef = useRef(resolveAssetUrl);
  resolveAssetUrlRef.current = resolveAssetUrl;

  // Mount & sync GalaxyMapCanvas when in map mode (stable mount — zero blank frames on re-render!)
  useEffect(() => {
    if (viewMode !== "map") return undefined;
    const el = mapCanvasElRef.current;
    if (!el) return undefined;
    const engine = new GalaxyMapCanvas({
      canvas: el,
      resolveAssetUrl: (rel) => resolveAssetUrlRef.current(rel),
      onSelectPlanet: (pid) => onSelectPlanetRef.current(pid),
      onEnterPlanet: (pid) => {
        onSelectPlanetRef.current(pid);
        onChangeViewModeRef.current("city");
      },
    });
    mapEngineRef.current = engine;
    const cur = latestMapStateRef.current;
    engine.setState(cur.galaxy, cur.selectedPlanetId, cur.isEn);
    return () => {
      engine.destroy();
      mapEngineRef.current = null;
    };
  }, [viewMode]);

  useEffect(() => {
    if (viewMode === "map") {
      mapEngineRef.current?.setState(galaxy ?? null, selectedPlanetId, isEn);
    }
  }, [viewMode, galaxy, selectedPlanetId, isEn]);

  // Mount & sync PlanetGridCanvas when in city mode
  const tileClickHandlerRef = useRef<(x: number, y: number, pl: PlanetPlacementState | null) => void>(() => {});
  tileClickHandlerRef.current = (x, y, placement) => {
    if (!selectedPlanet) return;
    setConfirmDemolishId(null);

    // 1. Active placement from bottom build palette
    if (placingBuildingId) {
      onPlaceBuilding(selectedPlanet.id, placingBuildingId, x, y, false);
      setPlacingBuildingId(null);
      setSelectedTile({ x, y });
      return;
    }

    // 2. Lossless layout mode: pick building -> tap target tile (or another 1x1 to swap)
    if (layoutMode) {
      if (!movingInstanceId) {
        if (placement) {
          setMovingInstanceId(placement.instanceId);
          setSelectedInstanceId(placement.instanceId);
          setSelectedTile({ x, y });
        }
        return;
      }
      if (placement && placement.instanceId === movingInstanceId) {
        setMovingInstanceId(null);
        return;
      }
      const movingPl = selectedPlanet.placements.find((p) => p.instanceId === movingInstanceId);
      onMoveBuilding(selectedPlanet.id, movingInstanceId, x, y, Boolean(movingPl?.flipped));
      setMovingInstanceId(null);
      setSelectedTile({ x, y });
      return;
    }

    // 3. Normal inspect mode
    setSelectedTile({ x, y });
    setSelectedInstanceId(placement?.instanceId ?? null);
  };

  const latestCityStateRef = useRef({
    planet: selectedPlanet,
    selectedTile,
    selectedInstanceId,
    placingBuildingId,
    layoutMode,
    movingInstanceId,
    isEn,
  });
  latestCityStateRef.current = {
    planet: selectedPlanet,
    selectedTile,
    selectedInstanceId,
    placingBuildingId,
    layoutMode,
    movingInstanceId,
    isEn,
  };

  useEffect(() => {
    if (viewMode !== "city") return undefined;
    const el = cityCanvasElRef.current;
    if (!el) return undefined;
    const engine = new PlanetGridCanvas({
      canvas: el,
      resolveAssetUrl: (rel) => resolveAssetUrlRef.current(rel),
      onTileClick: (x, y, pl) => tileClickHandlerRef.current(x, y, pl),
    });
    cityEngineRef.current = engine;
    engine.setState(latestCityStateRef.current);
    return () => {
      engine.destroy();
      cityEngineRef.current = null;
    };
  }, [viewMode]);

  useEffect(() => {
    if (viewMode === "city") {
      cityEngineRef.current?.setState({
        planet: selectedPlanet,
        selectedTile,
        selectedInstanceId,
        placingBuildingId,
        layoutMode,
        movingInstanceId,
        isEn,
      });
    }
  }, [viewMode, selectedPlanet, selectedTile, selectedInstanceId, placingBuildingId, layoutMode, movingInstanceId, isEn]);

  // Compute live conquest squad power preview
  const squadPowerPreview = useMemo(() => {
    if (!galaxy) return 0;
    const crewMap: Record<string, { stars: number }> = {};
    for (const c of data.bunker.crew) {
      if (c.owned) crewMap[c.id] = { stars: c.stars };
    }
    const baseFromShip = galaxy.baseFleetPower;
    const leadVip = data.bunker.vips.find((v) => v.id === leadVipId);
    const affTier = leadVip
      ? AFFINITY_THRESHOLDS.filter((th) => (leadVip.affinityXp ?? 0) >= th).length
      : 0;
    const vipDelta = leadVip
      ? 35 + (leadVip.combatLevel ?? 1) * 4 + (leadVip.rank ?? 0) * 45 + affTier * 8
      : 0;
    let crewDelta = 0;
    for (const cid of vanguardCrewIds.slice(0, 2)) {
      const cr = crewMap[cid];
      if (cr) {
        crewDelta += Math.round(Math.max(1, cr.stars) * 18 * (cr.stars >= 4 ? 1.5 : 1.0));
      }
    }
    void computeLocalSquadFleetPower;
    return baseFromShip + vipDelta + crewDelta;
  }, [galaxy, data.bunker.vips, data.bunker.crew, leadVipId, vanguardCrewIds]);

  const toggleVanguardCrew = (cid: string) => {
    setVanguardCrewIds((prev) => {
      if (prev.includes(cid)) return prev.filter((x) => x !== cid);
      if (prev.length >= 2) return [prev[1], cid];
      return [...prev, cid];
    });
  };

  if (!galaxy) return null;

  const activeConquest = galaxy.activeConquest;
  const he3Balance = colony?.helium3 ?? 0;
  const alloyBalance = data.station?.orbitAlloy ?? 0;
  const selectedPlacement =
    selectedPlanet && selectedInstanceId
      ? selectedPlanet.placements.find((p) => p.instanceId === selectedInstanceId) ?? null
      : null;
  const selectedPlacementDef = selectedPlacement ? planetBuildingDefById(selectedPlacement.buildingId) ?? null : null;
  const inspectedTile =
    selectedPlanet && selectedTile
      ? selectedPlanet.tiles.find((tl) => tl.x === selectedTile.x && tl.y === selectedTile.y) ?? null
      : null;
  const eligibleGovernorsCrew = ownedCrew.filter((c) => c.stars >= 4);

  return (
    <div className={`galaxy-shell is-mode-${viewMode}`} data-galaxy-shell data-galaxy-mode={viewMode}>
      {/* Full-bleed Stage 2 Canvas Backdrop for Map or 2.5D City-Builder */}
      {viewMode === "map" && (
        <div className="galaxy-canvas-layer" data-galaxy-map-stage>
          <canvas ref={mapCanvasElRef} className="galaxy-canvas-el" aria-label={t("星域星图画布", "Galaxy Star Map")} />
        </div>
      )}
      {viewMode === "city" && (
        <div className="galaxy-canvas-layer" data-planet-city-stage>
          <canvas ref={cityCanvasElRef} className="galaxy-canvas-el" aria-label={t("星球 2.5D 城建沙盘", "Planet 2.5D City Builder")} />
        </div>
      )}

      {/* Top Sub-bar + City Controls grouped in flow stack so nothing overlaps */}
      <div className="galaxy-top-stack">
      <div className="galaxy-subbar brass-panel craft-surface" data-galaxy-subbar>
        <div className="galaxy-mode-pills" role="tablist" aria-label={t("殖民视图切换", "Colony View Switcher")}>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "map"}
            className={`galaxy-mode-btn${viewMode === "map" ? " is-active" : ""}`}
            data-galaxy-tab="map"
            onClick={() => onChangeViewMode("map")}
          >
            <BunkerIcon name="star" size={13} />
            <span>{t(`星域星图 ${galaxy.conqueredCount}/${galaxy.totalPlanets}`, `Star Map ${galaxy.conqueredCount}/${galaxy.totalPlanets}`)}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "city"}
            className={`galaxy-mode-btn${viewMode === "city" ? " is-active" : ""}`}
            data-galaxy-tab="city"
            disabled={conqueredPlanets.length === 0}
            onClick={() => {
              if (!selectedPlanet?.conquered && conqueredPlanets[0]) {
                onSelectPlanet(conqueredPlanets[0].id);
              }
              onChangeViewMode("city");
            }}
          >
            <BunkerIcon name="layers" size={13} />
            <span>{t("星球城建", "City Sandbox")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "legacy"}
            className={`galaxy-mode-btn${viewMode === "legacy" ? " is-active" : ""}`}
            data-galaxy-tab="legacy"
            onClick={() => onChangeViewMode("legacy")}
          >
            <BunkerIcon name="spark" size={13} />
            <span>{t("生态天梯", "Orbital Eco")}</span>
          </button>
        </div>

        <div className="galaxy-subbar-stats">
          <span className="starship-metric-pill is-colony-glow" title={t("殖民地氦-3 储量", "Helium-3 Reserve")}>
            <span className="starship-metric-lbl">{t("氦-3", "He-3")}</span>
            <RollingNumber value={he3Balance.toLocaleString()} className="starship-metric-val is-colony" dataAttrs={{ "data-galaxy-he3": "" }} />
          </span>
          <span className="starship-metric-pill is-cyan-glow starship-hide-sm">
            <span className="starship-metric-lbl">{t("基础战力", "Fleet")}</span>
            <strong className="starship-metric-val" data-galaxy-fleet-power>
              {galaxy.baseFleetPower} ({galaxy.baseFleetPowerGrade})
            </strong>
          </span>
          {galaxy.empireYieldExport > 0 && (
            <span className="starship-metric-pill is-ok starship-hide-sm">
              <span className="starship-metric-lbl">{t("帝国反哺", "Empire")}</span>
              <strong className="starship-metric-val">+{galaxy.empireYieldExport}%</strong>
            </span>
          )}
          {(galaxy.totalPendingHe3 > 0 || galaxy.totalPendingSpec > 0) && (
            <button
              type="button"
              className="action-btn is-gold is-sm"
              data-galaxy-collect-all
              disabled={busyAction}
              onClick={() => onCollectPlanet("")}
            >
              <BunkerIcon name="crate" size={13} />
              <span>
                {t("全星收菜", "Harvest All")} +{galaxy.totalPendingHe3}
                {galaxy.totalPendingSpec > 0 ? ` · +${galaxy.totalPendingSpec}` : ""}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ==================== MODE 2: PLANET CITY TOP BAR (FLOWS CLEANLY BELOW SUBBAR) ==================== */}
      {viewMode === "city" && selectedPlanet && (
        <>
          <div className="planet-city-bar brass-panel craft-surface" data-planet-city-bar>
            <div className="planet-city-bar-left">
              <button
                type="button"
                className="action-btn is-ghost is-sm"
                data-planet-back-map
                onClick={() => onChangeViewMode("map")}
              >
                {t("← 星图", "← Map")}
              </button>
              <div className="planet-switcher-pills">
                {conqueredPlanets.map((cp) => (
                  <button
                    key={cp.id}
                    type="button"
                    className={`planet-switch-chip${cp.id === selectedPlanet.id ? " is-active" : ""}`}
                    data-switch-planet={cp.id}
                    onClick={() => onSelectPlanet(cp.id)}
                  >
                    {cp.code} {isEn ? cp.nameEn.split(" ")[0] : cp.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="planet-city-bar-right">
              <span
                className={`starship-metric-pill${selectedPlanet.powerUsed > selectedPlanet.powerCap - 3 ? " is-warn" : ""}`}
                data-planet-power
              >
                <BunkerIcon name="bolt" size={12} />
                <span>{t("电力", "PWR")}</span>
                <strong>{selectedPlanet.powerUsed}/{selectedPlanet.powerCap}</strong>
              </span>
              <span className="starship-metric-pill" data-planet-cap>
                <span>{t("建筑", "BLD")}</span>
                <strong>{selectedPlanet.placements.length}/{selectedPlanet.buildingCap}</strong>
              </span>
              <span className="starship-metric-pill starship-hide-sm" data-planet-queue>
                <span>{t("工程", "Q")}</span>
                <strong>{selectedPlanet.queueUsed}/{selectedPlanet.queueMax}</strong>
              </span>

              <select
                className="chip-select planet-gov-select"
                aria-label={t("行星总督", "Planetary Governor")}
                data-planet-governor-select
                disabled={busyAction}
                value={selectedPlanet.governorId ? `${selectedPlanet.governorKind}:${selectedPlanet.governorId}` : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    onAssignGovernor(selectedPlanet.id, "", "");
                    return;
                  }
                  const [kind, id] = val.split(":");
                  onAssignGovernor(selectedPlanet.id, kind as "vip" | "crew", id);
                }}
              >
                <option value="">{t("总督：空缺", "Gov: None")}</option>
                <optgroup label={t("AI 天团总督 (+10%+)", "AI Squad Governors")}>
                  {AI_SQUAD_CATALOG.map((v) => (
                    <option key={`vip:${v.id}`} value={`vip:${v.id}`}>
                      {v.name} (VIP)
                    </option>
                  ))}
                </optgroup>
                {eligibleGovernorsCrew.length > 0 && (
                  <optgroup label={t("4★+ 小马总督 (+12%+)", "4★+ Crew Governors")}>
                    {eligibleGovernorsCrew.map((c) => (
                      <option key={`crew:${c.id}`} value={`crew:${c.id}`}>
                        {c.name} ({c.stars}★)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <button
                type="button"
                className={`action-btn is-sm ${layoutMode ? "is-gold" : "is-tonal"}`}
                data-planet-layout-toggle
                onClick={() => {
                  setLayoutMode((v) => !v);
                  setPlacingBuildingId(null);
                  setMovingInstanceId(null);
                }}
              >
                <BunkerIcon name="expand" size={12} />
                <span>{layoutMode ? t("退出布局", "Done Layout") : t("无损布局", "Layout")}</span>
              </button>

              {(selectedPlanet.pendingHe3 > 0 || selectedPlanet.pendingSpec > 0) && (
                <button
                  type="button"
                  className="action-btn is-gold is-sm"
                  data-planet-city-collect
                  disabled={busyAction}
                  onClick={() => onCollectPlanet(selectedPlanet.id)}
                >
                  <BunkerIcon name="crate" size={12} />
                  <span>{t("收菜", "Harvest")} +{selectedPlanet.pendingHe3}</span>
                </button>
              )}
            </div>
          </div>

          {(layoutMode || placingBuildingId) && (
            <div className="planet-mode-banner brass-panel craft-surface" data-planet-mode-banner>
              {placingBuildingId ? (
                <>
                  <span>
                    {t(
                      `建造落位模式：点击任意绿色高亮地块兴建「${planetBuildingDefById(placingBuildingId)?.name ?? ""}」`,
                      `Placement Mode: Click a highlighted tile to build ${planetBuildingDefById(placingBuildingId)?.nameEn ?? ""}`,
                    )}
                  </span>
                  <button type="button" className="action-btn is-ghost is-sm" onClick={() => setPlacingBuildingId(null)}>
                    {t("取消", "Cancel")}
                  </button>
                </>
              ) : (
                <span>
                  {movingInstanceId
                    ? t("无损迁址中：点击空地移动，或点击另一座 1×1 建筑无损互换位置！", "Moving: Click an empty tile to relocate or another 1×1 building to swap!")
                    : t("无损规划模式已开启：点选任意建筑后再点目标地块，免费无损挪动或互换", "Lossless Layout Mode: Select any building, then click destination tile to relocate or swap free.")}
                </span>
              )}
            </div>
          )}
        </>
      )}
      </div>

      {/* ==================== MODE 1: GALAXY STAR MAP DOCK ==================== */}
      {viewMode === "map" && selectedPlanet && (
        <section className="galaxy-planet-dock brass-panel craft-surface modal-pane-enter" data-galaxy-planet-dock={selectedPlanet.id}>
          <div className="galaxy-dock-left">
            <div className="galaxy-dock-thumb" style={{ borderColor: selectedPlanet.accentColor }}>
              <img
                src={resolveAssetUrl(`bunker-aaa/${selectedPlanet.artFile}`)}
                alt={selectedPlanet.name}
              />
            </div>
            <div className="galaxy-dock-meta">
              <div className="row-title">
                <span className="floor-code" style={{ color: selectedPlanet.accentColor }}>{selectedPlanet.code}</span>
                <strong>{isEn ? selectedPlanet.nameEn : selectedPlanet.name}</strong>
                <span className={`row-lv-tag${selectedPlanet.conquered ? " is-ok" : ""}`}>
                  {selectedPlanet.conquered
                    ? `S${selectedPlanet.ecoStage} · ${selectedPlanet.ecoStageName}`
                    : activeConquest?.planetId === selectedPlanet.id
                      ? activeConquest.ready
                        ? t("可插旗", "Ready to Flag")
                        : t("攻占中", "Conquering")
                      : selectedPlanet.surveyed
                        ? t("已勘探", "Surveyed")
                        : t("迷雾中", "Fogged")}
                </span>
              </div>
              <p className="row-meta">{isEn ? selectedPlanet.subtitleEn : selectedPlanet.subtitle}</p>
              <div className="galaxy-dock-chips">
                <span className="meta-chip">
                  {t("专属特产", "Specialty")}: <strong>{isEn ? selectedPlanet.specialtyNameEn : selectedPlanet.specialtyName}</strong>
                </span>
                <span className="meta-chip">
                  {t("目标战力", "Req Power")}: <strong>{selectedPlanet.reqFleetPower} ({selectedPlanet.reqPowerGrade})</strong>
                </span>
                {!selectedPlanet.conquered && (
                  <span className="meta-chip is-gold">
                    {t("首通宝箱", "First Clear")}: +{selectedPlanet.firstClearTickets}{t("币", "Tkt")} · +{selectedPlanet.firstClearHelium3} He-3
                    {selectedPlanet.firstClearSpecialty > 0 ? ` · +${selectedPlanet.firstClearSpecialty} ${selectedPlanet.specialtyName}` : ""}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="galaxy-dock-right">
            {/* Case A: Active Conquest targeting this planet */}
            {activeConquest && activeConquest.planetId === selectedPlanet.id ? (
              <div className="galaxy-conquest-live" data-active-conquest={activeConquest.id}>
                <div className="galaxy-conquest-head">
                  <strong>
                    {activeConquest.leadVipName} · {t("战力", "Power")} {activeConquest.fleetPower}
                  </strong>
                  <span className="row-lv-tag">
                    {activeConquest.ready
                      ? t("100% · 待插旗", "100% · Ready")
                      : `${activeConquest.progressPct}% · ${fmtCompactDuration(activeConquest.remainingSec, isEn)}`}
                  </span>
                </div>
                <div className="hairline-bar" style={{ margin: "6px 0" }}>
                  <div className="hairline-fill" style={{ width: `${activeConquest.progressPct}%` }} />
                </div>
                <div className="galaxy-battle-log">
                  {activeConquest.battleLogs[activeConquest.battleLogs.length - 1]}
                </div>
                <div className="galaxy-dock-actions">
                  {activeConquest.ready ? (
                    <button
                      type="button"
                      className="action-btn is-gold"
                      data-galaxy-claim-conquest
                      disabled={busyAction}
                      onClick={() => onClaimConquest()}
                    >
                      <BunkerIcon name="trophy" size={14} />
                      <span>{t("插旗占领 · 领首通宝箱", "Plant Flag & Claim Chest")}</span>
                    </button>
                  ) : activeConquest.freeFinish ? (
                    <button
                      type="button"
                      className="action-btn is-gold"
                      data-galaxy-conquest-free
                      disabled={busyAction}
                      onClick={() => onSpeedupJob(activeConquest.id, "free")}
                    >
                      <BunkerIcon name="bolt" size={14} />
                      <span>{t("免费秒完登陆", "Free Finish")}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`action-btn ${speedupSec > 0 ? "is-cyan" : "is-ghost"}`}
                      data-galaxy-conquest-boost
                      disabled={busyAction || speedupSec <= 0}
                      onClick={() => onSpeedupJob(activeConquest.id, "speedup")}
                    >
                      <BunkerIcon name="bolt" size={14} />
                      <span>{t("算力加速远征", "Compute Boost")}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : selectedPlanet.conquered ? (
              /* Case B: Conquered Planet -> Enter 2.5D City-Builder or Quick Harvest */
              <div className="galaxy-conquered-panel">
                <div className="galaxy-conquered-metrics">
                  <span>{t("电力", "Power")} <strong>{selectedPlanet.powerUsed}/{selectedPlanet.powerCap}</strong></span>
                  <span>{t("氦-3", "He-3")} <strong>+{selectedPlanet.he3Hourly}/{t("时", "hr")}</strong></span>
                  {selectedPlanet.specHourly > 0 && (
                    <span>{selectedPlanet.specialtyName} <strong>+{selectedPlanet.specHourly}/{t("时", "hr")}</strong></span>
                  )}
                  <span>{t("总督", "Gov")} <strong>{selectedPlanet.governorName || t("空缺", "None")}</strong></span>
                </div>
                <div className="galaxy-dock-actions">
                  <button
                    type="button"
                    className="action-btn is-gold"
                    data-enter-planet-city={selectedPlanet.id}
                    onClick={() => onChangeViewMode("city")}
                  >
                    <BunkerIcon name="layers" size={14} />
                    <span>{t("进入 2.5D 城建沙盘", "Enter 2.5D City Builder")}</span>
                  </button>
                  {(selectedPlanet.pendingHe3 > 0 || selectedPlanet.pendingSpec > 0) && (
                    <button
                      type="button"
                      className="action-btn is-cyan"
                      data-collect-planet={selectedPlanet.id}
                      disabled={busyAction}
                      onClick={() => onCollectPlanet(selectedPlanet.id)}
                    >
                      <BunkerIcon name="crate" size={14} />
                      <span>
                        {t("收菜", "Harvest")} +{selectedPlanet.pendingHe3}
                        {selectedPlanet.pendingSpec > 0 ? ` / +${selectedPlanet.pendingSpec}` : ""}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ) : selectedPlanet.surveyed ? (
              /* Case C: Surveyed Planet -> Strategic Conquest Squad Builder */
              <div className="galaxy-squad-builder" data-conquest-builder={selectedPlanet.id}>
                {selectedPlanet.lockReason ? (
                  <div className="galaxy-lock-box">
                    <span>{selectedPlanet.lockReason}</span>
                    <button type="button" className="action-btn is-cyan is-sm" onClick={onSwitchToStarship}>
                      {t("前往星舰升阶", "Go to Starship")}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="galaxy-squad-row">
                      <label className="galaxy-squad-field">
                        <span>{t("主帅 VIP", "Lead VIP")}</span>
                        <select
                          className="chip-select"
                          value={leadVipId}
                          onChange={(e) => setLeadVipId(e.target.value)}
                          data-conquest-vip-select
                        >
                          {AI_SQUAD_CATALOG.map((v) => {
                            const st = data.bunker.vips.find((x) => x.id === v.id);
                            return (
                              <option key={v.id} value={v.id}>
                                {v.name} (Lv.{st?.combatLevel ?? 1} · {st?.rankTitle ?? t("见习", "Cadet")})
                              </option>
                            );
                          })}
                        </select>
                      </label>
                      <div className="galaxy-power-badge">
                        <span>{t("编队战力", "Squad Power")}</span>
                        <strong className={squadPowerPreview >= selectedPlanet.reqFleetPower ? "is-ok" : "is-warn"}>
                          {squadPowerPreview} / {selectedPlanet.reqFleetPower} ({fleetPowerGrade(squadPowerPreview)})
                        </strong>
                      </div>
                    </div>
                    <div className="galaxy-vanguard-strip">
                      <span className="row-meta">{t("先锋小马 (最多2名)", "Vanguard (up to 2)")}:</span>
                      {ownedCrew.slice(0, 6).map((c) => {
                        const picked = vanguardCrewIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            className={`galaxy-crew-chip${picked ? " is-picked" : ""}`}
                            onClick={() => toggleVanguardCrew(c.id)}
                          >
                            {c.name} {c.stars}★
                          </button>
                        );
                      })}
                    </div>
                    <div className="galaxy-dock-actions">
                      <button
                        type="button"
                        className="action-btn is-gold"
                        data-start-conquest={selectedPlanet.id}
                        disabled={
                          busyAction ||
                          Boolean(activeConquest) ||
                          squadPowerPreview < selectedPlanet.reqFleetPower ||
                          (mats?.colonyPods ?? 0) < selectedPlanet.conquestPodsCost
                        }
                        onClick={() => onStartConquest(selectedPlanet.id, leadVipId, vanguardCrewIds)}
                      >
                        <BunkerIcon name="spark" size={14} />
                        <span>
                          {t(
                            `远征攻占（需 ${selectedPlanet.conquestPodsCost} 登陆舱 · 持有 ${mats?.colonyPods ?? 0}）`,
                            `Launch Conquest (${selectedPlanet.conquestPodsCost} Pods · Owned ${mats?.colonyPods ?? 0})`,
                          )}
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* Case D: Fogged Planet -> Spend StarCharts to Survey */
              <div className="galaxy-survey-panel">
                <div className="row-meta">
                  {selectedPlanet.lockReason
                    ? selectedPlanet.lockReason
                    : t(
                        `消耗 ${selectedPlanet.surveyChartsCost} 张跃迁星图驱散轨道迷雾（当前持有 ${mats?.starCharts ?? 0} 张，星舰远航掉落）`,
                        `Spend ${selectedPlanet.surveyChartsCost} Star Charts to clear fog (Owned: ${mats?.starCharts ?? 0})`,
                      )}
                </div>
                <div className="galaxy-dock-actions">
                  <button
                    type="button"
                    className="action-btn is-cyan"
                    data-survey-planet={selectedPlanet.id}
                    disabled={busyAction || !selectedPlanet.canSurvey}
                    onClick={() => onSurveyPlanet(selectedPlanet.id)}
                  >
                    <BunkerIcon name="spark" size={14} />
                    <span>
                      {t(
                        `驱散迷雾勘探 (${selectedPlanet.surveyChartsCost} 星图)`,
                        `Survey Planet (${selectedPlanet.surveyChartsCost} Charts)`,
                      )}
                    </span>
                  </button>
                  <button type="button" className="action-btn is-ghost is-sm" onClick={onBackToBunker}>
                    {t("返回地堡", "Bunker")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ==================== MODE 2: 7x5 2.5D PLANET CITY-BUILDER INSPECTOR & PALETTE ==================== */}
      {viewMode === "city" && selectedPlanet && (
        <>
          {/* Right-Side Building / Tile Inspector Drawer */}
          {(selectedPlacement || inspectedTile) && (
            <aside className="planet-inspector brass-panel craft-surface modal-pane-enter" data-planet-inspector>
              {selectedPlacement && selectedPlacementDef ? (
                <>
                  <div className="planet-insp-hero">
                    <img
                      src={resolveAssetUrl(`bunker-aaa/${selectedPlacementDef.interiorArtFile}`)}
                      alt={selectedPlacementDef.name}
                    />
                    <button
                      type="button"
                      className="planet-insp-close"
                      aria-label={t("关闭检查器", "Close Inspector")}
                      onClick={() => {
                        setSelectedInstanceId(null);
                        setSelectedTile(null);
                      }}
                    >
                      <BunkerIcon name="close" size={14} />
                    </button>
                    <div className="planet-insp-hero-badge">
                      <img
                        className="planet-insp-mini-sprite"
                        src={resolveAssetUrl(`bunker-aaa/${selectedPlacementDef.spriteFile}`)}
                        alt=""
                      />
                      <span className="floor-code">Lv.{selectedPlacement.level}/{selectedPlacementDef.maxLevel}</span>
                      <strong>{isEn ? selectedPlacementDef.nameEn : selectedPlacementDef.name}</strong>
                    </div>
                  </div>

                  <div className="planet-insp-body">
                    <p className="row-meta">{isEn ? selectedPlacementDef.subtitleEn : selectedPlacementDef.subtitle}</p>

                    <div className="planet-insp-stats">
                      <div className="planet-insp-stat">
                        <span>{t("电力", "Power")}</span>
                        <strong className={selectedPlacement.powerDelta >= 0 ? "is-ok" : ""}>
                          {selectedPlacement.powerDelta >= 0 ? `+${selectedPlacement.powerDelta}` : selectedPlacement.powerDelta}
                        </strong>
                      </div>
                      {selectedPlacement.he3Hourly > 0 && (
                        <div className="planet-insp-stat">
                          <span>{t("氦-3 时产", "He-3/hr")}</span>
                          <strong className="is-colony">+{selectedPlacement.he3Hourly}</strong>
                        </div>
                      )}
                      {selectedPlacement.specHourly > 0 && (
                        <div className="planet-insp-stat">
                          <span>{selectedPlanet.specialtyName}</span>
                          <strong className="is-cyan">+{selectedPlacement.specHourly}/{t("时", "hr")}</strong>
                        </div>
                      )}
                      {selectedPlacement.ecoScore > 0 && (
                        <div className="planet-insp-stat">
                          <span>{t("生态值", "Eco")}</span>
                          <strong className="is-ok">+{selectedPlacement.ecoScore}</strong>
                        </div>
                      )}
                    </div>

                    {(selectedPlacement.synergyTags?.length ?? 0) > 0 && (
                      <div className="planet-insp-synergies" data-building-synergies>
                        {selectedPlacement.synergyTags!.map((tag, idx) => (
                          <span key={idx} className="meta-chip is-ok">
                            {stripLeadingEmoji(tag)}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="planet-insp-actions">
                      {selectedPlacement.activeJob ? (
                        selectedPlacement.activeJob.freeFinish ? (
                          <button
                            type="button"
                            className="action-btn is-gold"
                            data-planet-job-free={selectedPlacement.activeJob.id}
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(selectedPlacement.activeJob!.id, "free")}
                          >
                            <BunkerIcon name="bolt" size={13} />
                            <span>{t("免费秒完施工", "Free Instant Finish")}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={`action-btn ${speedupSec > 0 ? "is-cyan" : "is-ghost"}`}
                            data-planet-job-boost={selectedPlacement.activeJob.id}
                            disabled={busyAction || speedupSec <= 0}
                            onClick={() => onSpeedupJob(selectedPlacement.activeJob!.id, "speedup")}
                          >
                            <BunkerIcon name="bolt" size={13} />
                            <span>
                              {t("算力加速", "Boost")} ({fmtCompactDuration(selectedPlacement.activeJob.remainingSec, isEn)})
                            </span>
                          </button>
                        )
                      ) : selectedPlacement.nextUpgradeHe3 !== null ? (
                        <button
                          type="button"
                          className={`action-btn ${he3Balance >= selectedPlacement.nextUpgradeHe3 ? "is-gold" : "is-ghost"}`}
                          data-planet-upgrade-bld={selectedPlacement.instanceId}
                          disabled={busyAction || he3Balance < selectedPlacement.nextUpgradeHe3}
                          onClick={() => onUpgradeBuilding(selectedPlanet.id, selectedPlacement.instanceId)}
                        >
                          <BunkerIcon name="upgrade" size={13} />
                          <span>
                            {t("升级", "Upgrade")} Lv.{selectedPlacement.level + 1} · {selectedPlacement.nextUpgradeHe3} He-3
                          </span>
                        </button>
                      ) : (
                        <span className="row-max-label">{t("已升至满级", "MAX LEVEL")}</span>
                      )}

                      <div className="planet-insp-subacts">
                        <button
                          type="button"
                          className="action-btn is-tonal is-sm"
                          data-planet-flip-bld={selectedPlacement.instanceId}
                          disabled={busyAction}
                          onClick={() =>
                            onMoveBuilding(
                              selectedPlanet.id,
                              selectedPlacement.instanceId,
                              selectedPlacement.x,
                              selectedPlacement.y,
                              !selectedPlacement.flipped,
                            )
                          }
                        >
                          {t("镜像翻转", "Flip")}
                        </button>
                        <button
                          type="button"
                          className="action-btn is-tonal is-sm"
                          data-planet-relocate-bld={selectedPlacement.instanceId}
                          onClick={() => {
                            setLayoutMode(true);
                            setPlacingBuildingId(null);
                            setMovingInstanceId(selectedPlacement.instanceId);
                          }}
                        >
                          {t("无损挪动", "Move")}
                        </button>
                        {selectedPlacementDef.canDemolish && (
                          confirmDemolishId === selectedPlacement.instanceId ? (
                            <button
                              type="button"
                              className="action-btn is-gold is-sm"
                              data-planet-demolish-confirm={selectedPlacement.instanceId}
                              disabled={busyAction}
                              onClick={() => {
                                onDemolishBuilding(selectedPlanet.id, selectedPlacement.instanceId);
                                setSelectedInstanceId(null);
                                setConfirmDemolishId(null);
                              }}
                            >
                              {t("确认拆除", "Confirm")}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="action-btn is-ghost is-sm"
                              data-planet-demolish-bld={selectedPlacement.instanceId}
                              onClick={() => setConfirmDemolishId(selectedPlacement.instanceId)}
                            >
                              {t("拆除", "Demolish")}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : inspectedTile ? (
                <div className="planet-insp-body">
                  <div className="row-title" style={{ justifyContent: "space-between" }}>
                    <strong>
                      {t(`坐标 (${inspectedTile.x}, ${inspectedTile.y})`, `Tile (${inspectedTile.x}, ${inspectedTile.y})`)}
                    </strong>
                    <button
                      type="button"
                      className="action-btn is-ghost is-sm"
                      onClick={() => setSelectedTile(null)}
                    >
                      <BunkerIcon name="close" size={12} />
                    </button>
                  </div>
                  <p className="row-meta">
                    {TERRAIN_LABELS[inspectedTile.terrain]?.[isEn ? 1 : 0] ?? inspectedTile.terrain}
                  </p>
                  {inspectedTile.obstacle ? (
                    <div className="planet-insp-actions" style={{ marginTop: 10 }}>
                      <div className="meta-chip">
                        {t("障碍", "Obstacle")}: {OBSTACLE_LABELS[inspectedTile.obstacle]?.[isEn ? 1 : 0] ?? inspectedTile.obstacle}
                      </div>
                      {inspectedTile.clearJob ? (
                        inspectedTile.clearJob.freeFinish ? (
                          <button
                            type="button"
                            className="action-btn is-gold is-sm"
                            disabled={busyAction}
                            onClick={() => onSpeedupJob(inspectedTile.clearJob!.id, "free")}
                          >
                            {t("免费秒完清障", "Free Clear")}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="action-btn is-cyan is-sm"
                            disabled={busyAction || speedupSec <= 0}
                            onClick={() => onSpeedupJob(inspectedTile.clearJob!.id, "speedup")}
                          >
                            {t("加速清障", "Boost Clear")} ({fmtCompactDuration(inspectedTile.clearJob.remainingSec, isEn)})
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className="action-btn is-cyan"
                          data-clear-obstacle={`${inspectedTile.x},${inspectedTile.y}`}
                          disabled={busyAction || he3Balance < (inspectedTile.clearCost ?? 80)}
                          onClick={() => onClearObstacle(selectedPlanet.id, inspectedTile.x, inspectedTile.y)}
                        >
                          <BunkerIcon name="pickaxe" size={13} />
                          <span>
                            {t(
                              `清障 (${inspectedTile.clearCost ?? 80} He-3 · 返 +20 粉尘)`,
                              `Clear (${inspectedTile.clearCost ?? 80} He-3 · +20 Dust)`,
                            )}
                          </span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="row-meta" style={{ marginTop: 8 }}>
                      {t("从下方建筑托盘选择建筑，再点击此地块即可落位开工。", "Select a building from the bottom palette, then tap this tile to construct.")}
                    </p>
                  )}
                </div>
              ) : null}
            </aside>
          )}

          {/* Bottom 9-Building Construction Palette */}
          <div className="planet-build-palette brass-panel craft-surface" data-planet-build-palette>
            {PLANET_BUILDING_CATALOG.filter((b) => b.id !== "command_hub").map((bdef) => {
              const curCount = selectedPlanet.placements.filter((p) => p.buildingId === bdef.id).length;
              const cmdLocked = selectedPlanet.commandLevel < bdef.reqCmdLevel;
              const maxReached = curCount >= bdef.maxCount;
              const affordable = he3Balance >= bdef.buildCostHe3 && alloyBalance >= bdef.buildCostAlloy;
              const picked = placingBuildingId === bdef.id;
              return (
                <button
                  key={bdef.id}
                  type="button"
                  className={`planet-palette-card${picked ? " is-picked" : ""}${cmdLocked || maxReached ? " is-disabled" : ""}`}
                  data-palette-bld={bdef.id}
                  disabled={cmdLocked || maxReached}
                  title={isEn ? bdef.subtitleEn : bdef.subtitle}
                  onClick={() => {
                    setLayoutMode(false);
                    setMovingInstanceId(null);
                    setPlacingBuildingId((prev) => (prev === bdef.id ? null : bdef.id));
                  }}
                >
                  <div className="planet-palette-thumb">
                    <img src={resolveAssetUrl(`bunker-aaa/${bdef.spriteFile}`)} alt={bdef.name} />
                    {bdef.footprintW > 1 && <span className="planet-palette-span">2×2</span>}
                    <span className="planet-palette-cnt">{curCount}/{bdef.maxCount}</span>
                  </div>
                  <strong className="planet-palette-name">{isEn ? bdef.nameEn : bdef.name}</strong>
                  <span className={`planet-palette-cost${!affordable && !cmdLocked && !maxReached ? " is-short" : ""}`}>
                    {cmdLocked
                      ? t(`指挥 Lv.${bdef.reqCmdLevel}`, `Hub Lv.${bdef.reqCmdLevel}`)
                      : maxReached
                        ? t("已达上限", "MAX")
                        : `${bdef.buildCostHe3} He-3${bdef.buildCostAlloy > 0 ? ` · ${bdef.buildCostAlloy} 晶` : ""}`}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
