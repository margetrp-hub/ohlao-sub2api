package service

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

type affiliatePageTestRepo struct {
	AffiliateRepository
	filter AffiliateRecordFilter
	err    error
}

func (r *affiliatePageTestRepo) ListAffiliateRebatePage(_ context.Context, f AffiliateRecordFilter) (*AffiliateRebatePage, error) {
	r.filter = f
	if r.err != nil {
		return nil, r.err
	}
	id := int64(8)
	return &AffiliateRebatePage{Total: 45, TotalRebate: 90.75, Items: []AffiliateRebateRecord{{LedgerID: 1, InviterID: 42, InviterEmail: "private@example.invalid", InviteeEmail: "invitee@example.invalid", OrderID: &id, OutTradeNo: "private-order", RebateAmount: 2}}}, nil
}
func TestAffiliateUserRebatesOwnershipAndProjection(t *testing.T) {
	repo := &affiliatePageTestRepo{}
	svc := NewAffiliateService(repo, nil, nil, nil)
	foreign := int64(999)
	page, err := svc.ListUserRebateRecords(context.Background(), 42, AffiliateRecordFilter{InviterID: &foreign, Search: "other", Page: 2, PageSize: 20})
	require.NoError(t, err)
	require.EqualValues(t, 42, *repo.filter.InviterID)
	require.Empty(t, repo.filter.Search)
	require.Equal(t, 3, page.Pages)
	require.Equal(t, 2, page.Page)
	require.EqualValues(t, 90.75, page.TotalRebate)
	raw, err := json.Marshal(page)
	require.NoError(t, err)
	require.NotContains(t, string(raw), "private")
	require.NotContains(t, string(raw), "invitee@example.invalid")
	require.Equal(t, maskEmail("invitee@example.invalid"), page.Items[0].InviteeEmail)
	require.NotContains(t, string(raw), "inviter_id")
	require.Equal(t, "order", page.Items[0].Source)
	require.Equal(t, "USD", page.Currency)
	repo.err = errors.New("offline")
	_, err = svc.ListUserRebateRecords(context.Background(), 42, AffiliateRecordFilter{})
	require.ErrorContains(t, err, "offline")
	repo.err = nil
	_, err = svc.ListUserRebateRecords(context.Background(), 0, AffiliateRecordFilter{})
	require.Error(t, err)
}
func TestAffiliateRecordDateRange(t *testing.T) {
	from, to, err := ParseAffiliateRecordDates("2026-11-10", "2026-11-10", "Asia/Shanghai")
	require.NoError(t, err)
	require.Equal(t, "2026-11-09T16:00:00Z", from.UTC().Format(time.RFC3339))
	require.Equal(t, 24*time.Hour-time.Nanosecond, to.Sub(*from))
	for _, pair := range [][2]string{{"bad", ""}, {"2026-11-11", "2026-11-10"}, {"", "2026-02-30"}} {
		_, _, err = ParseAffiliateRecordDates(pair[0], pair[1], "UTC")
		require.Error(t, err)
	}
}
