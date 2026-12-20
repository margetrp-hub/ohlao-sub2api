package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

// --- M3: Announcement Tenant Isolation & CRUD ---

func (r *subsiteRepository) GetAnnouncementSubsiteMap(ctx context.Context, ids []int64) (map[int64]int64, error) {
	out := make(map[int64]int64, len(ids))
	if r == nil || r.db == nil || len(ids) == 0 {
		return out, nil
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, subsite_id
		FROM announcements
		WHERE id = ANY($1) AND subsite_id IS NOT NULL
	`, pq.Array(ids))
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, sid int64
		if err := rows.Scan(&id, &sid); err != nil {
			return nil, err
		}
		out[id] = sid
	}
	return out, rows.Err()
}

func (r *subsiteRepository) GetAnnouncementSubsiteID(ctx context.Context, id int64) (*int64, error) {
	sid, _, err := r.GetAnnouncementScopeInfo(ctx, id)
	return sid, err
}

func (r *subsiteRepository) GetAnnouncementScopeInfo(ctx context.Context, id int64) (*int64, string, error) {
	if r == nil || r.db == nil || id <= 0 {
		return nil, "main_only", nil
	}
	var sid sql.NullInt64
	var rawTargeting []byte
	err := r.db.QueryRowContext(ctx, `SELECT subsite_id, targeting FROM announcements WHERE id = $1`, id).Scan(&sid, &rawTargeting)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, "", service.ErrAnnouncementNotFound
	}
	if err != nil {
		return nil, "", err
	}
	var targeting service.AnnouncementTargeting
	if len(rawTargeting) > 0 {
		_ = json.Unmarshal(rawTargeting, &targeting)
	}
	scope := targeting.EffectiveSiteScope()
	if !sid.Valid || sid.Int64 <= 0 {
		return nil, scope, nil
	}
	v := sid.Int64
	return &v, scope, nil
}

func scanSubsiteAnnouncement(scanner interface{ Scan(dest ...any) error }) (*service.Announcement, error) {
	var a service.Announcement
	var rawTargeting []byte
	var startsAt, endsAt sql.NullTime
	if err := scanner.Scan(
		&a.ID, &a.Title, &a.Content, &a.Status, &a.NotifyMode, &rawTargeting,
		&startsAt, &endsAt, &a.CreatedBy, &a.UpdatedBy, &a.CreatedAt, &a.UpdatedAt,
	); err != nil {
		return nil, err
	}
	if len(rawTargeting) > 0 {
		_ = json.Unmarshal(rawTargeting, &a.Targeting)
	}
	if startsAt.Valid {
		t := startsAt.Time
		a.StartsAt = &t
	}
	if endsAt.Valid {
		t := endsAt.Time
		a.EndsAt = &t
	}
	return &a, nil
}

func (r *subsiteRepository) ListActiveSubsiteAnnouncements(ctx context.Context, subsiteID int64, now time.Time) ([]service.Announcement, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, title, content, status, notify_mode, targeting,
		       starts_at, ends_at, created_by, updated_by, created_at, updated_at
		FROM announcements
		WHERE subsite_id = $1
		  AND status = 'active'
		  AND (starts_at IS NULL OR starts_at <= $2)
		  AND (ends_at IS NULL OR ends_at > $2)
		ORDER BY id DESC
		LIMIT 100
	`, subsiteID, now.UTC())
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.Announcement, 0)
	for rows.Next() {
		a, err := scanSubsiteAnnouncement(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, *a)
	}
	return items, rows.Err()
}

func (r *subsiteRepository) ListSubsiteAnnouncements(
	ctx context.Context,
	subsiteID int64,
	status, search string,
	params pagination.PaginationParams,
) ([]service.Announcement, *pagination.PaginationResult, error) {
	where := []string{"subsite_id = $1"}
	args := []any{subsiteID}
	idx := 2
	if status != "" {
		where = append(where, fmt.Sprintf("status = $%d", idx))
		args = append(args, status)
		idx++
	}
	if search != "" {
		where = append(where, fmt.Sprintf("(title ILIKE $%d OR content ILIKE $%d)", idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM announcements WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	query := fmt.Sprintf(`
		SELECT id, title, content, status, notify_mode, targeting,
		       starts_at, ends_at, created_by, updated_by, created_at, updated_at
		FROM announcements
		WHERE %s
		ORDER BY id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, params.Limit(), params.Offset())

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.Announcement, 0)
	for rows.Next() {
		a, err := scanSubsiteAnnouncement(rows)
		if err != nil {
			return nil, nil, err
		}
		items = append(items, *a)
	}
	return items, paginationResult(total, params), rows.Err()
}

func (r *subsiteRepository) CreateSubsiteAnnouncement(ctx context.Context, subsiteID int64, a *service.Announcement) error {
	rawTargeting, err := json.Marshal(a.Targeting)
	if err != nil {
		rawTargeting = []byte("{}")
	}
	return r.db.QueryRowContext(ctx, `
		INSERT INTO announcements
			(subsite_id, title, content, status, notify_mode, targeting, starts_at, ends_at, created_by, updated_by, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12)
		RETURNING id, created_at, updated_at
	`,
		subsiteID, a.Title, a.Content, a.Status, a.NotifyMode, string(rawTargeting),
		nullableTime(a.StartsAt), nullableTime(a.EndsAt),
		a.CreatedBy, a.UpdatedBy, a.CreatedAt.UTC(), a.UpdatedAt.UTC(),
	).Scan(&a.ID, &a.CreatedAt, &a.UpdatedAt)
}

func (r *subsiteRepository) UpdateSubsiteAnnouncement(ctx context.Context, subsiteID int64, a *service.Announcement) error {
	row := r.db.QueryRowContext(ctx, `
		UPDATE announcements
		SET title = $3, content = $4, status = $5, notify_mode = $6,
		    starts_at = $7, ends_at = $8, updated_by = $9, updated_at = $10
		WHERE id = $1 AND subsite_id = $2
		RETURNING id, title, content, status, notify_mode, targeting,
		          starts_at, ends_at, created_by, updated_by, created_at, updated_at
	`,
		a.ID, subsiteID, a.Title, a.Content, a.Status, a.NotifyMode,
		nullableTime(a.StartsAt), nullableTime(a.EndsAt), a.UpdatedBy, a.UpdatedAt.UTC(),
	)
	updated, err := scanSubsiteAnnouncement(row)
	if errors.Is(err, sql.ErrNoRows) {
		return service.ErrSubsiteAnnouncementNotFound
	}
	if err != nil {
		return err
	}
	*a = *updated
	return nil
}

func (r *subsiteRepository) DeleteSubsiteAnnouncement(ctx context.Context, subsiteID, announcementID int64) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM announcements WHERE id = $1 AND subsite_id = $2`, announcementID, subsiteID)
	if err != nil {
		return err
	}
	if aff, _ := res.RowsAffected(); aff == 0 {
		return service.ErrSubsiteAnnouncementNotFound
	}
	return nil
}

// --- M3: Subsite Redeem Codes ---

func (r *subsiteRepository) GetRedeemCodeSubsiteID(ctx context.Context, codeID int64) (*int64, error) {
	if r == nil || r.db == nil || codeID <= 0 {
		return nil, nil
	}
	var sid sql.NullInt64
	err := r.db.QueryRowContext(ctx, `SELECT subsite_id FROM redeem_codes WHERE id = $1`, codeID).Scan(&sid)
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

func inferRedeemFundingSource(code string) string {
	if source, err := inferRedeemFundingSourceStrict(code); err == nil {
		return source
	}
	return ""
}

func inferRedeemFundingSourceStrict(code string) (string, error) {
	if strings.HasPrefix(code, service.SubsiteRedeemPrefixWallet) {
		return service.SubsiteRedeemFundingWallet, nil
	}
	if strings.HasPrefix(code, service.SubsiteRedeemPrefixBalance) {
		return service.SubsiteRedeemFundingBalance, nil
	}
	return "", service.ErrSubsiteInvalidInput
}

func (r *subsiteRepository) ListSubsiteRedeemCodes(
	ctx context.Context,
	subsiteID int64,
	status, search string,
	params pagination.PaginationParams,
) ([]service.SubsiteRedeemCodeItem, *service.SubsiteRedeemCodeSummary, *pagination.PaginationResult, error) {
	var summary service.SubsiteRedeemCodeSummary
	if err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(*),
		       COALESCE(SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN status = 'unused' THEN value ELSE 0 END), 0)
		FROM redeem_codes
		WHERE subsite_id = $1 AND type = 'balance'
	`, subsiteID).Scan(&summary.TotalCount, &summary.UnusedCount, &summary.UsedCount, &summary.UnusedFaceAmount); err != nil {
		return nil, nil, nil, err
	}

	where := []string{"rc.subsite_id = $1", "rc.type = 'balance'"}
	args := []any{subsiteID}
	idx := 2
	if status != "" {
		where = append(where, fmt.Sprintf("rc.status = $%d", idx))
		args = append(args, status)
		idx++
	}
	if search != "" {
		where = append(where, fmt.Sprintf("(rc.code ILIKE $%d OR rc.notes ILIKE $%d)", idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM redeem_codes rc WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, nil, err
	}

	query := fmt.Sprintf(`
		SELECT rc.id, rc.code, rc.type, rc.value, rc.status, rc.used_by, COALESCE(u.email,''),
		       rc.used_at, rc.expires_at, COALESCE(rc.notes,''), rc.created_at
		FROM redeem_codes rc
		LEFT JOIN users u ON u.id = rc.used_by
		WHERE %s
		ORDER BY rc.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, params.Limit(), params.Offset())

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteRedeemCodeItem, 0)
	for rows.Next() {
		var item service.SubsiteRedeemCodeItem
		var usedBy sql.NullInt64
		var usedAt, expiresAt sql.NullTime
		if err := rows.Scan(
			&item.ID, &item.Code, &item.Type, &item.Value, &item.Status,
			&usedBy, &item.UsedEmail, &usedAt, &expiresAt, &item.Notes, &item.CreatedAt,
		); err != nil {
			return nil, nil, nil, err
		}
		if usedBy.Valid {
			v := usedBy.Int64
			item.UsedBy = &v
		}
		if usedAt.Valid {
			t := usedAt.Time
			item.UsedAt = &t
		}
		if expiresAt.Valid {
			t := expiresAt.Time
			item.ExpiresAt = &t
		}
		item.Funding = inferRedeemFundingSource(item.Code)
		items = append(items, item)
	}
	return items, &summary, paginationResult(total, params), rows.Err()
}

func (r *subsiteRepository) IssueSubsiteRedeemCodesAtomic(
	ctx context.Context,
	subsiteID, ownerUserID int64,
	fundingSource string,
	codes []service.RedeemCode,
	totalCost float64,
	refID, note string,
) (*service.SubsiteWallet, []service.SubsiteRedeemCodeItem, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var w service.SubsiteWallet
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		FROM subsite_wallets
		WHERE subsite_id = $1
		FOR UPDATE
	`, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		return nil, nil, err
	}

	switch fundingSource {
	case service.SubsiteRedeemFundingWallet:
		if w.DebtBalance > 0 {
			return nil, nil, service.ErrSubsiteWalletDebtExists
		}
		if w.AvailableCommission+1e-9 < totalCost {
			return nil, nil, service.ErrSubsiteInsufficientBalance
		}
		var dailyLimit float64
		if err := tx.QueryRowContext(ctx, `SELECT daily_transfer_limit FROM subsites WHERE id = $1`, subsiteID).Scan(&dailyLimit); err != nil {
			return nil, nil, err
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
				return nil, nil, err
			}
			if todayTotal+totalCost > dailyLimit+1e-9 {
				return nil, nil, service.ErrSubsiteDailyTransferLimit
			}
		}
		if err := tx.QueryRowContext(ctx, `
			UPDATE subsite_wallets
			SET available_commission = available_commission - $2,
			    total_withdrawn = total_withdrawn + $2,
			    updated_at = NOW()
			WHERE subsite_id = $1 AND available_commission >= $2
			RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		`, subsiteID, totalCost).Scan(
			&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
			&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
		); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, nil, service.ErrSubsiteInsufficientBalance
			}
			return nil, nil, err
		}
	case service.SubsiteRedeemFundingBalance:
		if w.DebtBalance > 0 {
			return nil, nil, service.ErrSubsiteWalletDebtExists
		}
		var ownerBal float64
		if err := tx.QueryRowContext(ctx, `
			SELECT balance FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE
		`, ownerUserID).Scan(&ownerBal); err != nil {
			return nil, nil, err
		}
		if ownerBal < totalCost {
			return nil, nil, service.ErrSubsiteInsufficientBalance
		}
		res, err := tx.ExecContext(ctx, `
			UPDATE users SET balance = balance - $2, updated_at = NOW()
			WHERE id = $1 AND deleted_at IS NULL AND balance >= $2
		`, ownerUserID, totalCost)
		if err != nil {
			return nil, nil, err
		}
		if affected, _ := res.RowsAffected(); affected != 1 {
			return nil, nil, service.ErrSubsiteInsufficientBalance
		}
	default:
		return nil, nil, service.ErrSubsiteInvalidInput
	}

	ledgerSpread := 0.0
	if fundingSource == service.SubsiteRedeemFundingWallet {
		ledgerSpread = -totalCost
	}
	var ledgerID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'redeem_code_issue', $2, $3, $4, $5, 0, $6, 'settled', $7, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, refID, ownerUserID, fundingSource, totalCost, ledgerSpread, note).Scan(&ledgerID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, service.ErrSubsiteInvalidInput
		}
		return nil, nil, err
	}

	inserted := make([]service.SubsiteRedeemCodeItem, 0, len(codes))
	for i := range codes {
		c := codes[i]
		var item service.SubsiteRedeemCodeItem
		var exp sql.NullTime
		if err := tx.QueryRowContext(ctx, `
			INSERT INTO redeem_codes (subsite_id, code, type, value, status, notes, expires_at, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			RETURNING id, code, type, value, status, expires_at, notes, created_at
		`, subsiteID, c.Code, c.Type, c.Value, c.Status, c.Notes, nullableTime(c.ExpiresAt), c.CreatedAt.UTC()).Scan(
			&item.ID, &item.Code, &item.Type, &item.Value, &item.Status, &exp, &item.Notes, &item.CreatedAt,
		); err != nil {
			return nil, nil, err
		}
		if exp.Valid {
			t := exp.Time
			item.ExpiresAt = &t
		}
		item.Funding = fundingSource
		inserted = append(inserted, item)
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	return &w, inserted, nil
}

func (r *subsiteRepository) RevokeSubsiteRedeemCodeAtomic(
	ctx context.Context,
	subsiteID, ownerUserID, codeID int64,
) (*service.SubsiteRedeemCodeItem, *service.SubsiteWallet, string, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, "", err
	}
	defer func() { _ = tx.Rollback() }()

	// Canonical lock order: lock subsite_wallets before updating users/redeem_codes.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, subsiteID); err != nil {
		return nil, nil, "", err
	}
	var w service.SubsiteWallet
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		FROM subsite_wallets WHERE subsite_id = $1 FOR UPDATE
	`, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		return nil, nil, "", err
	}

	var item service.SubsiteRedeemCodeItem
	var exp sql.NullTime
	err = tx.QueryRowContext(ctx, `
		UPDATE redeem_codes
		SET status = 'disabled'
		WHERE id = $1 AND subsite_id = $2 AND type = 'balance' AND status = 'unused'
		RETURNING id, code, type, value, status, expires_at, COALESCE(notes,''), created_at
	`, codeID, subsiteID).Scan(
		&item.ID, &item.Code, &item.Type, &item.Value, &item.Status, &exp, &item.Notes, &item.CreatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		var existsStatus string
		checkErr := tx.QueryRowContext(ctx, `
			SELECT status FROM redeem_codes WHERE id = $1 AND subsite_id = $2 AND type = 'balance'
		`, codeID, subsiteID).Scan(&existsStatus)
		if errors.Is(checkErr, sql.ErrNoRows) {
			return nil, nil, "", service.ErrSubsiteRedeemCodeNotFound
		}
		if checkErr != nil {
			return nil, nil, "", checkErr
		}
		return nil, nil, "", service.ErrSubsiteRedeemCodeNotRevocable
	}
	if err != nil {
		return nil, nil, "", err
	}
	if exp.Valid {
		t := exp.Time
		item.ExpiresAt = &t
	}

	fundingSource, fundErr := inferRedeemFundingSourceStrict(item.Code)
	if fundErr != nil {
		return nil, nil, "", fundErr
	}
	item.Funding = fundingSource
	refundAmt := service.QuantizeUsageBillingAmount(item.Value)

	if fundingSource == service.SubsiteRedeemFundingBalance {
		// If wallet carries debt, repay debt first before returning remainder to owner main balance.
		debtRepaid := 0.0
		if w.DebtBalance > 0 {
			debtRepaid = service.QuantizeUsageBillingAmount(math.Min(w.DebtBalance, refundAmt))
			w.DebtBalance = service.QuantizeUsageBillingAmount(math.Max(0, w.DebtBalance-debtRepaid))
			if err := tx.QueryRowContext(ctx, `
				UPDATE subsite_wallets
				SET debt_balance = $2, updated_at = NOW()
				WHERE subsite_id = $1
				RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
			`, subsiteID, w.DebtBalance).Scan(
				&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
				&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
			); err != nil {
				return nil, nil, "", err
			}
		}
		remToBalance := service.QuantizeUsageBillingAmount(math.Max(0, refundAmt-debtRepaid))
		if remToBalance > 0 {
			if _, err := tx.ExecContext(ctx, `
				UPDATE users SET balance = balance + $2, updated_at = NOW()
				WHERE id = $1 AND deleted_at IS NULL
			`, ownerUserID, remToBalance); err != nil {
				return nil, nil, "", err
			}
		}
	} else {
		if err := tx.QueryRowContext(ctx, `
			UPDATE subsite_wallets
			SET available_commission = available_commission + GREATEST(0, $2 - LEAST(debt_balance, $2)),
			    debt_balance = GREATEST(0, debt_balance - $2),
			    total_withdrawn = GREATEST(0, total_withdrawn - $2),
			    updated_at = NOW()
			WHERE subsite_id = $1
			RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		`, subsiteID, refundAmt).Scan(
			&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
			&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
		); err != nil {
			return nil, nil, "", err
		}
	}

	ledgerSpread := 0.0
	if fundingSource == service.SubsiteRedeemFundingWallet {
		ledgerSpread = refundAmt
	}
	refID := fmt.Sprintf("redeem_revoke:%d", item.ID)
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'redeem_code_revoke', $2, $3, $4, $5, 0, $6, 'settled', $7, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
	`, subsiteID, refID, ownerUserID, fundingSource, refundAmt, ledgerSpread, "revoke code "+item.Code); err != nil {
		return nil, nil, "", err
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, "", err
	}
	return &item, &w, fundingSource, nil
}

// --- M3: Payment Orders Attribution, Rebates, Refunds & Listing ---

func (r *subsiteRepository) BindPaymentOrderSubsiteIfEmpty(ctx context.Context, orderID, subsiteID int64) (bool, error) {
	res, err := r.db.ExecContext(ctx, `
		UPDATE payment_orders
		SET subsite_id = $2, updated_at = NOW()
		WHERE id = $1 AND subsite_id IS NULL
	`, orderID, subsiteID)
	if err != nil {
		return false, err
	}
	aff, _ := res.RowsAffected()
	return aff > 0, nil
}

func (r *subsiteRepository) GetPaymentOrderSubsiteID(ctx context.Context, orderID int64) (*int64, error) {
	if r == nil || r.db == nil || orderID <= 0 {
		return nil, nil
	}
	var sid sql.NullInt64
	err := r.db.QueryRowContext(ctx, `SELECT subsite_id FROM payment_orders WHERE id = $1`, orderID).Scan(&sid)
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

func (r *subsiteRepository) RecordSubsiteRechargeStatsAtomic(ctx context.Context, orderID, subsiteID int64, rechargeAmount float64) error {
	now := time.Now().UTC()
	bucketHour := now.Truncate(time.Hour)
	bucketDate := now.Format("2006-01-02")

	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if orderID > 0 {
		var claimedOrderID int64
		claimErr := tx.QueryRowContext(ctx, `
			INSERT INTO subsite_order_stats_claims (order_id, subsite_id, amount, created_at)
			VALUES ($1, $2, $3, NOW())
			ON CONFLICT (order_id) DO NOTHING
			RETURNING order_id
		`, orderID, subsiteID, rechargeAmount).Scan(&claimedOrderID)
		if errors.Is(claimErr, sql.ErrNoRows) {
			return nil
		}
		if claimErr != nil {
			return claimErr
		}
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_usage_hourly (subsite_id, bucket_time, recharge_amount, updated_at)
		VALUES ($1, $2, $3, NOW())
		ON CONFLICT (subsite_id, bucket_time) DO UPDATE SET
			recharge_amount = subsite_usage_hourly.recharge_amount + EXCLUDED.recharge_amount,
			updated_at = NOW()
	`, subsiteID, bucketHour, rechargeAmount); err != nil {
		return err
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_usage_daily (subsite_id, bucket_date, recharge_amount, updated_at)
		VALUES ($1, $2::date, $3, NOW())
		ON CONFLICT (subsite_id, bucket_date) DO UPDATE SET
			recharge_amount = subsite_usage_daily.recharge_amount + EXCLUDED.recharge_amount,
			updated_at = NOW()
	`, subsiteID, bucketDate, rechargeAmount); err != nil {
		return err
	}

	return tx.Commit()
}

func (r *subsiteRepository) RecordOrderInviteRebateAtomic(
	ctx context.Context,
	subsiteID, orderID, userID int64,
	baseAmount, rebateAmount float64,
	freezeDays int,
	note string,
) (bool, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback() }()

	now := time.Now().UTC()
	status := "frozen"
	var thawAt sql.NullTime
	var thawedAt sql.NullTime
	if freezeDays <= 0 {
		status = "thawed"
		thawAt = sql.NullTime{Time: now, Valid: true}
		thawedAt = sql.NullTime{Time: now, Valid: true}
	} else {
		thawAt = sql.NullTime{Time: now.Add(time.Duration(freezeDays) * 24 * time.Hour), Valid: true}
	}

	refID := fmt.Sprintf("order:%d", orderID)
	var insertedID int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, order_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, thaw_at, thawed_at, note, created_at)
		VALUES ($1, 'invite_rebate', $2, $3, $4, 'order', $5, 0, $6, $7, $8, $9, $10, $11)
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, refID, userID, orderID, baseAmount, rebateAmount, status, thawAt, thawedAt, note, now).Scan(&insertedID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, subsiteID); err != nil {
		return false, err
	}

	if status == "frozen" {
		if _, err := tx.ExecContext(ctx, `
			UPDATE subsite_wallets
			SET frozen_commission = frozen_commission + $2,
			    total_earned = total_earned + $2,
			    updated_at = NOW()
			WHERE subsite_id = $1
		`, subsiteID, rebateAmount); err != nil {
			return false, err
		}
	} else {
		if _, err := tx.ExecContext(ctx, `
			UPDATE subsite_wallets
			SET available_commission = available_commission + GREATEST(0, $2 - LEAST(debt_balance, $2)),
			    debt_balance = GREATEST(0, debt_balance - $2),
			    total_earned = total_earned + $2,
			    updated_at = NOW()
			WHERE subsite_id = $1
		`, subsiteID, rebateAmount); err != nil {
			return false, err
		}
	}

	if rebateAmount > 0 {
		bucketDate := now.Format("2006-01-02")
		_, _ = tx.ExecContext(ctx, `
			INSERT INTO subsite_usage_daily (subsite_id, bucket_date, spread_amount, updated_at)
			VALUES ($1, $2::date, $3, NOW())
			ON CONFLICT (subsite_id, bucket_date) DO UPDATE SET
				spread_amount = subsite_usage_daily.spread_amount + EXCLUDED.spread_amount,
				updated_at = NOW()
		`, subsiteID, bucketDate, rebateAmount)
	}

	if err := tx.Commit(); err != nil {
		return false, err
	}
	return true, nil
}

func (r *subsiteRepository) ReverseOrderRebateOnRefundAtomic(
	ctx context.Context,
	orderID int64,
	orderAmount, refundAmount float64,
	reason string,
) (int64, float64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback() }()

	var subsiteID int64
	err = tx.QueryRowContext(ctx, `
		SELECT subsite_id
		FROM subsite_commission_ledger
		WHERE source_type = 'invite_rebate' AND source_ref_id = $1
		LIMIT 1
	`, fmt.Sprintf("order:%d", orderID)).Scan(&subsiteID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, 0, nil
	}
	if err != nil {
		return 0, 0, err
	}

	// Canonical lock order: lock subsite_wallets FIRST before locking subsite_commission_ledger.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, subsiteID); err != nil {
		return 0, 0, err
	}
	var lockedSubsiteID int64
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id FROM subsite_wallets WHERE subsite_id = $1 FOR UPDATE
	`, subsiteID).Scan(&lockedSubsiteID); err != nil {
		return 0, 0, err
	}

	var ledgerID int64
	var userID sql.NullInt64
	var origSpread, reversedAmt, absorbedAmt float64
	var origStatus string
	err = tx.QueryRowContext(ctx, `
		SELECT id, subsite_id, user_id, spread_amount, reversed_amount, COALESCE(absorbed_amount, 0)::float8, status
		FROM subsite_commission_ledger
		WHERE source_type = 'invite_rebate' AND source_ref_id = $1
		ORDER BY id ASC
		FOR UPDATE
	`, fmt.Sprintf("order:%d", orderID)).Scan(&ledgerID, &subsiteID, &userID, &origSpread, &reversedAmt, &absorbedAmt, &origStatus)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, 0, nil
	}
	if err != nil {
		return 0, 0, err
	}

	remainingReversible := service.QuantizeUsageBillingAmount(math.Max(0, origSpread-reversedAmt))
	if remainingReversible <= 0 {
		return subsiteID, 0, nil
	}
	ratio := 1.0
	if orderAmount > 0 && refundAmount < orderAmount {
		ratio = refundAmount / orderAmount
	}
	targetTotalReverse := service.QuantizeUsageBillingAmount(origSpread * ratio)
	if targetTotalReverse > origSpread {
		targetTotalReverse = origSpread
	}
	targetReverse := service.QuantizeUsageBillingAmount(targetTotalReverse - reversedAmt)
	if targetReverse > remainingReversible {
		targetReverse = remainingReversible
	}
	if targetReverse <= 0 {
		return subsiteID, 0, nil
	}

	newReversed := service.QuantizeUsageBillingAmount(reversedAmt + targetReverse)
	// Progress-scoped deterministic key: identical retries deduplicate, while subsequent partial refunds produce a distinct key.
	reversalRef := fmt.Sprintf("order_refund:%d:rev:%.4f", orderID, newReversed)
	var insertedReversal int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, order_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'invite_rebate_reversal', $2, $3, $4, 'order', $5, 0, $6, 'settled', $7, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, reversalRef, userID, orderID, refundAmount, -targetReverse, reason).Scan(&insertedReversal)
	if errors.Is(err, sql.ErrNoRows) {
		return subsiteID, 0, nil
	}
	if err != nil {
		return 0, 0, err
	}
	newOrigStatus := origStatus
	if origStatus == "frozen" && newReversed+absorbedAmt+1e-9 >= origSpread {
		newOrigStatus = "reversed"
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE subsite_commission_ledger
		SET reversed_amount = $2, status = $3
		WHERE id = $1
	`, ledgerID, newReversed, newOrigStatus); err != nil {
		return 0, 0, err
	}

	alreadyReversedFrozen := 0.0
	if origStatus == "frozen" {
		unabsorbed := service.QuantizeUsageBillingAmount(math.Max(0, origSpread-reversedAmt-absorbedAmt))
		alreadyReversedFrozen = service.QuantizeUsageBillingAmount(math.Min(targetReverse, unabsorbed))
	}
	if _, _, _, _, _, err := deductSubsiteWalletCascadeTx(ctx, tx, subsiteID, targetReverse, alreadyReversedFrozen); err != nil {
		return 0, 0, err
	}

	today := time.Now().UTC().Format("2006-01-02")
	_, _ = tx.ExecContext(ctx, `
		UPDATE subsite_usage_daily
		SET recharge_amount = GREATEST(0, recharge_amount - $3),
		    spread_amount = GREATEST(0, spread_amount - $4),
		    updated_at = NOW()
		WHERE subsite_id = $1 AND bucket_date = $2::date
	`, subsiteID, today, service.QuantizeUsageBillingAmount(refundAmount), targetReverse)

	if err := tx.Commit(); err != nil {
		return 0, 0, err
	}
	return subsiteID, targetReverse, nil
}

func (r *subsiteRepository) ListSubsiteOrders(
	ctx context.Context,
	subsiteID int64,
	status, search string,
	params pagination.PaginationParams,
) ([]service.SubsiteOrderItem, *pagination.PaginationResult, error) {
	where := []string{"po.subsite_id = $1"}
	args := []any{subsiteID}
	idx := 2
	if status != "" {
		where = append(where, fmt.Sprintf("UPPER(po.status) = UPPER($%d)", idx))
		args = append(args, status)
		idx++
	}
	if search != "" {
		where = append(where, fmt.Sprintf("(po.out_trade_no ILIKE $%d OR po.user_email ILIKE $%d OR COALESCE(po.user_name,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM payment_orders po WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	query := fmt.Sprintf(`
		SELECT po.id, po.out_trade_no, po.user_id, po.user_email, COALESCE(po.user_name,''),
		       po.order_type, po.amount, po.pay_amount, po.payment_type, po.status,
		       COALESCE(po.refund_amount, 0)::float8,
		       COALESCE(po.refund_requested_amount, 0)::float8,
		       COALESCE(po.refund_hold_amount, 0)::float8,
		       COALESCE(po.refund_fee_rate, 0)::float8,
		       COALESCE(po.refund_fee_amount, 0)::float8,
		       COALESCE(po.refund_seq, 0),
		       COALESCE(po.refund_request_reason, ''),
		       COALESCE(po.subsite_review_status, 'none'),
		       po.subsite_reviewed_at,
		       COALESCE(po.subsite_review_note, ''),
		       po.subsite_review_deadline_at,
		       COALESCE(po.user_appeal_reason, ''),
		       COALESCE(l.spread_amount, 0), COALESCE(l.status, ''),
		       po.created_at, po.paid_at, po.completed_at
		FROM payment_orders po
		LEFT JOIN subsite_commission_ledger l
		       ON l.source_type = 'invite_rebate' AND l.order_id = po.id
		WHERE %s
		ORDER BY po.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, params.Limit(), params.Offset())

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteOrderItem, 0)
	for rows.Next() {
		var item service.SubsiteOrderItem
		var paidAt, completedAt, reviewedAt, deadlineAt sql.NullTime
		if err := rows.Scan(
			&item.ID, &item.OutTradeNo, &item.UserID, &item.UserEmail, &item.Username,
			&item.OrderType, &item.Amount, &item.PayAmount, &item.PaymentType, &item.Status,
			&item.RefundAmount, &item.RefundRequestedAmount, &item.RefundHoldAmount,
			&item.RefundFeeRate, &item.RefundFeeAmount, &item.RefundSeq, &item.RefundRequestReason,
			&item.SubsiteReviewStatus, &reviewedAt, &item.SubsiteReviewNote, &deadlineAt, &item.UserAppealReason,
			&item.RebateAmount, &item.RebateStatus, &item.CreatedAt, &paidAt, &completedAt,
		); err != nil {
			return nil, nil, err
		}
		if paidAt.Valid {
			t := paidAt.Time
			item.PaidAt = &t
		}
		if completedAt.Valid {
			t := completedAt.Time
			item.CompletedAt = &t
		}
		if reviewedAt.Valid {
			t := reviewedAt.Time
			item.SubsiteReviewedAt = &t
		}
		if deadlineAt.Valid {
			t := deadlineAt.Time
			item.SubsiteReviewDeadlineAt = &t
		}
		items = append(items, item)
	}
	return items, paginationResult(total, params), rows.Err()
}

// --- M4: Sub-User Balance Transfer & Admin Wallet Adjust ---

func (r *subsiteRepository) TransferCommissionToSubUserAtomic(
	ctx context.Context,
	subsiteID, ownerUserID, targetUserID int64,
	amount, dailyLimit float64,
	refID, note string,
) (*service.SubsiteWallet, float64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = tx.Rollback() }()

	// Canonical lock order: lock subsite_wallets BEFORE locking users to prevent deadlocks.
	var w service.SubsiteWallet
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		FROM subsite_wallets
		WHERE subsite_id = $1
		FOR UPDATE
	`, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, service.ErrSubsiteInsufficientBalance
		}
		return nil, 0, err
	}
	if w.DebtBalance > 0 {
		return nil, 0, service.ErrSubsiteWalletDebtExists
	}
	if w.AvailableCommission+1e-9 < amount {
		return nil, 0, service.ErrSubsiteInsufficientBalance
	}

	var targetSub sql.NullInt64
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id FROM users
		WHERE id = $1 AND deleted_at IS NULL AND role = 'user'
		FOR UPDATE
	`, targetUserID).Scan(&targetSub); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, service.ErrSubsiteTargetUserNotFound
		}
		return nil, 0, err
	}
	if !targetSub.Valid || targetSub.Int64 != subsiteID {
		return nil, 0, service.ErrSubsiteTargetUserNotFound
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
		RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
	`, subsiteID, amount).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		return nil, 0, err
	}

	var newTargetBalance float64
	if err := tx.QueryRowContext(ctx, `
		UPDATE users
		SET balance = balance + $2, updated_at = NOW()
		WHERE id = $1 AND deleted_at IS NULL
		RETURNING balance
	`, targetUserID, amount).Scan(&newTargetBalance); err != nil {
		return nil, 0, err
	}

	var ledgerID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'sub_user_transfer', $2, $3, 'sub_user', $4, 0, $5, 'settled', $6, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, refID, targetUserID, amount, -amount, note).Scan(&ledgerID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, service.ErrSubsiteInvalidInput
		}
		return nil, 0, err
	}

	if err := tx.Commit(); err != nil {
		return nil, 0, err
	}
	return &w, newTargetBalance, nil
}

func (r *subsiteRepository) TransferBalanceToSubUserAtomic(
	ctx context.Context,
	subsiteID, ownerUserID, targetUserID int64,
	amount float64,
	refID, note string,
) (*service.SubsiteWallet, float64, float64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, 0, 0, err
	}
	defer func() { _ = tx.Rollback() }()

	// Canonical lock order: lock subsite_wallets first and block transfers while debt exists.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, subsiteID); err != nil {
		return nil, 0, 0, err
	}
	var w service.SubsiteWallet
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		FROM subsite_wallets
		WHERE subsite_id = $1
		FOR UPDATE
	`, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		return nil, 0, 0, err
	}
	if w.DebtBalance > 0 {
		return nil, 0, 0, service.ErrSubsiteWalletDebtExists
	}

	// Lock both user rows in deterministic ID order to avoid deadlocks.
	firstID, secondID := ownerUserID, targetUserID
	if firstID > secondID {
		firstID, secondID = secondID, firstID
	}
	for _, uid := range []int64{firstID, secondID} {
		var tmpID int64
		if err := tx.QueryRowContext(ctx, `
			SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE
		`, uid).Scan(&tmpID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, 0, 0, service.ErrSubsiteTargetUserNotFound
			}
			return nil, 0, 0, err
		}
	}

	var targetSub sql.NullInt64
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id FROM users
		WHERE id = $1 AND deleted_at IS NULL AND role = 'user'
	`, targetUserID).Scan(&targetSub); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, 0, service.ErrSubsiteTargetUserNotFound
		}
		return nil, 0, 0, err
	}
	if !targetSub.Valid || targetSub.Int64 != subsiteID {
		return nil, 0, 0, service.ErrSubsiteTargetUserNotFound
	}

	var ownerBal float64
	if err := tx.QueryRowContext(ctx, `
		SELECT balance::float8 FROM users WHERE id = $1 AND deleted_at IS NULL
	`, ownerUserID).Scan(&ownerBal); err != nil {
		return nil, 0, 0, err
	}
	if ownerBal+1e-9 < amount {
		return nil, 0, 0, service.ErrSubsiteInsufficientBalance
	}

	var newOwnerBalance float64
	if err := tx.QueryRowContext(ctx, `
		UPDATE users
		SET balance = balance - $2, updated_at = NOW()
		WHERE id = $1 AND deleted_at IS NULL AND balance >= $2
		RETURNING balance::float8
	`, ownerUserID, amount).Scan(&newOwnerBalance); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, 0, service.ErrSubsiteInsufficientBalance
		}
		return nil, 0, 0, err
	}

	var newTargetBalance float64
	if err := tx.QueryRowContext(ctx, `
		UPDATE users
		SET balance = balance + $2, updated_at = NOW()
		WHERE id = $1 AND deleted_at IS NULL
		RETURNING balance::float8
	`, targetUserID, amount).Scan(&newTargetBalance); err != nil {
		return nil, 0, 0, err
	}

	var ledgerID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'sub_user_transfer', $2, $3, 'balance', $4, 0, 0, 'settled', $5, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, refID, targetUserID, amount, note).Scan(&ledgerID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, 0, 0, service.ErrSubsiteInvalidInput
		}
		return nil, 0, 0, err
	}

	if err := tx.Commit(); err != nil {
		return nil, 0, 0, err
	}
	return &w, newTargetBalance, newOwnerBalance, nil
}

func (r *subsiteRepository) AdminAdjustSubsiteWalletAtomic(
	ctx context.Context,
	subsiteID int64,
	action string,
	amount float64,
	refID, note string,
) (*service.SubsiteWallet, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, subsiteID); err != nil {
		return nil, err
	}

	var w service.SubsiteWallet
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		FROM subsite_wallets
		WHERE subsite_id = $1
		FOR UPDATE
	`, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrSubsiteNotFound
		}
		return nil, err
	}

	var ledgerBilled, ledgerSpread float64
	switch action {
	case service.SubsiteWalletAdjustCreditAvailable:
		w.AvailableCommission = service.QuantizeUsageBillingAmount(w.AvailableCommission + amount)
		w.TotalEarned = service.QuantizeUsageBillingAmount(w.TotalEarned + amount)
		ledgerSpread = amount
	case service.SubsiteWalletAdjustDebitAvailable:
		if w.AvailableCommission+1e-9 < amount {
			return nil, service.ErrSubsiteInsufficientBalance
		}
		w.AvailableCommission = service.QuantizeUsageBillingAmount(math.Max(0, w.AvailableCommission-amount))
		ledgerSpread = -amount
	case service.SubsiteWalletAdjustDebitFrozen:
		if w.FrozenCommission+1e-9 < amount {
			return nil, service.ErrSubsiteInsufficientBalance
		}
		if _, err := consumeFrozenCommissionLedgerTx(ctx, tx, subsiteID, amount); err != nil {
			return nil, err
		}
		w.FrozenCommission = service.QuantizeUsageBillingAmount(math.Max(0, w.FrozenCommission-amount))
		ledgerSpread = -amount
	case service.SubsiteWalletAdjustAddDebt:
		w.DebtBalance = service.QuantizeUsageBillingAmount(w.DebtBalance + amount)
		ledgerBilled = amount
		ledgerSpread = -amount
	case service.SubsiteWalletAdjustClearDebt:
		if w.DebtBalance <= 0 {
			return nil, service.ErrSubsiteInvalidInput
		}
		repay := math.Min(w.DebtBalance, amount)
		repay = service.QuantizeUsageBillingAmount(repay)
		w.DebtBalance = service.QuantizeUsageBillingAmount(math.Max(0, w.DebtBalance-repay))
		ledgerBilled = repay
	default:
		return nil, service.ErrSubsiteInvalidInput
	}

	if err := tx.QueryRowContext(ctx, `
		UPDATE subsite_wallets
		SET frozen_commission = $2,
		    available_commission = $3,
		    total_earned = $4,
		    debt_balance = $5,
		    updated_at = NOW()
		WHERE subsite_id = $1
		RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
	`, subsiteID, w.FrozenCommission, w.AvailableCommission, w.TotalEarned, w.DebtBalance).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		return nil, err
	}

	var ledgerID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'admin_adjust', $2, $3, $4, 0, $5, 'settled', $6, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, refID, action, ledgerBilled, ledgerSpread, note).Scan(&ledgerID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrSubsiteInvalidInput
		}
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &w, nil
}
