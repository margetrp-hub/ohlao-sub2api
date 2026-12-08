package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

func (r *subsiteRepository) GetUserSubsiteID(ctx context.Context, userID int64) (*int64, error) {
	var sid sql.NullInt64
	err := r.db.QueryRowContext(ctx,
		`SELECT subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL`,
		userID,
	).Scan(&sid)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !sid.Valid || sid.Int64 <= 0 {
		return nil, nil
	}
	v := sid.Int64
	return &v, nil
}

func (r *subsiteRepository) BindUserToSubsiteIfEmpty(ctx context.Context, userID, subsiteID int64) (bool, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.ExecContext(ctx,
		`UPDATE users SET subsite_id = $1, updated_at = NOW()
		 WHERE id = $2 AND subsite_id IS NULL AND role = 'user' AND deleted_at IS NULL`,
		subsiteID, userID,
	)
	if err != nil {
		return false, err
	}
	affected, _ := res.RowsAffected()
	if affected > 0 {
		today := time.Now().UTC().Format("2006-01-02")
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO subsite_usage_daily (subsite_id, bucket_date, new_users, updated_at)
			VALUES ($1, $2::date, 1, NOW())
			ON CONFLICT (subsite_id, bucket_date) DO UPDATE SET
				new_users = subsite_usage_daily.new_users + 1,
				updated_at = NOW()
		`, subsiteID, today); err != nil {
			return false, err
		}
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return affected > 0, nil
}

func (r *subsiteRepository) ListSubsiteUsers(
	ctx context.Context,
	subsiteID int64,
	search, status string,
	params pagination.PaginationParams,
) ([]service.SubsiteDownstreamUserItem, *pagination.PaginationResult, error) {
	where := []string{"u.subsite_id = $1", "u.deleted_at IS NULL"}
	args := []any{subsiteID}
	argIdx := 2
	if st := strings.TrimSpace(status); st != "" {
		where = append(where, fmt.Sprintf("u.status = $%d", argIdx))
		args = append(args, st)
		argIdx++
	}
	if q := strings.TrimSpace(search); q != "" {
		where = append(where, fmt.Sprintf("(u.email ILIKE $%d OR u.username ILIKE $%d OR CAST(u.id AS TEXT) = $%d)", argIdx, argIdx, argIdx+1))
		args = append(args, "%"+q+"%", q)
		argIdx += 2
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM users u WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	limit := params.Limit()
	offset := params.Offset()
	query := fmt.Sprintf(`
		SELECT u.id, COALESCE(u.email,''), COALESCE(u.username,''), u.status,
		       u.balance, COALESCE(sbw.balance, 0)::float8,
		       COALESCE((SELECT SUM(po.amount) FROM payment_orders po WHERE po.user_id = u.id AND UPPER(po.status) IN ('COMPLETED','PAID')), 0),
		       COALESCE((SELECT COUNT(*) FROM subsite_user_group_rates ugr WHERE ugr.subsite_id = $1 AND ugr.user_id = u.id), 0),
		       u.created_at
		FROM users u
		LEFT JOIN subsite_bonus_wallets sbw ON sbw.subsite_id = $1 AND sbw.user_id = u.id
		WHERE %s
		ORDER BY u.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, argIdx, argIdx+1)
	args = append(args, limit, offset)

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteDownstreamUserItem, 0)
	for rows.Next() {
		var item service.SubsiteDownstreamUserItem
		if err := rows.Scan(
			&item.ID, &item.Email, &item.Username, &item.Status,
			&item.Balance, &item.BonusBalance, &item.TotalRecharged, &item.CustomRateCount, &item.CreatedAt,
		); err != nil {
			return nil, nil, err
		}
		items = append(items, item)
	}
	return items, paginationResult(total, params), rows.Err()
}

func (r *subsiteRepository) UpdateSubsiteUserStatus(ctx context.Context, subsiteID, targetUserID int64, status string) error {
	res, err := r.db.ExecContext(ctx,
		`UPDATE users SET status = $1, updated_at = NOW()
		 WHERE id = $2 AND subsite_id = $3 AND role = 'user' AND deleted_at IS NULL`,
		status, targetUserID, subsiteID,
	)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return service.ErrSubsiteTargetUserNotFound
	}
	return nil
}

func (r *subsiteRepository) ListAdminDistributableGroups(ctx context.Context) ([]service.DistributableGroupItem, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, name, COALESCE(description,''), platform, status, rate_multiplier,
		       subsite_distributable, subsite_min_rate_multiplier
		FROM groups
		WHERE deleted_at IS NULL AND subsite_id IS NULL AND status = 'active' AND subscription_type = 'standard'
		ORDER BY platform ASC, id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.DistributableGroupItem, 0)
	for rows.Next() {
		var item service.DistributableGroupItem
		var minRate sql.NullFloat64
		if err := rows.Scan(
			&item.ID, &item.Name, &item.Description, &item.Platform, &item.Status,
			&item.RateMultiplier, &item.SubsiteDistributable, &minRate,
		); err != nil {
			return nil, err
		}
		if minRate.Valid && minRate.Float64 > 0 {
			v := minRate.Float64
			item.SubsiteMinRateMultiplier = &v
			item.EffectiveBaseRate = v
		} else {
			item.EffectiveBaseRate = item.RateMultiplier
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *subsiteRepository) UpdateGroupDistribution(ctx context.Context, groupID int64, distributable bool, minRate *float64) (*service.DistributableGroupItem, error) {
	var item service.DistributableGroupItem
	var scannedMin sql.NullFloat64
	err := r.db.QueryRowContext(ctx, `
		UPDATE groups
		SET subsite_distributable = $1,
		    subsite_min_rate_multiplier = $2,
		    updated_at = NOW()
		WHERE id = $3 AND deleted_at IS NULL AND subsite_id IS NULL AND status = 'active' AND subscription_type = 'standard'
		RETURNING id, name, COALESCE(description,''), platform, status, rate_multiplier,
		          subsite_distributable, subsite_min_rate_multiplier
	`, distributable, nullableFloat64(minRate), groupID).Scan(
		&item.ID, &item.Name, &item.Description, &item.Platform, &item.Status,
		&item.RateMultiplier, &item.SubsiteDistributable, &scannedMin,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrGroupNotFound
	}
	if err != nil {
		return nil, err
	}
	if scannedMin.Valid && scannedMin.Float64 > 0 {
		v := scannedMin.Float64
		item.SubsiteMinRateMultiplier = &v
		item.EffectiveBaseRate = v
	} else {
		item.EffectiveBaseRate = item.RateMultiplier
	}
	return &item, nil
}

func (r *subsiteRepository) ListSubsiteGroupConfigs(ctx context.Context, subsiteID int64) ([]service.SubsiteGroupConfigView, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT g.id, g.name, g.platform,
		       COALESCE(g.subsite_min_rate_multiplier, g.rate_multiplier) AS raw_base_rate,
		       COALESCE(s.discount_rate, 1.0000)::float8 AS subsite_discount_rate,
		       s.max_markup_ratio,
		       COALESCE(sgc.enabled, FALSE),
		       COALESCE(NULLIF(sgc.display_name,''), g.name),
		       COALESCE(sgc.description, COALESCE(g.description,'')),
		       sgc.rate_multiplier,
		       COALESCE(sgc.sort_order, 0)
		FROM groups g
		JOIN subsites s ON s.id = $1
		LEFT JOIN subsite_group_configs sgc ON sgc.subsite_id = s.id AND sgc.group_id = g.id
		WHERE g.deleted_at IS NULL AND g.subsite_id IS NULL AND g.status = 'active'
		  AND g.subscription_type = 'standard' AND g.subsite_distributable = TRUE
		ORDER BY COALESCE(sgc.sort_order, 0) ASC, g.id ASC
	`, subsiteID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.SubsiteGroupConfigView, 0)
	for rows.Next() {
		var view service.SubsiteGroupConfigView
		var rawBaseRate, discountRate, maxMarkup float64
		var sgcRate sql.NullFloat64
		if err := rows.Scan(
			&view.GroupID, &view.GroupName, &view.Platform,
			&rawBaseRate, &discountRate, &maxMarkup,
			&view.Enabled, &view.DisplayName, &view.Description,
			&sgcRate, &view.SortOrder,
		); err != nil {
			return nil, err
		}
		view.PlatformBaseRate = service.EffectiveSubsiteBaseRate(rawBaseRate, discountRate)
		if maxMarkup < 1 {
			maxMarkup = 1
		}
		capBase := math.Max(rawBaseRate, view.PlatformBaseRate)
		view.MaxAllowedRate = service.QuantizeUsageBillingAmount(capBase * maxMarkup)
		if sgcRate.Valid && sgcRate.Float64 > 0 {
			view.RateMultiplier = math.Max(view.PlatformBaseRate, sgcRate.Float64)
		} else {
			view.RateMultiplier = capBase
		}
		out = append(out, view)
	}
	return out, rows.Err()
}

func (r *subsiteRepository) UpsertSubsiteGroupConfig(
	ctx context.Context,
	subsiteID, groupID int64,
	input service.SubsiteGroupConfigUpsertInput,
) (*service.SubsiteGroupConfigView, error) {
	if _, err := r.db.ExecContext(ctx, `
		INSERT INTO subsite_group_configs (subsite_id, group_id, enabled, display_name, description, rate_multiplier, sort_order, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
		ON CONFLICT (subsite_id, group_id) DO UPDATE SET
			enabled = EXCLUDED.enabled,
			display_name = EXCLUDED.display_name,
			description = EXCLUDED.description,
			rate_multiplier = EXCLUDED.rate_multiplier,
			sort_order = EXCLUDED.sort_order,
			updated_at = NOW()
	`, subsiteID, groupID, input.Enabled, input.DisplayName, input.Description, input.RateMultiplier, input.SortOrder); err != nil {
		return nil, err
	}
	list, err := r.ListSubsiteGroupConfigs(ctx, subsiteID)
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].GroupID == groupID {
			return &list[i], nil
		}
	}
	return nil, service.ErrSubsiteGroupNotDistributable
}

func (r *subsiteRepository) ListSubsiteUserGroupRates(ctx context.Context, subsiteID, userID int64) ([]service.SubsiteUserGroupRateItem, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT ugr.user_id, g.id, COALESCE(NULLIF(sgc.display_name,''), g.name), g.platform,
		       COALESCE(g.subsite_min_rate_multiplier, g.rate_multiplier) AS raw_base_rate,
		       COALESCE(s.discount_rate, 1.0000)::float8 AS subsite_discount_rate,
		       sgc.rate_multiplier AS subsite_rate,
		       ugr.rate_multiplier, s.max_markup_ratio, ugr.updated_at
		FROM subsite_user_group_rates ugr
		JOIN subsites s ON s.id = ugr.subsite_id
		JOIN groups g ON g.id = ugr.group_id AND g.deleted_at IS NULL
		LEFT JOIN subsite_group_configs sgc ON sgc.subsite_id = ugr.subsite_id AND sgc.group_id = ugr.group_id
		WHERE ugr.subsite_id = $1 AND ugr.user_id = $2
		ORDER BY g.id ASC
	`, subsiteID, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.SubsiteUserGroupRateItem, 0)
	for rows.Next() {
		var item service.SubsiteUserGroupRateItem
		var rawBaseRate, discountRate, maxMarkup float64
		var sgcRate sql.NullFloat64
		if err := rows.Scan(
			&item.UserID, &item.GroupID, &item.GroupName, &item.Platform,
			&rawBaseRate, &discountRate, &sgcRate, &item.RateMultiplier,
			&maxMarkup, &item.UpdatedAt,
		); err != nil {
			return nil, err
		}
		item.PlatformBaseRate = service.EffectiveSubsiteBaseRate(rawBaseRate, discountRate)
		capBase := math.Max(rawBaseRate, item.PlatformBaseRate)
		if sgcRate.Valid && sgcRate.Float64 > 0 {
			item.SubsiteRate = math.Max(item.PlatformBaseRate, sgcRate.Float64)
		} else {
			item.SubsiteRate = capBase
		}
		if maxMarkup < 1 {
			maxMarkup = 1
		}
		item.MaxAllowedRate = service.QuantizeUsageBillingAmount(capBase * maxMarkup)
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *subsiteRepository) UpsertSubsiteUserGroupRate(ctx context.Context, subsiteID, userID, groupID int64, rate float64) error {
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO subsite_user_group_rates (subsite_id, user_id, group_id, rate_multiplier, created_at, updated_at)
		VALUES ($1, $2, $3, $4, NOW(), NOW())
		ON CONFLICT (subsite_id, user_id, group_id) DO UPDATE SET
			rate_multiplier = EXCLUDED.rate_multiplier,
			updated_at = NOW()
	`, subsiteID, userID, groupID, rate)
	return err
}

func (r *subsiteRepository) DeleteSubsiteUserGroupRate(ctx context.Context, subsiteID, userID, groupID int64) error {
	_, err := r.db.ExecContext(ctx,
		`DELETE FROM subsite_user_group_rates WHERE subsite_id = $1 AND user_id = $2 AND group_id = $3`,
		subsiteID, userID, groupID,
	)
	return err
}

func (r *subsiteRepository) ResolveSubsiteGroupPricing(ctx context.Context, subsiteID, userID, groupID int64) (*service.SubsiteBillingResolution, error) {
	var res service.SubsiteBillingResolution
	var rawBaseRate, discountRate float64
	var sgcEnabled sql.NullBool
	var sgcRate, ugrRate sql.NullFloat64
	var displayName, desc sql.NullString
	err := r.db.QueryRowContext(ctx, `
		SELECT s.id, s.owner_user_id, s.status, s.max_markup_ratio, s.commission_freeze_days,
		       g.subsite_distributable,
		       COALESCE(g.subsite_min_rate_multiplier, g.rate_multiplier) AS raw_base_rate,
		       COALESCE(s.discount_rate, 1.0000)::float8 AS subsite_discount_rate,
		       sgc.enabled,
		       COALESCE(NULLIF(sgc.display_name,''), g.name),
		       COALESCE(sgc.description, COALESCE(g.description,'')),
		       (NULLIF(BTRIM(COALESCE(sgc.display_name,'')), '') IS NOT NULL) AS has_custom_display_name,
		       (NULLIF(BTRIM(COALESCE(sgc.description,'')), '') IS NOT NULL) AS has_custom_description,
		       sgc.rate_multiplier,
		       ugr.rate_multiplier
		FROM subsites s
		JOIN groups g ON g.id = $3 AND g.deleted_at IS NULL AND g.subsite_id IS NULL
		LEFT JOIN subsite_group_configs sgc ON sgc.subsite_id = s.id AND sgc.group_id = g.id
		LEFT JOIN subsite_user_group_rates ugr ON ugr.subsite_id = s.id AND ugr.user_id = $2 AND ugr.group_id = g.id
		WHERE s.id = $1
	`, subsiteID, userID, groupID).Scan(
		&res.SubsiteID, &res.OwnerUserID, &res.SubsiteStatus, &res.MaxMarkupRatio, &res.FreezeDays,
		&res.Distributable, &rawBaseRate, &discountRate,
		&sgcEnabled, &displayName, &desc, &res.HasCustomDisplayName, &res.HasCustomDescription, &sgcRate, &ugrRate,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	res.DisplayName = displayName.String
	res.Description = desc.String
	res.GroupEnabled = sgcEnabled.Valid && sgcEnabled.Bool
	res.PlatformBaseRate = service.EffectiveSubsiteBaseRate(rawBaseRate, discountRate)

	subsiteRate := math.Max(res.PlatformBaseRate, rawBaseRate)
	if sgcRate.Valid && sgcRate.Float64 > 0 {
		subsiteRate = math.Max(res.PlatformBaseRate, sgcRate.Float64)
	}
	res.SubsiteRate = subsiteRate

	effective := subsiteRate
	if ugrRate.Valid && ugrRate.Float64 > 0 {
		effective = math.Max(res.PlatformBaseRate, ugrRate.Float64)
	}
	res.EffectiveRate = effective
	return &res, nil
}

func (r *subsiteRepository) ListEffectiveSubsiteRatesForUser(ctx context.Context, subsiteID, userID int64) (map[int64]service.SubsiteGroupConfigView, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT g.id, g.name, g.platform,
		       COALESCE(g.subsite_min_rate_multiplier, g.rate_multiplier) AS raw_base_rate,
		       COALESCE(s.discount_rate, 1.0000)::float8 AS subsite_discount_rate,
		       s.max_markup_ratio,
		       (g.subsite_id IS NULL AND g.status = 'active' AND g.subscription_type = 'standard' AND g.subsite_distributable = TRUE AND COALESCE(sgc.enabled, FALSE)) AS enabled,
		       COALESCE(NULLIF(sgc.display_name,''), g.name) AS display_name,
		       COALESCE(sgc.description, COALESCE(g.description,'')) AS description,
		       (NULLIF(BTRIM(COALESCE(sgc.display_name,'')), '') IS NOT NULL) AS has_custom_display_name,
		       (NULLIF(BTRIM(COALESCE(sgc.description,'')), '') IS NOT NULL) AS has_custom_description,
		       sgc.rate_multiplier,
		       ugr.rate_multiplier,
		       COALESCE(sgc.sort_order, 0)
		FROM groups g
		JOIN subsites s ON s.id = $1 AND s.status = 'active'
		LEFT JOIN subsite_group_configs sgc ON sgc.subsite_id = s.id AND sgc.group_id = g.id
		LEFT JOIN subsite_user_group_rates ugr ON ugr.subsite_id = s.id AND ugr.user_id = $2 AND ugr.group_id = g.id
		WHERE g.deleted_at IS NULL AND g.subsite_id IS NULL
		  AND (
		      (g.status = 'active' AND g.subscription_type = 'standard' AND g.subsite_distributable = TRUE)
		      OR sgc.group_id IS NOT NULL
		  )
	`, subsiteID, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make(map[int64]service.SubsiteGroupConfigView)
	for rows.Next() {
		var view service.SubsiteGroupConfigView
		var rawBaseRate, discountRate, maxMarkup float64
		var sgcRate, ugrRate sql.NullFloat64
		if err := rows.Scan(
			&view.GroupID, &view.GroupName, &view.Platform,
			&rawBaseRate, &discountRate, &maxMarkup, &view.Enabled,
			&view.DisplayName, &view.Description, &view.HasCustomDisplayName, &view.HasCustomDescription,
			&sgcRate, &ugrRate, &view.SortOrder,
		); err != nil {
			return nil, err
		}
		view.PlatformBaseRate = service.EffectiveSubsiteBaseRate(rawBaseRate, discountRate)
		if maxMarkup < 1 {
			maxMarkup = 1
		}
		capBase := math.Max(rawBaseRate, view.PlatformBaseRate)
		view.MaxAllowedRate = service.QuantizeUsageBillingAmount(capBase * maxMarkup)
		subsiteRate := capBase
		if sgcRate.Valid && sgcRate.Float64 > 0 {
			subsiteRate = math.Max(view.PlatformBaseRate, sgcRate.Float64)
		}
		view.RateMultiplier = subsiteRate
		view.EffectiveRateMultiplier = subsiteRate
		if ugrRate.Valid && ugrRate.Float64 > 0 {
			customRate := math.Max(view.PlatformBaseRate, ugrRate.Float64)
			view.UserRateMultiplier = &customRate
			view.EffectiveRateMultiplier = customRate
		}
		out[view.GroupID] = view
	}
	return out, rows.Err()
}

func (r *subsiteRepository) RecordUsageCommissionAtomic(
	ctx context.Context,
	subsiteID int64,
	input service.SubsiteUsageCommissionInput,
	platformCost, spreadAmount float64,
	freezeDays int,
) (bool, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback() }()

	now := input.OccurredAt.UTC()
	if now.IsZero() {
		now = time.Now().UTC()
	}

	status := "settled"
	var thawAt *time.Time
	var thawedAt *time.Time
	if spreadAmount > 0 {
		if freezeDays <= 0 {
			status = "thawed"
			thawedAt = &now
		} else {
			status = "frozen"
			t := now.Add(time.Duration(freezeDays) * 24 * time.Hour)
			thawAt = &t
		}
	}

	var ledgerID int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, group_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, thaw_at, thawed_at, note, created_at)
		VALUES ($1, 'usage', $2, $3, $4, 'personal', $5, $6, $7, $8, $9, $10, '', $11)
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, input.RequestID, input.UserID, input.GroupID,
		input.BilledAmount, platformCost, spreadAmount, status, thawAt, thawedAt, now,
	).Scan(&ledgerID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}

	if spreadAmount > 0 {
		if status == "thawed" {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO subsite_wallets (subsite_id, available_commission, total_earned, updated_at)
				VALUES ($1, $2, $2, NOW())
				ON CONFLICT (subsite_id) DO UPDATE SET
					available_commission = subsite_wallets.available_commission + GREATEST(0, EXCLUDED.available_commission - LEAST(subsite_wallets.debt_balance, EXCLUDED.available_commission)),
					debt_balance = GREATEST(0, subsite_wallets.debt_balance - EXCLUDED.available_commission),
					total_earned = subsite_wallets.total_earned + EXCLUDED.total_earned,
					updated_at = NOW()
			`, subsiteID, spreadAmount); err != nil {
				return false, err
			}
		} else {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO subsite_wallets (subsite_id, frozen_commission, total_earned, updated_at)
				VALUES ($1, $2, $2, NOW())
				ON CONFLICT (subsite_id) DO UPDATE SET
					frozen_commission = subsite_wallets.frozen_commission + EXCLUDED.frozen_commission,
					total_earned = subsite_wallets.total_earned + EXCLUDED.total_earned,
					updated_at = NOW()
			`, subsiteID, spreadAmount); err != nil {
				return false, err
			}
		}
	}

	bucketHour := now.Truncate(time.Hour)
	bucketDate := now.Format("2006-01-02")
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_usage_hourly (subsite_id, bucket_time, requests, tokens, billed_amount, platform_cost, spread_amount, updated_at)
		VALUES ($1, $2, 1, $3, $4, $5, $6, NOW())
		ON CONFLICT (subsite_id, bucket_time) DO UPDATE SET
			requests = subsite_usage_hourly.requests + 1,
			tokens = subsite_usage_hourly.tokens + EXCLUDED.tokens,
			billed_amount = subsite_usage_hourly.billed_amount + EXCLUDED.billed_amount,
			platform_cost = subsite_usage_hourly.platform_cost + EXCLUDED.platform_cost,
			spread_amount = subsite_usage_hourly.spread_amount + EXCLUDED.spread_amount,
			updated_at = NOW()
	`, subsiteID, bucketHour, input.TotalTokens, input.BilledAmount, platformCost, spreadAmount); err != nil {
		return false, err
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_usage_daily (subsite_id, bucket_date, requests, tokens, billed_amount, platform_cost, spread_amount, updated_at)
		VALUES ($1, $2::date, 1, $3, $4, $5, $6, NOW())
		ON CONFLICT (subsite_id, bucket_date) DO UPDATE SET
			requests = subsite_usage_daily.requests + 1,
			tokens = subsite_usage_daily.tokens + EXCLUDED.tokens,
			billed_amount = subsite_usage_daily.billed_amount + EXCLUDED.billed_amount,
			platform_cost = subsite_usage_daily.platform_cost + EXCLUDED.platform_cost,
			spread_amount = subsite_usage_daily.spread_amount + EXCLUDED.spread_amount,
			updated_at = NOW()
	`, subsiteID, bucketDate, input.TotalTokens, input.BilledAmount, platformCost, spreadAmount); err != nil {
		return false, err
	}

	if err := tx.Commit(); err != nil {
		return false, err
	}
	return true, nil
}

func (r *subsiteRepository) ListSubsiteIDsWithDueCommissions(ctx context.Context, limit int) ([]int64, error) {
	if limit <= 0 {
		limit = 100
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT DISTINCT subsite_id
		FROM subsite_commission_ledger
		WHERE status = 'frozen' AND thaw_at IS NOT NULL AND thaw_at <= NOW()
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (r *subsiteRepository) ThawDueCommissionsAtomic(ctx context.Context, subsiteID int64) (int64, float64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var thawedCount int64
	var thawedAmount float64
	if err := tx.QueryRowContext(ctx, `
		WITH due AS (
			SELECT id, GREATEST(0, spread_amount - reversed_amount) AS net_amount
			FROM subsite_commission_ledger
			WHERE subsite_id = $1 AND status = 'frozen' AND thaw_at IS NOT NULL AND thaw_at <= NOW()
			FOR UPDATE SKIP LOCKED
		),
		upd AS (
			UPDATE subsite_commission_ledger l
			SET status = 'thawed', thawed_at = NOW()
			FROM due
			WHERE l.id = due.id
			RETURNING due.net_amount
		)
		SELECT COUNT(*), COALESCE(SUM(net_amount), 0) FROM upd
	`, subsiteID).Scan(&thawedCount, &thawedAmount); err != nil {
		return 0, 0, err
	}

	if thawedCount > 0 && thawedAmount > 0 {
		thawedAmount = service.QuantizeUsageBillingAmount(thawedAmount)
		if _, err := tx.ExecContext(ctx, `
			UPDATE subsite_wallets
			SET frozen_commission = GREATEST(0, frozen_commission - $2),
			    available_commission = available_commission + GREATEST(0, $2 - LEAST(debt_balance, $2)),
			    debt_balance = GREATEST(0, debt_balance - $2),
			    updated_at = NOW()
			WHERE subsite_id = $1
		`, subsiteID, thawedAmount); err != nil {
			return 0, 0, err
		}
	}

	if err := tx.Commit(); err != nil {
		return 0, 0, err
	}
	return thawedCount, thawedAmount, nil
}

func (r *subsiteRepository) GetTodayTransferredAmount(ctx context.Context, subsiteID int64) (float64, error) {
	var total float64
	err := r.db.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(ABS(spread_amount)), 0)
		FROM subsite_commission_ledger
		WHERE subsite_id = $1
		  AND (
		    source_type IN ('transfer_to_balance', 'sub_user_transfer')
		    OR (source_type = 'redeem_code_issue' AND funding_scope = 'wallet')
		  )
		  AND created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
	`, subsiteID).Scan(&total)
	return total, err
}

func (r *subsiteRepository) TransferCommissionToBalanceAtomic(
	ctx context.Context,
	subsiteID, ownerUserID int64,
	amount, dailyLimit float64,
	refID, note string,
) (*service.SubsiteWallet, float64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var w service.SubsiteWallet
	err = tx.QueryRowContext(ctx, `
		SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, debt_balance, updated_at
		FROM subsite_wallets
		WHERE subsite_id = $1
		FOR UPDATE
	`, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.DebtBalance, &w.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, 0, service.ErrSubsiteInsufficientBalance
	}
	if err != nil {
		return nil, 0, err
	}
	if w.DebtBalance > 0 {
		return nil, 0, service.ErrSubsiteWalletDebtExists
	}
	if w.AvailableCommission+1e-9 < amount {
		return nil, 0, service.ErrSubsiteInsufficientBalance
	}

	if dailyLimit > 0 {
		var todayTotal float64
		if err := tx.QueryRowContext(ctx, `
			SELECT COALESCE(SUM(ABS(spread_amount)), 0)
			FROM subsite_commission_ledger
			WHERE subsite_id = $1
			  AND (
			    source_type IN ('transfer_to_balance', 'sub_user_transfer')
			    OR (source_type = 'redeem_code_issue' AND funding_scope = 'wallet')
			  )
			  AND created_at >= DATE_TRUNC('day', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
		`, subsiteID).Scan(&todayTotal); err != nil {
			return nil, 0, err
		}
		if todayTotal+amount > dailyLimit+1e-9 {
			return nil, 0, service.ErrSubsiteDailyTransferLimit
		}
	}

	if err := tx.QueryRowContext(ctx, `
		UPDATE subsite_wallets
		SET available_commission = available_commission - $2,
		    total_withdrawn = total_withdrawn + $2,
		    updated_at = NOW()
		WHERE subsite_id = $1 AND available_commission >= $2
		RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, debt_balance, updated_at
	`, subsiteID, amount).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		return nil, 0, err
	}

	var newBalance float64
	if err := tx.QueryRowContext(ctx, `
		UPDATE users
		SET balance = balance + $2, updated_at = NOW()
		WHERE id = $1 AND deleted_at IS NULL
		RETURNING balance
	`, ownerUserID, amount).Scan(&newBalance); err != nil {
		return nil, 0, err
	}

	var ledgerID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'transfer_to_balance', $2, $3, 'personal', 0, 0, $4, 'settled', $5, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, refID, ownerUserID, -amount, note).Scan(&ledgerID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, service.ErrSubsiteInvalidInput
		}
		return nil, 0, err
	}

	if err := tx.Commit(); err != nil {
		return nil, 0, err
	}
	return &w, newBalance, nil
}

func (r *subsiteRepository) ListCommissionLedger(
	ctx context.Context,
	filter service.SubsiteCommissionLedgerFilter,
) ([]service.SubsiteCommissionLedgerItem, *pagination.PaginationResult, error) {
	where := []string{"1=1"}
	args := []any{}
	idx := 1
	if filter.SubsiteID > 0 {
		where = append(where, fmt.Sprintf("l.subsite_id = $%d", idx))
		args = append(args, filter.SubsiteID)
		idx++
	}
	if st := strings.TrimSpace(filter.SourceType); st != "" {
		where = append(where, fmt.Sprintf("l.source_type = $%d", idx))
		args = append(args, st)
		idx++
	}
	if st := strings.TrimSpace(filter.Status); st != "" {
		where = append(where, fmt.Sprintf("l.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if q := strings.TrimSpace(filter.Search); q != "" {
		likePattern := "%" + q + "%"
		if uidNum, convErr := strconv.ParseInt(q, 10, 64); convErr == nil && uidNum > 0 {
			where = append(where, fmt.Sprintf("(l.user_id = $%d OR COALESCE(u.email,'') ILIKE $%d OR COALESCE(u.username,'') ILIKE $%d)", idx, idx+1, idx+1))
			args = append(args, uidNum, likePattern)
			idx += 2
		} else {
			where = append(where, fmt.Sprintf("(COALESCE(u.email,'') ILIKE $%d OR COALESCE(u.username,'') ILIKE $%d)", idx, idx))
			args = append(args, likePattern)
			idx++
		}
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM subsite_commission_ledger l LEFT JOIN users u ON u.id = l.user_id WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	limit := filter.Params.Limit()
	offset := filter.Params.Offset()
	query := fmt.Sprintf(`
		SELECT l.id, l.subsite_id, l.source_type, l.source_ref_id, l.user_id,
		       COALESCE(u.email,''), l.group_id, l.order_id, l.funding_scope,
		       l.billed_amount, l.platform_cost, l.spread_amount,
		       l.status, l.thaw_at, l.thawed_at, l.note, l.created_at
		FROM subsite_commission_ledger l
		LEFT JOIN users u ON u.id = l.user_id
		WHERE %s
		ORDER BY l.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, limit, offset)

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteCommissionLedgerItem, 0)
	for rows.Next() {
		var item service.SubsiteCommissionLedgerItem
		var uid, gid, oid sql.NullInt64
		var thawAt, thawedAt sql.NullTime
		if err := rows.Scan(
			&item.ID, &item.SubsiteID, &item.SourceType, &item.SourceRefID,
			&uid, &item.UserEmail, &gid, &oid, &item.FundingScope,
			&item.BilledAmount, &item.PlatformCost, &item.SpreadAmount,
			&item.Status, &thawAt, &thawedAt, &item.Note, &item.CreatedAt,
		); err != nil {
			return nil, nil, err
		}
		if uid.Valid {
			v := uid.Int64
			item.UserID = &v
		}
		if gid.Valid {
			v := gid.Int64
			item.GroupID = &v
		}
		if oid.Valid {
			v := oid.Int64
			item.OrderID = &v
		}
		if thawAt.Valid {
			t := thawAt.Time
			item.ThawAt = &t
		}
		if thawedAt.Valid {
			t := thawedAt.Time
			item.ThawedAt = &t
		}
		items = append(items, item)
	}
	return items, paginationResult(total, filter.Params), rows.Err()
}

func (r *subsiteRepository) ListSubsiteUsageDaily(ctx context.Context, subsiteID int64, days int) ([]service.SubsiteUsageDailyItem, error) {
	if days <= 0 {
		days = 14
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT TO_CHAR(bucket_date, 'YYYY-MM-DD'), requests, tokens,
		       billed_amount, platform_cost, spread_amount, recharge_amount, new_users
		FROM subsite_usage_daily
		WHERE subsite_id = $1 AND bucket_date >= (CURRENT_DATE - $2::int)
		ORDER BY bucket_date DESC
	`, subsiteID, days)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteUsageDailyItem, 0)
	for rows.Next() {
		var item service.SubsiteUsageDailyItem
		if err := rows.Scan(
			&item.BucketDate, &item.Requests, &item.Tokens,
			&item.BilledAmount, &item.PlatformCost, &item.SpreadAmount,
			&item.RechargeAmount, &item.NewUsers,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
