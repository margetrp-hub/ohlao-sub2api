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

type subsiteRepository struct {
	db *sql.DB
}

func NewSubsiteRepository(db *sql.DB) service.SubsiteRepository {
	return &subsiteRepository{db: db}
}

func isPGUniqueViolation(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr != nil && string(pqErr.Code) == "23505"
}

func paginationResult(total int64, params pagination.PaginationParams) *pagination.PaginationResult {
	limit := params.Limit()
	page := params.Page
	if page < 1 {
		page = 1
	}
	pages := int(math.Ceil(float64(total) / float64(limit)))
	if pages < 1 {
		pages = 1
	}
	return &pagination.PaginationResult{
		Total:    total,
		Page:     page,
		PageSize: limit,
		Pages:    pages,
	}
}

func (r *subsiteRepository) CreateSubsiteWithWallet(ctx context.Context, sub *service.Subsite) error {
	if r == nil || r.db == nil || sub == nil {
		return errors.New("subsite repository unavailable")
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if err := insertSubsiteAndWalletTx(ctx, tx, sub); err != nil {
		return err
	}
	return tx.Commit()
}

func insertSubsiteAndWalletTx(ctx context.Context, tx *sql.Tx, sub *service.Subsite) error {
	var userSubsiteID sql.NullInt64
	if err := tx.QueryRowContext(ctx, `SELECT subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, sub.OwnerUserID).Scan(&userSubsiteID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return service.ErrSubsiteInvalidInput
		}
		return err
	}
	if userSubsiteID.Valid && userSubsiteID.Int64 > 0 {
		return service.ErrSubsiteDownstreamUserForbidden
	}
	var hasTeamConflict bool
	if err := tx.QueryRowContext(ctx, `
		SELECT (
			EXISTS (SELECT 1 FROM enterprise_teams WHERE owner_user_id = $1 AND status <> 'closed')
			OR EXISTS (
				SELECT 1 FROM enterprise_team_members m
				JOIN enterprise_teams et ON et.id = m.team_id
				WHERE m.user_id = $1 AND m.status = 'active' AND et.status <> 'closed'
			)
			OR EXISTS (SELECT 1 FROM enterprise_team_applications WHERE user_id = $1 AND status = 'pending')
		)
	`, sub.OwnerUserID).Scan(&hasTeamConflict); err != nil {
		return err
	}
	if hasTeamConflict {
		return service.ErrSubsiteTeamConflict
	}

	const q = `
INSERT INTO subsites (
	owner_user_id, status, site_name, site_subtitle, logo_url, contact_url,
	footer_text, model_plaza_description, show_main_announcements, auto_approve_domains,
	rebate_mode, invite_rebate_enabled, invite_rebate_rate_percent,
	max_markup_ratio, commission_freeze_days, daily_transfer_limit, discount_rate,
	allow_studio, studio_enabled, allow_game, game_enabled,
	self_operated_enabled, self_operated_balance_fee_rate, self_operated_bonus_base_fee_rate,
	self_operated_max_accounts, self_operated_max_groups,
	admin_note, approved_at, approved_by, created_at, updated_at
) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31)
RETURNING id`
	inviteEnabled := sub.IsInviteRebateEnabled()
	discountRate := service.NormalizeSubsiteDiscountRate(sub.DiscountRate)
	sub.DiscountRate = discountRate
	err := tx.QueryRowContext(
		ctx, q,
		sub.OwnerUserID, sub.Status, sub.SiteName, sub.SiteSubtitle, sub.LogoURL, sub.ContactURL,
		sub.FooterText, sub.ModelPlazaDescription, sub.ShowMainAnnouncements, sub.AutoApproveDomains,
		sub.RebateMode, inviteEnabled, nullableFloat64(sub.InviteRebateRatePercent),
		sub.MaxMarkupRatio, sub.CommissionFreezeDays, sub.DailyTransferLimit, discountRate,
		sub.AllowStudio, sub.StudioEnabled, sub.AllowGame, sub.GameEnabled,
		sub.SelfOperatedEnabled, nullableFloat64(sub.SelfOperatedBalanceFeeRate), nullableFloat64(sub.SelfOperatedBonusBaseFeeRate),
		sub.SelfOperatedMaxAccounts, sub.SelfOperatedMaxGroups,
		sub.AdminNote, nullableTime(sub.ApprovedAt), nullableInt64(sub.ApprovedBy),
		sub.CreatedAt.UTC(), sub.UpdatedAt.UTC(),
	).Scan(&sub.ID)
	if err != nil {
		if isPGUniqueViolation(err) {
			return service.ErrSubsiteAlreadyExists
		}
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, $2) ON CONFLICT (subsite_id) DO NOTHING`, sub.ID, sub.UpdatedAt.UTC())
	return err
}

const selectSubsiteBase = `
SELECT s.id, s.owner_user_id, COALESCE(u.email, ''), COALESCE(u.username, ''),
       s.status, s.site_name, s.site_subtitle, s.logo_url, s.contact_url,
       s.footer_text, COALESCE(s.home_theme, 'flagship'), COALESCE(s.home_custom_url, ''), COALESCE(s.default_theme_palette, ''), COALESCE(s.default_theme_mode, ''), COALESCE(s.ticket_min_balance, 0), s.model_plaza_description, s.show_main_announcements, COALESCE(s.show_rate_change_hints, TRUE), s.auto_approve_domains, COALESCE(s.auto_follow_main_price_increase, TRUE), COALESCE(s.group_auto_sync_rule, '{}'::jsonb),
       s.rebate_mode, s.invite_rebate_enabled, s.invite_rebate_rate_percent,
       s.max_markup_ratio, s.commission_freeze_days, s.daily_transfer_limit, COALESCE(s.discount_rate, 1.0000)::float8,
       s.allow_studio, s.studio_enabled, s.allow_game, s.game_enabled,
       COALESCE(s.smtp_enabled, FALSE), COALESCE(s.smtp_host, ''), COALESCE(s.smtp_port, 587), COALESCE(s.smtp_username, ''), COALESCE(s.smtp_password_encrypted, ''), COALESCE(s.smtp_from_email, ''), COALESCE(s.smtp_from_name, ''), COALESCE(s.smtp_use_tls, TRUE),
       COALESCE(s.login_media_url, ''), COALESCE(s.login_media_type, ''), COALESCE(s.payment_mode, 'platform'), COALESCE(s.external_purchase_url, ''),
       COALESCE(s.self_operated_enabled, TRUE), s.self_operated_balance_fee_rate::float8, s.self_operated_bonus_base_fee_rate::float8,
       COALESCE(s.self_operated_max_accounts, 10), COALESCE(s.self_operated_max_groups, 5),
       s.admin_note, s.approved_at, s.approved_by, s.suspended_at, s.closed_at,
       s.created_at, s.updated_at
FROM subsites s
LEFT JOIN users u ON u.id = s.owner_user_id`

func scanSubsiteRow(scanner interface{ Scan(...any) error }) (*service.Subsite, error) {
	var sub service.Subsite
	var showRateHints bool
	var groupAutoSyncRaw []byte
	var inviteEnabled sql.NullBool
	var inviteRate, soBalanceFeeRate, soBonusBaseFeeRate sql.NullFloat64
	var approvedAt, suspendedAt, closedAt sql.NullTime
	var approvedBy sql.NullInt64
	err := scanner.Scan(
		&sub.ID, &sub.OwnerUserID, &sub.OwnerEmail, &sub.OwnerUsername,
		&sub.Status, &sub.SiteName, &sub.SiteSubtitle, &sub.LogoURL, &sub.ContactURL,
		&sub.FooterText, &sub.HomeTheme, &sub.HomeCustomURL, &sub.DefaultThemePalette, &sub.DefaultThemeMode, &sub.TicketMinBalance, &sub.ModelPlazaDescription, &sub.ShowMainAnnouncements, &showRateHints, &sub.AutoApproveDomains, &sub.AutoFollowMainPriceIncrease, &groupAutoSyncRaw,
		&sub.RebateMode, &inviteEnabled, &inviteRate,
		&sub.MaxMarkupRatio, &sub.CommissionFreezeDays, &sub.DailyTransferLimit, &sub.DiscountRate,
		&sub.AllowStudio, &sub.StudioEnabled, &sub.AllowGame, &sub.GameEnabled,
		&sub.SMTPEnabled, &sub.SMTPHost, &sub.SMTPPort, &sub.SMTPUsername, &sub.SMTPPasswordEncrypted, &sub.SMTPFromEmail, &sub.SMTPFromName, &sub.SMTPUseTLS,
		&sub.LoginMediaURL, &sub.LoginMediaType, &sub.PaymentMode, &sub.ExternalPurchaseURL,
		&sub.SelfOperatedEnabled, &soBalanceFeeRate, &soBonusBaseFeeRate,
		&sub.SelfOperatedMaxAccounts, &sub.SelfOperatedMaxGroups,
		&sub.AdminNote, &approvedAt, &approvedBy, &suspendedAt, &closedAt,
		&sub.CreatedAt, &sub.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	sub.ShowRateChangeHints = &showRateHints
	var parsedAutoSync service.SubsiteGroupAutoSyncRule
	if len(groupAutoSyncRaw) > 0 {
		_ = json.Unmarshal(groupAutoSyncRaw, &parsedAutoSync)
	}
	sub.GroupAutoSyncRule = service.NormalizeSubsiteGroupAutoSyncRule(parsedAutoSync)
	sub.SMTPPasswordConfigured = strings.TrimSpace(sub.SMTPPasswordEncrypted) != ""
	if sub.SMTPPort <= 0 {
		sub.SMTPPort = 587
	}
	sub.PaymentMode = service.NormalizeSubsitePaymentMode(sub.PaymentMode)
	sub.LoginMediaType = service.NormalizeSubsiteLoginMediaType(sub.LoginMediaType)
	if soBalanceFeeRate.Valid {
		v := soBalanceFeeRate.Float64
		sub.SelfOperatedBalanceFeeRate = &v
	}
	if soBonusBaseFeeRate.Valid {
		v := soBonusBaseFeeRate.Float64
		sub.SelfOperatedBonusBaseFeeRate = &v
	}
	if inviteEnabled.Valid {
		v := inviteEnabled.Bool
		sub.InviteRebateEnabled = &v
	}
	if inviteRate.Valid {
		v := inviteRate.Float64
		sub.InviteRebateRatePercent = &v
	}
	if approvedAt.Valid {
		t := approvedAt.Time
		sub.ApprovedAt = &t
	}
	if approvedBy.Valid {
		v := approvedBy.Int64
		sub.ApprovedBy = &v
	}
	if suspendedAt.Valid {
		t := suspendedAt.Time
		sub.SuspendedAt = &t
	}
	if closedAt.Valid {
		t := closedAt.Time
		sub.ClosedAt = &t
	}
	return &sub, nil
}

func (r *subsiteRepository) GetSubsiteByID(ctx context.Context, id int64) (*service.Subsite, error) {
	sub, err := scanSubsiteRow(r.db.QueryRowContext(ctx, selectSubsiteBase+" WHERE s.id = $1", id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteNotFound
	}
	if err != nil {
		return nil, err
	}
	sub.Wallet, _ = r.getWallet(ctx, sub.ID)
	sub.Domains, _ = r.ListDomainsBySubsiteID(ctx, sub.ID)
	sub.UserCount, _ = r.CountSubsiteUsers(ctx, sub.ID)
	return sub, nil
}

func (r *subsiteRepository) GetSubsiteByOwnerUserID(ctx context.Context, ownerUserID int64) (*service.Subsite, error) {
	sub, err := scanSubsiteRow(r.db.QueryRowContext(ctx, selectSubsiteBase+" WHERE s.owner_user_id = $1", ownerUserID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteNotFound
	}
	if err != nil {
		return nil, err
	}
	sub.Wallet, _ = r.getWallet(ctx, sub.ID)
	sub.Domains, _ = r.ListDomainsBySubsiteID(ctx, sub.ID)
	sub.UserCount, _ = r.CountSubsiteUsers(ctx, sub.ID)
	return sub, nil
}

func (r *subsiteRepository) ResolveUserIDByEmail(ctx context.Context, email string) (int64, error) {
	var userID int64
	err := r.db.QueryRowContext(ctx,
		`SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL LIMIT 1`,
		strings.TrimSpace(email),
	).Scan(&userID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, service.ErrSubsiteOwnerNotFound
	}
	return userID, err
}

func (r *subsiteRepository) getWallet(ctx context.Context, subsiteID int64) (*service.SubsiteWallet, error) {
	const q = `SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at FROM subsite_wallets WHERE subsite_id = $1`
	var w service.SubsiteWallet
	err := r.db.QueryRowContext(ctx, q, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission, &w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return &service.SubsiteWallet{SubsiteID: subsiteID}, nil
	}
	return &w, err
}

func (r *subsiteRepository) ListSubsites(ctx context.Context, filter service.SubsiteListFilter) ([]service.Subsite, *pagination.PaginationResult, error) {
	where := []string{"1=1"}
	args := []any{}
	idx := 1

	if st := strings.TrimSpace(filter.Status); st != "" {
		where = append(where, fmt.Sprintf("s.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if filter.AwaitingDomains {
		where = append(where, "EXISTS (SELECT 1 FROM subsite_domains d WHERE d.subsite_id = s.id AND d.status = 'dns_verified')")
	}
	if search := strings.TrimSpace(filter.Search); search != "" {
		like := "%" + search + "%"
		where = append(where, fmt.Sprintf(`(s.site_name ILIKE $%d OR COALESCE(u.email,'') ILIKE $%d OR COALESCE(u.username,'') ILIKE $%d OR CAST(s.id AS TEXT) = $%d OR EXISTS (SELECT 1 FROM subsite_domains d WHERE d.subsite_id = s.id AND d.domain ILIKE $%d))`, idx, idx, idx, idx+1, idx))
		args = append(args, like, search)
		idx += 2
	}

	whereSQL := strings.Join(where, " AND ")
	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM subsites s LEFT JOIN users u ON u.id = s.owner_user_id WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	limit := filter.Params.Limit()
	offset := filter.Params.Offset()
	query := selectSubsiteBase + " WHERE " + whereSQL + fmt.Sprintf(" ORDER BY s.id DESC LIMIT $%d OFFSET $%d", idx, idx+1)
	args = append(args, limit, offset)

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	var items []service.Subsite
	for rows.Next() {
		sub, err := scanSubsiteRow(rows)
		if err != nil {
			return nil, nil, err
		}
		sub.Wallet, _ = r.getWallet(ctx, sub.ID)
		sub.Domains, _ = r.ListDomainsBySubsiteID(ctx, sub.ID)
		sub.UserCount, _ = r.CountSubsiteUsers(ctx, sub.ID)
		items = append(items, *sub)
	}
	if items == nil {
		items = []service.Subsite{}
	}
	return items, paginationResult(total, filter.Params), rows.Err()
}

func (r *subsiteRepository) UpdateSubsiteStatus(ctx context.Context, id int64, status string, actorID *int64, note string) (*service.Subsite, error) {
	now := time.Now().UTC()
	var q string
	switch status {
	case service.SubsiteStatusActive:
		q = `UPDATE subsites SET status = $2, approved_at = COALESCE(approved_at, $3), approved_by = COALESCE(approved_by, $4), admin_note = CASE WHEN $5 <> '' THEN $5 ELSE admin_note END, updated_at = $3 WHERE id = $1`
		if _, err := r.db.ExecContext(ctx, q, id, status, now, nullableInt64(actorID), note); err != nil {
			return nil, err
		}
	case service.SubsiteStatusSuspended:
		q = `UPDATE subsites SET status = $2, suspended_at = $3, admin_note = $4, updated_at = $3 WHERE id = $1`
		if _, err := r.db.ExecContext(ctx, q, id, status, now, note); err != nil {
			return nil, err
		}
	case service.SubsiteStatusClosed:
		q = `UPDATE subsites SET status = $2, closed_at = $3, admin_note = $4, updated_at = $3 WHERE id = $1`
		if _, err := r.db.ExecContext(ctx, q, id, status, now, note); err != nil {
			return nil, err
		}
	default:
		return nil, service.ErrSubsiteInvalidInput
	}
	return r.GetSubsiteByID(ctx, id)
}

func (r *subsiteRepository) UpdateSubsitePolicy(ctx context.Context, id int64, input service.SubsitePolicyUpdateInput) (*service.Subsite, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	sub, err := scanSubsiteRow(tx.QueryRowContext(ctx, selectSubsiteBase+" WHERE s.id = $1 FOR UPDATE OF s", id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteNotFound
	}
	if err != nil {
		return nil, err
	}
	siteName := sub.SiteName
	if input.SiteName != nil {
		siteName = *input.SiteName
	}
	rebateMode := sub.RebateMode
	if input.RebateMode != nil && (*input.RebateMode == service.SubsiteRebateModeSpreadOnly || *input.RebateMode == service.SubsiteRebateModeHybrid) {
		rebateMode = *input.RebateMode
	}
	maxMarkup := sub.MaxMarkupRatio
	if input.MaxMarkupRatio != nil {
		maxMarkup = *input.MaxMarkupRatio
	}
	freezeDays := sub.CommissionFreezeDays
	if input.CommissionFreezeDays != nil {
		freezeDays = *input.CommissionFreezeDays
	}
	dailyLimit := sub.DailyTransferLimit
	if input.DailyTransferLimit != nil {
		dailyLimit = *input.DailyTransferLimit
	}
	discountRate := service.NormalizeSubsiteDiscountRate(sub.DiscountRate)
	if input.DiscountRate != nil {
		discountRate = service.NormalizeSubsiteDiscountRate(*input.DiscountRate)
	}
	note := sub.AdminNote
	if input.AdminNote != nil {
		note = *input.AdminNote
	}
	allowStudio := sub.AllowStudio
	if input.AllowStudio != nil {
		allowStudio = *input.AllowStudio
	}
	studioEnabled := sub.StudioEnabled
	if input.StudioEnabled != nil {
		studioEnabled = *input.StudioEnabled
	}
	if !allowStudio {
		studioEnabled = false
	}
	allowGame := sub.AllowGame
	if input.AllowGame != nil {
		allowGame = *input.AllowGame
	}
	gameEnabled := sub.GameEnabled
	if input.GameEnabled != nil {
		gameEnabled = *input.GameEnabled
	}
	if !allowGame {
		gameEnabled = false
	}
	selfOperatedEnabled := sub.SelfOperatedEnabled
	if input.SelfOperatedEnabled != nil {
		selfOperatedEnabled = *input.SelfOperatedEnabled
	}
	soBalanceFeeRate := sub.SelfOperatedBalanceFeeRate
	if input.ClearSelfOperatedBalanceFeeRate {
		soBalanceFeeRate = nil
	} else if input.SelfOperatedBalanceFeeRate != nil {
		v := *input.SelfOperatedBalanceFeeRate
		soBalanceFeeRate = &v
	}
	soBonusBaseFeeRate := sub.SelfOperatedBonusBaseFeeRate
	if input.ClearSelfOperatedBonusBaseFeeRate {
		soBonusBaseFeeRate = nil
	} else if input.SelfOperatedBonusBaseFeeRate != nil {
		v := *input.SelfOperatedBonusBaseFeeRate
		soBonusBaseFeeRate = &v
	}
	soMaxAccounts := sub.SelfOperatedMaxAccounts
	if input.SelfOperatedMaxAccounts != nil {
		soMaxAccounts = *input.SelfOperatedMaxAccounts
	}
	soMaxGroups := sub.SelfOperatedMaxGroups
	if input.SelfOperatedMaxGroups != nil {
		soMaxGroups = *input.SelfOperatedMaxGroups
	}
	inviteRebateEnabled := sub.IsInviteRebateEnabled()
	if input.RebateMode != nil {
		inviteRebateEnabled = (rebateMode == service.SubsiteRebateModeHybrid)
	}
	const q = `UPDATE subsites SET site_name = $2, rebate_mode = $3, invite_rebate_enabled = $4, max_markup_ratio = $5, commission_freeze_days = $6, daily_transfer_limit = $7, discount_rate = $8, allow_studio = $9, studio_enabled = $10, allow_game = $11, game_enabled = $12, self_operated_enabled = $13, self_operated_balance_fee_rate = $14, self_operated_bonus_base_fee_rate = $15, self_operated_max_accounts = $16, self_operated_max_groups = $17, admin_note = $18, updated_at = $19 WHERE id = $1`
	if _, err := tx.ExecContext(ctx, q, id, siteName, rebateMode, inviteRebateEnabled, maxMarkup, freezeDays, dailyLimit, discountRate, allowStudio, studioEnabled, allowGame, gameEnabled, selfOperatedEnabled, nullableFloat64(soBalanceFeeRate), nullableFloat64(soBonusBaseFeeRate), soMaxAccounts, soMaxGroups, note, time.Now().UTC()); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetSubsiteByID(ctx, id)
}

func (r *subsiteRepository) UpdateSubsiteBranding(ctx context.Context, id int64, input service.SubsiteBrandUpdateInput) (*service.Subsite, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	sub, err := scanSubsiteRow(tx.QueryRowContext(ctx, selectSubsiteBase+" WHERE s.id = $1 FOR UPDATE OF s", id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteNotFound
	}
	if err != nil {
		return nil, err
	}
	siteName := sub.SiteName
	if input.SiteName != nil {
		siteName = *input.SiteName
	}
	siteSubtitle := sub.SiteSubtitle
	if input.SiteSubtitle != nil {
		siteSubtitle = *input.SiteSubtitle
	}
	logoURL := sub.LogoURL
	if input.LogoURL != nil {
		logoURL = *input.LogoURL
	}
	contactURL := sub.ContactURL
	if input.ContactURL != nil {
		contactURL = *input.ContactURL
	}
	footerText := sub.FooterText
	if input.FooterText != nil {
		footerText = *input.FooterText
	}
	homeTheme := service.NormalizeSubsiteHomeTheme(sub.HomeTheme)
	if input.HomeTheme != nil {
		homeTheme = service.NormalizeSubsiteHomeTheme(*input.HomeTheme)
	}
	homeCustomURL := sub.HomeCustomURL
	if input.HomeCustomURL != nil {
		homeCustomURL = *input.HomeCustomURL
	}
	defaultThemePalette := service.NormalizeSubsiteDefaultThemePalette(sub.DefaultThemePalette)
	if input.DefaultThemePalette != nil {
		defaultThemePalette = service.NormalizeSubsiteDefaultThemePalette(*input.DefaultThemePalette)
	}
	defaultThemeMode := service.NormalizeSubsiteDefaultThemeMode(sub.DefaultThemeMode)
	if input.DefaultThemeMode != nil {
		defaultThemeMode = service.NormalizeSubsiteDefaultThemeMode(*input.DefaultThemeMode)
	}
	ticketMinBalance := sub.TicketMinBalance
	if input.TicketMinBalance != nil {
		ticketMinBalance = *input.TicketMinBalance
	}
	modelPlazaDesc := sub.ModelPlazaDescription
	if input.ModelPlazaDescription != nil {
		modelPlazaDesc = *input.ModelPlazaDescription
	}
	showMain := sub.ShowMainAnnouncements
	if input.ShowMainAnnouncements != nil {
		showMain = *input.ShowMainAnnouncements
	}
	showRateHints := sub.ShouldShowRateChangeHints()
	if input.ShowRateChangeHints != nil {
		showRateHints = *input.ShowRateChangeHints
	}
	autoFollow := sub.AutoFollowMainPriceIncrease
	if input.AutoFollowMainPriceIncrease != nil {
		autoFollow = *input.AutoFollowMainPriceIncrease
	}
	studioEnabled := sub.StudioEnabled
	if input.StudioEnabled != nil && sub.AllowStudio {
		studioEnabled = *input.StudioEnabled
	}
	if !sub.AllowStudio {
		studioEnabled = false
	}
	gameEnabled := sub.GameEnabled
	if input.GameEnabled != nil && sub.AllowGame {
		gameEnabled = *input.GameEnabled
	}
	if !sub.AllowGame {
		gameEnabled = false
	}
	loginMediaURL := sub.LoginMediaURL
	if input.LoginMediaURL != nil {
		loginMediaURL = *input.LoginMediaURL
	}
	loginMediaType := service.NormalizeSubsiteLoginMediaType(sub.LoginMediaType)
	if input.LoginMediaType != nil {
		loginMediaType = service.NormalizeSubsiteLoginMediaType(*input.LoginMediaType)
	}
	paymentMode := service.NormalizeSubsitePaymentMode(sub.PaymentMode)
	if input.PaymentMode != nil {
		paymentMode = service.NormalizeSubsitePaymentMode(*input.PaymentMode)
	}
	externalPurchaseURL := sub.ExternalPurchaseURL
	if input.ExternalPurchaseURL != nil {
		externalPurchaseURL = *input.ExternalPurchaseURL
	}
	const q = `UPDATE subsites SET site_name = $2, site_subtitle = $3, logo_url = $4, contact_url = $5, footer_text = $6, home_theme = $7, home_custom_url = $8, default_theme_palette = $9, default_theme_mode = $10, ticket_min_balance = $11, model_plaza_description = $12, show_main_announcements = $13, show_rate_change_hints = $14, auto_follow_main_price_increase = $15, studio_enabled = $16, game_enabled = $17, login_media_url = $18, login_media_type = $19, payment_mode = $20, external_purchase_url = $21, updated_at = $22 WHERE id = $1`
	if _, err := tx.ExecContext(ctx, q, id, siteName, siteSubtitle, logoURL, contactURL, footerText, homeTheme, homeCustomURL, defaultThemePalette, defaultThemeMode, ticketMinBalance, modelPlazaDesc, showMain, showRateHints, autoFollow, studioEnabled, gameEnabled, loginMediaURL, loginMediaType, paymentMode, externalPurchaseURL, time.Now().UTC()); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetSubsiteByID(ctx, id)
}

func (r *subsiteRepository) UpdateSubsiteSMTP(ctx context.Context, id int64, input service.SubsiteSMTPUpdateInput) (*service.Subsite, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	sub, err := scanSubsiteRow(tx.QueryRowContext(ctx, selectSubsiteBase+" WHERE s.id = $1 FOR UPDATE OF s", id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteNotFound
	}
	if err != nil {
		return nil, err
	}

	pwdEnc := sub.SMTPPasswordEncrypted
	if input.PasswordEncrypted != nil {
		pwdEnc = *input.PasswordEncrypted
	}
	const q = `UPDATE subsites SET smtp_enabled = $2, smtp_host = $3, smtp_port = $4, smtp_username = $5, smtp_password_encrypted = $6, smtp_from_email = $7, smtp_from_name = $8, smtp_use_tls = $9, updated_at = $10 WHERE id = $1`
	if _, err := tx.ExecContext(ctx, q, id, input.Enabled, input.Host, input.Port, input.Username, pwdEnc, input.FromEmail, input.FromName, input.UseTLS, time.Now().UTC()); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetSubsiteByID(ctx, id)
}

func (r *subsiteRepository) UpdateSubsiteLoginMedia(ctx context.Context, id int64, mediaURL, mediaType string) (*service.Subsite, error) {
	const q = `UPDATE subsites SET login_media_url = $2, login_media_type = $3, updated_at = $4 WHERE id = $1`
	res, err := r.db.ExecContext(ctx, q, id, mediaURL, service.NormalizeSubsiteLoginMediaType(mediaType), time.Now().UTC())
	if err != nil {
		return nil, err
	}
	if aff, _ := res.RowsAffected(); aff == 0 {
		return nil, service.ErrSubsiteNotFound
	}
	return r.GetSubsiteByID(ctx, id)
}

func (r *subsiteRepository) CountSubsiteUsers(ctx context.Context, subsiteID int64) (int64, error) {
	var cnt int64
	err := r.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM users WHERE subsite_id = $1 AND deleted_at IS NULL`, subsiteID).Scan(&cnt)
	return cnt, err
}

func scanDomainRow(scanner interface{ Scan(...any) error }) (*service.SubsiteDomain, error) {
	var d service.SubsiteDomain
	var verifiedAt, checkedAt sql.NullTime
	err := scanner.Scan(
		&d.ID, &d.SubsiteID, &d.Domain, &d.VerifyToken,
		&verifiedAt, &d.CertStatus, &d.CertLastError, &checkedAt,
		&d.IsPrimary, &d.Status, &d.CreatedAt, &d.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	if verifiedAt.Valid {
		t := verifiedAt.Time
		d.DNSVerifiedAt = &t
	}
	if checkedAt.Valid {
		t := checkedAt.Time
		d.CertCheckedAt = &t
	}
	return &d, nil
}

const selectDomainBase = `
SELECT id, subsite_id, domain, verify_token, dns_verified_at, cert_status, cert_last_error, cert_checked_at, is_primary, status, created_at, updated_at
FROM subsite_domains`

func (r *subsiteRepository) CreateDomain(ctx context.Context, dom *service.SubsiteDomain) error {
	const q = `
INSERT INTO subsite_domains (subsite_id, domain, verify_token, cert_status, is_primary, status, created_at, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
RETURNING id`
	err := r.db.QueryRowContext(ctx, q, dom.SubsiteID, dom.Domain, dom.VerifyToken, dom.CertStatus, dom.IsPrimary, dom.Status, dom.CreatedAt.UTC(), dom.UpdatedAt.UTC()).Scan(&dom.ID)
	if isPGUniqueViolation(err) {
		return service.ErrSubsiteDomainExists
	}
	return err
}

func (r *subsiteRepository) GetDomainByID(ctx context.Context, id int64) (*service.SubsiteDomain, error) {
	d, err := scanDomainRow(r.db.QueryRowContext(ctx, selectDomainBase+" WHERE id = $1", id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteDomainNotFound
	}
	return d, err
}

func (r *subsiteRepository) GetDomainByName(ctx context.Context, domain string) (*service.SubsiteDomain, error) {
	d, err := scanDomainRow(r.db.QueryRowContext(ctx, selectDomainBase+" WHERE domain = $1", domain))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteDomainNotFound
	}
	return d, err
}

func (r *subsiteRepository) ListDomainsBySubsiteID(ctx context.Context, subsiteID int64) ([]service.SubsiteDomain, error) {
	rows, err := r.db.QueryContext(ctx, selectDomainBase+" WHERE subsite_id = $1 ORDER BY is_primary DESC, id ASC", subsiteID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []service.SubsiteDomain{}
	for rows.Next() {
		d, err := scanDomainRow(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *d)
	}
	return out, rows.Err()
}

func (r *subsiteRepository) MarkDomainVerified(ctx context.Context, id int64, autoActivate bool) (*service.SubsiteDomain, error) {
	now := time.Now().UTC()
	nextStatus := service.SubsiteDomainStatusDNSVerified
	certStatus := service.SubsiteCertStatusPendingCert
	if autoActivate {
		nextStatus = service.SubsiteDomainStatusActive
	}
	const q = `UPDATE subsite_domains SET dns_verified_at = COALESCE(dns_verified_at, $2), status = $3, cert_status = $4, updated_at = $2 WHERE id = $1`
	if _, err := r.db.ExecContext(ctx, q, id, now, nextStatus, certStatus); err != nil {
		return nil, err
	}
	return r.GetDomainByID(ctx, id)
}

func (r *subsiteRepository) UpdateDomainStatus(ctx context.Context, id int64, status string) (*service.SubsiteDomain, error) {
	now := time.Now().UTC()
	if _, err := r.db.ExecContext(ctx, `UPDATE subsite_domains SET status = $2, updated_at = $3 WHERE id = $1`, id, status, now); err != nil {
		return nil, err
	}
	return r.GetDomainByID(ctx, id)
}

func (r *subsiteRepository) SetPrimaryDomain(ctx context.Context, subsiteID, domainID int64) (*service.SubsiteDomain, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var domStatus string
	if err := tx.QueryRowContext(ctx, `SELECT status FROM subsite_domains WHERE id = $1 AND subsite_id = $2 FOR UPDATE`, domainID, subsiteID).Scan(&domStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrSubsiteDomainNotFound
		}
		return nil, err
	}
	if domStatus != service.SubsiteDomainStatusActive {
		return nil, service.ErrSubsiteInvalidInput
	}
	now := time.Now().UTC()
	if _, err := tx.ExecContext(ctx, `UPDATE subsite_domains SET is_primary = FALSE, updated_at = $2 WHERE subsite_id = $1 AND is_primary = TRUE`, subsiteID, now); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE subsite_domains SET is_primary = TRUE, updated_at = $2 WHERE id = $1 AND subsite_id = $3`, domainID, now, subsiteID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetDomainByID(ctx, domainID)
}

func (r *subsiteRepository) DeleteDomain(ctx context.Context, subsiteID, domainID int64) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM subsite_domains WHERE id = $1 AND subsite_id = $2`, domainID, subsiteID)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return service.ErrSubsiteDomainNotFound
	}
	return nil
}

func (r *subsiteRepository) CountAwaitingDomains(ctx context.Context) (int64, error) {
	var cnt int64
	err := r.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM subsite_domains WHERE status = 'dns_verified'`).Scan(&cnt)
	return cnt, err
}

func (r *subsiteRepository) ResolveTenantByDomain(ctx context.Context, domain string) (*service.SubsiteTenant, bool, error) {
	const q = `
SELECT s.id, s.owner_user_id, s.status, d.domain, d.status,
       s.site_name, s.site_subtitle, s.logo_url, s.contact_url,
       s.footer_text, COALESCE(s.home_theme, 'flagship'), COALESCE(s.home_custom_url, ''), COALESCE(s.default_theme_palette, ''), COALESCE(s.default_theme_mode, ''), COALESCE(s.ticket_min_balance, 0), s.model_plaza_description, s.show_main_announcements, COALESCE(s.show_rate_change_hints, TRUE),
       s.rebate_mode, s.invite_rebate_enabled, s.invite_rebate_rate_percent,
       s.max_markup_ratio, s.commission_freeze_days, s.daily_transfer_limit, COALESCE(s.discount_rate, 1.0000)::float8,
       s.allow_studio, s.studio_enabled, s.allow_game, s.game_enabled,
       COALESCE(s.smtp_enabled, FALSE), COALESCE(s.login_media_url, ''), COALESCE(s.login_media_type, ''), COALESCE(s.payment_mode, 'platform'), COALESCE(s.external_purchase_url, ''),
       COALESCE(s.self_operated_enabled, TRUE), s.self_operated_balance_fee_rate::float8, s.self_operated_bonus_base_fee_rate::float8,
       COALESCE(s.self_operated_max_accounts, 10), COALESCE(s.self_operated_max_groups, 5)
FROM subsite_domains d
JOIN subsites s ON s.id = d.subsite_id
WHERE d.domain = $1
LIMIT 1`
	var t service.SubsiteTenant
	var showMain bool
	var showRateHints bool
	var inviteEnabled sql.NullBool
	var inviteRate, soBalanceFeeRate, soBonusBaseFeeRate sql.NullFloat64
	err := r.db.QueryRowContext(ctx, q, strings.ToLower(domain)).Scan(
		&t.ID, &t.OwnerUserID, &t.Status, &t.Domain, &t.DomainStatus,
		&t.SiteName, &t.SiteSubtitle, &t.LogoURL, &t.ContactURL,
		&t.FooterText, &t.HomeTheme, &t.HomeCustomURL, &t.DefaultThemePalette, &t.DefaultThemeMode, &t.TicketMinBalance, &t.ModelPlazaDescription, &showMain, &showRateHints,
		&t.RebateMode, &inviteEnabled, &inviteRate,
		&t.MaxMarkupRatio, &t.CommissionFreezeDays, &t.DailyTransferLimit, &t.DiscountRate,
		&t.AllowStudio, &t.StudioEnabled, &t.AllowGame, &t.GameEnabled,
		&t.SMTPEnabled, &t.LoginMediaURL, &t.LoginMediaType, &t.PaymentMode, &t.ExternalPurchaseURL,
		&t.SelfOperatedEnabled, &soBalanceFeeRate, &soBonusBaseFeeRate,
		&t.SelfOperatedMaxAccounts, &t.SelfOperatedMaxGroups,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	if soBalanceFeeRate.Valid {
		v := soBalanceFeeRate.Float64
		t.SelfOperatedBalanceFeeRate = &v
	}
	if soBonusBaseFeeRate.Valid {
		v := soBonusBaseFeeRate.Float64
		t.SelfOperatedBonusBaseFeeRate = &v
	}
	t.ShowMainAnnouncements = &showMain
	t.ShowRateChangeHints = &showRateHints
	t.LoginMediaType = service.NormalizeSubsiteLoginMediaType(t.LoginMediaType)
	t.PaymentMode = service.NormalizeSubsitePaymentMode(t.PaymentMode)
	if inviteEnabled.Valid {
		t.InviteRebateEnabled = inviteEnabled.Bool
	} else {
		t.InviteRebateEnabled = t.RebateMode == service.SubsiteRebateModeHybrid
	}
	if inviteRate.Valid {
		v := inviteRate.Float64
		t.InviteRebateRatePercent = &v
	}
	return &t, true, nil
}

// --- Applications ---

func (r *subsiteRepository) GetUserApplicationStats(ctx context.Context, userID int64) (float64, float64, *int64, error) {
	var balance, totalRecharged float64
	var sid sql.NullInt64
	// 与企业团队口径一致：累计充值 = 真实在线支付（剔除满赠，按退款冲减）。
	if err := r.db.QueryRowContext(ctx, `SELECT balance, COALESCE(total_recharged, 0), subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL`, userID).Scan(&balance, &totalRecharged, &sid); err != nil {
		return 0, 0, nil, err
	}
	var subsitePtr *int64
	if sid.Valid && sid.Int64 > 0 {
		v := sid.Int64
		subsitePtr = &v
	}
	return totalRecharged, balance, subsitePtr, nil
}

// HasTeamConflict reports whether the user owns an active/frozen team, is an active team member,
// or has a pending team application (all mutually exclusive with subsite ownership).
func (r *subsiteRepository) HasTeamConflict(ctx context.Context, userID int64) (bool, error) {
	var conflict bool
	err := r.db.QueryRowContext(ctx, `
		SELECT (
			EXISTS (SELECT 1 FROM enterprise_teams WHERE owner_user_id = $1 AND status <> 'closed')
			OR EXISTS (
				SELECT 1 FROM enterprise_team_members m
				JOIN enterprise_teams et ON et.id = m.team_id
				WHERE m.user_id = $1 AND m.status = 'active' AND et.status <> 'closed'
			)
			OR EXISTS (SELECT 1 FROM enterprise_team_applications WHERE user_id = $1 AND status = 'pending')
		)
	`, userID).Scan(&conflict)
	return conflict, err
}

const selectAppBase = `
SELECT a.id, a.user_id, COALESCE(u.email,''), COALESCE(u.username,''),
       a.site_name, a.apply_reason, a.status, a.qualification_type,
       a.threshold_snapshot, a.total_recharged_snapshot, a.fee_amount,
       a.fee_paid_at, COALESCE(a.fee_ref_id,''), a.fee_refunded_at, COALESCE(a.refund_ref_id,''),
       a.subsite_id, a.reviewed_by, a.reviewed_at, a.review_note, a.created_at, a.updated_at
FROM subsite_applications a
LEFT JOIN users u ON u.id = a.user_id`

func scanApplicationRow(scanner interface{ Scan(...any) error }) (*service.SubsiteApplication, error) {
	var a service.SubsiteApplication
	var feePaidAt, feeRefundedAt, reviewedAt sql.NullTime
	var subsiteID, reviewedBy sql.NullInt64
	err := scanner.Scan(
		&a.ID, &a.UserID, &a.UserEmail, &a.Username,
		&a.SiteName, &a.ApplyReason, &a.Status, &a.QualificationType,
		&a.ThresholdSnapshot, &a.TotalRechargedSnapshot, &a.FeeAmount,
		&feePaidAt, &a.FeeRefID, &feeRefundedAt, &a.RefundRefID,
		&subsiteID, &reviewedBy, &reviewedAt, &a.ReviewNote, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	if feePaidAt.Valid {
		t := feePaidAt.Time
		a.FeePaidAt = &t
	}
	if feeRefundedAt.Valid {
		t := feeRefundedAt.Time
		a.FeeRefundedAt = &t
	}
	if reviewedAt.Valid {
		t := reviewedAt.Time
		a.ReviewedAt = &t
	}
	if subsiteID.Valid {
		v := subsiteID.Int64
		a.SubsiteID = &v
	}
	if reviewedBy.Valid {
		v := reviewedBy.Int64
		a.ReviewedBy = &v
	}
	return &a, nil
}

func (r *subsiteRepository) GetLatestApplicationByUserID(ctx context.Context, userID int64) (*service.SubsiteApplication, error) {
	a, err := scanApplicationRow(r.db.QueryRowContext(ctx, selectAppBase+" WHERE a.user_id = $1 ORDER BY a.id DESC LIMIT 1", userID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteApplicationNotFound
	}
	return a, err
}

func (r *subsiteRepository) SubmitApplicationAtomic(ctx context.Context, app *service.SubsiteApplication, deductBalance bool) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var userSubsiteID sql.NullInt64
	if err := tx.QueryRowContext(ctx, `SELECT subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, app.UserID).Scan(&userSubsiteID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return service.ErrSubsiteInvalidInput
		}
		return err
	}
	if userSubsiteID.Valid && userSubsiteID.Int64 > 0 {
		return service.ErrSubsiteDownstreamUserForbidden
	}
	var alreadyOwner, hasTeamConflict bool
	if err := tx.QueryRowContext(ctx, `
		SELECT
			EXISTS (SELECT 1 FROM subsites WHERE owner_user_id = $1 AND status <> 'closed'),
			(
				EXISTS (SELECT 1 FROM enterprise_teams WHERE owner_user_id = $1 AND status <> 'closed')
				OR EXISTS (
					SELECT 1 FROM enterprise_team_members m
					JOIN enterprise_teams et ON et.id = m.team_id
					WHERE m.user_id = $1 AND m.status = 'active' AND et.status <> 'closed'
				)
				OR EXISTS (SELECT 1 FROM enterprise_team_applications WHERE user_id = $1 AND status = 'pending')
			)
	`, app.UserID).Scan(&alreadyOwner, &hasTeamConflict); err != nil {
		return err
	}
	if alreadyOwner {
		return service.ErrSubsiteAlreadyExists
	}
	if hasTeamConflict {
		return service.ErrSubsiteTeamConflict
	}

	if deductBalance && app.FeeAmount > 0 {
		res, err := tx.ExecContext(ctx, `UPDATE users SET balance = balance - $2 WHERE id = $1 AND balance >= $2 AND deleted_at IS NULL`, app.UserID, app.FeeAmount)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return service.ErrSubsiteInsufficientBalance
		}
		if err := insertBalanceLedgerTx(ctx, tx, app.UserID, -app.FeeAmount, "独立品牌分站技术服务费"); err != nil {
			return err
		}
	}

	var feeRef sql.NullString
	if app.FeeRefID != "" {
		feeRef = sql.NullString{String: app.FeeRefID, Valid: true}
	}
	const q = `
INSERT INTO subsite_applications (
	user_id, site_name, apply_reason, status, qualification_type,
	threshold_snapshot, total_recharged_snapshot, fee_amount,
	fee_paid_at, fee_ref_id, created_at, updated_at
) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
RETURNING id`
	err = tx.QueryRowContext(
		ctx, q,
		app.UserID, app.SiteName, app.ApplyReason, app.Status, app.QualificationType,
		app.ThresholdSnapshot, app.TotalRechargedSnapshot, app.FeeAmount,
		nullableTime(app.FeePaidAt), feeRef, app.CreatedAt.UTC(), app.UpdatedAt.UTC(),
	).Scan(&app.ID)
	if err != nil {
		if isPGUniqueViolation(err) {
			return service.ErrSubsiteApplicationPending
		}
		return err
	}
	return tx.Commit()
}

func (r *subsiteRepository) ListApplications(ctx context.Context, filter service.SubsiteApplicationFilter) ([]service.SubsiteApplication, *pagination.PaginationResult, error) {
	where := []string{"1=1"}
	args := []any{}
	idx := 1
	if st := strings.TrimSpace(filter.Status); st != "" {
		where = append(where, fmt.Sprintf("a.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if s := strings.TrimSpace(filter.Search); s != "" {
		like := "%" + s + "%"
		where = append(where, fmt.Sprintf("(a.site_name ILIKE $%d OR COALESCE(u.email,'') ILIKE $%d OR COALESCE(u.username,'') ILIKE $%d)", idx, idx, idx))
		args = append(args, like)
		idx++
	}
	whereSQL := strings.Join(where, " AND ")
	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM subsite_applications a LEFT JOIN users u ON u.id = a.user_id WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	query := selectAppBase + " WHERE " + whereSQL + fmt.Sprintf(" ORDER BY a.id DESC LIMIT $%d OFFSET $%d", idx, idx+1)
	args = append(args, filter.Params.Limit(), filter.Params.Offset())
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()
	items := []service.SubsiteApplication{}
	for rows.Next() {
		a, err := scanApplicationRow(rows)
		if err != nil {
			return nil, nil, err
		}
		items = append(items, *a)
	}
	return items, paginationResult(total, filter.Params), rows.Err()
}

func (r *subsiteRepository) ApproveApplicationAtomic(ctx context.Context, appID, adminID int64, note string, autoActivateSubsite bool) (*service.SubsiteApplication, *service.Subsite, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	app, err := scanApplicationRow(tx.QueryRowContext(ctx, selectAppBase+" WHERE a.id = $1 FOR UPDATE OF a", appID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil, service.ErrSubsiteApplicationNotFound
	}
	if err != nil {
		return nil, nil, err
	}
	if app.Status != service.SubsiteApplicationStatusPending {
		return nil, nil, service.ErrSubsiteApplicationNotPending
	}

	now := time.Now().UTC()
	inviteEnabled := true
	status := service.SubsiteStatusPending
	if autoActivateSubsite {
		status = service.SubsiteStatusActive
	}
	sub := &service.Subsite{
		OwnerUserID:             app.UserID,
		Status:                  status,
		SiteName:                app.SiteName,
		ShowMainAnnouncements:   false,
		AutoApproveDomains:      true,
		RebateMode:              service.SubsiteDefaultRebateMode,
		InviteRebateEnabled:     &inviteEnabled,
		MaxMarkupRatio:          service.SubsiteDefaultMaxMarkupRatio,
		CommissionFreezeDays:    service.SubsiteDefaultCommissionFreezeDay,
		DailyTransferLimit:      service.SubsiteDefaultDailyTransferLimit,
		DiscountRate:            service.SubsiteDefaultDiscountRate,
		SelfOperatedEnabled:     true,
		SelfOperatedMaxAccounts: service.SubsiteDefaultSelfOperatedMaxAccounts,
		SelfOperatedMaxGroups:   service.SubsiteDefaultSelfOperatedMaxGroups,
		ApprovedAt:              &now,
		ApprovedBy:              &adminID,
		CreatedAt:               now,
		UpdatedAt:               now,
	}
	if err := insertSubsiteAndWalletTx(ctx, tx, sub); err != nil {
		return nil, nil, err
	}

	if _, err := tx.ExecContext(
		ctx,
		`UPDATE subsite_applications SET status = $2, subsite_id = $3, reviewed_by = $4, reviewed_at = $5, review_note = $6, updated_at = $5 WHERE id = $1`,
		appID, service.SubsiteApplicationStatusApproved, sub.ID, adminID, now, note,
	); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	app.Status = service.SubsiteApplicationStatusApproved
	app.SubsiteID = &sub.ID
	return app, sub, nil
}

func (r *subsiteRepository) RejectApplicationAtomic(ctx context.Context, appID, adminID int64, note string) (*service.SubsiteApplication, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	app, err := scanApplicationRow(tx.QueryRowContext(ctx, selectAppBase+" WHERE a.id = $1 FOR UPDATE OF a", appID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, service.ErrSubsiteApplicationNotFound
	}
	if err != nil {
		return nil, err
	}
	if app.Status != service.SubsiteApplicationStatusPending {
		return nil, service.ErrSubsiteApplicationNotPending
	}

	now := time.Now().UTC()
	var refundAt sql.NullTime
	var refundRef sql.NullString
	if app.FeeAmount > 0 && app.FeePaidAt != nil && app.FeeRefundedAt == nil {
		if _, err := tx.ExecContext(ctx, `UPDATE users SET balance = balance + $2 WHERE id = $1`, app.UserID, app.FeeAmount); err != nil {
			return nil, err
		}
		if err := insertBalanceLedgerTx(ctx, tx, app.UserID, app.FeeAmount, "分站申请驳回，退还技术服务费"); err != nil {
			return nil, err
		}
		refundAt = sql.NullTime{Time: now, Valid: true}
		refundRef = sql.NullString{String: fmt.Sprintf("subsite_apply_refund:%d:%d", app.ID, now.UnixNano()), Valid: true}
	}

	if _, err := tx.ExecContext(
		ctx,
		`UPDATE subsite_applications SET status = $2, reviewed_by = $3, reviewed_at = $4, review_note = $5, fee_refunded_at = COALESCE(fee_refunded_at, $6), refund_ref_id = COALESCE(refund_ref_id, $7), updated_at = $4 WHERE id = $1`,
		appID, service.SubsiteApplicationStatusRejected, adminID, now, note, refundAt, refundRef,
	); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return scanApplicationRow(r.db.QueryRowContext(ctx, selectAppBase+" WHERE a.id = $1", appID))
}

// --- Audit Logs ---

func (r *subsiteRepository) CreateAuditLog(ctx context.Context, entry *service.SubsiteAuditLog) error {
	if entry == nil {
		return nil
	}
	detail := string(entry.DetailJSON)
	if strings.TrimSpace(detail) == "" {
		detail = "{}"
	}
	const q = `INSERT INTO subsite_audit_logs (subsite_id, actor_user_id, action, target_type, target_id, detail_json, ip, created_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING id`
	return r.db.QueryRowContext(ctx, q, entry.SubsiteID, entry.ActorUserID, entry.Action, entry.TargetType, entry.TargetID, detail, entry.IP, entry.CreatedAt.UTC()).Scan(&entry.ID)
}

func (r *subsiteRepository) ListAuditLogs(ctx context.Context, filter service.SubsiteAuditFilter) ([]service.SubsiteAuditLog, *pagination.PaginationResult, error) {
	where := []string{"1=1"}
	args := []any{}
	idx := 1
	if filter.SubsiteID > 0 {
		where = append(where, fmt.Sprintf("l.subsite_id = $%d", idx))
		args = append(args, filter.SubsiteID)
		idx++
	}
	if a := strings.TrimSpace(filter.Action); a != "" {
		where = append(where, fmt.Sprintf("l.action ILIKE $%d", idx))
		args = append(args, "%"+a+"%")
		idx++
	}
	whereSQL := strings.Join(where, " AND ")
	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM subsite_audit_logs l WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	const qPrefix = `
SELECT l.id, l.subsite_id, COALESCE(s.site_name,''), l.actor_user_id, COALESCE(u.email,''),
       l.action, l.target_type, l.target_id, l.detail_json, l.ip, l.created_at
FROM subsite_audit_logs l
LEFT JOIN subsites s ON s.id = l.subsite_id
LEFT JOIN users u ON u.id = l.actor_user_id
WHERE `
	query := qPrefix + whereSQL + fmt.Sprintf(" ORDER BY l.id DESC LIMIT $%d OFFSET $%d", idx, idx+1)
	args = append(args, filter.Params.Limit(), filter.Params.Offset())
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := []service.SubsiteAuditLog{}
	for rows.Next() {
		var item service.SubsiteAuditLog
		var raw []byte
		if err := rows.Scan(&item.ID, &item.SubsiteID, &item.SubsiteName, &item.ActorUserID, &item.ActorEmail, &item.Action, &item.TargetType, &item.TargetID, &raw, &item.IP, &item.CreatedAt); err != nil {
			return nil, nil, err
		}
		item.DetailJSON = json.RawMessage(raw)
		items = append(items, item)
	}
	return items, paginationResult(total, filter.Params), rows.Err()
}

func nullableInt64(v *int64) sql.NullInt64 {
	if v == nil {
		return sql.NullInt64{}
	}
	return sql.NullInt64{Int64: *v, Valid: true}
}

func nullableFloat64(v *float64) sql.NullFloat64 {
	if v == nil {
		return sql.NullFloat64{}
	}
	return sql.NullFloat64{Float64: *v, Valid: true}
}
