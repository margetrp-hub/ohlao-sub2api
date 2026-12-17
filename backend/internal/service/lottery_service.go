package service

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/google/uuid"
)

const (
	SettingKeyLotteryPolicy = "ohlao_lottery_policy"

	LotteryPrizeKindEmpty            = "empty"
	LotteryPrizeKindBalance          = "balance"
	LotteryPrizeKindPoints           = "points"
	LotteryPrizeKindSubscriptionPass = "subscription_pass"
)

type LotteryPrizeConfig struct {
	ID            string  `json:"id"`
	Label         string  `json:"label"`
	Detail        string  `json:"detail"`
	Kind          string  `json:"kind"`
	Value         float64 `json:"value"`
	GroupID       int64   `json:"group_id,omitempty"`
	GroupName     string  `json:"group_name,omitempty"`
	DurationHours int     `json:"duration_hours,omitempty"`
	Weight        int     `json:"weight"`
	DailyStock    int     `json:"daily_stock"`
}

type PointsRedeemItemConfig struct {
	ID            string  `json:"id"`
	Label         string  `json:"label"`
	Detail        string  `json:"detail"`
	Kind          string  `json:"kind,omitempty"`
	CostPoints    int64   `json:"cost_points"`
	RewardUSD     float64 `json:"reward_usd"`
	GroupID       int64   `json:"group_id,omitempty"`
	GroupName     string  `json:"group_name,omitempty"`
	DurationHours int     `json:"duration_hours,omitempty"`
}

type LotteryPolicy struct {
	Enabled            bool                     `json:"enabled"`
	AllowSubsiteUsers  bool                     `json:"allow_subsite_users"`
	CostPoints         int64                    `json:"cost_points"`
	FiveDrawCostPoints int64                    `json:"five_draw_cost_points"`
	DailyLimit         int                      `json:"daily_limit"`
	DailyBudgetUSD     float64                  `json:"daily_budget_usd"`
	PityThreshold      int                      `json:"pity_threshold"`
	Prizes             []LotteryPrizeConfig     `json:"prizes"`
	RedeemEnabled      bool                     `json:"redeem_enabled"`
	RedeemDailyLimit   int                      `json:"redeem_daily_limit"`
	RedeemItems        []PointsRedeemItemConfig `json:"redeem_items,omitempty"`
}

type LotteryPrizePublic struct {
	ID                 string  `json:"id"`
	Label              string  `json:"label"`
	Detail             string  `json:"detail"`
	Kind               string  `json:"kind"`
	Value              float64 `json:"value"`
	GroupID            int64   `json:"groupId,omitempty"`
	GroupName          string  `json:"groupName,omitempty"`
	DurationHours      int     `json:"durationHours,omitempty"`
	ProbabilityPercent float64 `json:"probabilityPercent"`
	DailyStock         int     `json:"dailyStock"`
}

type LotteryDrawnPrize struct {
	ID               string     `json:"id"`
	Label            string     `json:"label"`
	Detail           string     `json:"detail"`
	Kind             string     `json:"kind"`
	Value            float64    `json:"value"`
	GroupID          int64      `json:"groupId,omitempty"`
	GroupName        string     `json:"groupName,omitempty"`
	DurationHours    int        `json:"durationHours,omitempty"`
	GrantedExpiresAt *time.Time `json:"grantedExpiresAt,omitempty"`
	GrantStatus      string     `json:"grantStatus"`
}

type LotteryDrawRecord struct {
	ID           string              `json:"id"`
	UserID       int64               `json:"userId"`
	UserEmail    string              `json:"userEmail,omitempty"`
	SubsiteID    *int64              `json:"subsiteId,omitempty"`
	DrawCount    int                 `json:"drawCount"`
	CostPoints   int64               `json:"costPoints"`
	RewardUSD    float64             `json:"rewardUsd"`
	RewardPoints int64               `json:"rewardPoints"`
	Results      []LotteryDrawnPrize `json:"results"`
	Day          string              `json:"day"`
	CreatedAt    time.Time           `json:"createdAt"`
}

type LotteryStateView struct {
	Enabled            bool                 `json:"enabled"`
	Available          bool                 `json:"available"`
	Reason             string               `json:"reason,omitempty"`
	AllowSubsiteUsers  bool                 `json:"allowSubsiteUsers"`
	Points             int64                `json:"points"`
	AccountID          string               `json:"accountId,omitempty"`
	PendingMicros      int64                `json:"pendingMicros"`
	CostPoints         int64                `json:"costPoints"`
	FiveDrawCostPoints int64                `json:"fiveDrawCostPoints"`
	DailyLimit         int                  `json:"dailyLimit"`
	TodayDraws         int                  `json:"todayDraws"`
	RemainingDraws     int                  `json:"remainingDraws"`
	PityThreshold      int                  `json:"pityThreshold"`
	MissStreak         int                  `json:"missStreak"`
	Day                string               `json:"day"`
	Prizes             []LotteryPrizePublic `json:"prizes"`
	RecentDraws        []LotteryDrawRecord  `json:"recentDraws"`
}

type LotteryDrawResponse struct {
	DrawID       string              `json:"drawId"`
	DrawCount    int                 `json:"drawCount"`
	CostPoints   int64               `json:"costPoints"`
	RewardUSD    float64             `json:"rewardUsd"`
	RewardPoints int64               `json:"rewardPoints"`
	Results      []LotteryDrawnPrize `json:"results"`
	GrantStatus  string              `json:"grantStatus"`
	BalanceDelta float64             `json:"balanceDelta"`
	State        *LotteryStateView   `json:"state"`
}

type LotteryDrawsAdminView struct {
	Items                []LotteryDrawRecord `json:"items"`
	Total                int64               `json:"total"`
	TodayDay             string              `json:"today_day"`
	TodayDrawCount       int64               `json:"today_draw_count"`
	TodayBudgetUSD       float64             `json:"today_budget_usd"`
	DailyBudgetUSD       float64             `json:"daily_budget_usd"`
	RemainingBudgetUSD   float64             `json:"remaining_budget_usd"`
	BudgetUsagePercent   float64             `json:"budget_usage_percent"`
	Last7dDrawCount      int64               `json:"last_7d_draw_count"`
	Last7dActiveUsers    int64               `json:"last_7d_active_users"`
	Last7dRewardUSD      float64             `json:"last_7d_reward_usd"`
	Last7dPlayerSpendUSD float64             `json:"last_7d_player_spend_usd"`
	Last7dROIMultiple    float64             `json:"last_7d_roi_multiple"`
}

type LotteryWinnerBroadcast struct {
	ID           string    `json:"id"`
	PlayerName   string    `json:"playerName"`
	RewardUSD    float64   `json:"rewardUsd"`
	RewardPoints int64     `json:"rewardPoints"`
	PrizeLabel   string    `json:"prizeLabel"`
	CreatedAt    time.Time `json:"createdAt"`
}

func defaultRedeemItems() []PointsRedeemItemConfig {
	return []PointsRedeemItemConfig{
		{ID: "redeem-050", Label: "$0.50 额度包", Detail: "确定性兑换账户余额 $0.50", Kind: PointsRedeemKindBalance, CostPoints: 500, RewardUSD: 0.50},
		{ID: "redeem-110", Label: "$1.10 额度包", Detail: "确定性兑换账户余额 $1.10（加赠 10%）", Kind: PointsRedeemKindBalance, CostPoints: 1000, RewardUSD: 1.10},
		{ID: "redeem-350", Label: "$3.50 创作者额度", Detail: "直充余额用于高阶 API / 生图视频", Kind: PointsRedeemKindBalance, CostPoints: 3000, RewardUSD: 3.50},
	}
}

func defaultLotteryPolicy() LotteryPolicy {
	return LotteryPolicy{
		Enabled:            false,
		AllowSubsiteUsers:  false,
		CostPoints:         100,
		FiveDrawCostPoints: 480,
		DailyLimit:         20,
		DailyBudgetUSD:     50,
		PityThreshold:      10,
		RedeemEnabled:      false,
		RedeemDailyLimit:   3,
		RedeemItems:        defaultRedeemItems(),
		Prizes: []LotteryPrizeConfig{
			{ID: "thanks", Label: "谢谢参与", Detail: "积攒好运，下一发更欧", Kind: LotteryPrizeKindEmpty, Value: 0, Weight: 450, DailyStock: 0},
			{ID: "pts-30", Label: "30 积分回血", Detail: "返还 30 账户积分", Kind: LotteryPrizeKindPoints, Value: 30, Weight: 300, DailyStock: 0},
			{ID: "usd-020", Label: "$0.20 额度", Detail: "实时到账账户余额 $0.20", Kind: LotteryPrizeKindBalance, Value: 0.20, Weight: 180, DailyStock: 0},
			{ID: "usd-100", Label: "$1.00 额度", Detail: "实时到账账户余额 $1.00", Kind: LotteryPrizeKindBalance, Value: 1.00, Weight: 60, DailyStock: 50},
			{ID: "usd-500", Label: "$5.00 锦鲤额度", Detail: "实时到账账户余额 $5.00", Kind: LotteryPrizeKindBalance, Value: 5.00, Weight: 10, DailyStock: 5},
		},
	}
}

func validateLotteryPolicy(in *LotteryPolicy) error {
	if in == nil {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "扭蛋配置不能为空")
	}
	if in.CostPoints < 1 || in.CostPoints > 1000000 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "单抽消耗积分须在 1 至 1,000,000 之间")
	}
	if in.FiveDrawCostPoints < 1 || in.FiveDrawCostPoints > 5000000 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "五连抽消耗积分须在 1 至 5,000,000 之间")
	}
	if in.DailyLimit < 1 || in.DailyLimit > 1000 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "每日抽奖次数上限须在 1 至 1,000 之间")
	}
	if math.IsNaN(in.DailyBudgetUSD) || math.IsInf(in.DailyBudgetUSD, 0) || in.DailyBudgetUSD < 0 || in.DailyBudgetUSD > 100000 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "每日全站余额预算上限须在 0 至 100,000 之间")
	}
	in.DailyBudgetUSD = math.Round(in.DailyBudgetUSD*100) / 100
	if in.PityThreshold < 0 || in.PityThreshold > 1000 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "保底抽数须在 0 至 1,000 之间")
	}
	if len(in.Prizes) == 0 || len(in.Prizes) > 30 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "奖池须包含 1 至 30 个奖品")
	}
	seenIDs := make(map[string]struct{}, len(in.Prizes))
	hasNonEmpty := false
	for i := range in.Prizes {
		p := &in.Prizes[i]
		p.ID = strings.TrimSpace(p.ID)
		p.Label = strings.TrimSpace(p.Label)
		p.Detail = strings.TrimSpace(p.Detail)
		p.Kind = strings.ToLower(strings.TrimSpace(p.Kind))
		if p.ID == "" || len(p.ID) > 40 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "奖品 ID 不能为空且不超过 40 字符")
		}
		if _, dup := seenIDs[p.ID]; dup {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "奖品 ID 不能重复: "+p.ID)
		}
		seenIDs[p.ID] = struct{}{}
		if p.Label == "" || len([]rune(p.Label)) > 60 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "奖品名称不能为空且不超过 60 字")
		}
		if len([]rune(p.Detail)) > 200 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "奖品描述不能超过 200 字")
		}
		if p.Weight < 1 || p.Weight > 1000000 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "奖品权重须在 1 至 1,000,000 之间")
		}
		if p.DailyStock < 0 || p.DailyStock > 1000000 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "每日库存须在 0 至 1,000,000 之间")
		}
		switch p.Kind {
		case LotteryPrizeKindEmpty:
			p.Value = 0
			p.GroupID = 0
			p.GroupName = ""
			p.DurationHours = 0
		case LotteryPrizeKindPoints:
			if math.IsNaN(p.Value) || math.IsInf(p.Value, 0) || p.Value < 1 || p.Value > 100000 || math.Floor(p.Value) != p.Value {
				return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "返还积分奖品数值须为 1 至 100,000 的整数")
			}
			p.GroupID = 0
			p.GroupName = ""
			p.DurationHours = 0
			hasNonEmpty = true
		case LotteryPrizeKindBalance:
			if math.IsNaN(p.Value) || math.IsInf(p.Value, 0) || p.Value < 0.01 || p.Value > 500 {
				return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "账户余额奖品金额须在 $0.01 至 $500 之间")
			}
			p.Value = math.Round(p.Value*100) / 100
			p.GroupID = 0
			p.GroupName = ""
			p.DurationHours = 0
			hasNonEmpty = true
		case LotteryPrizeKindSubscriptionPass:
			if p.DurationHours == 0 && p.Value >= 1 && math.Floor(p.Value) == p.Value {
				p.DurationHours = int(p.Value)
			}
			if p.GroupID <= 0 {
				return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "专属订阅奖品必须选择目标订阅分组")
			}
			if p.DurationHours < 1 || p.DurationHours > 8760 {
				return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "专属订阅奖品时长须在 1 至 8760 小时之间")
			}
			p.Value = 0
			hasNonEmpty = true
		default:
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "未知奖品类型: "+p.Kind)
		}
	}
	if in.Enabled && in.PityThreshold > 0 && !hasNonEmpty {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "启用保底机制时，奖池至少需要包含一个非空奖品")
	}
	if in.RedeemDailyLimit <= 0 {
		in.RedeemDailyLimit = 3
	}
	if in.RedeemDailyLimit > 100 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "每日积分直兑上限须在 1 至 100 之间")
	}
	if len(in.RedeemItems) == 0 {
		in.RedeemItems = defaultRedeemItems()
	}
	if len(in.RedeemItems) > 12 {
		return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "积分直兑档位最多 12 个")
	}
	seenRedeem := make(map[string]struct{}, len(in.RedeemItems))
	for i := range in.RedeemItems {
		item := &in.RedeemItems[i]
		item.ID = strings.TrimSpace(item.ID)
		item.Label = strings.TrimSpace(item.Label)
		item.Detail = strings.TrimSpace(item.Detail)
		item.Kind = normalizePointsRedeemKind(item.Kind)
		if item.ID == "" || len(item.ID) > 40 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "直兑档位 ID 不能为空且不超过 40 字符")
		}
		if _, dup := seenRedeem[item.ID]; dup {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "直兑档位 ID 不能重复: "+item.ID)
		}
		seenRedeem[item.ID] = struct{}{}
		if item.Label == "" || len([]rune(item.Label)) > 60 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "直兑档位名称不能为空且不超过 60 字")
		}
		if item.CostPoints < 1 || item.CostPoints > 1000000 {
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "直兑消耗积分须在 1 至 1,000,000 之间")
		}
		switch item.Kind {
		case PointsRedeemKindBalance:
			if math.IsNaN(item.RewardUSD) || math.IsInf(item.RewardUSD, 0) || item.RewardUSD < 0.01 || item.RewardUSD > 500 {
				return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "直兑余额须在 $0.01 至 $500 之间")
			}
			item.RewardUSD = math.Round(item.RewardUSD*100) / 100
			item.GroupID = 0
			item.GroupName = ""
			item.DurationHours = 0
		case PointsRedeemKindSubscriptionPass:
			if item.GroupID <= 0 {
				return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "专属订阅直兑项必须选择目标订阅分组")
			}
			if item.DurationHours < 1 || item.DurationHours > 8760 {
				return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "专属订阅直兑时长须在 1 至 8760 小时之间")
			}
			item.RewardUSD = 0
		default:
			return infraerrors.BadRequest("INVALID_LOTTERY_POLICY", "未知积分直兑类型: "+item.Kind)
		}
	}
	return nil
}

func readLotteryPolicyTx(ctx context.Context, db *dbent.Client) (LotteryPolicy, error) {
	p := defaultLotteryPolicy()
	var raw string
	if err := pointsOne(ctx, db, `SELECT COALESCE((SELECT value FROM settings WHERE key=$1),'')`, []any{SettingKeyLotteryPolicy}, &raw); err != nil {
		return p, err
	}
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return p, nil
	}
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		return defaultLotteryPolicy(), err
	}
	if err := validateLotteryPolicy(&p); err != nil {
		return defaultLotteryPolicy(), err
	}
	enrichLotteryPolicyGroupNamesTx(ctx, db, &p)
	return p, nil
}

func (s *UsageService) GetLotteryPolicy(ctx context.Context) (LotteryPolicy, error) {
	return readLotteryPolicyTx(ctx, s.entClient)
}

func (s *UsageService) SaveLotteryPolicy(ctx context.Context, p LotteryPolicy) error {
	if err := validateLotteryPolicy(&p); err != nil {
		return err
	}
	if err := validateSubscriptionGroupsExistTx(ctx, s.entClient, &p); err != nil {
		return err
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return err
	}
	_, err = s.entClient.ExecContext(ctx, `INSERT INTO settings(key,value,updated_at) VALUES($1,$2,NOW()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()`, SettingKeyLotteryPolicy, string(raw))
	return err
}

func buildPublicPrizes(prizes []LotteryPrizeConfig) []LotteryPrizePublic {
	totalWeight := 0
	for _, p := range prizes {
		totalWeight += p.Weight
	}
	out := make([]LotteryPrizePublic, 0, len(prizes))
	for _, p := range prizes {
		prob := 0.0
		if totalWeight > 0 {
			prob = math.Round((float64(p.Weight)/float64(totalWeight))*10000) / 100
		}
		out = append(out, LotteryPrizePublic{
			ID:                 p.ID,
			Label:              p.Label,
			Detail:             p.Detail,
			Kind:               p.Kind,
			Value:              p.Value,
			GroupID:            p.GroupID,
			GroupName:          p.GroupName,
			DurationHours:      p.DurationHours,
			ProbabilityPercent: prob,
			DailyStock:         p.DailyStock,
		})
	}
	return out
}

func (s *UsageService) GetLotteryState(ctx context.Context, userID int64, subsiteID *int64) (*LotteryStateView, error) {
	if userID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "请先登录")
	}
	// 若有待结算消费返积分，走写事务自动入账
	hasPending, err := s.hasSettleableConsumptionPoints(ctx, userID)
	if err != nil {
		return nil, err
	}
	var view *LotteryStateView
	build := func(db *dbent.Client) error {
		policy, err := readLotteryPolicyTx(ctx, db)
		if err != nil {
			return err
		}
		day := pointsDay(time.Now())
		var accountID string
		var points int64
		var pendingMicros int64
		var disabled bool
		err = pointsOne(ctx, db, `SELECT COALESCE(a.id,''), COALESCE(u.status<>'active' OR u.deleted_at IS NOT NULL, false) FROM users u LEFT JOIN user_points_accounts a ON a.user_id=u.id WHERE u.id=$1`, []any{userID}, &accountID, &disabled)
		if errors.Is(err, sql.ErrNoRows) {
			return infraerrors.Unauthorized("UNAUTHORIZED", "用户不存在")
		}
		if err != nil {
			return err
		}
		if disabled {
			return infraerrors.Forbidden("POINTS_USER_DISABLED", "账号已停用")
		}
		if hasPending {
			if accountID == "" {
				accountID, err = pointsUserAccount(ctx, db, userID, true)
				if err != nil {
					return err
				}
			}
			_, pendingMicros, err = settlePendingConsumptionPointsTx(ctx, db, userID, accountID)
			if err != nil {
				return err
			}
		} else {
			pendingMicros, err = readUserPendingConsumptionMicrosTx(ctx, db, userID)
			if err != nil {
				return err
			}
		}
		if accountID != "" {
			points, err = pointsBalance(ctx, db, accountID)
			if err != nil {
				return err
			}
		}
		todayDraws, err := readUserTodayDrawCountTx(ctx, db, userID, day)
		if err != nil {
			return err
		}
		missStreak, err := readUserLotteryMissStreakTx(ctx, db, userID)
		if err != nil {
			return err
		}
		recentDraws, _, err := queryLotteryDrawsTx(ctx, db, &userID, 10, 0)
		if err != nil {
			return err
		}
		effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
		if err != nil {
			return err
		}
		inSubsite := isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)
		isOwner := isActiveSubsiteOwnerTx(ctx, db, userID)
		available := policy.Enabled
		reason := ""
		if !policy.Enabled {
			reason = "lottery_disabled"
		} else if isOwner {
			available = false
			reason = "subsite_owner_disabled"
		} else if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
			available = false
			reason = "lottery_subsite_disabled"
		}
		remaining := policy.DailyLimit - todayDraws
		if remaining < 0 {
			remaining = 0
		}
		view = &LotteryStateView{
			Enabled:            policy.Enabled,
			Available:          available,
			Reason:             reason,
			AllowSubsiteUsers:  policy.AllowSubsiteUsers,
			Points:             points,
			AccountID:          accountID,
			PendingMicros:      pendingMicros,
			CostPoints:         policy.CostPoints,
			FiveDrawCostPoints: policy.FiveDrawCostPoints,
			DailyLimit:         policy.DailyLimit,
			TodayDraws:         todayDraws,
			RemainingDraws:     remaining,
			PityThreshold:      policy.PityThreshold,
			MissStreak:         missStreak,
			Day:                day,
			Prizes:             buildPublicPrizes(filterLotteryPrizesForSubsite(policy.Prizes, inSubsite)),
			RecentDraws:        recentDraws,
		}
		return nil
	}

	if hasPending {
		err = s.pointsTransactionForKeys(ctx, []string{pointsUserLockKey(userID)}, build)
	} else {
		err = s.pointsReadTransaction(ctx, build)
	}
	return view, err
}

func (s *UsageService) DrawLottery(ctx context.Context, userID int64, subsiteID *int64, count int) (*LotteryDrawResponse, error) {
	if count != 1 && count != 5 {
		return nil, infraerrors.BadRequest("INVALID_DRAW_COUNT", "仅支持单抽或五连抽")
	}
	day := pointsDay(time.Now())
	lockKeys := []string{"lottery:global:day:" + day, pointsUserLockKey(userID)}
	var resp *LotteryDrawResponse
	var grantedGroupIDs []int64

	err := s.pointsTransactionForKeys(ctx, lockKeys, func(db *dbent.Client) error {
		if isActiveSubsiteOwnerTx(ctx, db, userID) {
			return infraerrors.Forbidden("SUBSITE_OWNER_POINTS_DISABLED", "分站站长账号不参与主站积分抽奖")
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
		if !policy.Enabled {
			return infraerrors.Conflict("lottery_disabled", "幸运扭蛋机暂未开放真实抽奖")
		}
		if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
			return infraerrors.Forbidden("lottery_subsite_disabled", "当前分站暂未开放积分抽奖")
		}
		accountID, err := pointsUserAccount(ctx, db, userID, true)
		if err != nil {
			return err
		}
		if _, _, err := settlePendingConsumptionPointsTx(ctx, db, userID, accountID); err != nil {
			return err
		}
		todayDraws, err := readUserTodayDrawCountTx(ctx, db, userID, day)
		if err != nil {
			return err
		}
		if todayDraws+count > policy.DailyLimit {
			return infraerrors.Conflict("lottery_daily_limit", fmt.Sprintf("今日抽奖次数已达上限（%d 次）", policy.DailyLimit))
		}
		costPoints := policy.CostPoints
		if count == 5 {
			costPoints = policy.FiveDrawCostPoints
		}
		balance, err := pointsBalance(ctx, db, accountID)
		if err != nil {
			return err
		}
		if balance < costPoints {
			return infraerrors.Conflict("insufficient_points", fmt.Sprintf("积分不足，需要 %d 积分", costPoints))
		}

		todayUSD, stockUsed, err := readLotteryDailyGlobalStatsTx(ctx, db, day)
		if err != nil {
			return err
		}
		if tableExistsTx(ctx, db, "user_points_redemptions") {
			var todayRedeemUSD float64
			if _ = pointsOne(ctx, db, `SELECT COALESCE(SUM(reward_usd),0)::float8 FROM user_points_redemptions WHERE day=$1::date`, []any{day}, &todayRedeemUSD); todayRedeemUSD > 0 {
				todayUSD += todayRedeemUSD
			}
		}
		missStreak, err := readUserLotteryMissStreakTx(ctx, db, userID)
		if err != nil {
			return err
		}

		drawn := make([]LotteryDrawnPrize, 0, count)
		var rewardUSD float64
		var rewardPoints int64
		var prizeLabels []string
		drawID := uuid.NewString()
		for i := 0; i < count; i++ {
			candidates := make([]LotteryPrizeConfig, 0, len(policy.Prizes))
			nonEmptyCandidates := make([]LotteryPrizeConfig, 0, len(policy.Prizes))
			for _, candidate := range policy.Prizes {
				if inSubsite && strings.EqualFold(strings.TrimSpace(candidate.Kind), LotteryPrizeKindSubscriptionPass) {
					continue
				}
				if candidate.DailyStock > 0 && stockUsed[candidate.ID] >= candidate.DailyStock {
					continue
				}
				if candidate.Kind == LotteryPrizeKindBalance && policy.DailyBudgetUSD > 0 &&
					todayUSD+rewardUSD+candidate.Value > policy.DailyBudgetUSD+1e-9 {
					continue
				}
				candidates = append(candidates, candidate)
				if candidate.Kind != LotteryPrizeKindEmpty {
					nonEmptyCandidates = append(nonEmptyCandidates, candidate)
				}
			}
			pool := candidates
			if policy.PityThreshold > 0 && missStreak >= policy.PityThreshold-1 && len(nonEmptyCandidates) > 0 {
				pool = nonEmptyCandidates
			}
			if len(pool) == 0 {
				return infraerrors.Conflict("lottery_budget_exhausted", "今日奖池预算或库存已用尽，请明日再来")
			}
			picked, err := pickWeightedLotteryPrize(pool)
			if err != nil {
				return err
			}
			stockUsed[picked.ID]++
			grantStatus := "not_applicable"
			item := LotteryDrawnPrize{
				ID:            picked.ID,
				Label:         picked.Label,
				Detail:        picked.Detail,
				Kind:          picked.Kind,
				Value:         picked.Value,
				GroupID:       picked.GroupID,
				GroupName:     picked.GroupName,
				DurationHours: picked.DurationHours,
				GrantStatus:   grantStatus,
			}
			switch picked.Kind {
			case LotteryPrizeKindEmpty:
				missStreak++
			case LotteryPrizeKindPoints:
				missStreak = 0
				item.GrantStatus = "committed"
				rewardPoints += int64(picked.Value)
				prizeLabels = append(prizeLabels, picked.Label)
			case LotteryPrizeKindBalance:
				missStreak = 0
				item.GrantStatus = "committed"
				rewardUSD = math.Round((rewardUSD+picked.Value)*100) / 100
				prizeLabels = append(prizeLabels, picked.Label)
			case LotteryPrizeKindSubscriptionPass:
				missStreak = 0
				passNote := fmt.Sprintf("幸运扭蛋(%s): %s (+%d小时)", drawID[:8], picked.Label, picked.DurationHours)
				gName, expAt, grantErr := grantSubscriptionPassTx(ctx, db, userID, picked.GroupID, picked.DurationHours, passNote)
				if grantErr != nil {
					return grantErr
				}
				item.GrantStatus = "committed"
				item.GroupName = gName
				expCopy := expAt
				item.GrantedExpiresAt = &expCopy
				grantedGroupIDs = append(grantedGroupIDs, picked.GroupID)
				prizeLabels = append(prizeLabels, fmt.Sprintf("%s(%s +%d小时)", picked.Label, gName, picked.DurationHours))
			}
			drawn = append(drawn, item)
		}

		if _, err := db.ExecContext(ctx,
			`INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES($1,$2,'lottery',$3,$4,$5)`,
			uuid.NewString(), accountID, -costPoints, "lottery:"+drawID, fmt.Sprintf("幸运扭蛋机 %d 连抽", count),
		); err != nil {
			return err
		}
		if rewardPoints > 0 {
			if _, err := db.ExecContext(ctx,
				`INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES($1,$2,'lottery_reward',$3,$4,$5)`,
				uuid.NewString(), accountID, rewardPoints, "lottery-reward:"+drawID, "幸运扭蛋机抽中返积分",
			); err != nil {
				return err
			}
		}
		if rewardUSD > 0 {
			res, err := db.ExecContext(ctx,
				`UPDATE users SET balance = balance + $1, updated_at = NOW() WHERE id = $2 AND deleted_at IS NULL AND status = 'active'`,
				rewardUSD, userID,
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
			ledgerCode := "GCH-" + strings.ToUpper(hex.EncodeToString(codeBuf[:]))
			now := time.Now().UTC()
			note := fmt.Sprintf("幸运扭蛋中奖(%s): %s", drawID[:8], strings.Join(prizeLabels, "、"))
			if len([]rune(note)) > 200 {
				note = string([]rune(note)[:200])
			}
			if _, err := db.ExecContext(ctx,
				`INSERT INTO redeem_codes (code, type, value, status, used_by, used_at, notes, created_at) VALUES ($1, $2, $3, 'used', $4, $5, $6, $5)`,
				ledgerCode, AdjustmentTypeAdminBalance, rewardUSD, userID, now, note,
			); err != nil {
				return err
			}
		}

		resultsJSON, err := json.Marshal(drawn)
		if err != nil {
			return err
		}
		var subIDArg any
		if effectiveSubsiteID != nil && *effectiveSubsiteID > 0 {
			subIDArg = *effectiveSubsiteID
		}
		if _, err := db.ExecContext(ctx,
			`INSERT INTO user_lottery_draws(id, user_id, subsite_id, draw_count, cost_points, reward_usd, reward_points, results_json, day) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::date)`,
			drawID, userID, subIDArg, count, costPoints, rewardUSD, rewardPoints, string(resultsJSON), day,
		); err != nil {
			return err
		}

		newPoints, err := pointsBalance(ctx, db, accountID)
		if err != nil {
			return err
		}
		pendingMicros, err := readUserPendingConsumptionMicrosTx(ctx, db, userID)
		if err != nil {
			return err
		}
		recentDraws, _, err := queryLotteryDrawsTx(ctx, db, &userID, 10, 0)
		if err != nil {
			return err
		}
		newToday := todayDraws + count
		rem := policy.DailyLimit - newToday
		if rem < 0 {
			rem = 0
		}
		resp = &LotteryDrawResponse{
			DrawID:       drawID,
			DrawCount:    count,
			CostPoints:   costPoints,
			RewardUSD:    rewardUSD,
			RewardPoints: rewardPoints,
			Results:      drawn,
			GrantStatus:  "committed",
			BalanceDelta: rewardUSD,
			State: &LotteryStateView{
				Enabled:            policy.Enabled,
				Available:          true,
				AllowSubsiteUsers:  policy.AllowSubsiteUsers,
				Points:             newPoints,
				AccountID:          accountID,
				PendingMicros:      pendingMicros,
				CostPoints:         policy.CostPoints,
				FiveDrawCostPoints: policy.FiveDrawCostPoints,
				DailyLimit:         policy.DailyLimit,
				TodayDraws:         newToday,
				RemainingDraws:     rem,
				PityThreshold:      policy.PityThreshold,
				MissStreak:         missStreak,
				Day:                day,
				Prizes:             buildPublicPrizes(filterLotteryPrizesForSubsite(policy.Prizes, inSubsite)),
				RecentDraws:        recentDraws,
			},
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if len(grantedGroupIDs) > 0 {
		s.invalidateSubscriptionCaches(ctx, userID, grantedGroupIDs...)
	}
	if resp != nil && resp.RewardUSD > 0 {
		s.invalidateUsageCaches(ctx, userID, true)
	}
	return resp, nil
}

func (s *UsageService) ListLotteryDraws(ctx context.Context, userIDFilter *int64, limit, offset int) (*LotteryDrawsAdminView, error) {
	if limit < 1 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}
	var out *LotteryDrawsAdminView
	err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
		items, total, err := queryLotteryDrawsTx(ctx, db, userIDFilter, limit, offset)
		if err != nil {
			return err
		}
		policy, err := readLotteryPolicyTx(ctx, db)
		if err != nil {
			return err
		}
		day := pointsDay(time.Now())
		var todayUSD float64
		var todayCount int64
		if tableExistsTx(ctx, db, "user_lottery_draws") {
			if err := pointsOne(ctx, db, `SELECT COALESCE(SUM(draw_count),0), COALESCE(SUM(reward_usd),0)::float8 FROM user_lottery_draws WHERE day=$1::date`, []any{day}, &todayCount, &todayUSD); err != nil {
				return err
			}
		}
		if tableExistsTx(ctx, db, "user_points_redemptions") {
			var redeemUSD float64
			_ = pointsOne(ctx, db, `SELECT COALESCE(SUM(reward_usd),0)::float8 FROM user_points_redemptions WHERE day=$1::date`, []any{day}, &redeemUSD)
			todayUSD += redeemUSD
		}
		todayRounded := math.Round(todayUSD*100) / 100
		remBudget := 0.0
		usagePct := 0.0
		if policy.DailyBudgetUSD > 0 {
			remBudget = math.Max(0, math.Round((policy.DailyBudgetUSD-todayRounded)*100)/100)
			usagePct = math.Min(100, math.Round((todayRounded/policy.DailyBudgetUSD)*10000)/100)
		}

		var draw7d, users7d int64
		var reward7d, spend7d float64
		weekAgoDay := pointsDay(time.Now().AddDate(0, 0, -6))
		if tableExistsTx(ctx, db, "user_lottery_draws") {
			_ = pointsOne(ctx, db, `SELECT COALESCE(SUM(draw_count),0), COUNT(DISTINCT user_id), COALESCE(SUM(reward_usd),0)::float8 FROM user_lottery_draws WHERE day >= $1::date`, []any{weekAgoDay}, &draw7d, &users7d, &reward7d)
			if users7d > 0 && tableExistsTx(ctx, db, "usage_logs") {
				weekStart := time.Now().AddDate(0, 0, -6)
				_ = pointsOne(ctx, db, `SELECT COALESCE(SUM(u.actual_cost),0)::float8 FROM usage_logs u WHERE u.created_at >= $1 AND u.user_id IN (SELECT DISTINCT user_id FROM user_lottery_draws WHERE day >= $2::date)`, []any{weekStart, weekAgoDay}, &spend7d)
			}
		}
		reward7d = math.Round(reward7d*100) / 100
		spend7d = math.Round(spend7d*100) / 100
		roiMultiple := 0.0
		if reward7d > 0 && spend7d > 0 {
			roiMultiple = math.Round((spend7d/reward7d)*100) / 100
		}

		out = &LotteryDrawsAdminView{
			Items:                items,
			Total:                total,
			TodayDay:             day,
			TodayDrawCount:       todayCount,
			TodayBudgetUSD:       todayRounded,
			DailyBudgetUSD:       policy.DailyBudgetUSD,
			RemainingBudgetUSD:   remBudget,
			BudgetUsagePercent:   usagePct,
			Last7dDrawCount:      draw7d,
			Last7dActiveUsers:    users7d,
			Last7dRewardUSD:      reward7d,
			Last7dPlayerSpendUSD: spend7d,
			Last7dROIMultiple:    roiMultiple,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) ListPublicLotteryWinners(ctx context.Context, subsiteID *int64, limit int) ([]LotteryWinnerBroadcast, error) {
	if limit < 1 {
		limit = 12
	}
	if limit > 30 {
		limit = 30
	}
	out := make([]LotteryWinnerBroadcast, 0, limit)
	err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
		if !tableExistsTx(ctx, db, "user_lottery_draws") {
			return nil
		}
		siteWhere, siteArgs := subsiteFilterSQL("d", subsiteID, 1)
		limitArg := len(siteArgs) + 1
		args := append(siteArgs, limit)
		q := fmt.Sprintf(`
			SELECT d.id, d.user_id, COALESCE(u.username, ''), d.reward_usd::float8, d.reward_points, d.results_json, d.created_at
			FROM user_lottery_draws d
			LEFT JOIN users u ON u.id = d.user_id
			WHERE (d.reward_usd > 0 OR d.reward_points >= 30 OR d.results_json::text ILIKE '%%subscription_pass%%') AND %s
			ORDER BY d.created_at DESC, d.id DESC
			LIMIT $%d
		`, siteWhere, limitArg)
		rows, err := db.QueryContext(ctx, q, args...)
		if err != nil {
			return err
		}
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var id, uname, rawResults string
			var uid, rewardPts int64
			var rewardUSD float64
			var createdAt time.Time
			if err := rows.Scan(&id, &uid, &uname, &rewardUSD, &rewardPts, &rawResults, &createdAt); err != nil {
				return err
			}
			var prizes []LotteryDrawnPrize
			_ = json.Unmarshal([]byte(rawResults), &prizes)
			bestLabel := ""
			for _, pr := range prizes {
				if pr.Kind == LotteryPrizeKindSubscriptionPass {
					bestLabel = pr.Label
					break
				}
				if pr.Kind == LotteryPrizeKindBalance {
					bestLabel = pr.Label
					break
				}
				if bestLabel == "" && pr.Kind == LotteryPrizeKindPoints {
					bestLabel = pr.Label
				}
			}
			if bestLabel == "" {
				if rewardUSD > 0 {
					bestLabel = fmt.Sprintf("$%.2f 额度", rewardUSD)
				} else {
					bestLabel = fmt.Sprintf("%d 积分", rewardPts)
				}
			}
			out = append(out, LotteryWinnerBroadcast{
				ID:           id,
				PlayerName:   GameDisplayName(uname, uid),
				RewardUSD:    math.Round(rewardUSD*100) / 100,
				RewardPoints: rewardPts,
				PrizeLabel:   bestLabel,
				CreatedAt:    createdAt,
			})
		}
		return rows.Err()
	})
	return out, err
}

func pickWeightedLotteryPrize(pool []LotteryPrizeConfig) (LotteryPrizeConfig, error) {
	var totalWeight int64
	for _, item := range pool {
		totalWeight += int64(item.Weight)
	}
	if totalWeight <= 0 {
		return pool[0], nil
	}
	nBig, err := rand.Int(rand.Reader, big.NewInt(totalWeight))
	if err != nil {
		return LotteryPrizeConfig{}, err
	}
	target := nBig.Int64()
	var acc int64
	for _, item := range pool {
		acc += int64(item.Weight)
		if target < acc {
			return item, nil
		}
	}
	return pool[len(pool)-1], nil
}

func readUserTodayDrawCountTx(ctx context.Context, db *dbent.Client, userID int64, day string) (int, error) {
	var count int
	err := pointsOne(ctx, db, `SELECT COALESCE(SUM(draw_count),0) FROM user_lottery_draws WHERE user_id=$1 AND day=$2::date`, []any{userID, day}, &count)
	if isUndefinedTableErr(err) {
		return 0, nil
	}
	return count, err
}

func readUserLotteryMissStreakTx(ctx context.Context, db *dbent.Client, userID int64) (int, error) {
	rows, err := db.QueryContext(ctx, `SELECT results_json FROM user_lottery_draws WHERE user_id=$1 ORDER BY created_at DESC, id DESC LIMIT 20`, userID)
	if err != nil {
		if isUndefinedTableErr(err) {
			return 0, nil
		}
		return 0, err
	}
	defer func() { _ = rows.Close() }()
	streak := 0
	for rows.Next() {
		var raw string
		if err := rows.Scan(&raw); err != nil {
			return 0, err
		}
		var results []LotteryDrawnPrize
		if err := json.Unmarshal([]byte(raw), &results); err != nil {
			continue
		}
		for i := len(results) - 1; i >= 0; i-- {
			if results[i].Kind == LotteryPrizeKindEmpty {
				streak++
			} else {
				return streak, nil
			}
		}
	}
	return streak, rows.Err()
}

func readLotteryDailyGlobalStatsTx(ctx context.Context, db *dbent.Client, day string) (float64, map[string]int, error) {
	stockUsed := make(map[string]int)
	var todayUSD float64
	err := pointsOne(ctx, db, `SELECT COALESCE(SUM(reward_usd),0)::float8 FROM user_lottery_draws WHERE day=$1::date`, []any{day}, &todayUSD)
	if err != nil {
		if isUndefinedTableErr(err) {
			return 0, stockUsed, nil
		}
		return 0, nil, err
	}
	rows, err := db.QueryContext(ctx, `SELECT COALESCE(elem->>'id',''), COUNT(*) FROM user_lottery_draws d, jsonb_array_elements(d.results_json) elem WHERE d.day=$1::date GROUP BY 1`, day)
	if err != nil {
		return todayUSD, stockUsed, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id string
		var cnt int
		if err := rows.Scan(&id, &cnt); err != nil {
			return todayUSD, stockUsed, err
		}
		if id != "" {
			stockUsed[id] = cnt
		}
	}
	return todayUSD, stockUsed, rows.Err()
}

func queryLotteryDrawsTx(ctx context.Context, db *dbent.Client, userIDFilter *int64, limit, offset int) ([]LotteryDrawRecord, int64, error) {
	items := []LotteryDrawRecord{}
	var total int64
	countQuery := `SELECT COUNT(*) FROM user_lottery_draws`
	countArgs := []any{}
	if userIDFilter != nil {
		countQuery += ` WHERE user_id=$1`
		countArgs = append(countArgs, *userIDFilter)
	}
	if err := pointsOne(ctx, db, countQuery, countArgs, &total); err != nil {
		if isUndefinedTableErr(err) {
			return items, 0, nil
		}
		return nil, 0, err
	}
	whereSQL := ""
	args := []any{}
	if userIDFilter != nil {
		whereSQL = ` WHERE d.user_id=$1`
		args = append(args, *userIDFilter)
	}
	limitArg := len(args) + 1
	offsetArg := len(args) + 2
	args = append(args, limit, offset)
	query := fmt.Sprintf(`
		SELECT d.id, d.user_id, COALESCE(u.email,''), d.subsite_id, d.draw_count, d.cost_points, d.reward_usd::float8, d.reward_points, d.results_json, TO_CHAR(d.day, 'YYYY-MM-DD'), d.created_at
		FROM user_lottery_draws d
		LEFT JOIN users u ON u.id = d.user_id
		%s
		ORDER BY d.created_at DESC, d.id DESC
		LIMIT $%d OFFSET $%d`, whereSQL, limitArg, offsetArg)
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var rec LotteryDrawRecord
		var subID sql.NullInt64
		var rawResults string
		if err := rows.Scan(&rec.ID, &rec.UserID, &rec.UserEmail, &subID, &rec.DrawCount, &rec.CostPoints, &rec.RewardUSD, &rec.RewardPoints, &rawResults, &rec.Day, &rec.CreatedAt); err != nil {
			return nil, 0, err
		}
		if subID.Valid && subID.Int64 > 0 {
			v := subID.Int64
			rec.SubsiteID = &v
		}
		if userIDFilter != nil {
			// User-scoped response keeps email minimal.
			rec.UserEmail = ""
		}
		_ = json.Unmarshal([]byte(rawResults), &rec.Results)
		if rec.Results == nil {
			rec.Results = []LotteryDrawnPrize{}
		}
		items = append(items, rec)
	}
	return items, total, rows.Err()
}
