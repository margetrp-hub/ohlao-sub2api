//go:build integration

package repository

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestMembershipPostgresPricingEvidenceAndIdempotency(t *testing.T) {
	ctx := context.Background()
	client := testEntClient(t)
	user := mustCreateUser(t, client, &service.User{Email: uuid.NewString() + "@example.test", Balance: 100, PasswordHash: "test"})
	t.Cleanup(func() {
		_, err := integrationDB.Exec(`DELETE FROM usage_logs WHERE user_id=$1`, user.ID)
		require.NoError(t, err)
		_, err = integrationDB.Exec(`DELETE FROM batch_image_jobs WHERE user_id=$1`, user.ID)
		require.NoError(t, err)
	})
	key := mustCreateApiKey(t, client, &service.APIKey{UserID: user.ID, Key: "sk-" + uuid.NewString(), Name: "membership"})
	account := mustCreateAccount(t, client, &service.Account{Name: uuid.NewString(), Type: service.AccountTypeAPIKey})
	usage := service.NewUsageService(nil, nil, client, nil)
	tiers, err := usage.GetMembershipTiers(ctx)
	require.NoError(t, err)
	require.Len(t, tiers, 6)
	for _, tier := range tiers {
		require.Equal(t, 1.0, tier.Discount)
	}
	tiers[0].Name = "自定义起点"
	for i := range tiers {
		tiers[i].Discount = .8
	}
	require.NoError(t, usage.SaveMembershipTiers(ctx, tiers))
	t.Cleanup(func() { _, _ = integrationDB.Exec(`DELETE FROM settings WHERE key='ohlao_membership_tiers'`) })
	member, err := usage.GetUserMembership(ctx, user.ID)
	require.NoError(t, err)
	require.Equal(t, .8, member.Tier.Discount)
	invalid := append([]service.MembershipTier(nil), tiers...)
	invalid[1].Threshold = 0
	require.Error(t, usage.SaveMembershipTiers(ctx, invalid))
	member, err = usage.GetUserMembership(ctx, user.ID)
	require.NoError(t, err)
	require.Equal(t, "自定义起点", member.Tier.Name)
	billed := NewUsageBillingRepository(client, integrationDB)
	req := uuid.NewString()
	cmd := &service.UsageBillingCommand{RequestID: req, UserID: user.ID, APIKeyID: key.ID, AccountID: account.ID, AccountType: service.AccountTypeAPIKey, BalanceCost: .8, APIKeyQuotaCost: .8, APIKeyRateLimitCost: .8}
	first, err := billed.Apply(ctx, cmd)
	require.NoError(t, err)
	require.True(t, first.Applied)
	replay, err := billed.Apply(ctx, cmd)
	require.NoError(t, err)
	require.False(t, replay.Applied)
	var balance, total float64
	require.NoError(t, integrationDB.QueryRow(`SELECT u.balance,t.amount FROM users u JOIN user_consumption_totals t ON t.user_id=u.id WHERE u.id=$1`, user.ID).Scan(&balance, &total))
	require.InDelta(t, 99.2, balance, 1e-8)
	require.InDelta(t, .8, total, 1e-8)
	discount, level := .8, 2
	upstream := 1.4
	repo := newUsageLogRepositoryWithSQL(client, integrationDB)
	for _, legacy := range []bool{false, true} {
		log := &service.UsageLog{UserID: user.ID, APIKeyID: key.ID, AccountID: account.ID, RequestID: uuid.NewString(), Model: "fixture", TotalCost: 1, ActualCost: .8, RateMultiplier: .8, AccountRateMultiplier: &upstream, MembershipDiscount: &discount, MembershipLevel: &level, CreatedAt: time.Now()}
		if legacy {
			log.MembershipDiscount = nil
			log.MembershipLevel = nil
		}
		inserted, err := repo.Create(ctx, log)
		require.NoError(t, err)
		require.True(t, inserted)
		stored, err := repo.GetByID(ctx, log.ID)
		require.NoError(t, err)
		require.Equal(t, log.MembershipDiscount, stored.MembershipDiscount)
		require.Equal(t, log.MembershipLevel, stored.MembershipLevel)
		require.Equal(t, upstream, *stored.AccountRateMultiplier)
	}
	batch := newBatchImageRepositoryWithSQL(integrationDB)
	job, err := batch.CreateBatchImageJob(ctx, service.CreateBatchImageJobParams{BatchID: "imgbatch_" + uuid.NewString(), UserID: user.ID, Provider: service.BatchImageProviderGeminiAPI, Model: "fixture", ItemCount: 1, MembershipDiscount: &discount, MembershipLevel: &level})
	require.NoError(t, err)
	stored, err := batch.GetBatchImageJobByBatchID(ctx, job.BatchID)
	require.NoError(t, err)
	require.Equal(t, .8, *stored.MembershipDiscount)
	require.Equal(t, 2, *stored.MembershipLevel)
}
