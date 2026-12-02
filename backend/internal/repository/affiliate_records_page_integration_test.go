//go:build integration

package repository

import (
	"context"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestAffiliateRebatePageFilteredTotalsAndOwnership(t *testing.T) {
	tx := testEntTx(t)
	ctx := dbent.NewTxContext(context.Background(), tx)
	client := tx.Client()
	repo := NewAffiliateRepository(client, integrationDB)
	owner := mustCreateAffiliateWithdrawUser(t, client, "page-owner")
	other := mustCreateAffiliateWithdrawUser(t, client, "page-other")
	invitee := mustCreateAffiliateWithdrawUser(t, client, "page-invitee")
	now := time.Now().UTC().Truncate(time.Second)
	for _, row := range []struct {
		uid    int64
		amount float64
		at     time.Time
	}{{owner.ID, 1.25, now}, {owner.ID, 2.5, now.Add(-time.Minute)}, {owner.ID, 4, now.Add(-48 * time.Hour)}, {other.ID, 99, now}} {
		_, err := client.ExecContext(ctx, "INSERT INTO user_affiliate_ledger (user_id,source_user_id,action,amount,created_at) VALUES ($1,$2,'accrue',$3,$4)", row.uid, invitee.ID, row.amount, row.at)
		require.NoError(t, err)
	}
	start := now.Add(-time.Hour)
	filter := service.AffiliateRecordFilter{InviterID: &owner.ID, Search: invitee.Email, StartAt: &start, Page: 1, PageSize: 1, SortDesc: true}
	page, err := repo.ListAffiliateRebatePage(ctx, filter)
	require.NoError(t, err)
	require.EqualValues(t, 2, page.Total)
	require.InDelta(t, 3.75, page.TotalRebate, 1e-9)
	require.Len(t, page.Items, 1)
	require.InDelta(t, 1.25, page.Items[0].RebateAmount, 1e-9)
	filter.Page = 2
	page, err = repo.ListAffiliateRebatePage(ctx, filter)
	require.NoError(t, err)
	require.EqualValues(t, 2, page.Total)
	require.InDelta(t, 3.75, page.TotalRebate, 1e-9)
	require.InDelta(t, 2.5, page.Items[0].RebateAmount, 1e-9)
	filter.Page = 99
	page, err = repo.ListAffiliateRebatePage(ctx, filter)
	require.NoError(t, err)
	require.Empty(t, page.Items)
	require.EqualValues(t, 2, page.Total)
	filter.Search = "does-not-exist"
	page, err = repo.ListAffiliateRebatePage(ctx, filter)
	require.NoError(t, err)
	require.Empty(t, page.Items)
	require.Zero(t, page.Total)
	require.Zero(t, page.TotalRebate)
	filter.Search = invitee.Email
	filter.InviterID = nil
	filter.Page = 1
	page, err = repo.ListAffiliateRebatePage(ctx, filter)
	require.NoError(t, err)
	require.EqualValues(t, 3, page.Total)
	require.InDelta(t, 102.75, page.TotalRebate, 1e-9)
}
