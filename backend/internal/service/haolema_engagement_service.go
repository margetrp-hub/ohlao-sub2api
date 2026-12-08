package service

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/google/uuid"
)

const (
	QuestKeyCheckin       = "checkin"
	QuestKeyPracticeClear = "practice_clear"
	QuestKeyBossPoke      = "boss_poke"
	QuestKeyKudosGive     = "kudos_give"
	QuestKeyLotterySpin   = "lottery_spin"

	PracticePassScoreThreshold = 500
	PracticeQuestRewardPoints  = 8
	BossPokeHitsThreshold      = 10
	BossPokeQuestRewardPoints  = 3
	KudosQuestRewardPoints     = 2
	PracticeMaxScore           = 50000
)

type DailyQuestItem struct {
	Key          string `json:"key"`
	Label        string `json:"label"`
	Description  string `json:"description"`
	RewardPoints int64  `json:"rewardPoints"`
	Done         bool   `json:"done"`
}

type PracticeLeaderboardRow struct {
	Rank     int    `json:"rank"`
	UserID   int64  `json:"userId"`
	Name     string `json:"name"`
	Score    int    `json:"score"`
	Self     bool   `json:"self,omitempty"`
}

type GameEngagementView struct {
	Day                    string                   `json:"day"`
	WeekKey                string                   `json:"weekKey"`
	Quests                 []DailyQuestItem         `json:"quests"`
	CompletedQuestCount    int                      `json:"completedQuestCount"`
	TotalQuestCount        int                      `json:"totalQuestCount"`
	MyPracticeBest         int                      `json:"myPracticeBest"`
	MyPracticeWeekBest     int                      `json:"myPracticeWeekBest"`
	PracticeLeaderboard    []PracticeLeaderboardRow `json:"practiceLeaderboard"`
	KudosGivenToday        bool                     `json:"kudosGivenToday"`
	KudosTargetUserID      *int64                   `json:"kudosTargetUserId,omitempty"`
	StationKudos           map[int64]int64          `json:"stationKudos"`
	RedeemEnabled          bool                     `json:"redeemEnabled"`
	RedeemAvailable        bool                     `json:"redeemAvailable"`
	RedeemDailyLimit       int                      `json:"redeemDailyLimit"`
	RedeemTodayCount       int                      `json:"redeemTodayCount"`
	RedeemRemainingToday   int                      `json:"redeemRemainingToday"`
	RedeemItems            []PointsRedeemItemConfig `json:"redeemItems"`
}

type QuestActionResponse struct {
	AwardedPoints int64               `json:"awardedPoints"`
	AlreadyDone   bool                `json:"alreadyDone"`
	Balance       int64               `json:"balance"`
	TargetKudos   int64               `json:"targetKudos,omitempty"`
	Engagement    *GameEngagementView `json:"engagement,omitempty"`
}

type PointsRedeemResponse struct {
	RedeemID         string              `json:"redeemId"`
	ItemID           string              `json:"itemId"`
	Label            string              `json:"label"`
	Kind             string              `json:"kind"`
	CostPoints       int64               `json:"costPoints"`
	RewardUSD        float64             `json:"rewardUsd"`
	BalanceDelta     float64             `json:"balanceDelta"`
	GroupID          int64               `json:"groupId,omitempty"`
	GroupName        string              `json:"groupName,omitempty"`
	DurationHours    int                 `json:"durationHours,omitempty"`
	GrantedExpiresAt *time.Time          `json:"grantedExpiresAt,omitempty"`
	Points           int64               `json:"points"`
	Engagement       *GameEngagementView `json:"engagement,omitempty"`
}

func gameWeekKey(now time.Time) string {
	loc := time.FixedZone("Asia/Shanghai", 8*3600)
	y, w := now.In(loc).ISOWeek()
	return fmt.Sprintf("%04d-W%02d", y, w)
}

func tableExistsTx(ctx context.Context, db *dbent.Client, name string) bool {
	var reg sql.NullString
	err := pointsOne(ctx, db, `SELECT to_regclass($1)::text`, []any{name}, &reg)
	return err == nil && reg.Valid && strings.TrimSpace(reg.String) != ""
}

func subsiteFilterSQL(alias string, subsiteID *int64, argIdx int) (string, []any) {
	col := "subsite_id"
	if alias != "" {
		col = alias + ".subsite_id"
	}
	if subsiteID != nil && *subsiteID > 0 {
		return fmt.Sprintf("%s = $%d", col, argIdx), []any{*subsiteID}
	}
	return fmt.Sprintf("(%s IS NULL OR %s = 0)", col, col), nil
}

func buildGameEngagementTx(ctx context.Context, db *dbent.Client, userID int64, subsiteID *int64, now time.Time) (*GameEngagementView, error) {
	effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
	if err != nil {
		return nil, err
	}
	subsiteID = effectiveSubsiteID
	inSubsite := isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)
	day := pointsDay(now)
	weekKey := gameWeekKey(now)
	policy, err := readLotteryPolicyTx(ctx, db)
	if err != nil {
		return nil, err
	}
	pPolicy, err := pointsPolicy(ctx, db)
	if err != nil {
		return nil, err
	}

	var accountID string
	_ = pointsOne(ctx, db, `SELECT id FROM user_points_accounts WHERE user_id=$1`, []any{userID}, &accountID)

	checkedIn := false
	if accountID != "" {
		_ = pointsOne(ctx, db, `SELECT EXISTS(SELECT 1 FROM user_points_checkins WHERE account_id=$1 AND day=$2::date)`, []any{accountID, day}, &checkedIn)
	}

	todayDraws, _ := readUserTodayDrawCountTx(ctx, db, userID, day)

	claimedQuests := map[string]bool{}
	if tableExistsTx(ctx, db, "user_game_daily_quests") {
		qRows, qErr := db.QueryContext(ctx, `SELECT quest_key FROM user_game_daily_quests WHERE user_id=$1 AND day=$2::date`, userID, day)
		if qErr == nil {
			for qRows.Next() {
				var k string
				if qRows.Scan(&k) == nil && k != "" {
					claimedQuests[k] = true
				}
			}
			_ = qRows.Close()
		}
	}

	kudosGiven := false
	var kudosTarget *int64
	stationKudos := make(map[int64]int64)
	if tableExistsTx(ctx, db, "user_game_kudos") {
		var toID int64
		if pointsOne(ctx, db, `SELECT to_user_id FROM user_game_kudos WHERE from_user_id=$1 AND day=$2::date`, []any{userID, day}, &toID) == nil && toID > 0 {
			kudosGiven = true
			kudosTarget = &toID
		}
		siteWhere, siteArgs := subsiteFilterSQL("", subsiteID, 1)
		kQuery := `SELECT to_user_id, COUNT(*) FROM user_game_kudos WHERE ` + siteWhere + ` GROUP BY to_user_id`
		kRows, kErr := db.QueryContext(ctx, kQuery, siteArgs...)
		if kErr == nil {
			for kRows.Next() {
				var uid, cnt int64
				if kRows.Scan(&uid, &cnt) == nil && uid > 0 {
					stationKudos[uid] = cnt
				}
			}
			_ = kRows.Close()
		}
	}

	myAllBest := 0
	myWeekBest := 0
	practiceBoard := make([]PracticeLeaderboardRow, 0, 8)
	if tableExistsTx(ctx, db, "user_game_practice_scores") {
		var savedWeek string
		var wBest, aBest int
		if pointsOne(ctx, db, `SELECT week_key, week_best, all_time_best FROM user_game_practice_scores WHERE user_id=$1`, []any{userID}, &savedWeek, &wBest, &aBest) == nil {
			myAllBest = aBest
			if savedWeek == weekKey {
				myWeekBest = wBest
			}
		}
		siteWhere, siteArgs := subsiteFilterSQL("p", subsiteID, 2)
		args := append([]any{weekKey}, siteArgs...)
		pQuery := `
			SELECT p.user_id, COALESCE(u.username, ''), p.week_best
			FROM user_game_practice_scores p
			JOIN users u ON u.id = p.user_id
			WHERE p.week_key = $1 AND p.week_best > 0 AND u.deleted_at IS NULL AND ` + siteWhere + `
			ORDER BY p.week_best DESC, p.updated_at ASC, p.user_id ASC
			LIMIT 8`
		pRows, pErr := db.QueryContext(ctx, pQuery, args...)
		if pErr == nil {
			rank := 1
			for pRows.Next() {
				var uid int64
				var uname string
				var score int
				if pRows.Scan(&uid, &uname, &score) == nil {
					practiceBoard = append(practiceBoard, PracticeLeaderboardRow{
						Rank:   rank,
						UserID: uid,
						Name:   GameDisplayName(uname, uid),
						Score:  score,
						Self:   uid == userID,
					})
					rank++
				}
			}
			_ = pRows.Close()
		}
	}

	redeemTodayCount := 0
	if tableExistsTx(ctx, db, "user_points_redemptions") {
		_ = pointsOne(ctx, db, `SELECT COUNT(*) FROM user_points_redemptions WHERE user_id=$1 AND day=$2::date`, []any{userID, day}, &redeemTodayCount)
	}

	redeemAvailable := policy.RedeemEnabled
	if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
		redeemAvailable = false
	}
	redeemRemaining := policy.RedeemDailyLimit - redeemTodayCount
	if redeemRemaining < 0 {
		redeemRemaining = 0
	}

	quests := []DailyQuestItem{
		{
			Key:          QuestKeyCheckin,
			Label:        "每日签到打卡",
			Description:  fmt.Sprintf("在右上角积分账户点击签到（+%d 积分）", pPolicy.CheckInPoints),
			RewardPoints: pPolicy.CheckInPoints,
			Done:         checkedIn,
		},
		{
			Key:          QuestKeyPracticeClear,
			Label:        "摸鱼手速达标",
			Description:  fmt.Sprintf("在摸鱼练兵场单局达 %d 分自动领奖", PracticePassScoreThreshold),
			RewardPoints: PracticeQuestRewardPoints,
			Done:         claimedQuests[QuestKeyPracticeClear],
		},
		{
			Key:          QuestKeyBossPoke,
			Label:        "捏爆老板彩蛋",
			Description:  fmt.Sprintf("在大厅点击老板满 %d 次触发彩蛋", BossPokeHitsThreshold),
			RewardPoints: BossPokeQuestRewardPoints,
			Done:         claimedQuests[QuestKeyBossPoke],
		},
		{
			Key:          QuestKeyKudosGive,
			Label:        "请榜上大佬喝咖啡",
			Description:  "点击大厅任一其他工位并送出今日咖啡",
			RewardPoints: KudosQuestRewardPoints,
			Done:         kudosGiven || claimedQuests[QuestKeyKudosGive],
		},
		{
			Key:          QuestKeyLotterySpin,
			Label:        "来一发幸运扭蛋",
			Description:  "今日参与 1 次积分扭蛋试手气",
			RewardPoints: 0,
			Done:         todayDraws > 0,
		},
	}

	completedCount := 0
	for _, q := range quests {
		if q.Done {
			completedCount++
		}
	}

	return &GameEngagementView{
		Day:                  day,
		WeekKey:              weekKey,
		Quests:               quests,
		CompletedQuestCount:  completedCount,
		TotalQuestCount:      len(quests),
		MyPracticeBest:       myAllBest,
		MyPracticeWeekBest:   myWeekBest,
		PracticeLeaderboard:  practiceBoard,
		KudosGivenToday:      kudosGiven,
		KudosTargetUserID:    kudosTarget,
		StationKudos:         stationKudos,
		RedeemEnabled:        policy.RedeemEnabled,
		RedeemAvailable:      redeemAvailable,
		RedeemDailyLimit:     policy.RedeemDailyLimit,
		RedeemTodayCount:     redeemTodayCount,
		RedeemRemainingToday: redeemRemaining,
		RedeemItems:          filterRedeemItemsForSubsite(policy.RedeemItems, inSubsite),
	}, nil
}

func (s *UsageService) GetGameEngagement(ctx context.Context, userID int64, subsiteID *int64) (*GameEngagementView, error) {
	if userID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "请先登录")
	}
	var out *GameEngagementView
	err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
		v, err := buildGameEngagementTx(ctx, db, userID, subsiteID, time.Now())
		out = v
		return err
	})
	return out, err
}

func claimDailyQuestPointsTx(ctx context.Context, db *dbent.Client, userID int64, day, questKey, note string, rewardPoints int64, meta map[string]any) (int64, bool, int64, error) {
	if rewardPoints <= 0 {
		return 0, false, 0, nil
	}
	accountID, err := pointsUserAccount(ctx, db, userID, true)
	if err != nil {
		return 0, false, 0, err
	}
	metaBytes, _ := json.Marshal(meta)
	if len(metaBytes) == 0 {
		metaBytes = []byte("{}")
	}
	res, err := db.ExecContext(ctx,
		`INSERT INTO user_game_daily_quests(user_id, day, quest_key, reward_points, meta_json) VALUES($1, $2::date, $3, $4, $5::jsonb) ON CONFLICT(user_id, day, quest_key) DO NOTHING`,
		userID, day, questKey, rewardPoints, string(metaBytes),
	)
	if err != nil {
		return 0, false, 0, err
	}
	rowsAffected, _ := res.RowsAffected()
	awarded := int64(0)
	alreadyDone := rowsAffected == 0
	if !alreadyDone {
		awarded = rewardPoints
		ref := fmt.Sprintf("quest:%s:%s:%d", day, questKey, userID)
		if _, err := db.ExecContext(ctx,
			`INSERT INTO user_points_entries(id, account_id, type, points, reference_key, note) VALUES($1, $2, 'quest_reward', $3, $4, $5)`,
			uuid.NewString(), accountID, rewardPoints, ref, note,
		); err != nil {
			return 0, false, 0, err
		}
	}
	bal, err := pointsBalance(ctx, db, accountID)
	if err != nil {
		return 0, false, 0, err
	}
	return awarded, alreadyDone, bal, nil
}

func (s *UsageService) SubmitPracticeScore(ctx context.Context, userID int64, subsiteID *int64, score int) (*QuestActionResponse, error) {
	if userID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "请先登录")
	}
	if score < 0 || score > PracticeMaxScore {
		return nil, infraerrors.BadRequest("INVALID_PRACTICE_SCORE", "演练分数超出合理范围")
	}
	now := time.Now()
	day := pointsDay(now)
	weekKey := gameWeekKey(now)
	var resp *QuestActionResponse
	err := s.pointsTransactionForKeys(ctx, []string{pointsUserLockKey(userID)}, func(db *dbent.Client) error {
		if isActiveSubsiteOwnerTx(ctx, db, userID) {
			return infraerrors.Forbidden("SUBSITE_OWNER_POINTS_DISABLED", "分站站长账号不参与主站积分活动")
		}
		effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
		if err != nil {
			return err
		}
		inSubsite := isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)
		policy, err := readLotteryPolicyTx(ctx, db)
		if err != nil {
			return err
		}
		if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
			return infraerrors.Forbidden("game_disabled", "当前分站暂未开放活动中心")
		}
		var subArg any
		if effectiveSubsiteID != nil && *effectiveSubsiteID > 0 {
			subArg = *effectiveSubsiteID
		}
		if _, err := db.ExecContext(ctx, `
			INSERT INTO user_game_practice_scores(user_id, subsite_id, week_key, week_best, all_time_best, updated_at)
			VALUES($1, $2, $3, $4, $4, NOW())
			ON CONFLICT(user_id) DO UPDATE SET
				subsite_id = COALESCE(EXCLUDED.subsite_id, user_game_practice_scores.subsite_id),
				week_best = CASE WHEN user_game_practice_scores.week_key = EXCLUDED.week_key THEN GREATEST(user_game_practice_scores.week_best, EXCLUDED.week_best) ELSE EXCLUDED.week_best END,
				week_key = EXCLUDED.week_key,
				all_time_best = GREATEST(user_game_practice_scores.all_time_best, EXCLUDED.all_time_best),
				updated_at = NOW()
		`, userID, subArg, weekKey, score); err != nil {
			return err
		}

		var awarded int64
		var alreadyDone bool
		var bal int64
		if score >= PracticePassScoreThreshold {
			var err error
			awarded, alreadyDone, bal, err = claimDailyQuestPointsTx(
				ctx, db, userID, day, QuestKeyPracticeClear,
				fmt.Sprintf("摸鱼手速达标奖励（单局 %d 分）", score),
				PracticeQuestRewardPoints, map[string]any{"score": score},
			)
			if err != nil {
				return err
			}
		} else if accID, accErr := pointsUserAccount(ctx, db, userID, false); accErr == nil && accID != "" {
			bal, _ = pointsBalance(ctx, db, accID)
		}

		eng, err := buildGameEngagementTx(ctx, db, userID, subsiteID, now)
		if err != nil {
			return err
		}
		resp = &QuestActionResponse{
			AwardedPoints: awarded,
			AlreadyDone:   alreadyDone,
			Balance:       bal,
			Engagement:    eng,
		}
		return nil
	})
	return resp, err
}

func (s *UsageService) ClaimBossPokeEasterEgg(ctx context.Context, userID int64, subsiteID *int64, hits int) (*QuestActionResponse, error) {
	if userID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "请先登录")
	}
	if hits < BossPokeHitsThreshold || hits > 10000 {
		return nil, infraerrors.BadRequest("BOSS_EGG_NOT_READY", fmt.Sprintf("需连续点击老板满 %d 次才可触发彩蛋", BossPokeHitsThreshold))
	}
	now := time.Now()
	day := pointsDay(now)
	var resp *QuestActionResponse
	err := s.pointsTransactionForKeys(ctx, []string{pointsUserLockKey(userID)}, func(db *dbent.Client) error {
		if isActiveSubsiteOwnerTx(ctx, db, userID) {
			return infraerrors.Forbidden("SUBSITE_OWNER_POINTS_DISABLED", "分站站长账号不参与主站积分活动")
		}
		effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
		if err != nil {
			return err
		}
		inSubsite := isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)
		policy, err := readLotteryPolicyTx(ctx, db)
		if err != nil {
			return err
		}
		if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
			return infraerrors.Forbidden("game_disabled", "当前分站暂未开放活动中心")
		}
		awarded, alreadyDone, bal, err := claimDailyQuestPointsTx(
			ctx, db, userID, day, QuestKeyBossPoke,
			"摸老板解压彩蛋每日奖励",
			BossPokeQuestRewardPoints, map[string]any{"hits": hits},
		)
		if err != nil {
			return err
		}
		eng, err := buildGameEngagementTx(ctx, db, userID, subsiteID, now)
		if err != nil {
			return err
		}
		resp = &QuestActionResponse{
			AwardedPoints: awarded,
			AlreadyDone:   alreadyDone,
			Balance:       bal,
			Engagement:    eng,
		}
		return nil
	})
	return resp, err
}

func (s *UsageService) SendStationKudos(ctx context.Context, userID int64, subsiteID *int64, targetUserID int64) (*QuestActionResponse, error) {
	if userID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "请先登录")
	}
	if targetUserID <= 0 || targetUserID == userID {
		return nil, infraerrors.BadRequest("INVALID_KUDOS_TARGET", "请选择其他上榜工位送出咖啡")
	}
	now := time.Now()
	day := pointsDay(now)
	var resp *QuestActionResponse
	err := s.pointsTransactionForKeys(ctx, []string{pointsUserLockKey(userID)}, func(db *dbent.Client) error {
		if isActiveSubsiteOwnerTx(ctx, db, userID) {
			return infraerrors.Forbidden("SUBSITE_OWNER_POINTS_DISABLED", "分站站长账号不参与主站积分活动")
		}
		effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
		if err != nil {
			return err
		}
		inSubsite := isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)
		policy, err := readLotteryPolicyTx(ctx, db)
		if err != nil {
			return err
		}
		if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
			return infraerrors.Forbidden("game_disabled", "当前分站暂未开放活动中心")
		}
		var subArg any
		if effectiveSubsiteID != nil && *effectiveSubsiteID > 0 {
			subArg = *effectiveSubsiteID
		}
		siteWhere, siteArgs := subsiteFilterSQL("", effectiveSubsiteID, 2)
		args := append([]any{targetUserID}, siteArgs...)
		var exists bool
		if err := pointsOne(ctx, db, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND deleted_at IS NULL AND `+siteWhere+`)`, args, &exists); err != nil {
			return err
		}
		if !exists {
			return infraerrors.NotFound("KUDOS_TARGET_NOT_FOUND", "目标工位用户不存在或不在当前站点")
		}

		res, err := db.ExecContext(ctx,
			`INSERT INTO user_game_kudos(from_user_id, to_user_id, subsite_id, day) VALUES($1, $2, $3, $4::date) ON CONFLICT(from_user_id, day) DO NOTHING`,
			userID, targetUserID, subArg, day,
		)
		if err != nil {
			return err
		}
		inserted, _ := res.RowsAffected()
		if inserted == 0 {
			return infraerrors.Conflict("kudos_already_sent", "今天已经请过咖啡啦，明天再来捧场")
		}

		awarded, alreadyDone, bal, err := claimDailyQuestPointsTx(
			ctx, db, userID, day, QuestKeyKudosGive,
			fmt.Sprintf("为工位 #%d 送咖啡鼓励", targetUserID),
			KudosQuestRewardPoints, map[string]any{"to_user_id": targetUserID},
		)
		if err != nil {
			return err
		}
		var targetKudos int64
		_ = pointsOne(ctx, db, `SELECT COUNT(*) FROM user_game_kudos WHERE to_user_id=$1`, []any{targetUserID}, &targetKudos)
		eng, err := buildGameEngagementTx(ctx, db, userID, subsiteID, now)
		if err != nil {
			return err
		}
		resp = &QuestActionResponse{
			AwardedPoints: awarded,
			AlreadyDone:   alreadyDone,
			Balance:       bal,
			TargetKudos:   targetKudos,
			Engagement:    eng,
		}
		return nil
	})
	return resp, err
}

func (s *UsageService) RedeemPointsForBalance(ctx context.Context, userID int64, subsiteID *int64, itemID string) (*PointsRedeemResponse, error) {
	if userID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "请先登录")
	}
	itemID = strings.TrimSpace(itemID)
	if itemID == "" {
		return nil, infraerrors.BadRequest("INVALID_REDEEM_ITEM", "请选择要兑换的档位")
	}
	now := time.Now()
	day := pointsDay(now)
	lockKeys := []string{"lottery:global:day:" + day, pointsUserLockKey(userID)}

	var resp *PointsRedeemResponse
	var grantedGroupID int64
	err := s.pointsTransactionForKeys(ctx, lockKeys, func(db *dbent.Client) error {
		if isActiveSubsiteOwnerTx(ctx, db, userID) {
			return infraerrors.Forbidden("SUBSITE_OWNER_POINTS_DISABLED", "分站站长账号不支持主站积分直兑")
		}
		effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
		if err != nil {
			return err
		}
		inSubsite := isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)
		policy, err := readLotteryPolicyTx(ctx, db)
		if err != nil {
			return err
		}
		if !policy.RedeemEnabled {
			return infraerrors.Conflict("redeem_disabled", "积分直兑功能暂未开放")
		}
		if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
			return infraerrors.Forbidden("lottery_subsite_disabled", "当前分站暂未开放积分直兑")
		}
		var picked *PointsRedeemItemConfig
		for i := range policy.RedeemItems {
			if policy.RedeemItems[i].ID == itemID {
				picked = &policy.RedeemItems[i]
				break
			}
		}
		if picked == nil {
			return infraerrors.BadRequest("INVALID_REDEEM_ITEM", "兑换档位不存在或已下线")
		}
		itemKind := normalizePointsRedeemKind(picked.Kind)
		if inSubsite && itemKind == PointsRedeemKindSubscriptionPass {
			return infraerrors.Forbidden("SUBSITE_SUBSCRIPTION_NOT_ALLOWED", "分站账号暂不支持兑换主站订阅通行证")
		}

		accountID, err := pointsUserAccount(ctx, db, userID, true)
		if err != nil {
			return err
		}
		if _, _, err := settlePendingConsumptionPointsTx(ctx, db, userID, accountID); err != nil {
			return err
		}

		var todayCount int
		if err := pointsOne(ctx, db, `SELECT COUNT(*) FROM user_points_redemptions WHERE user_id=$1 AND day=$2::date`, []any{userID, day}, &todayCount); err != nil {
			return err
		}
		if policy.RedeemDailyLimit > 0 && todayCount >= policy.RedeemDailyLimit {
			return infraerrors.Conflict("redeem_daily_limit", fmt.Sprintf("今日积分直兑已达上限（%d 次）", policy.RedeemDailyLimit))
		}

		if itemKind == PointsRedeemKindBalance && policy.DailyBudgetUSD > 0 {
			todayLotteryUSD, _, err := readLotteryDailyGlobalStatsTx(ctx, db, day)
			if err != nil {
				return err
			}
			var todayRedeemUSD float64
			_ = pointsOne(ctx, db, `SELECT COALESCE(SUM(reward_usd),0)::float8 FROM user_points_redemptions WHERE day=$1::date`, []any{day}, &todayRedeemUSD)
			if todayLotteryUSD+todayRedeemUSD+picked.RewardUSD > policy.DailyBudgetUSD+1e-9 {
				return infraerrors.Conflict("lottery_budget_exhausted", "今日全站余额预算已达上限，请明日再兑")
			}
		}

		bal, err := pointsBalance(ctx, db, accountID)
		if err != nil {
			return err
		}
		if bal < picked.CostPoints {
			return infraerrors.Conflict("insufficient_points", fmt.Sprintf("积分不足，需要 %d 积分", picked.CostPoints))
		}

		redeemID := uuid.NewString()
		var subArg any
		if effectiveSubsiteID != nil && *effectiveSubsiteID > 0 {
			subArg = *effectiveSubsiteID
		}

		var rewardUSD float64
		var groupID int64
		var groupName string
		var durationHours int
		var grantedExpiresAt *time.Time

		switch itemKind {
		case PointsRedeemKindSubscriptionPass:
			passNote := fmt.Sprintf("积分直兑(%s): %s (+%d小时)", redeemID[:8], picked.Label, picked.DurationHours)
			gName, expAt, grantErr := grantSubscriptionPassTx(ctx, db, userID, picked.GroupID, picked.DurationHours, passNote)
			if grantErr != nil {
				return grantErr
			}
			if _, err := db.ExecContext(ctx,
				`INSERT INTO user_points_entries(id, account_id, type, points, reference_key, note) VALUES($1, $2, 'points_redeem', $3, $4, $5)`,
				uuid.NewString(), accountID, -picked.CostPoints, "redeem:"+redeemID, fmt.Sprintf("积分兑换 %s (%s +%d小时)", picked.Label, gName, picked.DurationHours),
			); err != nil {
				return err
			}
			if _, err := db.ExecContext(ctx,
				`INSERT INTO user_points_redemptions(id, user_id, subsite_id, item_id, cost_points, reward_usd, kind, group_id, duration_hours, granted_expires_at, day) VALUES($1, $2, $3, $4, $5, 0, $6, $7, $8, $9, $10::date)`,
				redeemID, userID, subArg, picked.ID, picked.CostPoints, PointsRedeemKindSubscriptionPass, picked.GroupID, picked.DurationHours, expAt, day,
			); err != nil {
				return err
			}
			groupID = picked.GroupID
			groupName = gName
			durationHours = picked.DurationHours
			expCopy := expAt
			grantedExpiresAt = &expCopy
			grantedGroupID = picked.GroupID

		default: // PointsRedeemKindBalance
			if _, err := db.ExecContext(ctx,
				`INSERT INTO user_points_entries(id, account_id, type, points, reference_key, note) VALUES($1, $2, 'points_redeem', $3, $4, $5)`,
				uuid.NewString(), accountID, -picked.CostPoints, "redeem:"+redeemID, fmt.Sprintf("积分直兑 %s ($%.2f)", picked.Label, picked.RewardUSD),
			); err != nil {
				return err
			}

			res, err := db.ExecContext(ctx,
				`UPDATE users SET balance = balance + $1, updated_at = NOW() WHERE id = $2 AND deleted_at IS NULL AND status = 'active'`,
				picked.RewardUSD, userID,
			)
			if err != nil {
				return err
			}
			affected, _ := res.RowsAffected()
			if affected == 0 {
				return infraerrors.Forbidden("POINTS_USER_DISABLED", "账号状态异常，无法发放余额")
			}

			var codeBuf [12]byte
			if _, err := rand.Read(codeBuf[:]); err != nil {
				return err
			}
			ledgerCode := "PTS-" + strings.ToUpper(hex.EncodeToString(codeBuf[:]))
			nowUTC := time.Now().UTC()
			if _, err := db.ExecContext(ctx,
				`INSERT INTO redeem_codes (code, type, value, status, used_by, used_at, notes, created_at) VALUES ($1, $2, $3, 'used', $4, $5, $6, $5)`,
				ledgerCode, AdjustmentTypeAdminBalance, picked.RewardUSD, userID, nowUTC, fmt.Sprintf("积分直兑余额(%s): %s", redeemID[:8], picked.Label),
			); err != nil {
				return err
			}

			if _, err := db.ExecContext(ctx,
				`INSERT INTO user_points_redemptions(id, user_id, subsite_id, item_id, cost_points, reward_usd, kind, day) VALUES($1, $2, $3, $4, $5, $6, $7, $8::date)`,
				redeemID, userID, subArg, picked.ID, picked.CostPoints, picked.RewardUSD, PointsRedeemKindBalance, day,
			); err != nil {
				return err
			}
			rewardUSD = picked.RewardUSD
		}

		newPoints, err := pointsBalance(ctx, db, accountID)
		if err != nil {
			return err
		}
		eng, err := buildGameEngagementTx(ctx, db, userID, subsiteID, now)
		if err != nil {
			return err
		}
		resp = &PointsRedeemResponse{
			RedeemID:         redeemID,
			ItemID:           picked.ID,
			Label:            picked.Label,
			Kind:             itemKind,
			CostPoints:       picked.CostPoints,
			RewardUSD:        rewardUSD,
			BalanceDelta:     rewardUSD,
			GroupID:          groupID,
			GroupName:        groupName,
			DurationHours:    durationHours,
			GrantedExpiresAt: grantedExpiresAt,
			Points:           newPoints,
			Engagement:       eng,
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if grantedGroupID > 0 {
		s.invalidateSubscriptionCaches(ctx, userID, grantedGroupID)
	} else {
		s.invalidateUsageCaches(ctx, userID, true)
	}
	return resp, nil
}
