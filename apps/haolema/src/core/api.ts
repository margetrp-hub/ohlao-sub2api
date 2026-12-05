import { dailyTitle } from "../data/dailyTitles";
import type {
  GameEngagementView,
  HorseMode,
  LotteryDrawRecord,
  LotteryDrawResponse,
  LotteryStateView,
  LotteryWinnerBroadcast,
  Player,
  PointsAccountData,
  PointsRedeemResponse,
  QuestActionResponse,
  RankingPeriod,
  RankingSnapshot,
  ScreenTheme,
} from "../types";
import { buildAuthHeaders } from "./runtime";

const SCREEN_THEMES: ScreenTheme[] = [
  "dashboard",
  "api",
  "moba",
  "shooter",
  "video",
  "download",
  "rank",
  "card",
  "afk",
  "fishing",
];

type RawRankingRow = {
  rank?: number | string | null;
  user_id?: number | string;
  name?: string;
  tokens?: number | string;
  requests?: number | string;
  mode?: string;
  screen?: string;
  model?: string;
  listed?: boolean;
  in_top?: boolean;
};

type ApiEnvelope<T> = {
  success?: boolean;
  code?: string;
  message?: string;
  data?: T;
  awarded?: boolean;
};

function finite(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function mapMode(raw?: string): HorseMode {
  if (raw === "sleep") return "sleep";
  if (raw === "game" || raw === "gaming") return "gaming";
  if (raw === "overdrive") return "overdrive";
  return "working";
}

function mapStateLabel(mode: HorseMode): string {
  if (mode === "sleep") return "暂时离开工位";
  if (mode === "gaming") return "摸鱼整活中";
  if (mode === "overdrive") return "并发冲刺中";
  return "API 搬砖中";
}

function mapScreen(row: RawRankingRow, index: number): ScreenTheme {
  if (SCREEN_THEMES.includes(row.screen as ScreenTheme)) {
    return row.screen as ScreenTheme;
  }
  const model = String(row.model ?? "").toLowerCase();
  if (/lol|moba/.test(model)) return "moba";
  if (/cs2|shoot/.test(model)) return "shooter";
  if (/video|sora|veo/.test(model)) return "video";
  if (/embed|sync/.test(model)) return "download";
  return SCREEN_THEMES[index % SCREEN_THEMES.length];
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function requestJSON<T>(
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<ApiEnvelope<T>> {
  const response = await fetchImpl(path, {
    credentials: "include",
    cache: "no-store",
    ...init,
  });
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || payload.success === false) {
    throw new ApiError(
      response.status,
      String(payload.code || `HTTP_${response.status}`),
      String(payload.message || "请求失败"),
    );
  }
  return payload;
}

export async function fetchRanking(
  period: RankingPeriod,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<RankingSnapshot> {
  const payload = await requestJSON<{
    source?: string;
    period?: string;
    generated_at?: string;
    total_tokens?: number;
    active_top_users?: number;
    top10_threshold_tokens?: number;
    current_user?: RawRankingRow | null;
    users?: RawRankingRow[];
  }>(
    `/api/v1/game/ranking?period=${encodeURIComponent(period)}&limit=10`,
    { headers: buildAuthHeaders(), signal },
    fetchImpl,
  );
  const data = payload.data ?? {};
  const currentRow = data.current_user ?? null;
  const currentUserId = currentRow?.user_id;
  const users = Array.isArray(data.users) ? data.users : [];
  const players: Player[] = users.slice(0, 10).map((row, index) => {
    const rank = Math.max(1, Math.trunc(finite(row.rank, index + 1)));
    const mode = mapMode(row.mode);
    const name = String(row.name || "匿名玩家");
    return {
      rank,
      userId: row.user_id,
      name,
      tokens: Math.max(0, finite(row.tokens)),
      requests: Math.max(0, Math.trunc(finite(row.requests))),
      state: mapStateLabel(mode),
      mode,
      screen: mapScreen(row, index),
      title: dailyTitle({ rank, userId: row.user_id, name, mode }),
      self: currentUserId !== undefined && String(row.user_id ?? "") === String(currentUserId),
    };
  });

  const currentRank =
    currentRow?.rank == null ? null : Math.max(1, Math.trunc(finite(currentRow.rank)));

  return {
    period,
    source: String(data.source || "sub2api"),
    totalTokens: Math.max(0, finite(data.total_tokens)),
    activeUsers: Math.max(0, Math.min(10, Math.round(finite(data.active_top_users)))),
    top10ThresholdTokens: Math.max(0, finite(data.top10_threshold_tokens)),
    generatedAt: String(data.generated_at || new Date().toISOString()),
    players,
    currentUser: currentRow
      ? {
          userId: currentRow.user_id ?? "",
          name: String(currentRow.name || "当前玩家"),
          rank: currentRank,
          tokens: Math.max(0, finite(currentRow.tokens)),
          listed: currentRow.listed === true,
          inTop: currentRow.in_top === true,
        }
      : null,
  };
}

export async function fetchPointsAccount(
  fetchImpl: typeof fetch = fetch,
): Promise<PointsAccountData> {
  try {
    const payload = await requestJSON<PointsAccountData>(
      "/api/v1/game/points/account?limit=20&offset=0",
      { headers: buildAuthHeaders() },
      fetchImpl,
    );
    return payload.data!;
  } catch (err) {
    if (err instanceof ApiError && err.code === "points_account_required") {
      return {
        accountId: "",
        balance: 0,
        day: new Date().toISOString().slice(0, 10),
        checkedIn: false,
        checkInPoints: 0,
        checkInEnabled: true,
        consumptionRewardEnabled: false,
        consumptionPointsPerUsd: 0,
        pendingConsumptionMicros: 0,
        linked: false,
        entries: [],
        hasMore: false,
        needsActivation: true,
      };
    }
    throw err;
  }
}

export async function activatePointsAccount(
  fetchImpl: typeof fetch = fetch,
): Promise<{ account: PointsAccountData; awarded: boolean }> {
  const payload = await requestJSON<PointsAccountData>(
    "/api/v1/game/points/account?limit=20&offset=0",
    { method: "POST", headers: buildAuthHeaders(true), body: "{}" },
    fetchImpl,
  );
  return { account: payload.data!, awarded: Boolean(payload.awarded) };
}

export async function checkinPoints(
  fetchImpl: typeof fetch = fetch,
): Promise<{ account: PointsAccountData; awarded: boolean }> {
  const payload = await requestJSON<PointsAccountData>(
    "/api/v1/game/points/checkin?limit=20&offset=0",
    { method: "POST", headers: buildAuthHeaders(true), body: "{}" },
    fetchImpl,
  );
  return { account: payload.data!, awarded: Boolean(payload.awarded) };
}

export async function fetchLotteryState(
  fetchImpl: typeof fetch = fetch,
): Promise<LotteryStateView> {
  const payload = await requestJSON<LotteryStateView>(
    "/api/v1/game/lottery/state",
    { headers: buildAuthHeaders() },
    fetchImpl,
  );
  return payload.data!;
}

export async function drawLottery(
  count: 1 | 5,
  fetchImpl: typeof fetch = fetch,
): Promise<LotteryDrawResponse> {
  const payload = await requestJSON<LotteryDrawResponse>(
    "/api/v1/game/lottery/draw",
    {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ count }),
    },
    fetchImpl,
  );
  return payload.data!;
}

export async function fetchLotteryHistory(
  limit = 20,
  fetchImpl: typeof fetch = fetch,
): Promise<{ items: LotteryDrawRecord[]; total: number }> {
  const payload = await requestJSON<{ items?: LotteryDrawRecord[]; total?: number }>(
    `/api/v1/game/lottery/history?limit=${limit}&offset=0`,
    { headers: buildAuthHeaders() },
    fetchImpl,
  );
  return {
    items: Array.isArray(payload.data?.items) ? payload.data.items : [],
    total: Number(payload.data?.total ?? 0),
  };
}

export async function fetchLotteryWinners(
  limit = 12,
  fetchImpl: typeof fetch = fetch,
): Promise<LotteryWinnerBroadcast[]> {
  const payload = await requestJSON<LotteryWinnerBroadcast[]>(
    `/api/v1/game/lottery/winners?limit=${limit}`,
    { headers: buildAuthHeaders() },
    fetchImpl,
  );
  return Array.isArray(payload.data) ? payload.data : [];
}

export async function fetchGameEngagement(
  fetchImpl: typeof fetch = fetch,
): Promise<GameEngagementView> {
  const payload = await requestJSON<GameEngagementView>(
    "/api/v1/game/engagement",
    { headers: buildAuthHeaders() },
    fetchImpl,
  );
  return payload.data!;
}

export async function submitPracticeScore(
  score: number,
  fetchImpl: typeof fetch = fetch,
): Promise<QuestActionResponse> {
  const payload = await requestJSON<QuestActionResponse>(
    "/api/v1/game/engagement/practice",
    {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ score: Math.max(0, Math.round(score)) }),
    },
    fetchImpl,
  );
  return payload.data!;
}

export async function claimBossEgg(
  hits: number,
  fetchImpl: typeof fetch = fetch,
): Promise<QuestActionResponse> {
  const payload = await requestJSON<QuestActionResponse>(
    "/api/v1/game/engagement/boss-egg",
    {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ hits: Math.max(0, Math.round(hits)) }),
    },
    fetchImpl,
  );
  return payload.data!;
}

export async function sendStationKudos(
  targetUserId: number,
  fetchImpl: typeof fetch = fetch,
): Promise<QuestActionResponse> {
  const payload = await requestJSON<QuestActionResponse>(
    "/api/v1/game/engagement/kudos",
    {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ target_user_id: targetUserId }),
    },
    fetchImpl,
  );
  return payload.data!;
}

export async function redeemPoints(
  itemId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PointsRedeemResponse> {
  const payload = await requestJSON<PointsRedeemResponse>(
    "/api/v1/game/points/redeem",
    {
      method: "POST",
      headers: buildAuthHeaders(true),
      body: JSON.stringify({ item_id: itemId }),
    },
    fetchImpl,
  );
  return payload.data!;
}
