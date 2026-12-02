//go:build unit

package service

import (
	"context"
	"errors"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestBatchImageMembershipHoldAndSettlementRecovery(t *testing.T) {
	ctx := context.Background()
	svc, repo, _, _, _ := newTestBatchImagePublicService(true)
	owner := testBatchImageOwner()
	owner.Membership = &MembershipTier{Level: 2, Discount: .8}
	result, err := svc.Submit(ctx, owner, validBatchImageSubmitRequest(), "member-once")
	require.NoError(t, err)
	job := repo.jobs[result.ID]
	require.Equal(t, .8, *job.MembershipDiscount)
	require.Equal(t, 2, *job.MembershipLevel)
	require.InDelta(t, .2, job.EstimatedCost, 1e-10)
	require.InDelta(t, .24, *job.HoldAmount, 1e-10)
	owner.Membership.Discount = .5
	require.Equal(t, .8, *job.MembershipDiscount)
	job.Status = BatchImageJobStatusSettling
	job.SuccessCount = 1
	job.FailCount = 1
	billing := &fakeBatchImageBillingRepo{err: errors.New("temporary timeout")}
	logs := &openAIRecordUsageLogRepoStub{}
	settlement := &BatchImageSettlementService{Repo: repo, BillingRepo: billing, Pricing: &fakeBatchImagePricingResolver{unitPrice: 9}, UsageLogRepo: logs}
	_, err = settlement.Settle(ctx, job.BatchID)
	require.ErrorIs(t, err, ErrBatchImageSettlementBillingFailed)
	require.Equal(t, BatchImageJobStatusSettling, job.Status)
	billing.err = nil
	done, err := settlement.Settle(ctx, job.BatchID)
	require.NoError(t, err)
	require.InDelta(t, .1, done.ActualCost, 1e-10)
	require.Equal(t, .8, *logs.lastLog.MembershipDiscount)
	require.Equal(t, 2, *logs.lastLog.MembershipLevel)
	count := len(billing.captures)
	again, err := settlement.Settle(ctx, job.BatchID)
	require.NoError(t, err)
	require.True(t, again.AlreadySettled)
	require.Len(t, billing.captures, count)
}
