import { describe, expect, it } from "vitest";
import {
  ApiError,
  fetchGameEngagement,
  fetchLotteryWinners,
  fetchPointsAccount,
  fetchRanking,
  redeemPoints,
  sendStationKudos,
} from "../core/api";
import { soundEngine } from "../core/sound";

describe("API client", () => {
  it("gracefully marks needsActivation when points account returns 409", async () => {
    const fakeFetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          code: "points_account_required",
          message: "请先开通积分账户",
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      );

    const acc = await fetchPointsAccount(fakeFetch as unknown as typeof fetch);
    expect(acc.needsActivation).toBe(true);
    expect(acc.balance).toBe(0);
  });

  it("parses ranking rows and computes self marker", async () => {
    const fakeFetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            source: "sub2api",
            period: "week",
            total_tokens: 150000,
            active_top_users: 1,
            current_user: { user_id: 7, name: "al***", rank: 1, tokens: 150000, listed: true, in_top: true },
            users: [
              { rank: 1, user_id: 7, name: "al***", tokens: 150000, requests: 20, mode: "overdrive", model: "gpt-image-1" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const snap = await fetchRanking("week", undefined, fakeFetch as unknown as typeof fetch);
    expect(snap.players).toHaveLength(1);
    expect(snap.players[0].self).toBe(true);
    expect(snap.players[0].mode).toBe("overdrive");
  });

  it("throws typed ApiError on unauthorized ranking request", async () => {
    const fakeFetch = async () =>
      new Response(JSON.stringify({ success: false, code: "unauthorized", message: "请先登录" }), {
        status: 401,
      });

    await expect(
      fetchRanking("today", undefined, fakeFetch as unknown as typeof fetch),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("parses top10 threshold, engagement, winners, kudos and redeem safely", async () => {
    const rankRes = new Response(
      JSON.stringify({
        success: true,
        data: {
          total_tokens: 50000,
          active_top_users: 2,
          top10_threshold_tokens: 12000,
          users: [],
        },
      }),
      { status: 200 },
    );
    const snap = await fetchRanking("week", undefined, (async () => rankRes) as unknown as typeof fetch);
    expect(snap.top10ThresholdTokens).toBe(12000);

    const eng = await fetchGameEngagement(
      (async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              day: "2026-12-05",
              weekKey: "2026-W49",
              quests: [{ key: "checkin", label: "签到", description: "", rewardPoints: 10, done: true }],
              completedQuestCount: 1,
              totalQuestCount: 5,
              myPracticeBest: 620,
              myPracticeWeekBest: 620,
              practiceLeaderboard: [],
              kudosGivenToday: false,
              stationKudos: { "7": 3 },
              redeemEnabled: true,
              redeemAvailable: true,
              redeemDailyLimit: 3,
              redeemTodayCount: 0,
              redeemRemainingToday: 3,
              redeemItems: [],
            },
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    );
    expect(eng.myPracticeBest).toBe(620);
    expect(eng.stationKudos["7"]).toBe(3);

    const winners = await fetchLotteryWinners(
      10,
      (async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: [{ id: "w1", playerName: "玩家 7", rewardUsd: 1, rewardPoints: 0, prizeLabel: "$1.00 额度", createdAt: "" }],
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    );
    expect(winners).toHaveLength(1);
    expect(winners[0].prizeLabel).toBe("$1.00 额度");

    const kudos = await sendStationKudos(
      9,
      (async () =>
        new Response(
          JSON.stringify({ success: true, data: { awardedPoints: 2, alreadyDone: false, balance: 120, targetKudos: 4 } }),
          { status: 200 },
        )) as unknown as typeof fetch,
    );
    expect(kudos.awardedPoints).toBe(2);

    const rd = await redeemPoints(
      "redeem-050",
      (async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { redeemId: "r1", itemId: "redeem-050", label: "$0.50 额度包", costPoints: 500, rewardUsd: 0.5, balanceDelta: 0.5, points: 100 },
          }),
          { status: 200 },
        )) as unknown as typeof fetch,
    );
    expect(rd.balanceDelta).toBe(0.5);

    // Sound engine is safe in headless Node/jsdom
    expect(() => {
      soundEngine.playClick();
      soundEngine.playWin("ssr");
    }).not.toThrow();
  });
});
