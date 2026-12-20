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

// isActiveSubsiteOwnerTx checks whether userID is an owner of an active subsite.
// Gracefully returns false if the subsites table is unavailable in minimal unit test schemas.
func isActiveSubsiteOwnerTx(ctx context.Context, db *dbent.Client, userID int64) bool {
	if db == nil || userID <= 0 {
		return false
	}
	var reg sql.NullString
	if err := pointsOne(ctx, db, `SELECT to_regclass('subsites')::text`, nil, &reg); err != nil || !reg.Valid || reg.String == "" {
		return false
	}
	var isOwner bool
	if err := pointsOne(ctx, db, `SELECT EXISTS(SELECT 1 FROM subsites WHERE owner_user_id=$1 AND status='active')`, []any{userID}, &isOwner); err != nil {
		return false
	}
	return isOwner
}

// resolveEffectiveGameSubsiteTx 从数据库权威读取 users.subsite_id 并校验分站活动开关，
// 防止通过篡改 Host 绕过分站隔离与活动开关。
// 返回 (effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err)。
func resolveEffectiveGameSubsiteTx(ctx context.Context, db *dbent.Client, userID int64, reqSubsiteID *int64) (*int64, bool, bool, error) {
	var dbSubsite sql.NullInt64
	if err := pointsOne(ctx, db, `SELECT subsite_id FROM users WHERE id=$1 AND deleted_at IS NULL`, []any{userID}, &dbSubsite); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, false, false, infraerrors.Unauthorized("UNAUTHORIZED", "用户不存在")
		}
		return nil, false, false, err
	}
	var effective *int64
	isSubsiteUser := false
	if dbSubsite.Valid && dbSubsite.Int64 > 0 {
		sid := dbSubsite.Int64
		if reqSubsiteID != nil && *reqSubsiteID > 0 && *reqSubsiteID != sid {
			return nil, true, false, ErrSubsiteAccountMismatch
		}
		effective = &sid
		isSubsiteUser = true
	} else if reqSubsiteID != nil && *reqSubsiteID > 0 {
		sid := *reqSubsiteID
		effective = &sid
	}
	if effective == nil {
		return nil, false, true, nil
	}
	var allowed bool
	err := pointsOne(
		ctx,
		db,
		`SELECT COALESCE(status = 'active' AND allow_game AND game_enabled, false) FROM subsites WHERE id=$1`,
		[]any{*effective},
		&allowed,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return effective, isSubsiteUser, false, nil
	}
	if err != nil {
		return effective, isSubsiteUser, false, err
	}
	return effective, isSubsiteUser, allowed, nil
}

func filterRedeemItemsForSubsite(items []PointsRedeemItemConfig, hideSubPass bool) []PointsRedeemItemConfig {
	if !hideSubPass || len(items) == 0 {
		return items
	}
	out := make([]PointsRedeemItemConfig, 0, len(items))
	for _, it := range items {
		if normalizePointsRedeemKind(it.Kind) == PointsRedeemKindSubscriptionPass {
			continue
		}
		out = append(out, it)
	}
	return out
}

func filterLotteryPrizesForSubsite(prizes []LotteryPrizeConfig, hideSubPass bool) []LotteryPrizeConfig {
	if !hideSubPass || len(prizes) == 0 {
		return prizes
	}
	out := make([]LotteryPrizeConfig, 0, len(prizes))
	for _, p := range prizes {
		if strings.EqualFold(strings.TrimSpace(p.Kind), LotteryPrizeKindSubscriptionPass) {
			continue
		}
		out = append(out, p)
	}
	return out
}

// grantSubscriptionPassTx 在事务内原子授予或叠加续期指定订阅分组的 X 小时使用权。
func grantSubscriptionPassTx(ctx context.Context, db *dbent.Client, userID, groupID int64, durationHours int, note string) (string, time.Time, error) {
	if userID <= 0 || groupID <= 0 || durationHours < 1 || durationHours > 8760 {
		return "", time.Time{}, infraerrors.BadRequest("INVALID_SUBSCRIPTION_PASS", "订阅通行证参数无效")
	}

	var userDisabled bool
	var userSubsiteID sql.NullInt64
	err := pointsOne(ctx, db, `SELECT COALESCE(status<>'active' OR deleted_at IS NOT NULL, false), subsite_id FROM users WHERE id=$1`, []any{userID}, &userDisabled, &userSubsiteID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", time.Time{}, infraerrors.Unauthorized("UNAUTHORIZED", "用户不存在")
	}
	if err != nil {
		return "", time.Time{}, err
	}
	if userDisabled {
		return "", time.Time{}, infraerrors.Forbidden("POINTS_USER_DISABLED", "账号状态异常，无法发放订阅权益")
	}
	if userSubsiteID.Valid && userSubsiteID.Int64 > 0 {
		return "", time.Time{}, infraerrors.Forbidden("SUBSITE_SUBSCRIPTION_NOT_ALLOWED", "分站账号暂不支持兑换主站订阅通行证")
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
		effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
		if err != nil {
			return err
		}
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
		inSubsite := isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)
		available := policy.RedeemEnabled
		if inSubsite && (!policy.AllowSubsiteUsers || !subsiteGameEnabled) {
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
			Items:                filterRedeemItemsForSubsite(policy.RedeemItems, inSubsite),
		}
		return nil
	})
	return out, err
}
