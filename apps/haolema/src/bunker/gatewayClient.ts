import { dailyTitle } from "./dailyTitles";
import {
  AI_SQUAD_CATALOG,
  CHIP_MAX_LEVEL,
  MAX_DAILY_VIP_INVITES,
  TICKET_EXCHANGE_DAILY_CAP,
  WONDER_CONTRIBUTE_COST,
  mapModelToSquadVip,
} from "./catalog";
import { defaultMaterials, fmtCompactDuration } from "./v2Helpers";
import type { LocalBunkerDemoEngine } from "./localDemoEngine";
import type {
  ActiveRealm,
  BrandRuntimeConfig,
  BuildJobState,
  BunkerAppData,
  BunkerEventKind,
  BunkerPlayer,
  BunkerRankingSnapshot,
  ChipSetId,
  ColonyDirectiveId,
  ColonyOutpostId,
  ColonyShipmentId,
  ColonyState,
  EmpireCollectAllResult,
  FloorId,
  GachaRewardItem,
  GachaRollCount,
  GachaRollSummary,
  GalaxyPlanetId,
  GalaxyState,
  GatewayCapabilities,
  GatewayMode,
  NeighborBunkerSnapshot,
  PlanetBuildingId,
  RankingPeriod,
  StarshipDeckId,
  StarshipRouteId,
  StarshipState,
  StarshipSystemId,
  StationFoundryRecipeId,
  StationModuleId,
  StationOrderId,
  StationResearchId,
  StationState,
  UndergroundFloorId,
} from "./types";

type RuntimeConf = {
  apiBase?: string;
  rankingPath?: string;
  pollMs?: number;
  source?: string;
  brand?: {
    emblem?: string;
    title?: string;
    pointsLabel?: string;
  };
};

const GUEST_KEY = "oh_haolema_guest_id";

const EVENT_LABELS: Record<BunkerEventKind, string> = {
  steam_vent: "液冷铜管泄压散热",
  feed_coffee: "投喂冰红茶提神",
  mine_crystal: "深层采集高能算力晶石",
  pet_cat: "B3 撸沙发招财橘猫",
  overload_429: "镇压 429 洪峰过载",
  crawler_mole: "驱逐算力爬虫地鼠",
};

function shanghaiDayKey(nowMs = Date.now()): string {
  return new Date(nowMs + 8 * 3600_000).toISOString().slice(0, 10);
}

function shanghaiWeekKey(nowMs = Date.now()): string {
  const sh = new Date(nowMs + 8 * 3600_000);
  const d = new Date(Date.UTC(sh.getUTCFullYear(), sh.getUTCMonth(), sh.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function getGuestId(): string {
  try {
    let id = window.localStorage.getItem(GUEST_KEY);
    if (!id) {
      id = `g_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      window.localStorage.setItem(GUEST_KEY, id);
    }
    return id;
  } catch {
    return "g_fallback";
  }
}

let syncedHostToken = "";
if (typeof window !== "undefined") {
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    const payload = event.data as { type?: string; token?: string } | null;
    if (payload?.type === "ohlao:auth-sync" && typeof payload.token === "string") {
      syncedHostToken = payload.token.trim();
    }
  });
}

function readRuntime(): { apiBase: string; forceDemo: boolean; token: string; brand: BrandRuntimeConfig } {
  const url = new URL(window.location.href);
  const w = window as unknown as { OH_HAOLEMA_RUNTIME?: RuntimeConf; __OH_HAOLEMA_CONFIG__?: RuntimeConf };
  const rt = (w.OH_HAOLEMA_RUNTIME ?? w.__OH_HAOLEMA_CONFIG__ ?? {}) as RuntimeConf;
  const apiBase = String(url.searchParams.get("api") ?? rt.apiBase ?? "").trim().replace(/\/+$/, "");
  const forceDemo = url.searchParams.get("demo") === "1";
  const token = String(url.searchParams.get("token") ?? (syncedHostToken || window.localStorage.getItem("auth_token") || "")).trim();
  const brand: BrandRuntimeConfig = {
    emblem: String(rt.brand?.emblem || "OH!").trim().slice(0, 6) || "OH!",
    title: String(rt.brand?.title || "薅乐马算力地堡").trim().slice(0, 24) || "薅乐马算力地堡",
    pointsLabel: String(rt.brand?.pointsLabel || "词元币").trim().slice(0, 8) || "词元币",
  };
  return { apiBase, forceDemo, token, brand };
}

function makeEmptyServerFallback(brand: BrandRuntimeConfig): BunkerAppData {
  const nowMs = Date.now();
  const day = shanghaiDayKey(nowMs);
  const weekKey = shanghaiWeekKey(nowMs);
  return {
    day,
    weekKey,
    points: 0,
    pointsLabel: brand.pointsLabel || "词元币",
    sitePoints: null,
    siteCheckedIn: null,
    myPracticeBest: 0,
    myPracticeWeekBest: 0,
    practiceLeaderboard: [],
    quests: [],
    completedQuestCount: 0,
    totalQuestCount: 0,
    kudosGivenToday: false,
    stationKudos: {},
    eventsHandledToday: 0,
    maxDailyEvents: 15,
    bunker: {
      floors: [],
      unlockedCount: 4,
      totalFloors: 17,
      totalLevel: 0,
      deepestCode: "B2",
      prosperity: 0,
      baseHourlyYield: 0,
      hourlyYield: 0,
      offlineCapHours: 8,
      pendingCollect: 0,
      vipInvites: 0,
      activeVipBuffUntil: 0,
      activeVipBuffPct: 0,
      overclockChipBonus: 0,
      overclock: {
        personalTokens: 0,
        tierIndex: 0,
        badgeTitle: "待机",
        multiplier: 1.0,
        chipBonus: 0,
        totalMultiplier: 1.0,
        nextTierTokens: 500_000,
        nextBadgeTitle: null,
        progressPct: 0,
      },
      tokenAirdrop: {
        lifetimeTokens: 0,
        tokensPerCrate: 200_000,
        pendingTokens: 0,
        claimableCrates: 0,
        claimedToday: 0,
        maxDailyCrates: 10,
        pointsPerCrate: 15,
        nextCratePct: 0,
        ready: false,
      },
      coreOverdrive: {
        rank: 0,
        maxRank: 12,
        unlocked: false,
        unlockHint: "",
        nextCost: 120,
        yieldBonusPct: 0,
        prosperityBonus: 0,
        badgeTitle: "",
      },
      activeModels: [],
      modelHubBonusPct: 0,
      rules: {
        bossPokeHits: 5,
        practicePassScore: 45,
        stressMaxScore: 200,
        vipMaxBatchInvite: MAX_DAILY_VIP_INVITES,
        siteMilestoneB5Points: 25,
        siteMilestoneB10Points: 50,
        siteMilestoneAscendPoints: 50,
        siteMilestoneAlchemyPoints: 20,
      },
      crew: [],
      chips: [],
      tech: [],
      vips: [],
      gacha: {
        tickets: 0,
        ticketOnly: true,
        exchangeToday: 0,
        exchangeCap: TICKET_EXCHANGE_DAILY_CAP,
        nextExchangeCost: 150,
        singleCost: 1,
        tenCost: 10,
        fiftyCost: 50,
        hundredCost: 100,
        totalRolls: 0,
        pitySr: 0,
        pitySrCap: 10,
        pitySsr: 0,
        pitySsrCap: 30,
      },
      codex: {
        crewCollected: 0,
        crewTotal: 15,
        chipsCollected: 0,
        chipsTotal: 12,
        vipsMet: 0,
        vipsTotal: 8,
        permanentBonusPct: 0,
      },
      claimedMilestones: [],
      leaderboard: [],
      prestige: {
        era: 1,
        eraTitle: "",
        starCores: 0,
        totalStarCoresEarned: 0,
        starCoreBonusPct: 0,
        canAscend: false,
        reqProsperity: 0,
        reqUnderground: 10,
        unlockedUnderground: 0,
        reqB10Level: 10,
        curB10Level: 0,
        reqTotalUndergroundLevel: 65,
        curTotalUndergroundLevel: 0,
        eraCostMult: 1,
        ascendRewardCores: 0,
        critChancePct: 0,
        relics: [],
      },
      streak: {
        current: 0,
        best: 0,
        totalCheckins: 0,
        lastDay: "",
        monthlyMedals: 0,
        nextMilestoneDay: 7,
      },
      season: {
        monthKey: day.slice(0, 7),
        xp: 0,
        level: 1,
        maxLevel: 30,
        xpPerLevel: 100,
        currentLevelXp: 0,
        completedSeasons: 0,
        claimableCount: 0,
        rewards: [],
      },
      expeditions: {
        maxSlots: 2,
        active: [],
        readyCount: 0,
        catalog: [],
      },
      achievements: {
        list: [],
        claimedCount: 0,
        totalCount: 0,
        claimableCount: 0,
      },
      advisorVipId: "",
      vipGiftCost: 30,
      vipGiftsToday: 0,
      maxDailyVipGifts: 3,
      fever: {
        active: false,
        until: 0,
        remainingSec: 0,
        multiplier: 1,
        stressTestsToday: 0,
        maxDailyStressTests: 3,
        freeAvailable: true,
        nextCost: 0,
      },
      chipSets: [],
      synergies: [],
      alchemy: {
        brewsToday: 0,
        maxDailyBrews: 5,
        freeAvailable: true,
        nextCost: 0,
        activeBuffUntil: 0,
        activeBuffPct: 0,
        discoveredCount: 0,
        totalRecipes: 8,
        codexBonusPct: 0,
        recipes: [],
      },
      wonder: {
        weekKey,
        progress: 0,
        myContributed: 0,
        contributesToday: 0,
        maxDailyContributes: 5,
        contributeCost: WONDER_CONTRIBUTE_COST,
        globalYieldPct: 0,
        tiers: [],
      },
      social: {
        helpsToday: 0,
        maxDailyHelps: 5,
        helpedTargetsToday: [],
        recentLogs: [],
      },
      nightOwlActive: false,
      materials: defaultMaterials(),
      engineeringQueue: {
        jobs: [],
        caps: {
          bunker: { used: 0, max: 1 },
          starship: { used: 0, max: 1 },
          station: { used: 0, max: 1 },
          colony: { used: 0, max: 1 },
        },
        speedupSeconds: 0,
        speedupPoolCapSec: 43200,
        speedupDailyEarnedSec: 0,
        speedupDailyCapSec: 21600,
        freeFinishThresholdSec: 300,
        buildSpeedBonusPct: 0,
      },
      awakenedAuraPct: 0,
    },
  };
}

export class BunkerGatewayClient {
  private readonly guestId = getGuestId();
  private demoEnginePromise: Promise<LocalBunkerDemoEngine> | null = null;
  private capabilities: GatewayCapabilities = {
    contractVersion: "v1",
    mode: "demo",
    live: false,
    apiBase: "",
    features: { ranking: false, currentUser: false, points: false, engagement: true, bunker: true, lottery: false },
  };
  private supportsServerBunker = false;
  private useUnifiedPrefix = true;

  private getDemoEngine(): Promise<LocalBunkerDemoEngine> {
    if (!this.demoEnginePromise) {
      this.demoEnginePromise = import("./localDemoEngine").then((m) => new m.LocalBunkerDemoEngine());
    }
    return this.demoEnginePromise;
  }


  getCapabilities(): GatewayCapabilities {
    return this.capabilities;
  }


  getBrandConfig(): BrandRuntimeConfig {
    return readRuntime().brand;
  }


  private headers(json = false): HeadersInit {
    const rt = readRuntime();
    const h: Record<string, string> = { Accept: "application/json", "X-Game-Guest": this.guestId };
    if (json) h["Content-Type"] = "application/json";
    if (rt.token) h.Authorization = /^Bearer\s+/i.test(rt.token) ? rt.token : `Bearer ${rt.token}`;
    return h;
  }


  private url(path: string): string {
    return `${readRuntime().apiBase}${path}`;
  }


  async discover(): Promise<GatewayCapabilities> {
    const rt = readRuntime();
    if (rt.forceDemo) {
      this.supportsServerBunker = false;
      this.capabilities = { contractVersion: "v1", mode: "demo", live: false, apiBase: rt.apiBase, features: { ranking: false, currentUser: false, points: false, engagement: true, bunker: true, lottery: false } };
      return this.capabilities;
    }

    try {
      const res = await fetch(this.url("/api/v1/game/capabilities"), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const body = await res.json();
        const d = body?.data;
        if (d) {
          this.useUnifiedPrefix = true;
          this.supportsServerBunker = Boolean(d.features?.bunker);
          const mode: GatewayMode = d.configured ? (d.source === "sub2api" ? "sub2api" : "newapi") : "demo";
          this.capabilities = {
            contractVersion: String(d.contractVersion || "v1"),
            mode,
            live: Boolean(d.configured),
            apiBase: rt.apiBase,
            siteName: typeof d.siteName === "string" ? d.siteName.trim() : "",
            isSubsite: Boolean(d.isSubsite),
            features: { ranking: Boolean(d.features?.ranking), currentUser: Boolean(d.features?.currentUser), points: Boolean(d.features?.points), engagement: true, bunker: true, lottery: Boolean(d.features?.lottery) },
          };
          return this.capabilities;
        }
      }
    } catch {
      // probe embedded
    }

    try {
      const res = await fetch(this.url("/api/v1/game/ranking?period=week&limit=10"), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const body = await res.json();
        if (body?.success && body?.data) {
          this.useUnifiedPrefix = true;
          this.supportsServerBunker = false;
          this.capabilities = { contractVersion: "v1", mode: "sub2api-embedded", live: true, apiBase: rt.apiBase, features: { ranking: true, currentUser: true, points: true, engagement: true, bunker: true, lottery: true } };
          return this.capabilities;
        }
      }
    } catch {
      // demo fallback
    }

    this.supportsServerBunker = false;
    this.capabilities = { contractVersion: "v1", mode: "demo", live: false, apiBase: rt.apiBase, features: { ranking: false, currentUser: false, points: false, engagement: true, bunker: true, lottery: false } };
    return this.capabilities;
  }


  async fetchRanking(period: RankingPeriod): Promise<BunkerRankingSnapshot> {
    if (!this.capabilities.live) return (await this.getDemoEngine()).demoRanking(period);
    const ep = this.useUnifiedPrefix ? `/api/v1/game/ranking?period=${encodeURIComponent(period)}&limit=10` : `/api/ranking?period=${encodeURIComponent(period)}&limit=10`;
    try {
      const res = await fetch(this.url(ep), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      const data = payload?.data ?? {};
      const currentUid = data.current_user?.user_id;
      const personalTokens = Math.max(0, Number(data.current_user?.tokens) || 0);
      const users = Array.isArray(data.users) ? data.users : [];
      const players: BunkerPlayer[] = users.slice(0, 10).map((row: Record<string, unknown>, idx: number) => {
        const rank = Math.max(1, Math.trunc(Number(row.rank) || idx + 1));
        const name = String(row.name || `堡主 #${rank}`);
        return {
          rank,
          userId: (row.user_id as number | string | undefined) ?? idx + 1,
          name,
          tokens: Math.max(0, Number(row.tokens) || 0),
          requests: Math.max(0, Math.trunc(Number(row.requests) || 0)),
          title: dailyTitle({ rank, userId: row.user_id as string | number | undefined, name, mode: "working" }),
          self: currentUid !== undefined && String(row.user_id ?? "") === String(currentUid),
        };
      });
      const selfTokens = personalTokens || players.find((p) => p.self)?.tokens || 0;
      const rawTopModel = String(data.current_user?.top_model || data.station_top_model || "").trim();
      const mappedFav = mapModelToSquadVip(rawTopModel);
      const favoriteVipId = String(
        data.current_user?.favorite_vip_id || data.station_favorite_vip_id || mappedFav?.vipId || "",
      ).trim();
      const favoriteModelFamily = String(
        data.current_user?.favorite_model_family || data.station_favorite_family || mappedFav?.familyLabel || "",
      ).trim();
      return {
        period,
        source: this.capabilities.mode,
        live: true,
        totalTokens: Math.max(0, Number(data.total_tokens) || 0),
        personalTokens: selfTokens,
        personalTopModel: rawTopModel,
        favoriteVipId,
        favoriteModelFamily,
        activeUsers: Math.max(0, Math.min(10, Math.round(Number(data.active_top_users) || players.length))),
        top10ThresholdTokens: Math.max(0, Number(data.top10_threshold_tokens) || 0),
        generatedAt: String(data.generated_at || new Date().toISOString()),
        players,
      };
    } catch {
      return (await this.getDemoEngine()).demoRanking(period);
    }
  }


  private mapServerView(d: Record<string, unknown>): BunkerAppData {
    const fallback = makeEmptyServerFallback(this.getBrandConfig());
    const rawB = (d.bunker ?? {}) as Partial<BunkerAppData["bunker"]>;
    const b: BunkerAppData["bunker"] = {
      ...fallback.bunker,
      ...rawB,
      prestige: { ...fallback.bunker.prestige, ...(rawB.prestige ?? {}) },
      streak: rawB.streak ?? fallback.bunker.streak,
      season: rawB.season ?? fallback.bunker.season,
      expeditions: rawB.expeditions ?? fallback.bunker.expeditions,
      achievements: rawB.achievements ?? fallback.bunker.achievements,
      fever: { ...fallback.bunker.fever, ...(rawB.fever ?? {}) },
      chipSets: rawB.chipSets ?? fallback.bunker.chipSets,
      synergies: rawB.synergies ?? fallback.bunker.synergies,
      alchemy: { ...fallback.bunker.alchemy, ...(rawB.alchemy ?? {}) },
      wonder: rawB.wonder ?? fallback.bunker.wonder,
      social: rawB.social ?? fallback.bunker.social,
      overclock: rawB.overclock ?? fallback.bunker.overclock,
      tokenAirdrop: rawB.tokenAirdrop ?? fallback.bunker.tokenAirdrop,
      coreOverdrive: rawB.coreOverdrive ?? fallback.bunker.coreOverdrive,
      activeModels: Array.isArray(rawB.activeModels) ? rawB.activeModels : [],
      modelHubBonusPct: Number(rawB.modelHubBonusPct ?? 0),
      rules: { ...fallback.bunker.rules!, ...(rawB.rules ?? {}) },
      gacha: { ...fallback.bunker.gacha, ...(rawB.gacha ?? {}) },
      materials: { ...defaultMaterials(), ...(rawB.materials ?? {}) },
      engineeringQueue: rawB.engineeringQueue ?? fallback.bunker.engineeringQueue,
      awakenedAuraPct: Number(rawB.awakenedAuraPct ?? fallback.bunker.awakenedAuraPct ?? 0),
    };
    return {
      day: String(d.day || fallback.day),
      weekKey: String(d.weekKey || fallback.weekKey),
      points: Number(d.gamePoints ?? fallback.points),
      pointsLabel: "词元币",
      sitePoints: typeof d.sitePoints === "number" ? d.sitePoints : null,
      siteCheckedIn: typeof d.siteCheckedIn === "boolean" ? d.siteCheckedIn : null,
      myPracticeBest: Number(d.myPracticeBest ?? 0),
      myPracticeWeekBest: Number(d.myPracticeWeekBest ?? 0),
      practiceLeaderboard: Array.isArray(d.practiceLeaderboard) ? (d.practiceLeaderboard as BunkerAppData["practiceLeaderboard"]) : [],
      quests: Array.isArray(d.quests) ? (d.quests as BunkerAppData["quests"]) : fallback.quests,
      completedQuestCount: Number(d.completedQuestCount ?? fallback.completedQuestCount),
      totalQuestCount: Number(d.totalQuestCount ?? fallback.totalQuestCount),
      kudosGivenToday: Boolean(d.kudosGivenToday),
      stationKudos: (d.stationKudos as Record<string, number>) ?? fallback.stationKudos,
      eventsHandledToday: Number(d.eventsHandledToday ?? 0),
      maxDailyEvents: Number(d.maxDailyEvents ?? 15),
      bunker: b,
      starship: (d.starship as StarshipState | undefined) ?? fallback.starship,
      station: (d.station as StationState | undefined) ?? fallback.station,
      colony: (d.colony as ColonyState | undefined) ?? fallback.colony,
      galaxy: (d.galaxy as GalaxyState | undefined) ?? fallback.galaxy,
    };
  }


  private async postBunker(path: string, payload: Record<string, unknown>): Promise<{ ok: boolean; body: Record<string, unknown> }> {
    try {
      const res = await fetch(this.url(path), {
        method: "POST",
        credentials: "include",
        headers: this.headers(true),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: res.ok && body.success !== false, body };
    } catch {
      return { ok: false, body: { message: "网络异常，操作未生效，请检查连接后重试" } };
    }
  }


  async fetchBunker(stationTokens = 0): Promise<BunkerAppData> {
    if (this.supportsServerBunker) {
      try {
        const qs = stationTokens > 0 ? `?stationTokens=${Math.round(stationTokens)}` : "";
        const res = await fetch(this.url(`/api/v1/game/bunker${qs}`), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const body = await res.json();
          if (body?.data) return this.mapServerView(body.data);
        }
      } catch {
        // local fallback
      }
    }
    return (await this.getDemoEngine()).buildLocalAppData();
  }

  async unlockFloor(floorId: FloorId): Promise<{ ok: boolean; message: string; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/unlock", { floorId });
      if (!ok) return { ok: false, message: String(body.message || "开挖失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const sitePts = Number(d.sitePointsAwarded || 0);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        sitePointsAwarded: sitePts,
        message: d.queued && job
          ? `${floorId.toUpperCase()} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}${job.freeFinish ? " · 可免费秒完" : ""}）`
          : `${floorId.toUpperCase()} 开挖完成（+25 赛季经验${sitePts > 0 ? ` · 站内积分 +${sitePts}` : ""}）`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).unlockFloor(floorId);
  }

  async upgradeFloor(floorId: FloorId): Promise<{ ok: boolean; hitMilestone?: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/upgrade", { floorId });
      if (!ok) return { ok: false, message: String(body.message || "升级失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const job = d.job as BuildJobState | undefined;
      if (d.queued && job) {
        return {
          ok: true,
          message: `${floorId.toUpperCase()} Lv.${job.targetLevel} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}${job.freeFinish ? " · 可免费秒完" : ""}）`,
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
      const hitMilestone = Boolean(d.hitMilestone);
      return {
        ok: true,
        hitMilestone,
        message: hitMilestone ? `质变突破 Lv.${d.newLevel}（产速 x${d.milestoneMult}）` : `升至 Lv.${d.newLevel}「${d.tierName}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).upgradeFloor(floorId);
  }

  async upgradeTech(techId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/tech/upgrade", { techId });
      if (!ok) return { ok: false, message: String(body.message || "研发失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${job.targetName} Lv.${job.targetLevel} 已加入研发队列（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `科技升级至 Lv.${d.newLevel}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).upgradeTech(techId);
  }

  async startExpedition(missionId: string, crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/expedition/start", { missionId, crewId });
      if (!ok) return { ok: false, message: String(body.message || "派遣失败"), data: await this.fetchBunker() };
      return { ok: true, message: "远征小队已出发，返航后即可领取战利品", data: this.mapServerView((body.data as Record<string, unknown>).engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).startExpedition(missionId, crewId);
  }

  async claimExpedition(expeditionId: string): Promise<{ ok: boolean; greatSuccess?: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/expedition/claim", { expeditionId });
      if (!ok) return { ok: false, message: String(body.message || "尚未返航"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, greatSuccess: Boolean(d.greatSuccess), message: String(d.report || "远征战利品已入库"), data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).claimExpedition(expeditionId);
  }

  async claimSeasonReward(level: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/season/claim", { level });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `已领取 Lv.${level} 通行证奖励：${d.rewardSummary || ""}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).claimSeasonReward(level);
  }

  async claimAchievement(achievementId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/achievement/claim", { achievementId });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `成就达成：${d.rewardSummary || ""}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).claimAchievement(achievementId);
  }

  async ascendBunker(): Promise<{ ok: boolean; message: string; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/ascend", {});
      if (!ok) return { ok: false, message: String(body.message || "暂未达成飞升门槛"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const sitePts = Number(d.sitePointsAwarded || 0);
      return {
        ok: true,
        sitePointsAwarded: sitePts,
        message: `成功飞升至纪元 ${d.newEra}，获得 +${d.gainCores} 枚星核${sitePts > 0 ? ` · 站内积分 +${sitePts}` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).ascendBunker();
  }

  async upgradeRelic(relicId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/relic/upgrade", { relicId });
      if (!ok) return { ok: false, message: String(body.message || "强化失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `星核圣物强化至 Lv.${d.newLevel}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).upgradeRelic(relicId);
  }

  async recruitCrew(crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/recruit", { crewId });
      if (!ok) return { ok: false, message: String(body.message || "招募失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: d.synthesized ? "碎片合成成功！新小马已入队" : "新小马已报到",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).recruitCrew(crewId);
  }

  async assignCrew(crewId: string, floorId: UndergroundFloorId | ""): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/assign", { crewId, floorId });
      if (!ok) return { ok: false, message: String(body.message || "派驻失败"), data: await this.fetchBunker() };
      return { ok: true, message: floorId ? `已派驻至 ${floorId.toUpperCase()}` : "已调回待命", data: this.mapServerView((body.data as Record<string, unknown>).engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).assignCrew(crewId, floorId);
  }

  async autoAssignCrew(): Promise<{ ok: boolean; assigned: number; activeSynergies: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/auto-assign", {});
      if (!ok) return { ok: false, assigned: 0, activeSynergies: 0, message: String(body.message || "一键派驻失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const assigned = Number(d.assigned || 0);
      const syn = Number(d.activeSynergies || 0);
      return {
        ok: true,
        assigned,
        activeSynergies: syn,
        message: `一键最优派驻完成：${assigned} 位小马上岗${syn > 0 ? `，激活 ${syn} 组双人羁绊` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).autoAssignCrew();
  }

  async starUpCrew(crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/star", { crewId });
      if (!ok) return { ok: false, message: String(body.message || "升星失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: Number(d.newStars) >= 6 ? "EX 觉醒达成！全文明四基地产速 +5%" : `成功晋升至 ${d.newStars}★`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).starUpCrew(crewId);
  }

  async trainCrew(
    crewId: string,
    steps = 1,
  ): Promise<{
    ok: boolean;
    trainedLevels: number;
    newLevel: number;
    crossedMilestone: boolean;
    milestoneLevel: number;
    message: string;
    data: BunkerAppData;
  }> {
    const safeSteps = Math.max(1, Math.min(10, Math.trunc(steps || 1)));
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/train", { crewId, steps: safeSteps });
      if (!ok) {
        return {
          ok: false,
          trainedLevels: 0,
          newLevel: 1,
          crossedMilestone: false,
          milestoneLevel: 0,
          message: String(body.message || "小马特训失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const trainedLevels = Number(d.trainedLevels || 1);
      const newLevel = Number(d.newLevel || 1);
      const crossedMilestone = Boolean(d.crossedMilestone);
      const milestoneLevel = Number(d.milestoneLevel || 0);
      const crewName = String(d.crewName || crewId);
      return {
        ok: true,
        trainedLevels,
        newLevel,
        crossedMilestone,
        milestoneLevel,
        message: crossedMilestone
          ? `${crewName} 突破至 Lv.${newLevel}！触发里程碑质变 +6%`
          : `${crewName} 特训 +${trainedLevels} 级 → Lv.${newLevel}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).trainCrew(crewId, steps);
  }

  async empireCollectAll(): Promise<EmpireCollectAllResult> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/empire/collect-all", {});
      if (!ok) {
        return {
          ok: false,
          sourcesCollected: 0,
          bunkerPoints: 0,
          starDust: 0,
          orbitAlloy: 0,
          colonyHe3: 0,
          planetHe3: 0,
          planetSpec: 0,
          planetsCollected: 0,
          specBreakdown: {},
          message: String(body.message || "全域巡收失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const specRaw = (d.specBreakdown as Record<string, number>) || {};
      return {
        ok: true,
        sourcesCollected: Number(d.sourcesCollected || 0),
        bunkerPoints: Number(d.bunkerPoints || 0),
        bunkerCrit: Boolean(d.bunkerCrit),
        starDust: Number(d.starDust || 0),
        orbitAlloy: Number(d.orbitAlloy || 0),
        colonyHe3: Number(d.colonyHe3 || 0),
        planetHe3: Number(d.planetHe3 || 0),
        planetSpec: Number(d.planetSpec || 0),
        planetsCollected: Number(d.planetsCollected || 0),
        specBreakdown: specRaw,
        message: "全域一键巡收完成",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).empireCollectAll();
  }

  async equipChip(floorId: UndergroundFloorId, slotIndex: number, chipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/equip", { floorId, slotIndex, chipId });
      if (!ok) return { ok: false, message: String(body.message || "装卸失败"), data: await this.fetchBunker() };
      return { ok: true, message: chipId ? "芯片已插装生效" : "已卸下芯片", data: this.mapServerView((body.data as Record<string, unknown>).engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).equipChip(floorId, slotIndex, chipId);
  }

  async autoEquipChips(floorId: UndergroundFloorId | "" = ""): Promise<{
    ok: boolean;
    changedFloors: number;
    totalEquipped: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/auto-equip", { floorId });
      if (!ok) {
        return { ok: false, changedFloors: 0, totalEquipped: 0, message: String(body.message || "一键放入失败"), data: await this.fetchBunker() };
      }
      const d = body.data as Record<string, unknown>;
      const totalEquipped = Number(d.totalEquipped || 0);
      const changedFloors = Number(d.changedFloors || 0);
      return {
        ok: true,
        changedFloors,
        totalEquipped,
        message: floorId
          ? `${floorId.toUpperCase()} 已一键放入最优芯片（共 ${totalEquipped} 槽）`
          : `全堡已一键最优配装（覆盖 ${changedFloors || 1} 层，共 ${totalEquipped} 枚芯片）`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).autoEquipChips(floorId);
  }

  async claimAllRewards(
    scope: "all" | "season" | "achievements" | "expeditions" | "wonder" | "milestones",
    stationTokens = 0,
  ): Promise<{ ok: boolean; claimedCount: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/rewards/claim-all", { scope, stationTokens });
      if (!ok) {
        return { ok: false, claimedCount: 0, message: String(body.message || "当前暂无可领取奖励"), data: await this.fetchBunker(stationTokens) };
      }
      const d = body.data as Record<string, unknown>;
      const cnt = Number(d.claimedCount || 0);
      return {
        ok: true,
        claimedCount: cnt,
        message: `一键领取 ${cnt} 项奖励：${String(d.summary || "")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).claimAllRewards(scope, stationTokens);
  }

  async upgradeChip(chipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/upgrade", { chipId });
      if (!ok) return { ok: false, message: String(body.message || "强化失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: Number(d.newLevel) >= CHIP_MAX_LEVEL ? "UR 传奇重铸完成！全堡光环 +5%" : `芯片强化至 Lv.${d.newLevel}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).upgradeChip(chipId);
  }

  async rollGacha(count: GachaRollCount): Promise<{
    ok: boolean;
    message: string;
    rewards: GachaRewardItem[];
    summary?: GachaRollSummary;
    data: BunkerAppData;
  }> {
    const safeCount = count === 50 || count === 100 ? 50 : count === 10 ? 10 : 1;
    const label = safeCount === 50 ? "50连" : safeCount === 10 ? "十连" : "单抽";
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/gacha/roll", { count: safeCount });
      if (!ok) return { ok: false, message: String(body.message || "扭蛋失败"), rewards: [], data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `${label}开仓完成`,
        rewards: (d.rewards as GachaRewardItem[]) || [],
        summary: d.summary as GachaRollSummary | undefined,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).rollGacha(count);
  }

  async greetAiVip(
    vipId: string,
    useInvite = false,
    isFavoriteModel = false,
    count = 1,
  ): Promise<{ ok: boolean; invitedCount: number; awarded: number; extra: string; name: string; data: BunkerAppData }> {
    const reqCount = useInvite ? Math.min(MAX_DAILY_VIP_INVITES, Math.max(1, Math.floor(count || 1))) : 1;
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/greet", { vipId, useInvite, isFavoriteModel, count: reqCount });
      if (!ok) return { ok: false, invitedCount: 0, awarded: 0, extra: String(body.message || "接待失败"), name: "", data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, invitedCount: Number(d.invitedCount || reqCount), awarded: Number(d.awardedPoints || 0), extra: String(d.extra || ""), name: String(d.name || ""), data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).greetAiVip(vipId, useInvite, isFavoriteModel, count);
  }

  async claimMilestone(tierId: string, stationTokens: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/milestone/claim", { tierId, stationTokens });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `已领取空投：${d.rewardSummary || ""}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).claimMilestone(tierId, stationTokens);
  }

  async collectIdle(): Promise<{ collected: number; critical?: boolean; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/collect", {});
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return { collected: Number(d.collected || 0), critical: Boolean(d.critical), data: this.mapServerView(d.engagement as Record<string, unknown>) };
      }
    }
    return (await this.getDemoEngine()).collectIdle();
  }

  async triggerEvent(kind: BunkerEventKind): Promise<{ awarded: number; critical?: boolean; extraDrop?: string; label: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/event", { kind });
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          critical: Boolean(d.critical),
          extraDrop: String(d.extraDrop || ""),
          label: String(d.label || EVENT_LABELS[kind]),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    return (await this.getDemoEngine()).triggerEvent(kind);
  }

  async checkin(): Promise<{ awarded: number; alreadyDone: boolean; streakBonusMsg?: string; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/checkin", {});
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          alreadyDone: Boolean(d.alreadyDone),
          streakBonusMsg: String(d.streakBonusMsg || ""),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    return (await this.getDemoEngine()).checkin();
  }

  async sendKudos(targetUserId: number | string): Promise<{ awarded: number; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/kudos", { targetUserId });
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    return (await this.getDemoEngine()).sendKudos(targetUserId);
  }

  async claimBossEgg(hits: number): Promise<{ awarded: number; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/boss-egg", { hits });
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    return (await this.getDemoEngine()).claimBossEgg(hits);
  }

  async claimTokenAirdrop(): Promise<{
    ok: boolean;
    message: string;
    crates: number;
    awardedPoints: number;
    extraText?: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/airdrop/claim", {});
      if (!ok) {
        return {
          ok: false,
          message: String(body.message || "暂无可拆算力补给箱"),
          crates: 0,
          awardedPoints: 0,
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const crates = Number(d.crates || 0);
      const pts = Number(d.awardedPoints || 0);
      const extra = String(d.extraText || "");
      return {
        ok: true,
        crates,
        awardedPoints: pts,
        extraText: extra,
        message: `拆开 ${crates} 个 API 算力补给箱：+${pts} 词元币${extra ? `、${extra}` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).claimTokenAirdrop();
  }

  async upgradeCoreOverdrive(): Promise<{ ok: boolean; message: string; newRank?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/overdrive/upgrade", {});
      if (!ok) return { ok: false, message: String(body.message || "奇点炉心调谐失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        newRank: Number(d.newRank || 0),
        message: `奇点炉心调谐至 +${d.newRank} 阶！永久 +4% 产速、+120 繁荣度、+1 星核与 +1 扭蛋币`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).upgradeCoreOverdrive();
  }

  async submitPracticeScore(score: number): Promise<{
    ok: boolean;
    score: number;
    isNewRecord: boolean;
    drillSettled: boolean;
    grade: string;
    feverMultiplier: number;
    awardedPoints: number;
    drillBonusTickets: number;
    drillBonusShards: number;
    sitePointsAwarded: number;
    data: BunkerAppData;
  }> {
    const safeScore = Math.max(0, Math.min(50000, Math.round(score)));
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/practice", { score: safeScore });
      if (ok && body.data) {
        const d = body.data as Record<string, unknown>;
        return {
          ok: true,
          score: Number(d.score || safeScore),
          isNewRecord: Boolean(d.isNewRecord),
          drillSettled: Boolean(d.drillSettled),
          grade: String(d.grade || ""),
          feverMultiplier: Number(d.feverMultiplier || 1.15),
          awardedPoints: Number(d.awardedPoints || 0),
          drillBonusTickets: Number(d.drillBonusTickets || 0),
          drillBonusShards: Number(d.drillBonusShards || 0),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    return (await this.getDemoEngine()).submitPracticeScore(score);
  }

  async startStressTest(): Promise<{ ok: boolean; message: string; drillPending?: boolean; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/stress-test", {});
      if (!ok) return { ok: false, message: String(body.message || "压力测试启动失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        drillPending: Boolean(d.drillPending),
        message: "30 秒 429 洪峰抢修战打响！连击得分越高，后续 10 分钟 Fever 倍率最高飙至 1.6x！",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).startStressTest();
  }

  async giftAiVip(vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/gift", { vipId });
      if (!ok) return { ok: false, message: String(body.message || "投喂失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `送上「${d.favDrink}」，羁绊升至 Lv.${d.affinityLevel}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).giftAiVip(vipId);
  }

  async setAdvisorVip(vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/advisor", { vipId });
      if (!ok) return { ok: false, message: String(body.message || "签署失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: d.advisorVipId ? `${d.advisorName} 已入驻 B1 担任首席顾问` : "已解除首席驻场顾问",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).setAdvisorVip(vipId);
  }

  async forgeChip(chipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/forge", { chipId });
      if (!ok) return { ok: false, message: String(body.message || "重铸失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: String(d.rewardText || "芯片重铸完成"), data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).forgeChip(chipId);
  }

  async forgeChipsBatch(opts: { setId?: ChipSetId | ""; includeSsr?: boolean } = {}): Promise<{
    ok: boolean;
    forgedCount: number;
    message: string;
    data: BunkerAppData;
  }> {
    const setId = opts.setId || "";
    const includeSsr = Boolean(opts.includeSsr);
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/forge-batch", { setId, includeSsr });
      if (!ok) {
        return { ok: false, forgedCount: 0, message: String(body.message || "一键重铸失败"), data: await this.fetchBunker() };
      }
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        forgedCount: Number(d.forgedCount || 0),
        message: String(d.rewardText || "一键重铸跃升完成"),
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).forgeChipsBatch(opts);
  }

  async brewAlchemy(params: { temp: string; context: string; batch: string }): Promise<{
    ok: boolean;
    message: string;
    isOom?: boolean;
    sitePointsAwarded?: number;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/alchemy/brew", params);
      if (!ok) return { ok: false, message: String(body.message || "开炉失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const recipe = (d.recipe || {}) as { id?: string; name?: string; rarity?: string };
      const extra = d.extraText ? `，${d.extraText}` : "";
      const sitePts = Number(d.sitePointsAwarded || 0);
      return {
        ok: true,
        isOom: recipe.id === "pill_oom",
        sitePointsAwarded: sitePts,
        message: `炼出 [${recipe.rarity}]「${recipe.name}」+${d.awardedPoints} 词元币${extra}${d.isNew ? "（新图鉴 +2% 永久产速）" : ""}${sitePts > 0 ? ` · 宗师站内积分 +${sitePts}` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).brewAlchemy(params);
  }

  async fetchNeighborBunker(targetUserId: number | string, targetName = ""): Promise<{ ok: boolean; message: string; neighbor: NeighborBunkerSnapshot | null }> {
    const tid = String(targetUserId);
    if (this.supportsServerBunker) {
      try {
        const q = new URLSearchParams({ targetUserId: tid, targetName }).toString();
        const res = await fetch(this.url(`/api/v1/game/bunker/visit?${q}`), { credentials: "include", headers: this.headers() });
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok || body.success === false) {
          return { ok: false, message: String(body.message || "无法访问该地堡"), neighbor: null };
        }
        return { ok: true, message: "", neighbor: body.data as NeighborBunkerSnapshot };
      } catch {
        // fallback to demo neighbor
      }
    }
    return (await this.getDemoEngine()).fetchNeighborBunker(targetUserId, targetName);
  }

  async helpNeighbor(targetUserId: number | string, targetName = ""): Promise<{
    ok: boolean;
    message: string;
    neighbor: NeighborBunkerSnapshot | null;
    data: BunkerAppData;
  }> {
    const tid = String(targetUserId);
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/visit/help", { targetUserId: tid, targetName });
      if (!ok) return { ok: false, message: String(body.message || "互助失败"), neighbor: null, data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const ticketStr = d.gotTicket ? " + 1 扭蛋币" : "";
      return {
        ok: true,
        message: `互助成功，获得 +${d.awardedPoints} 词元币${ticketStr}（今日余 ${d.helpsRemainingToday} 次）`,
        neighbor: d.neighbor as NeighborBunkerSnapshot,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).helpNeighbor(targetUserId, targetName);
  }

  async contributeWonder(stationTokens: number, all = false): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/wonder/contribute", { stationTokens, all });
      if (!ok) return { ok: false, message: String(body.message || "投料失败"), data: await this.fetchBunker(stationTokens) };
      const d = body.data as Record<string, unknown>;
      const times = Number(d.times || 1);
      const total = Number(d.contributed || WONDER_CONTRIBUTE_COST);
      return {
        ok: true,
        message: `共建投料 ×${times} (+${total})，${d.shardName ? `获赠 ${d.shardName}碎片 +${d.shardsGained || 1} 与 ` : ""}+${15 * times} 赛季经验`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).contributeWonder(stationTokens, all);
  }

  async claimWonderTier(tier: number, stationTokens: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/wonder/claim", { tier, stationTokens });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker(stationTokens) };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `领取奇观宝箱：${d.rewardSummary}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).claimWonderTier(tier, stationTokens);
  }

  async launchStarship(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/launch", {});
      if (!ok) return { ok: false, message: String(body.message || "星舰启航失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const data = this.mapServerView(d.engagement as Record<string, unknown>);
      return {
        ok: true,
        message: `独立星舰启航！S1/S3 上线并获赠 ${data.starship?.starDust ?? 400} 起步曲率星尘`,
        data,
      };
    }
    return (await this.getDemoEngine()).launchStarship();
  }

  async unlockStarshipDeck(deckId: StarshipDeckId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/deck/unlock", { deckId });
      if (!ok) return { ok: false, message: String(body.message || "启用舱室失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.starship?.decks.find((x) => x.id === deckId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : deckId} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `已启用星舰舱室 ${def ? `${def.code} ${def.name}` : deckId}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).unlockStarshipDeck(deckId);
  }

  async upgradeStarshipDeck(deckId: StarshipDeckId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/deck/upgrade", { deckId });
      if (!ok) return { ok: false, message: String(body.message || "升级舱室失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.starship?.decks.find((x) => x.id === deckId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : deckId} Lv.${job.targetLevel} 已排程改装（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def ? `${def.code} ${def.name}` : deckId} 升级至 Lv.${d.level ?? ""}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).upgradeStarshipDeck(deckId);
  }

  async upgradeStarshipSystem(systemId: StarshipSystemId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/system/upgrade", { systemId });
      if (!ok) return { ok: false, message: String(body.message || "改装升级失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.starship?.systems.find((x) => x.id === systemId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def?.name ?? systemId} Lv.${job.targetLevel} 已排程研发（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def?.name ?? systemId} 改装升至 Lv.${d.level ?? ""}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).upgradeStarshipSystem(systemId);
  }

  async assignStarshipSeat(seatIndex: number, vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/seat/assign", { seatIndex, vipId });
      if (!ok) return { ok: false, message: String(body.message || "驻舰派驻失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const sdef = eng.starship?.seats[seatIndex];
      const vdef = AI_SQUAD_CATALOG.find((v) => v.id === vipId);
      return {
        ok: true,
        message: vipId
          ? `已派驻 ${vdef?.name ?? vipId} 担任${sdef?.role ?? "舰桥官"}`
          : `已清空${sdef?.role ?? "舰桥席位"}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).assignStarshipSeat(seatIndex, vipId);
  }

  async collectStarshipYield(): Promise<{ ok: boolean; collected: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/collect", {});
      if (!ok) return { ok: false, collected: 0, message: String(body.message || "收取星舰星尘失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const collected = Number(d.collected || 0);
      return {
        ok: true,
        collected,
        message: collected > 0 ? `星舰曲率星尘入库 +${collected} 星尘` : "当前星舰暂无待收取星尘",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).collectStarshipYield();
  }

  async startStarshipVoyage(routeId: StarshipRouteId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/voyage/start", { routeId });
      if (!ok) return { ok: false, message: String(body.message || "启航巡航失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const rdef = eng.starship?.routes.find((r) => r.id === routeId);
      return {
        ok: true,
        message: `曲率引擎点火！星舰已驶向「${rdef?.name ?? routeId}」`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).startStarshipVoyage(routeId);
  }

  async claimStarshipVoyage(): Promise<{
    ok: boolean;
    starDust: number;
    points: number;
    tickets: number;
    shards: number;
    starCores: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/voyage/claim", {});
      if (!ok) {
        return {
          ok: false,
          starDust: 0,
          points: 0,
          tickets: 0,
          shards: 0,
          starCores: 0,
          message: String(body.message || "航线领奖失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const dust = Number(d.starDust || 0);
      const pts = Number(d.points || 0);
      const tickets = Number(d.tickets || 0);
      const shards = Number(d.shards || 0);
      const starCores = Number(d.starCores || 0);
      const parts = [];
      if (dust > 0) parts.push(`+${dust} 星尘`);
      if (pts > 0) parts.push(`+${pts} 积分`);
      if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
      if (shards > 0) parts.push(`+${shards} 碎片`);
      if (starCores > 0) parts.push(`+${starCores} 星核`);
      return {
        ok: true,
        starDust: dust,
        points: pts,
        tickets,
        shards,
        starCores,
        message: `星舰返航卸载完毕：${parts.join(" · ")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).claimStarshipVoyage();
  }

  async launchStation(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/launch", {});
      if (!ok) return { ok: false, message: String(body.message || "轨道太空站建造失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const data = this.mapServerView(d.engagement as Record<string, unknown>);
      return {
        ok: true,
        message: `OH-STATION 01 太空站建成！O1/O2 上线并获赠 ${data.station?.orbitAlloy ?? 300} 轨道晶圆`,
        data,
      };
    }
    return (await this.getDemoEngine()).launchStation();
  }

  async unlockStationModule(moduleId: StationModuleId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/module/unlock", { moduleId });
      if (!ok) return { ok: false, message: String(body.message || "启用太空站模块失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.station?.modules.find((m) => m.id === moduleId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : moduleId} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `已启用太空站模块 ${def ? `${def.code} ${def.name}` : moduleId}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).unlockStationModule(moduleId);
  }

  async upgradeStationModule(moduleId: StationModuleId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/module/upgrade", { moduleId });
      if (!ok) return { ok: false, message: String(body.message || "升级太空站模块失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.station?.modules.find((m) => m.id === moduleId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : moduleId} Lv.${job.targetLevel} 已排程升级（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def ? `${def.code} ${def.name}` : moduleId} 升至 Lv.${d.level ?? ""}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).upgradeStationModule(moduleId);
  }

  async collectStationYield(): Promise<{ ok: boolean; collected: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/collect", {});
      if (!ok) return { ok: false, collected: 0, message: String(body.message || "收取轨道晶圆失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const collected = Number(d.collected || 0);
      return {
        ok: true,
        collected,
        message: collected > 0 ? `太空站轨道晶圆入库 +${collected} 晶圆` : "当前太空站暂无待收取晶圆",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).collectStationYield();
  }

  async runStationOrder(orderId: StationOrderId): Promise<{
    ok: boolean;
    rewardOrbitAlloy: number;
    rewardTickets: number;
    rewardShards: number;
    rewardStarCores: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/order/run", { orderId });
      if (!ok) {
        return {
          ok: false,
          rewardOrbitAlloy: 0,
          rewardTickets: 0,
          rewardShards: 0,
          rewardStarCores: 0,
          message: String(body.message || "精炼订单执行失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const alloy = Number(d.rewardOrbitAlloy || 0);
      const tickets = Number(d.rewardTickets || 0);
      const shards = Number(d.rewardShards || 0);
      const starCores = Number(d.rewardStarCores || 0);
      const parts: string[] = [];
      if (alloy > 0) parts.push(`+${alloy} 晶圆`);
      if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
      if (shards > 0) parts.push(`+${shards} 碎片`);
      if (starCores > 0) parts.push(`+${starCores} 星核`);
      return {
        ok: true,
        rewardOrbitAlloy: alloy,
        rewardTickets: tickets,
        rewardShards: shards,
        rewardStarCores: starCores,
        message: `星港订单交付完成：${parts.join(" · ")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).runStationOrder(orderId);
  }

  async upgradeStationResearch(researchId: StationResearchId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/research/upgrade", { researchId });
      if (!ok) return { ok: false, message: String(body.message || "轨道科研升级失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.station?.research.find((r) => r.id === researchId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def?.name ?? researchId} Lv.${job.targetLevel} 已排程科研（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def?.name ?? researchId} 科研升至 Lv.${d.level ?? ""}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).upgradeStationResearch(researchId);
  }

  async seedDemoStarship(opts?: { launched?: boolean; warping?: boolean; readyToClaim?: boolean }): Promise<BunkerAppData> {
    if (this.capabilities.live) return this.fetchBunker();
    return (await this.getDemoEngine()).seedDemoStarship(opts);
  }

  async seedDemoStation(opts?: { launched?: boolean }): Promise<BunkerAppData> {
    if (this.capabilities.live) return this.fetchBunker();
    return (await this.getDemoEngine()).seedDemoStation(opts);
  }

  async launchColony(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/launch", {});
      if (!ok) return { ok: false, message: String(body.message || "建立行星殖民地失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const data = this.mapServerView(d.engagement as Record<string, unknown>);
      return {
        ok: true,
        message: `OH-COLONY 01 行星着陆成功！C1/C2 上线并获赠 ${data.colony?.helium3 ?? 350} 氦-3`,
        data,
      };
    }
    return (await this.getDemoEngine()).launchColony();
  }

  async unlockColonyOutpost(outpostId: ColonyOutpostId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/outpost/unlock", { outpostId });
      if (!ok) return { ok: false, message: String(body.message || "启用殖民地前哨失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.colony?.outposts.find((o) => o.id === outpostId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : outpostId} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `已启用殖民地前哨 ${def ? `${def.code} ${def.name}` : outpostId}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).unlockColonyOutpost(outpostId);
  }

  async upgradeColonyOutpost(outpostId: ColonyOutpostId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/outpost/upgrade", { outpostId });
      if (!ok) return { ok: false, message: String(body.message || "升级殖民地前哨失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.colony?.outposts.find((o) => o.id === outpostId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : outpostId} Lv.${job.targetLevel} 已排程扩建（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def ? `${def.code} ${def.name}` : outpostId} 升至 Lv.${d.level ?? ""}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).upgradeColonyOutpost(outpostId);
  }

  async collectColonyYield(): Promise<{ ok: boolean; collected: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/collect", {});
      if (!ok) return { ok: false, collected: 0, message: String(body.message || "收取殖民地氦-3 失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const collected = Number(d.collected || 0);
      return {
        ok: true,
        collected,
        message: collected > 0 ? `行星殖民地氦-3 入库 +${collected} 氦-3` : "当前殖民地暂无待收取氦-3",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).collectColonyYield();
  }

  async runColonyShipment(shipmentId: ColonyShipmentId): Promise<{
    ok: boolean;
    rewardHelium3: number;
    rewardPoints: number;
    rewardStarDust: number;
    rewardTickets: number;
    rewardShards: number;
    rewardStarCores: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/shipment/run", { shipmentId });
      if (!ok) {
        return {
          ok: false,
          rewardHelium3: 0,
          rewardPoints: 0,
          rewardStarDust: 0,
          rewardTickets: 0,
          rewardShards: 0,
          rewardStarCores: 0,
          message: String(body.message || "天梯货运执行失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const he3 = Number(d.rewardHelium3 || 0);
      const pts = Number(d.rewardPoints || 0);
      const dust = Number(d.rewardStarDust || 0);
      const tickets = Number(d.rewardTickets || 0);
      const shards = Number(d.rewardShards || 0);
      const cores = Number(d.rewardStarCores || 0);
      const parts: string[] = [];
      if (he3 > 0) parts.push(`+${he3} 氦-3`);
      if (pts > 0) parts.push(`+${pts} 积分`);
      if (dust > 0) parts.push(`+${dust} 星尘`);
      if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
      if (shards > 0) parts.push(`+${shards} 碎片`);
      if (cores > 0) parts.push(`+${cores} 星核`);
      return {
        ok: true,
        rewardHelium3: he3,
        rewardPoints: pts,
        rewardStarDust: dust,
        rewardTickets: tickets,
        rewardShards: shards,
        rewardStarCores: cores,
        message: `天梯货运交付完成：${parts.join(" · ")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).runColonyShipment(shipmentId);
  }

  async upgradeColonyDirective(directiveId: ColonyDirectiveId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/directive/upgrade", { directiveId });
      if (!ok) return { ok: false, message: String(body.message || "推进生态法令失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.colony?.directives.find((x) => x.id === directiveId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def?.name ?? directiveId} Lv.${job.targetLevel} 已排程推进（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def?.name ?? directiveId} 升至 Lv.${d.level ?? ""}`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).upgradeColonyDirective(directiveId);
  }

  async speedupJob(
    jobId: string,
    mode: "free" | "speedup",
    seconds = 0,
  ): Promise<{ ok: boolean; completed?: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/queue/speedup", { jobId, mode, seconds });
      if (!ok) return { ok: false, message: String(body.message || "工程加速失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const completed = Boolean(d.completed);
      return {
        ok: true,
        completed,
        message: mode === "free" ? "免费秒完已生效" : completed ? "算力加速完成，任务已就绪！" : "算力加速已注入",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).speedupJob(jobId, mode, seconds);
  }

  async syncQueues(): Promise<{ ok: boolean; completedCount: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/queue/sync", {});
      if (!ok) return { ok: false, completedCount: 0, data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        completedCount: Number(d.completedCount || 0),
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).syncQueues();
  }

  async exchangeGachaTicket(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/gacha/exchange", {});
      if (!ok) return { ok: false, message: String(body.message || "兑换扭蛋币失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `兑换成功 +1 扭蛋币（今日 ${d.exchangeToday ?? ""}/${TICKET_EXCHANGE_DAILY_CAP}）`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).exchangeGachaTicket();
  }

  async dismantleChip(chipId: string, batchAll = false): Promise<{ ok: boolean; gainDust: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/dismantle", { chipId, batchAll });
      if (!ok) return { ok: false, gainDust: 0, message: String(body.message || "分解芯片失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const gainDust = Number(d.gainDust || 0);
      return {
        ok: true,
        gainDust,
        message: `分解富余芯片，收获 +${gainDust} 芯片粉尘`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).dismantleChip(chipId, batchAll);
  }

  async breakthroughVip(vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/breakthrough", { vipId });
      if (!ok) return { ok: false, message: String(body.message || "位阶突破失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `位阶突破成功！晋升为「${String(d.rankTitle || "")}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).breakthroughVip(vipId);
  }

  async startStationFoundry(recipeId: StationFoundryRecipeId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/foundry/start", { recipeId });
      if (!ok) return { ok: false, message: String(body.message || "启动工坊制造失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const def = eng.station?.foundryRecipes?.find((r) => r.id === recipeId);
      return {
        ok: true,
        message: `轨道工坊已开工打造「${def?.name ?? recipeId}」`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).startStationFoundry(recipeId);
  }

  async claimStationFoundry(jobId = ""): Promise<{ ok: boolean; claimedCount: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/foundry/claim", { jobId });
      if (!ok) return { ok: false, claimedCount: 0, message: String(body.message || "领取工坊产物失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        claimedCount: Number(d.claimedCount || 1),
        message: String(d.summary || "工坊成品已入库"),
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).claimStationFoundry(jobId);
  }

  async assignStationCrew(crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/crew/assign", { crewId });
      if (!ok) return { ok: false, message: String(body.message || "太空站外派失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: crewId ? `已外派驻站专家：工坊耗时 -15% · 15% 暴击双倍产出` : "已撤回太空站外派小马",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).assignStationCrew(crewId);
  }

  async ascendStarshipHull(): Promise<{ ok: boolean; newTier?: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/hull/ascend", {});
      if (!ok) return { ok: false, message: String(body.message || "星舰升阶失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        newTier: Number(d.newTier || 2),
        message: `星舰升阶成功！晋升「${String(d.tierName || "")}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).ascendStarshipHull();
  }

  async surveyGalaxyPlanet(planetId: GalaxyPlanetId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/survey", { planetId });
      if (!ok) return { ok: false, message: String(body.message || "勘探星球失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const pdef = eng.galaxy?.planets.find((p) => p.id === planetId);
      return {
        ok: true,
        message: `星图迷雾已驱散！${pdef ? `${pdef.code} ${pdef.name}` : planetId} 地貌与矿脉坐标已锁定`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).surveyGalaxyPlanet(planetId);
  }

  async startGalaxyConquest(
    planetId: GalaxyPlanetId,
    leadVipId: string,
    vanguardCrewIds: string[],
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/conquest/start", {
        planetId,
        leadVipId,
        vanguardCrewIds,
      });
      if (!ok) return { ok: false, message: String(body.message || "派遣星域远征失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: "远征舰队点火跃迁，开始攻占目标星球！",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).startGalaxyConquest(planetId, leadVipId, vanguardCrewIds);
  }

  async claimGalaxyConquest(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/conquest/claim", {});
      if (!ok) return { ok: false, message: String(body.message || "插旗占领失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `插旗成功！已正式占领「${String(d.planetName || "")}」并开启首通宝箱`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).claimGalaxyConquest();
  }

  async clearPlanetObstacle(planetId: GalaxyPlanetId, x: number, y: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/obstacle/clear", { planetId, x, y });
      if (!ok) return { ok: false, message: String(body.message || "清理障碍失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: "障碍已清理，返还 +20 芯片粉尘",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).clearPlanetObstacle(planetId, x, y);
  }

  async placePlanetBuilding(
    planetId: GalaxyPlanetId,
    buildingId: PlanetBuildingId,
    x: number,
    y: number,
    flipped = false,
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/place", {
        planetId,
        buildingId,
        x,
        y,
        flipped,
      });
      if (!ok) return { ok: false, message: String(body.message || "建造失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const eng = this.mapServerView(d.engagement as Record<string, unknown>);
      const bdef = { name: String(d.buildingName || buildingId) };
      return {
        ok: true,
        message: `${bdef?.name ?? buildingId} 已在 (${x},${y}) 建成投产！`,
        data: eng,
      };
    }
    return (await this.getDemoEngine()).placePlanetBuilding(planetId, buildingId, x, y, flipped);
  }

  async upgradePlanetBuilding(planetId: GalaxyPlanetId, instanceId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/upgrade", { planetId, instanceId });
      if (!ok) return { ok: false, message: String(body.message || "升级建筑失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `星球建筑已升至 Lv.${d.level ?? ""}！`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).upgradePlanetBuilding(planetId, instanceId);
  }

  async movePlanetBuilding(
    planetId: GalaxyPlanetId,
    instanceId: string,
    x: number,
    y: number,
    flipped = false,
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/move", {
        planetId,
        instanceId,
        x,
        y,
        flipped,
      });
      if (!ok) return { ok: false, message: String(body.message || "移动布局失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: "无损布局调整完成 · 邻接光环实时生效！", data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).movePlanetBuilding(planetId, instanceId, x, y, flipped);
  }

  async demolishPlanetBuilding(planetId: GalaxyPlanetId, instanceId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/demolish", { planetId, instanceId });
      if (!ok) return { ok: false, message: String(body.message || "拆除失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: "建筑已拆除并返还 50% 氦-3 建造成本", data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    return (await this.getDemoEngine()).demolishPlanetBuilding(planetId, instanceId);
  }

  async assignPlanetGovernor(
    planetId: GalaxyPlanetId,
    actorKind: "" | "vip" | "crew",
    actorId: string,
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/governor/assign", {
        planetId,
        actorKind,
        actorId,
      });
      if (!ok) return { ok: false, message: String(body.message || "指派总督失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: actorId ? "行星总督已就位 · 产出增益即刻生效！" : "已撤回行星总督",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).assignPlanetGovernor(planetId, actorKind, actorId);
  }

  async collectGalaxyPlanet(planetId: GalaxyPlanetId | "" = ""): Promise<{ ok: boolean; he3: number; spec: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/collect", { planetId });
      if (!ok) return { ok: false, he3: 0, spec: 0, message: String(body.message || "收菜失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        he3: Number(d.collectedHe3 || 0),
        spec: Number(d.collectedSpec || 0),
        message: `星域收菜完成：+${Number(d.collectedHe3 || 0)} 氦-3${Number(d.collectedSpec || 0) > 0 ? ` · +${Number(d.collectedSpec || 0)} 异星特产` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    return (await this.getDemoEngine()).collectGalaxyPlanet(planetId);
  }

  async seedDemoGalaxy(): Promise<BunkerAppData> {
    if (this.capabilities.live) return this.fetchBunker();
    return (await this.getDemoEngine()).seedDemoGalaxy();
  }

  async seedDemoV2(): Promise<BunkerAppData> {
    if (this.capabilities.live) return this.fetchBunker();
    return (await this.getDemoEngine()).seedDemoV2();
  }

  async seedDemoColony(opts?: { launched?: boolean; ecoStage?: 0 | 1 | 2 | 3 }): Promise<BunkerAppData> {
    if (this.capabilities.live) return this.fetchBunker();
    return (await this.getDemoEngine()).seedDemoColony(opts);
  }
}
