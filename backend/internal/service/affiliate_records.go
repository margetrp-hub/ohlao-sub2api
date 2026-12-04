package service

import (
	"context"
	"math"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
)

// Totals and items are read from one database snapshot and use identical filters.
type AffiliateRebatePage struct {
	Items       []AffiliateRebateRecord `json:"items"`
	Total       int64                   `json:"total"`
	TotalRebate float64                 `json:"total_rebate"`
	Currency    string                  `json:"currency"`
	Page        int                     `json:"page"`
	PageSize    int                     `json:"page_size"`
	Pages       int                     `json:"pages"`
}

type UserAffiliateRebateRecord struct {
	LedgerID        int64      `json:"ledger_id"`
	InviteeEmail    string     `json:"invitee_email"`
	InviteeUsername string     `json:"invitee_username"`
	RebateAmount    float64    `json:"rebate_amount"`
	Source          string     `json:"source"`
	FrozenUntil     *time.Time `json:"frozen_until"`
	CreatedAt       time.Time  `json:"created_at"`
}

type UserAffiliateRebatePage struct {
	Items       []UserAffiliateRebateRecord `json:"items"`
	Total       int64                       `json:"total"`
	TotalRebate float64                     `json:"total_rebate"`
	Currency    string                      `json:"currency"`
	Page        int                         `json:"page"`
	PageSize    int                         `json:"page_size"`
	Pages       int                         `json:"pages"`
}

func (s *AffiliateService) AdminListRebatePage(ctx context.Context, filter AffiliateRecordFilter) (*AffiliateRebatePage, error) {
	if s == nil || s.repo == nil {
		return nil, infraerrors.ServiceUnavailable("SERVICE_UNAVAILABLE", "affiliate service unavailable")
	}
	filter = normalizeAffiliateRecordFilter(filter)
	result, err := s.repo.ListAffiliateRebatePage(ctx, filter)
	if err != nil {
		return nil, err
	}
	result.Page, result.PageSize, result.Currency = filter.Page, filter.PageSize, "USD"
	result.Pages = max(1, int(math.Ceil(float64(result.Total)/float64(filter.PageSize))))
	return result, nil
}

func (s *AffiliateService) ListUserRebateRecords(ctx context.Context, userID int64, filter AffiliateRecordFilter) (*UserAffiliateRebatePage, error) {
	if userID <= 0 {
		return nil, infraerrors.BadRequest("INVALID_USER", "invalid user")
	}
	// Ownership comes exclusively from the authenticated subject, never from query input.
	filter.InviterID, filter.Search, filter.SortBy, filter.SortDesc = &userID, "", "created_at", true
	page, err := s.AdminListRebatePage(ctx, filter)
	if err != nil {
		return nil, err
	}
	result := &UserAffiliateRebatePage{Items: make([]UserAffiliateRebateRecord, 0, len(page.Items)), Total: page.Total, TotalRebate: page.TotalRebate, Currency: page.Currency, Page: page.Page, PageSize: page.PageSize, Pages: page.Pages}
	for _, item := range page.Items {
		source := "other"
		if item.OrderID != nil {
			source = "order"
		}
		result.Items = append(result.Items, UserAffiliateRebateRecord{LedgerID: item.LedgerID, InviteeEmail: maskEmail(item.InviteeEmail), InviteeUsername: item.InviteeUsername, RebateAmount: item.RebateAmount, Source: source, FrozenUntil: item.FrozenUntil, CreatedAt: item.CreatedAt})
	}
	return result, nil
}

// Dates are inclusive in the selected local day; invalid ranges never silently widen a query.
func ParseAffiliateRecordDates(start, end, userTZ string) (*time.Time, *time.Time, error) {
	parse := func(raw string, last bool) (*time.Time, error) {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			return nil, nil
		}
		value, err := time.Parse(time.RFC3339, raw)
		if err != nil {
			value, err = timezone.ParseInUserLocation("2006-01-02", raw, userTZ)
			if err != nil {
				return nil, infraerrors.BadRequest("INVALID_DATE_RANGE", "invalid date range")
			}
			if last {
				value = value.AddDate(0, 0, 1).Add(-time.Nanosecond)
			}
		}
		return &value, nil
	}
	from, err := parse(start, false)
	if err != nil {
		return nil, nil, err
	}
	to, err := parse(end, true)
	if err != nil {
		return nil, nil, err
	}
	if from != nil && to != nil && from.After(*to) {
		return nil, nil, infraerrors.BadRequest("INVALID_DATE_RANGE", "start date must not exceed end date")
	}
	return from, to, nil
}
