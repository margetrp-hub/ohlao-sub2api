//go:build integration

package repository

import (
	"context"
	"fmt"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/Wei-Shaw/sub2api/migrations"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func TestUserConsumptionDurableBillingJourney(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	repo := NewUsageBillingRepository(client, integrationDB)
	user := mustCreateUser(t, client, &service.User{Email: uuid.NewString() + "@example.test", PasswordHash: "hash", Balance: 100})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: uuid.NewString(), Name: "consumption"})
	account := mustCreateAccount(t, client, &service.Account{Name: uuid.NewString(), Type: service.AccountTypeAPIKey})
	check := func(want float64) {
		t.Helper()
		var amount float64
		require.NoError(t, integrationDB.QueryRow(`SELECT COALESCE((SELECT amount FROM user_consumption_totals WHERE user_id=$1),0)`, user.ID).Scan(&amount))
		require.InDelta(t, want, amount, 1e-8)
	}
	log := func(request string, amount float64) {
		t.Helper()
		_, err := integrationDB.Exec(`INSERT INTO usage_logs(user_id,api_key_id,account_id,request_id,model,actual_cost) VALUES($1,$2,$3,$4,'test',$5)`, user.ID, key.ID, account.ID, request, amount)
		require.NoError(t, err)
	}
	cmd := &service.UsageBillingCommand{UserID: user.ID, APIKeyID: key.ID, RequestID: uuid.NewString(), BalanceCost: 12.5}
	result, err := repo.Apply(ctx, cmd)
	require.NoError(t, err)
	require.True(t, result.Applied)
	result, err = repo.Apply(ctx, cmd)
	require.NoError(t, err)
	require.False(t, result.Applied)
	log(cmd.RequestID, 12.5)
	check(12.5)
	// A simple-mode bill only updates key windows. A positive usage display is
	// not a balance/subscription charge and must not create membership credit.
	zero := &service.UsageBillingCommand{UserID: user.ID, APIKeyID: key.ID, RequestID: uuid.NewString(), APIKeyRateLimitCost: 8}
	_, err = repo.Apply(ctx, zero)
	require.NoError(t, err)
	log(zero.RequestID, 8)
	check(12.5)
	// Bootstrap overlapping live/legacy records is repeatable.
	log(uuid.NewString(), 3.25)
	backfill, err := migrations.FS.ReadFile("252_ohlao_user_consumption_backfill.sql")
	require.NoError(t, err)
	for i := 0; i < 2; i++ {
		_, err = integrationDB.Exec(string(backfill))
		require.NoError(t, err)
	}
	check(15.75)
	_, err = integrationDB.Exec(`DELETE FROM usage_logs WHERE user_id=$1`, user.ID)
	require.NoError(t, err)
	check(15.75)
	// A failed durable write rolls back the charge AND dedup claim; retry works.
	constraint := fmt.Sprintf("consumption_test_%d", user.ID)
	_, err = integrationDB.Exec(fmt.Sprintf("ALTER TABLE user_consumption_entries ADD CONSTRAINT %s CHECK(user_id <> %d OR amount <> 7)", constraint, user.ID))
	require.NoError(t, err)
	t.Cleanup(func() {
		_, _ = integrationDB.Exec("ALTER TABLE user_consumption_entries DROP CONSTRAINT IF EXISTS " + constraint)
	})
	fail := &service.UsageBillingCommand{UserID: user.ID, APIKeyID: key.ID, RequestID: uuid.NewString(), BalanceCost: 7}
	_, err = repo.Apply(ctx, fail)
	require.Error(t, err)
	check(15.75)
	var balance float64
	require.NoError(t, integrationDB.QueryRow(`SELECT balance FROM users WHERE id=$1`, user.ID).Scan(&balance))
	require.Equal(t, 87.5, balance)
	_, err = integrationDB.Exec("ALTER TABLE user_consumption_entries DROP CONSTRAINT " + constraint)
	require.NoError(t, err)
	_, err = repo.Apply(ctx, fail)
	require.NoError(t, err)
	check(22.75)
	// Freeze and release are not spending; capture counts only the settled cost.
	batch := uuid.NewString()
	hold := &service.BatchImageBalanceHoldCommand{UserID: user.ID, APIKeyID: key.ID, BatchID: batch, RequestID: service.BatchImageHoldRequestID(batch), HoldAmount: 10}
	_, err = repo.ReserveBatchImageBalance(ctx, hold)
	require.NoError(t, err)
	check(22.75)
	capture := &service.BatchImageBalanceHoldCommand{UserID: user.ID, APIKeyID: key.ID, BatchID: batch, RequestID: service.BatchImageCaptureRequestID(batch), HoldAmount: 10, ActualAmount: 4}
	_, err = repo.CaptureBatchImageBalance(ctx, capture)
	require.NoError(t, err)
	_, err = repo.CaptureBatchImageBalance(ctx, capture)
	require.NoError(t, err)
	check(26.75)
	batch = uuid.NewString()
	hold.BatchID = batch
	hold.RequestID = service.BatchImageHoldRequestID(batch)
	hold.RequestFingerprint = ""
	_, err = repo.ReserveBatchImageBalance(ctx, hold)
	require.NoError(t, err)
	release := &service.BatchImageBalanceHoldCommand{UserID: user.ID, APIKeyID: key.ID, BatchID: batch, RequestID: service.BatchImageReleaseRequestID(batch), HoldAmount: 10}
	_, err = repo.ReleaseBatchImageBalance(ctx, release)
	require.NoError(t, err)
	check(26.75)
	membership, err := service.NewUsageService(nil, nil, client, nil).GetUserMembership(ctx, user.ID)
	require.NoError(t, err)
	require.Equal(t, 26.75, membership.TotalConsumption)
	// Accounts/keys/logs can go away without erasing the member's spend.
	_, err = integrationDB.Exec(`DELETE FROM api_keys WHERE id=$1`, key.ID)
	require.NoError(t, err)
	check(26.75)
}
