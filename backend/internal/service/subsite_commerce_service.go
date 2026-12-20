package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
)

type SubsiteAnnouncementInput struct {
	Title      string     `json:"title"`
	Content    string     `json:"content"`
	Status     string     `json:"status"`
	NotifyMode string     `json:"notify_mode"`
	StartsAt   *time.Time `json:"starts_at,omitempty"`
	EndsAt     *time.Time `json:"ends_at,omitempty"`
}

type SubsiteRedeemCodeItem struct {
	ID        int64      `json:"id"`
	Code      string     `json:"code"`
	Type      string     `json:"type"`
	Value     float64    `json:"value"`
	Status    string     `json:"status"`
	UsedBy    *int64     `json:"used_by,omitempty"`
	UsedEmail string     `json:"used_email,omitempty"`
	UsedAt    *time.Time `json:"used_at,omitempty"`
	ExpiresAt *time.Time `json:"expires_at,omitempty"`
	Notes     string     `json:"notes"`
	Funding   string     `json:"funding"`
	CreatedAt time.Time  `json:"created_at"`
}

type SubsiteRedeemCodeSummary struct {
	TotalCount       int64   `json:"total_count"`
	UnusedCount      int64   `json:"unused_count"`
	UsedCount        int64   `json:"used_count"`
	UnusedFaceAmount float64 `json:"unused_face_amount"`
}

type SubsiteRedeemIssueInput struct {
	Count         int     `json:"count"`
	Value         float64 `json:"value"`
	FundingSource string  `json:"funding_source"`
	ExpiresInDays int     `json:"expires_in_days"`
	Notes         string  `json:"notes"`
}

type SubsiteRedeemIssueResult struct {
	Codes  []SubsiteRedeemCodeItem `json:"codes"`
	Wallet *SubsiteWallet          `json:"wallet,omitempty"`
}

type SubsiteOrderItem struct {
	ID                      int64      `json:"id"`
	OutTradeNo              string     `json:"out_trade_no"`
	UserID                  int64      `json:"user_id"`
	UserEmail               string     `json:"user_email"`
	Username                string     `json:"username"`
	OrderType               string     `json:"order_type"`
	Amount                  float64    `json:"amount"`
	PayAmount               float64    `json:"pay_amount"`
	PaymentType             string     `json:"payment_type"`
	Status                  string     `json:"status"`
	RefundAmount            float64    `json:"refund_amount"`
	RefundRequestedAmount   float64    `json:"refund_requested_amount"`
	RefundHoldAmount        float64    `json:"refund_hold_amount"`
	RefundFeeRate           float64    `json:"refund_fee_rate"`
	RefundFeeAmount         float64    `json:"refund_fee_amount"`
	RefundSeq               int        `json:"refund_seq"`
	RefundRequestReason     string     `json:"refund_request_reason,omitempty"`
	SubsiteReviewStatus     string     `json:"subsite_review_status"`
	SubsiteReviewedAt       *time.Time `json:"subsite_reviewed_at,omitempty"`
	SubsiteReviewNote       string     `json:"subsite_review_note,omitempty"`
	SubsiteReviewDeadlineAt *time.Time `json:"subsite_review_deadline_at,omitempty"`
	UserAppealReason        string     `json:"user_appeal_reason,omitempty"`
	RebateAmount            float64    `json:"rebate_amount"`
	RebateStatus            string     `json:"rebate_status,omitempty"`
	CreatedAt               time.Time  `json:"created_at"`
	PaidAt                  *time.Time `json:"paid_at,omitempty"`
	CompletedAt             *time.Time `json:"completed_at,omitempty"`
}

type SubsiteWalletAdjustInput struct {
	Action string  `json:"action"`
	Amount float64 `json:"amount"`
	Note   string  `json:"note"`
}

// --- M3: Announcement Tenant Isolation & Subsite CRUD ---

// ResolveEffectiveAnnouncementScope determines the user's subsite scope and whether main-site announcements are shown.
func (s *SubsiteService) ResolveEffectiveAnnouncementScope(ctx context.Context, userID int64) (int64, bool, error) {
	if s == nil {
		return 0, true, nil
	}
	if tenant, ok := SubsiteTenantFromContext(ctx); ok && tenant != nil && tenant.ID > 0 {
		return tenant.ID, tenant.ShouldShowMainAnnouncements(), nil
	}
	if s.repo == nil || userID <= 0 {
		return 0, true, nil
	}
	subsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil || subsiteID <= 0 {
		return 0, true, nil
	}
	sub, err := s.repo.GetSubsiteByID(ctx, subsiteID)
	if err != nil || sub == nil {
		return subsiteID, true, nil
	}
	return subsiteID, sub.ShowMainAnnouncements, nil
}

// FilterAndMergeVisibleAnnouncements filters main/other-subsite announcements and appends active announcements for the user's subsite.
func (s *SubsiteService) FilterAndMergeVisibleAnnouncements(ctx context.Context, userID int64, baseActive []Announcement, now time.Time) ([]Announcement, error) {
	if s == nil || s.repo == nil {
		return baseActive, nil
	}
	effectiveSubsiteID, showMain, err := s.ResolveEffectiveAnnouncementScope(ctx, userID)
	if err != nil {
		return nil, err
	}

	ids := make([]int64, 0, len(baseActive))
	for i := range baseActive {
		ids = append(ids, baseActive[i].ID)
	}
	subsiteMap, err := s.repo.GetAnnouncementSubsiteMap(ctx, ids)
	if err != nil {
		return nil, err
	}

	out := make([]Announcement, 0, len(baseActive))
	seen := make(map[int64]struct{}, len(baseActive))
	for i := range baseActive {
		a := baseActive[i]
		annSubsiteID := subsiteMap[a.ID]
		if annSubsiteID == 0 {
			scope := a.Targeting.EffectiveSiteScope()
			if effectiveSubsiteID == 0 {
				if scope == "subsite_only" {
					continue
				}
			} else {
				if !showMain || (scope != "all" && scope != "subsite_only") {
					continue
				}
			}
		} else if annSubsiteID != effectiveSubsiteID {
			continue
		}
		out = append(out, a)
		seen[a.ID] = struct{}{}
	}

	if effectiveSubsiteID > 0 {
		subAnns, err := s.repo.ListActiveSubsiteAnnouncements(ctx, effectiveSubsiteID, now)
		if err != nil {
			return nil, err
		}
		for i := range subAnns {
			a := subAnns[i]
			if _, ok := seen[a.ID]; ok {
				continue
			}
			out = append(out, a)
			seen[a.ID] = struct{}{}
		}
	}
	return out, nil
}

type subsiteAnnouncementScopeReader interface {
	GetAnnouncementScopeInfo(ctx context.Context, id int64) (*int64, string, error)
}

// CanUserViewAnnouncement checks whether an announcement is visible under the caller's subsite scope.
func (s *SubsiteService) CanUserViewAnnouncement(ctx context.Context, userID, announcementID int64) (bool, error) {
	if s == nil || s.repo == nil {
		return true, nil
	}
	effectiveSubsiteID, showMain, err := s.ResolveEffectiveAnnouncementScope(ctx, userID)
	if err != nil {
		return false, err
	}
	var annSubsiteID *int64
	scope := "main_only"
	if sr, ok := s.repo.(subsiteAnnouncementScopeReader); ok {
		annSubsiteID, scope, err = sr.GetAnnouncementScopeInfo(ctx, announcementID)
	} else {
		annSubsiteID, err = s.repo.GetAnnouncementSubsiteID(ctx, announcementID)
	}
	if err != nil {
		return false, err
	}
	if annSubsiteID == nil || *annSubsiteID <= 0 {
		if effectiveSubsiteID == 0 {
			return scope != "subsite_only", nil
		}
		return showMain && (scope == "all" || scope == "subsite_only"), nil
	}
	return effectiveSubsiteID > 0 && *annSubsiteID == effectiveSubsiteID, nil
}

func (s *SubsiteService) ListSubsiteAnnouncements(
	ctx context.Context,
	subsiteID int64,
	status, search string,
	params pagination.PaginationParams,
) ([]Announcement, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, nil, ErrSubsiteNotFound
	}
	return s.repo.ListSubsiteAnnouncements(ctx, subsiteID, strings.TrimSpace(status), strings.TrimSpace(search), params)
}

func sanitizeAndValidateSubsiteAnnouncementInput(input SubsiteAnnouncementInput) (title, content, status, notifyMode string, startsAt, endsAt *time.Time, err error) {
	title = SanitizeSubsitePlainText(input.Title, 160)
	if title == "" {
		return "", "", "", "", nil, nil, ErrAnnouncementInvalidTitle
	}
	content = strings.TrimSpace(input.Content)
	if content == "" || len(content) > 20000 {
		return "", "", "", "", nil, nil, ErrAnnouncementContentRequired
	}
	status = strings.TrimSpace(input.Status)
	if status == "" {
		status = AnnouncementStatusDraft
	}
	switch status {
	case AnnouncementStatusDraft, AnnouncementStatusActive, AnnouncementStatusArchived:
	default:
		return "", "", "", "", nil, nil, ErrAnnouncementInvalidStatus
	}
	notifyMode = strings.TrimSpace(input.NotifyMode)
	if notifyMode == "" {
		notifyMode = AnnouncementNotifyModeSilent
	}
	switch notifyMode {
	case AnnouncementNotifyModeSilent, AnnouncementNotifyModePopup:
	default:
		return "", "", "", "", nil, nil, ErrAnnouncementInvalidNotifyMode
	}
	if input.StartsAt != nil {
		t := input.StartsAt.UTC()
		startsAt = &t
	}
	if input.EndsAt != nil {
		t := input.EndsAt.UTC()
		endsAt = &t
	}
	if startsAt != nil && endsAt != nil && !startsAt.Before(*endsAt) {
		return "", "", "", "", nil, nil, ErrAnnouncementInvalidSchedule
	}
	return title, content, status, notifyMode, startsAt, endsAt, nil
}

func (s *SubsiteService) CreateSubsiteAnnouncement(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	input SubsiteAnnouncementInput,
	ip string,
) (*Announcement, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, ErrSubsiteInactive
	}
	title, content, status, notifyMode, startsAt, endsAt, err := sanitizeAndValidateSubsiteAnnouncementInput(input)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	actorPtr := actorID
	a := &Announcement{
		Title:      title,
		Content:    content,
		Status:     status,
		NotifyMode: notifyMode,
		StartsAt:   startsAt,
		EndsAt:     endsAt,
		CreatedBy:  &actorPtr,
		UpdatedBy:  &actorPtr,
		CreatedAt:  now,
		UpdatedAt:  now,
	}
	if err := s.repo.CreateSubsiteAnnouncement(ctx, subsite.ID, a); err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.announcement.create", "announcement", fmt.Sprintf("%d", a.ID), map[string]any{
		"title":       a.Title,
		"status":      a.Status,
		"notify_mode": a.NotifyMode,
	}, ip)
	return a, nil
}

func (s *SubsiteService) UpdateSubsiteAnnouncement(
	ctx context.Context,
	subsite *Subsite,
	actorID, announcementID int64,
	input SubsiteAnnouncementInput,
	ip string,
) (*Announcement, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, ErrSubsiteInactive
	}
	if announcementID <= 0 {
		return nil, ErrSubsiteAnnouncementNotFound
	}
	title, content, status, notifyMode, startsAt, endsAt, err := sanitizeAndValidateSubsiteAnnouncementInput(input)
	if err != nil {
		return nil, err
	}
	actorPtr := actorID
	a := &Announcement{
		ID:         announcementID,
		Title:      title,
		Content:    content,
		Status:     status,
		NotifyMode: notifyMode,
		StartsAt:   startsAt,
		EndsAt:     endsAt,
		UpdatedBy:  &actorPtr,
		UpdatedAt:  time.Now().UTC(),
	}
	if err := s.repo.UpdateSubsiteAnnouncement(ctx, subsite.ID, a); err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.announcement.update", "announcement", fmt.Sprintf("%d", announcementID), map[string]any{
		"title":       a.Title,
		"status":      a.Status,
		"notify_mode": a.NotifyMode,
	}, ip)
	return a, nil
}

func (s *SubsiteService) DeleteSubsiteAnnouncement(ctx context.Context, subsite *Subsite, actorID, announcementID int64, ip string) error {
	if s == nil || s.repo == nil || subsite == nil {
		return ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return ErrSubsiteInactive
	}
	if announcementID <= 0 {
		return ErrSubsiteAnnouncementNotFound
	}
	if err := s.repo.DeleteSubsiteAnnouncement(ctx, subsite.ID, announcementID); err != nil {
		return err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.announcement.delete", "announcement", fmt.Sprintf("%d", announcementID), map[string]any{}, ip)
	return nil
}

// --- M3: Subsite Redeem Codes ---

// ValidateRedeemCodeForUser enforces bidirectional tenant isolation on user-submitted redeem codes:
//  1. Subsite-scoped codes (codeSubsiteID > 0) can only be redeemed by downstream users of that subsite.
//  2. Main-site codes (codeSubsiteID == nil) cannot be redeemed by subsite downstream users (P0-6),
//     preventing main-site free balance/subscription codes from leaking into subsite billing & commissions.
//
// Note: Online payment callback credits write PAY-* rows directly and never pass through this user redeem path.
func (s *SubsiteService) ValidateRedeemCodeForUser(ctx context.Context, codeID, userID int64) (*int64, error) {
	if s == nil || s.repo == nil || codeID <= 0 {
		return nil, nil
	}
	codeSubsiteID, err := s.repo.GetRedeemCodeSubsiteID(ctx, codeID)
	if err != nil {
		return nil, err
	}
	userSubsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return codeSubsiteID, err
	}
	if codeSubsiteID == nil || *codeSubsiteID <= 0 {
		if userSubsiteID > 0 {
			return nil, ErrSubsiteRedeemCodeMismatch
		}
		return nil, nil
	}
	if userSubsiteID <= 0 || userSubsiteID != *codeSubsiteID {
		return codeSubsiteID, ErrSubsiteRedeemCodeMismatch
	}
	sub, err := s.repo.GetSubsiteByID(ctx, *codeSubsiteID)
	if err != nil {
		if errors.Is(err, ErrSubsiteNotFound) {
			return codeSubsiteID, ErrSubsiteInactive
		}
		return codeSubsiteID, err
	}
	if sub == nil || sub.Status != SubsiteStatusActive {
		return codeSubsiteID, ErrSubsiteInactive
	}
	return codeSubsiteID, nil
}

// ValidateSubsiteBonusRedeemAllowed ensures a subsite bonus code can only be redeemed
// when the owning subsite is active and still has self-operated capability enabled.
func (s *SubsiteService) ValidateSubsiteBonusRedeemAllowed(ctx context.Context, subsiteID int64) error {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return ErrSubsiteInactive
	}
	sub, err := s.repo.GetSubsiteByID(ctx, subsiteID)
	if err != nil {
		return err
	}
	if sub == nil || sub.Status != SubsiteStatusActive {
		return ErrSubsiteInactive
	}
	if !sub.SelfOperatedEnabled {
		return ErrSubsiteSelfOperatedDisabled
	}
	return nil
}

func (s *SubsiteService) ListSubsiteRedeemCodes(
	ctx context.Context,
	subsiteID int64,
	status, search string,
	params pagination.PaginationParams,
) ([]SubsiteRedeemCodeItem, *SubsiteRedeemCodeSummary, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, nil, nil, ErrSubsiteNotFound
	}
	return s.repo.ListSubsiteRedeemCodes(ctx, subsiteID, strings.TrimSpace(status), strings.TrimSpace(search), params)
}

func generatePrefixedSubsiteRedeemCode(prefix string) (string, error) {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	raw := strings.ToUpper(hex.EncodeToString(buf))
	return fmt.Sprintf("%s%s-%s-%s-%s", prefix, raw[0:6], raw[6:12], raw[12:18], raw[18:24]), nil
}

func (s *SubsiteService) IssueSubsiteRedeemCodes(
	ctx context.Context,
	subsite *Subsite,
	actorID int64,
	input SubsiteRedeemIssueInput,
	ip string,
) (*SubsiteRedeemIssueResult, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, ErrSubsiteInactive
	}
	if input.Count < 1 || input.Count > 100 {
		return nil, ErrSubsiteInvalidInput
	}
	unitValue := QuantizeUsageBillingAmount(input.Value)
	if unitValue < 0.01 || unitValue > 10000 {
		return nil, ErrSubsiteInvalidInput
	}
	totalCost := QuantizeUsageBillingAmount(unitValue * float64(input.Count))
	if totalCost <= 0 || totalCost > 100000 {
		return nil, ErrSubsiteInvalidInput
	}
	if input.ExpiresInDays < 0 || input.ExpiresInDays > 3650 {
		return nil, ErrSubsiteInvalidInput
	}
	fundingSource := strings.TrimSpace(input.FundingSource)
	var prefix string
	switch fundingSource {
	case SubsiteRedeemFundingWallet:
		prefix = SubsiteRedeemPrefixWallet
		// Release any matured frozen commissions before checking available commission.
		_, _, _ = s.repo.ThawDueCommissionsAtomic(ctx, subsite.ID)
	case SubsiteRedeemFundingBalance:
		prefix = SubsiteRedeemPrefixBalance
	default:
		return nil, ErrSubsiteInvalidInput
	}

	var expiresAt *time.Time
	if input.ExpiresInDays > 0 {
		t := time.Now().UTC().Add(time.Duration(input.ExpiresInDays) * 24 * time.Hour)
		expiresAt = &t
	}
	cleanNotes := SanitizeSubsitePlainText(input.Notes, 200)
	now := time.Now().UTC()
	codes := make([]RedeemCode, 0, input.Count)
	for i := 0; i < input.Count; i++ {
		codeStr, err := generatePrefixedSubsiteRedeemCode(prefix)
		if err != nil {
			return nil, err
		}
		codes = append(codes, RedeemCode{
			Code:      codeStr,
			Type:      RedeemTypeBalance,
			Value:     unitValue,
			Status:    StatusUnused,
			Notes:     cleanNotes,
			ExpiresAt: expiresAt,
			CreatedAt: now,
		})
	}

	refID := resolveSubsiteIdempotencyRef(ctx, fmt.Sprintf("redeem_issue:%d", subsite.ID))
	wallet, items, err := s.repo.IssueSubsiteRedeemCodesAtomic(
		ctx,
		subsite.ID,
		subsite.OwnerUserID,
		fundingSource,
		codes,
		totalCost,
		refID,
		cleanNotes,
	)
	if err != nil {
		return nil, err
	}
	if fundingSource == SubsiteRedeemFundingBalance {
		s.invalidateUserBalanceAndAuthCache(ctx, subsite.OwnerUserID)
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.redeem.issue", "redeem_batch", refID, map[string]any{
		"count":          input.Count,
		"unit_value":     unitValue,
		"total_cost":     totalCost,
		"funding_source": fundingSource,
	}, ip)
	return &SubsiteRedeemIssueResult{
		Codes:  items,
		Wallet: wallet,
	}, nil
}

func (s *SubsiteService) RevokeSubsiteRedeemCode(
	ctx context.Context,
	subsite *Subsite,
	actorID, codeID int64,
	ip string,
) (*SubsiteRedeemCodeItem, *SubsiteWallet, string, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, nil, "", ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, nil, "", ErrSubsiteInactive
	}
	if codeID <= 0 {
		return nil, nil, "", ErrSubsiteRedeemCodeNotFound
	}
	item, wallet, fundingSource, err := s.repo.RevokeSubsiteRedeemCodeAtomic(ctx, subsite.ID, subsite.OwnerUserID, codeID)
	if err != nil {
		return nil, nil, "", err
	}
	if fundingSource == SubsiteRedeemFundingBalance {
		s.invalidateUserBalanceAndAuthCache(ctx, subsite.OwnerUserID)
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.redeem.revoke", "redeem_code", fmt.Sprintf("%d", codeID), map[string]any{
		"code":           item.Code,
		"value":          item.Value,
		"funding_source": fundingSource,
	}, ip)
	return item, wallet, fundingSource, nil
}

// --- M3: Payment Orders Attribution, Rebate & Refund Reversal ---

// BindPaymentOrderSubsite attaches payment_orders.subsite_id on order creation.
// Strictly trusts the user's authoritative DB subsite_id rather than request Host.
func (s *SubsiteService) BindPaymentOrderSubsite(ctx context.Context, orderID, userID int64) (int64, error) {
	if s == nil || s.repo == nil || orderID <= 0 || userID <= 0 {
		return 0, nil
	}
	targetSubsiteID, err := s.GetUserSubsiteID(ctx, userID)
	if err != nil {
		return 0, err
	}
	if targetSubsiteID <= 0 {
		return 0, nil
	}
	if _, err := s.repo.BindPaymentOrderSubsiteIfEmpty(ctx, orderID, targetSubsiteID); err != nil {
		return 0, err
	}
	return targetSubsiteID, nil
}

func (s *SubsiteService) resolveOrderSubsiteID(ctx context.Context, orderID, userID int64) (int64, error) {
	if orderID > 0 {
		sid, err := s.repo.GetPaymentOrderSubsiteID(ctx, orderID)
		if err == nil && sid != nil && *sid > 0 {
			return *sid, nil
		}
	}
	if userID > 0 {
		sid, err := s.GetUserSubsiteID(ctx, userID)
		if err == nil && sid > 0 {
			return sid, nil
		}
	}
	return 0, nil
}

// RecordSubsiteRechargeStats updates hourly/daily subsite recharge volume on first completion.
func (s *SubsiteService) RecordSubsiteRechargeStats(ctx context.Context, orderID, userID int64, amount float64) error {
	if s == nil || s.repo == nil || amount <= 0 {
		return nil
	}
	subsiteID, err := s.resolveOrderSubsiteID(ctx, orderID, userID)
	if err != nil || subsiteID <= 0 {
		return err
	}
	cleanAmt := QuantizeUsageBillingAmount(amount)
	if cleanAmt <= 0 {
		return nil
	}
	return s.repo.RecordSubsiteRechargeStatsAtomic(ctx, orderID, subsiteID, cleanAmt)
}

// RecordOrderRebateIfApplicable handles subsite recharge rebates and suppresses duplicate main-site affiliate rebates.
// Returns handledBySubsite=true whenever the order belongs to any subsite (including spread_only subsites).
func (s *SubsiteService) RecordOrderRebateIfApplicable(ctx context.Context, orderID, userID int64, baseAmount float64) (bool, float64, error) {
	if s == nil || s.repo == nil || orderID <= 0 {
		return false, 0, nil
	}
	subsiteID, err := s.resolveOrderSubsiteID(ctx, orderID, userID)
	if err != nil {
		return false, 0, err
	}
	if subsiteID <= 0 {
		return false, 0, nil
	}
	if baseAmount <= 0 {
		return true, 0, nil
	}
	sub, err := s.repo.GetSubsiteByID(ctx, subsiteID)
	if err != nil {
		return true, 0, err
	}
	if sub == nil || sub.Status != SubsiteStatusActive || sub.RebateMode != SubsiteRebateModeHybrid || !sub.IsInviteRebateEnabled() {
		return true, 0, nil
	}
	ratePercent := s.EffectiveInviteRebateRatePercent(ctx, sub)
	rebateAmount := QuantizeUsageBillingAmount(baseAmount * ratePercent / 100.0)
	if rebateAmount <= 0 {
		return true, 0, nil
	}
	note := fmt.Sprintf("order #%d recharge rebate (%.2f%%)", orderID, ratePercent)
	if _, err := s.repo.RecordOrderInviteRebateAtomic(ctx, sub.ID, orderID, userID, QuantizeUsageBillingAmount(baseAmount), rebateAmount, sub.CommissionFreezeDays, note); err != nil {
		return true, 0, err
	}
	return true, rebateAmount, nil
}

// EffectiveInviteRebateRatePercent returns the effective recharge rebate percent (0-100)
// for a hybrid subsite with invite rebate enabled, or 0 otherwise.
func (s *SubsiteService) EffectiveInviteRebateRatePercent(ctx context.Context, sub *Subsite) float64 {
	if s == nil || sub == nil || sub.Status != SubsiteStatusActive ||
		sub.RebateMode != SubsiteRebateModeHybrid ||
		NormalizeSubsitePaymentMode(sub.PaymentMode) == SubsitePaymentModeRedeemOnly ||
		!sub.IsInviteRebateEnabled() {
		return 0
	}
	var ratePercent float64
	if sub.InviteRebateRatePercent != nil {
		ratePercent = *sub.InviteRebateRatePercent
	} else if s.settingService != nil {
		ratePercent = s.settingService.GetAffiliateRebateRatePercent(ctx)
	}
	if ratePercent < 0 {
		return 0
	}
	if ratePercent > 100 {
		return 100
	}
	return ratePercent
}

// HandleOrderRefunded reverses subsite invite rebates proportionally when a subsite order is refunded.
func (s *SubsiteService) HandleOrderRefunded(ctx context.Context, orderID, userID int64, orderAmount, refundAmount float64, reason string) error {
	if s == nil || s.repo == nil || orderID <= 0 || orderAmount <= 0 || refundAmount <= 0 {
		return nil
	}
	subsiteID, reversed, err := s.repo.ReverseOrderRebateOnRefundAtomic(ctx, orderID, orderAmount, refundAmount, SanitizeSubsitePlainText(reason, 200))
	if err != nil {
		logger.LegacyPrintf("service.subsite", "HandleOrderRefunded failed: order=%d err=%v", orderID, err)
		return err
	}
	if subsiteID > 0 && reversed > 0 {
		s.recordAudit(ctx, subsiteID, userID, "system.order.rebate_reversal", "payment_order", fmt.Sprintf("%d", orderID), map[string]any{
			"order_amount":    orderAmount,
			"refund_amount":   refundAmount,
			"reversed_amount": reversed,
		}, "")
	}
	return nil
}

func (s *SubsiteService) ListSubsiteOrders(
	ctx context.Context,
	subsiteID int64,
	status, search string,
	params pagination.PaginationParams,
) ([]SubsiteOrderItem, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, nil, ErrSubsiteNotFound
	}
	return s.repo.ListSubsiteOrders(ctx, subsiteID, strings.TrimSpace(status), strings.TrimSpace(search), params)
}

// --- M4: Sub-User Direct Balance Transfer & Admin Wallet Adjust ---

func (s *SubsiteService) TransferCommissionToSubUser(
	ctx context.Context,
	subsite *Subsite,
	actorID, targetUserID int64,
	amount float64,
	note, ip string,
) (*SubsiteWallet, float64, error) {
	wallet, newTargetBalance, _, err := s.TransferToSubUser(ctx, subsite, actorID, targetUserID, amount, SubsiteRedeemFundingWallet, note, ip)
	return wallet, newTargetBalance, err
}

func (s *SubsiteService) TransferToSubUser(
	ctx context.Context,
	subsite *Subsite,
	actorID, targetUserID int64,
	amount float64,
	fundingSource, note, ip string,
) (*SubsiteWallet, float64, *float64, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, 0, nil, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, 0, nil, ErrSubsiteInactive
	}
	if targetUserID <= 0 || targetUserID == subsite.OwnerUserID {
		return nil, 0, nil, ErrSubsiteTargetUserNotFound
	}
	cleanAmt := QuantizeUsageBillingAmount(amount)
	if cleanAmt < 0.01 || cleanAmt > SubsiteMaxMonetaryAmount {
		return nil, 0, nil, ErrSubsiteInvalidInput
	}

	source := strings.ToLower(strings.TrimSpace(fundingSource))
	if source == "" {
		source = SubsiteRedeemFundingWallet
	}
	if source != SubsiteRedeemFundingWallet && source != SubsiteRedeemFundingBalance {
		return nil, 0, nil, ErrSubsiteInvalidInput
	}

	refID := resolveSubsiteIdempotencyRef(ctx, fmt.Sprintf("sub_transfer:%d:%d", subsite.ID, targetUserID))
	cleanNote := SanitizeSubsitePlainText(note, 300)

	var (
		wallet           *SubsiteWallet
		newTargetBalance float64
		newOwnerBalance  *float64
		err              error
	)

	if source == SubsiteRedeemFundingBalance {
		var ownerBal float64
		wallet, newTargetBalance, ownerBal, err = s.repo.TransferBalanceToSubUserAtomic(
			ctx,
			subsite.ID,
			subsite.OwnerUserID,
			targetUserID,
			cleanAmt,
			refID,
			cleanNote,
		)
		if err == nil {
			newOwnerBalance = &ownerBal
		}
	} else {
		_, _, _ = s.repo.ThawDueCommissionsAtomic(ctx, subsite.ID)
		wallet, newTargetBalance, err = s.repo.TransferCommissionToSubUserAtomic(
			ctx,
			subsite.ID,
			subsite.OwnerUserID,
			targetUserID,
			cleanAmt,
			subsite.DailyTransferLimit,
			refID,
			cleanNote,
		)
	}
	if err != nil {
		return nil, 0, nil, err
	}
	s.invalidateUserBalanceAndAuthCache(ctx, targetUserID)
	if source == SubsiteRedeemFundingBalance {
		s.invalidateUserBalanceAndAuthCache(ctx, subsite.OwnerUserID)
	}
	auditPayload := map[string]any{
		"amount":             cleanAmt,
		"funding_source":     source,
		"new_target_balance": newTargetBalance,
		"note":               cleanNote,
	}
	if newOwnerBalance != nil {
		auditPayload["new_owner_balance"] = *newOwnerBalance
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.commission.transfer_to_sub_user", "user", fmt.Sprintf("%d", targetUserID), auditPayload, ip)
	return wallet, newTargetBalance, newOwnerBalance, nil
}

func (s *SubsiteService) AdminAdjustSubsiteWallet(
	ctx context.Context,
	subsiteID, adminID int64,
	input SubsiteWalletAdjustInput,
	ip string,
) (*SubsiteWallet, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, ErrSubsiteNotFound
	}
	action := strings.TrimSpace(input.Action)
	switch action {
	case SubsiteWalletAdjustCreditAvailable,
		SubsiteWalletAdjustDebitAvailable,
		SubsiteWalletAdjustDebitFrozen,
		SubsiteWalletAdjustAddDebt,
		SubsiteWalletAdjustClearDebt:
	default:
		return nil, ErrSubsiteInvalidInput
	}
	cleanAmt := QuantizeUsageBillingAmount(input.Amount)
	if cleanAmt < 0.01 || cleanAmt > SubsiteMaxMonetaryAmount {
		return nil, ErrSubsiteInvalidInput
	}
	cleanNote := SanitizeSubsitePlainText(input.Note, 300)
	if cleanNote == "" {
		return nil, ErrSubsiteInvalidInput
	}

	refID := resolveSubsiteIdempotencyRef(ctx, fmt.Sprintf("admin_adjust:%d", subsiteID))
	wallet, err := s.repo.AdminAdjustSubsiteWalletAtomic(ctx, subsiteID, action, cleanAmt, refID, cleanNote)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsiteID, adminID, "admin.wallet.adjust", "wallet", fmt.Sprintf("%d", subsiteID), map[string]any{
		"action": action,
		"amount": cleanAmt,
		"note":   cleanNote,
	}, ip)
	return wallet, nil
}
