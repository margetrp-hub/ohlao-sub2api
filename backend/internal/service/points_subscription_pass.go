package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/lib/pq"
)

const (
	PointsRedeemKindBalance          = "balance"
	PointsRedeemKindSubscriptionPass = "subscription_pass"
)

type PointsRedeemCatalogView struct {
	RedeemEnabled        bool                     `json:"redeemEnabled"`
	RedeemAvailable      bool                     `json:"redeemAvailable"`
	RedeemDailyLimit     int                      `json:"redeemDailyLimit"`
	RedeemTodayCount     int                      `json:"redeemTodayCount"`
	RedeemRemainingToday int                      `json:"redeemRemainingToday"`
	Balance              int64                    `json:"balance"`
	Items                []PointsRedeemItemConfig `json:"items"`
}

func normalizePointsRedeemKind(kind string) string {
	k := strings.ToLower(strings.TrimSpace(kind))
	if k == "" {
		return PointsRedeemKindBalance
	}
	return k
}

func collectSubscriptionPassGroupIDs(p *LotteryPolicy) []int64 {
	if p == nil {
		return nil
	}
	seen := make(map[int64]struct{})
	ids := make([]int64, 0)
	add := func(gid int64) {
		if gid <= 0 {
			return
		}
		if _, ok := seen[gid]; ok {
			return
		}
		seen[gid] = struct{}{}
		ids = append(ids, gid)
	}
	for i := range p.Prizes {
		if strings.EqualFold(strings.TrimSpace(p.Prizes[i].Kind), LotteryPrizeKindSubscriptionPass) {
			add(p.Prizes[i].GroupID)
		}
	}
	for i := range p.RedeemItems {
		if normalizePointsRedeemKind(p.RedeemItems[i].Kind) == PointsRedeemKindSubscriptionPass {
			add(p.RedeemItems[i].GroupID)
		}
	}
	return ids
}

func querySubscriptionGroupNamesTx(ctx context.Context, db *dbent.Client, groupIDs []int64, requireActive bool) (map[int64]string, error) {
	names := make(map[int64]string, len(groupIDs))
	if len(groupIDs) == 0 || db == nil {
		return names, nil
	}
	query := `SELECT id, name, COALESCE(subscription_type,''), COALESCE(status,'') FROM groups WHERE id = ANY($1) AND deleted_at IS NULL`
	rows, err := db.QueryContext(ctx, query, pq.Array(groupIDs))
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	meta := make(map[int64]struct {
		name             string
		subscriptionType string
		status           string
	}, len(groupIDs))
	for rows.Next() {
		var id int64
		var name, subType, status string
		if scanErr := rows.Scan(&id, &name, &subType, &status); scanErr != nil {
			return nil, scanErr
		}
		meta[id] = struct {
			name             string
			subscriptionType string
			status           string
		}{name: name, subscriptionType: subType, status: status}
		names[id] = name
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if requireActive {
		for _, gid := range groupIDs {
			m, ok := meta[gid]
			if !ok {
				return nil, infraerrors.BadRequest("INVALID_SUBSCRIPTION_GROUP", fmt.Sprintf("订阅分组 #%d 不存在或已删除", gid))
			}
			if m.subscriptionType != SubscriptionTypeSubscription {
				return nil, infraerrors.BadRequest("INVALID_SUBSCRIPTION_GROUP", fmt.Sprintf("分组「%s」(#%d) 不是订阅制分组，仅支持绑定订阅制分组", m.name, gid))
			}
			if m.status != StatusActive {
				return nil, infraerrors.BadRequest("INVALID_SUBSCRIPTION_GROUP", fmt.Sprintf("订阅分组「%s」(#%d) 未处于启用状态", m.name, gid))
			}
		}
	}
	return names, nil
}

func enrichLotteryPolicyGroupNamesTx(ctx context.Context, db *dbent.Client, p *LotteryPolicy) {
	if p == nil || db == nil {
		return
	}
	groupIDs := collectSubscriptionPassGroupIDs(p)
	if len(groupIDs) == 0 {
		return
	}
	names, err := querySubscriptionGroupNamesTx(ctx, db, groupIDs, false)
	if err != nil {
		return
	}
	for i := range p.Prizes {
		if strings.EqualFold(strings.TrimSpace(p.Prizes[i].Kind), LotteryPrizeKindSubscriptionPass) {
			if name, ok := names[p.Prizes[i].GroupID]; ok {
				p.Prizes[i].GroupName = name
			}
		}
	}
	for i := range p.RedeemItems {
		if normalizePointsRedeemKind(p.RedeemItems[i].Kind) == PointsRedeemKindSubscriptionPass {
			if name, ok := names[p.RedeemItems[i].GroupID]; ok {
				p.RedeemItems[i].GroupName = name
			}
		}
	}
}

func validateSubscriptionGroupsExistTx(ctx context.Context, db *dbent.Client, p *LotteryPolicy) error {
	groupIDs := collectSubscriptionPassGroupIDs(p)
	if len(groupIDs) == 0 {
		return nil
	}
	names, err := querySubscriptionGroupNamesTx(ctx, db, groupIDs, true)
	if err != nil {
		return err
	}
	for i := range p.Prizes {
		if strings.EqualFold(strings.TrimSpace(p.Prizes[i].Kind), LotteryPrizeKindSubscriptionPass) {
			p.Prizes[i].GroupName = names[p.Prizes[i].GroupID]
		}
	}
	for i := range p.RedeemItems {
		if normalizePointsRedeemKind(p.RedeemItems[i].Kind) == PointsRedeemKindSubscriptionPass {
			p.RedeemItems[i].GroupName = names[p.RedeemItems[i].GroupID]
		}
	}
	return nil
}

func mergeSubscriptionPassNotes(existing, added string) string {
	added = strings.TrimSpace(added)
	if added == "" {
		return strings.TrimSpace(existing)
	}
	existing = strings.TrimSpace(existing)
	if existing == "" {
		return added
	}
	combined := existing + "; " + added
	runes := []rune(combined)
	if len(runes) > 500 {
		return string(runes[len(runes)-500:])
	}
	return combined
}

// grantSubscriptionPassTx 在事务内原子授予或叠加续期指定订阅分组的 X 小时使用权。
func grantSubscriptionPassTx(ctx context.Context, db *dbent.Client, userID, groupID int64, durationHours int, note string) (string, time.Time, error) {
	if userID <= 0 || groupID <= 0 || durationHours < 1 || durationHours > 8760 {
		return "", time.Time{}, infraerrors.BadRequest("INVALID_SUBSCRIPTION_PASS", "订阅通行证参数无效")
	}

	var userDisabled bool
	err := pointsOne(ctx, db, `SELECT COALESCE(status<>'active' OR deleted_at IS NOT NULL, false) FROM users WHERE id=$1`, []any{userID}, &userDisabled)
	if errors.Is(err, sql.ErrNoRows) {
		return "", time.Time{}, infraerrors.Unauthorized("UNAUTHORIZED", "用户不存在")
	}
	if err != nil {
		return "", time.Time{}, err
	}
	if userDisabled {
		return "", time.Time{}, infraerrors.Forbidden("POINTS_USER_DISABLED", "账号状态异常，无法发放订阅权益")
	}

	var groupName, subType, groupStatus string
	err = pointsOne(
		ctx,
		db,
		`SELECT name, COALESCE(subscription_type,''), COALESCE(status,'') FROM groups WHERE id=$1 AND deleted_at IS NULL`,
		[]any{groupID},
		&groupName,
		&subType,
		&groupStatus,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return "", time.Time{}, infraerrors.BadRequest("INVALID_SUBSCRIPTION_GROUP", "目标订阅分组不存在或已下线")
	}
	if err != nil {
		return "", time.Time{}, err
	}
	if subType != SubscriptionTypeSubscription {
		return "", time.Time{}, infraerrors.BadRequest("INVALID_SUBSCRIPTION_GROUP", "该分组不是订阅制分组，无法通过积分开通")
	}
	if groupStatus != StatusActive {
		return "", time.Time{}, infraerrors.Conflict("subscription_group_inactive", "该订阅分组暂未启用")
	}

	var subID int64
	var subStatus, existingNotes string
	var currentExpiresAt time.Time
	err = pointsOne(
		ctx,
		db,
		`SELECT id, COALESCE(status,''), expires_at, COALESCE(notes,'') FROM user_subscriptions WHERE user_id=$1 AND group_id=$2 AND deleted_at IS NULL FOR UPDATE`,
		[]any{userID, groupID},
		&subID,
		&subStatus,
		&currentExpiresAt,
		&existingNotes,
	)
	if errors.Is(err, sql.ErrNoRows) {
		var expiresAt time.Time
		if err := pointsOne(
			ctx,
			db,
			`INSERT INTO user_subscriptions (user_id, group_id, starts_at, expires_at, status, assigned_at, notes, created_at, updated_at)
			 VALUES ($1, $2, NOW(), NOW() + ($3 * INTERVAL '1 hour'), 'active', NOW(), $4, NOW(), NOW())
			 RETURNING expires_at`,
			[]any{userID, groupID, durationHours, mergeSubscriptionPassNotes("", note)},
			&expiresAt,
		); err != nil {
			return "", time.Time{}, err
		}
		return groupName, expiresAt, nil
	}
	if err != nil {
		return "", time.Time{}, err
	}
	if subStatus == SubscriptionStatusSuspended {
		return "", time.Time{}, infraerrors.Forbidden("SUBSCRIPTION_SUSPENDED", "该分组订阅已被管理员暂停，无法自动续期")
	}

	mergedNote := mergeSubscriptionPassNotes(existingNotes, note)
	var expiresAt time.Time
	now := time.Now()
	if currentExpiresAt.After(now) && subStatus == SubscriptionStatusActive {
		if err := pointsOne(
			ctx,
			db,
			`UPDATE user_subscriptions
			 SET expires_at = expires_at + ($1 * INTERVAL '1 hour'), status = 'active', notes = $2, updated_at = NOW()
			 WHERE id = $3
			 RETURNING expires_at`,
			[]any{durationHours, mergedNote, subID},
			&expiresAt,
		); err != nil {
			return "", time.Time{}, err
		}
		return groupName, expiresAt, nil
	}

	if err := pointsOne(
		ctx,
		db,
		`UPDATE user_subscriptions
		 SET starts_at = NOW(),
		     expires_at = NOW() + ($1 * INTERVAL '1 hour'),
		     status = 'active',
		     daily_usage_usd = 0,
		     weekly_usage_usd = 0,
		     monthly_usage_usd = 0,
		     daily_window_start = NULL,
		     weekly_window_start = NULL,
		     monthly_window_start = NULL,
		     assigned_at = NOW(),
		     notes = $2,
		     updated_at = NOW()
		 WHERE id = $3
		 RETURNING expires_at`,
		[]any{durationHours, mergedNote, subID},
		&expiresAt,
	); err != nil {
		return "", time.Time{}, err
	}
	return groupName, expiresAt, nil
}

func (s *UsageService) GetPointsRedeemCatalog(ctx context.Context, userID int64, subsiteID *int64) (*PointsRedeemCatalogView, error) {
	if userID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "请先登录")
	}
	var out *PointsRedeemCatalogView
	err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
		policy, err := readLotteryPolicyTx(ctx, db)
		if err != nil {
			return err
		}
		day := pointsDay(time.Now())
		var accountID string
		var balance int64
		_ = pointsOne(ctx, db, `SELECT id FROM user_points_accounts WHERE user_id=$1`, []any{userID}, &accountID)
		if accountID != "" {
			balance, _ = pointsBalance(ctx, db, accountID)
		}
		todayCount := 0
		if tableExistsTx(ctx, db, "user_points_redemptions") {
			_ = pointsOne(ctx, db, `SELECT COUNT(*) FROM user_points_redemptions WHERE user_id=$1 AND day=$2::date`, []any{userID, day}, &todayCount)
		}
		available := policy.RedeemEnabled
		if subsiteID != nil && *subsiteID > 0 && !policy.AllowSubsiteUsers {
			available = false
		}
		remaining := policy.RedeemDailyLimit - todayCount
		if remaining < 0 {
			remaining = 0
		}
		out = &PointsRedeemCatalogView{
			RedeemEnabled:        policy.RedeemEnabled,
			RedeemAvailable:      available,
			RedeemDailyLimit:     policy.RedeemDailyLimit,
			RedeemTodayCount:     todayCount,
			RedeemRemainingToday: remaining,
			Balance:              balance,
			Items:                policy.RedeemItems,
		}
		return nil
	})
	return out, err
}
