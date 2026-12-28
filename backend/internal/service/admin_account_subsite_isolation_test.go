package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

type mainSubsiteIsoAccountRepo struct {
	AccountRepository
	accounts       map[int64]*Account
	bulkUpdatedIDs []int64
	deletedIDs     []int64
	extraUpdated   []int64
}

func (r *mainSubsiteIsoAccountRepo) GetByID(_ context.Context, id int64) (*Account, error) {
	if a, ok := r.accounts[id]; ok {
		cp := *a
		return &cp, nil
	}
	return nil, ErrAccountNotFound
}

func (r *mainSubsiteIsoAccountRepo) GetByIDs(_ context.Context, ids []int64) ([]*Account, error) {
	out := make([]*Account, 0, len(ids))
	for _, id := range ids {
		if a, ok := r.accounts[id]; ok {
			cp := *a
			out = append(out, &cp)
		}
	}
	return out, nil
}

func (r *mainSubsiteIsoAccountRepo) Delete(_ context.Context, id int64) error {
	r.deletedIDs = append(r.deletedIDs, id)
	return nil
}

func (r *mainSubsiteIsoAccountRepo) ListShadowsByParent(_ context.Context, _ int64) ([]*Account, error) {
	return nil, nil
}

func (r *mainSubsiteIsoAccountRepo) UpdateExtra(_ context.Context, id int64, _ map[string]any) error {
	r.extraUpdated = append(r.extraUpdated, id)
	return nil
}

func (r *mainSubsiteIsoAccountRepo) BulkUpdate(_ context.Context, ids []int64, _ AccountBulkUpdate) (int64, error) {
	r.bulkUpdatedIDs = append(r.bulkUpdatedIDs, ids...)
	return int64(len(ids)), nil
}

func TestAdminAccountService_IsolatesSubsiteSelfOperatedAccounts(t *testing.T) {
	subID := int64(7)
	repo := &mainSubsiteIsoAccountRepo{
		accounts: map[int64]*Account{
			100: {ID: 100, Name: "Main-1", Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive},
			200: {ID: 200, Name: "Subsite-1", Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, SubsiteID: &subID},
		},
	}
	svc := &adminServiceImpl{accountRepo: repo}
	ctx := context.Background()

	// GetAccount rejects subsite account and returns main-site account.
	gotMain, err := svc.GetAccount(ctx, 100)
	require.NoError(t, err)
	require.Equal(t, int64(100), gotMain.ID)

	_, err = svc.GetAccount(ctx, 200)
	require.ErrorIs(t, err, ErrAccountNotFound)

	// GetAccountsByIDs filters out subsite accounts.
	batch, err := svc.GetAccountsByIDs(ctx, []int64{100, 200})
	require.NoError(t, err)
	require.Len(t, batch, 1)
	require.Equal(t, int64(100), batch[0].ID)

	// Single-account mutations reject subsite accounts.
	_, err = svc.UpdateAccount(ctx, 200, &UpdateAccountInput{Name: "hack"})
	require.ErrorIs(t, err, ErrAccountNotFound)

	err = svc.UpdateAccountExtra(ctx, 200, map[string]any{"k": "v"})
	require.ErrorIs(t, err, ErrAccountNotFound)
	require.Empty(t, repo.extraUpdated)

	err = svc.DeleteAccount(ctx, 200)
	require.ErrorIs(t, err, ErrAccountNotFound)
	require.Empty(t, repo.deletedIDs)

	_, err = svc.ClearAccountError(ctx, 200)
	require.ErrorIs(t, err, ErrAccountNotFound)

	err = svc.SetAccountError(ctx, 200, "err")
	require.ErrorIs(t, err, ErrAccountNotFound)

	_, err = svc.SetAccountSchedulable(ctx, 200, false)
	require.ErrorIs(t, err, ErrAccountNotFound)

	err = svc.ResetAccountQuota(ctx, 200)
	require.ErrorIs(t, err, ErrAccountNotFound)

	// BulkUpdateAccounts excludes subsite accounts into FailedIDs and only mutates main-site accounts.
	prio := 5
	res, err := svc.BulkUpdateAccounts(ctx, &BulkUpdateAccountsInput{
		AccountIDs: []int64{100, 200},
		Priority:   &prio,
	})
	require.NoError(t, err)
	require.Equal(t, []int64{100}, repo.bulkUpdatedIDs)
	require.Contains(t, res.FailedIDs, int64(200))
	require.Equal(t, 1, res.Failed)
}
