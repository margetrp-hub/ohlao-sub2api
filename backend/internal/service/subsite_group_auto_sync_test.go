package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

type autoSyncSubsiteRepoStub struct {
	SubsiteRepository
	subsites  map[int64]*Subsite
	groups    []DistributableGroupItem
	configs   map[int64]map[int64]SubsiteGroupConfigUpsertInput
	auditLogs []SubsiteAuditLog
}

func (r *autoSyncSubsiteRepoStub) ListAdminDistributableGroups(_ context.Context) ([]DistributableGroupItem, error) {
	return append([]DistributableGroupItem(nil), r.groups...), nil
}

func (r *autoSyncSubsiteRepoStub) UpdateSubsiteGroupAutoSyncRule(_ context.Context, subsiteID int64, rule SubsiteGroupAutoSyncRule) (*Subsite, error) {
	sub, ok := r.subsites[subsiteID]
	if !ok {
		return nil, ErrSubsiteNotFound
	}
	sub.GroupAutoSyncRule = NormalizeSubsiteGroupAutoSyncRule(rule)
	cp := *sub
	return &cp, nil
}

func (r *autoSyncSubsiteRepoStub) ListActiveAutoSyncSubsites(_ context.Context) ([]Subsite, error) {
	out := make([]Subsite, 0)
	for _, sub := range r.subsites {
		if sub.Status == SubsiteStatusActive && sub.GroupAutoSyncRule.Enabled {
			out = append(out, *sub)
		}
	}
	return out, nil
}

func (r *autoSyncSubsiteRepoStub) InsertSubsiteGroupConfigIfAbsent(_ context.Context, subsiteID, groupID int64, input SubsiteGroupConfigUpsertInput) (bool, error) {
	if r.configs == nil {
		r.configs = make(map[int64]map[int64]SubsiteGroupConfigUpsertInput)
	}
	if r.configs[subsiteID] == nil {
		r.configs[subsiteID] = make(map[int64]SubsiteGroupConfigUpsertInput)
	}
	if _, exists := r.configs[subsiteID][groupID]; exists {
		return false, nil
	}
	r.configs[subsiteID][groupID] = input
	return true, nil
}

func (r *autoSyncSubsiteRepoStub) CreateAuditLog(_ context.Context, entry *SubsiteAuditLog) error {
	if entry != nil {
		r.auditLogs = append(r.auditLogs, *entry)
	}
	return nil
}

func TestSubsiteGroupAutoSync_RuleApplyExistingAndNeverOverwrites(t *testing.T) {
	ctx := context.Background()
	sub1 := &Subsite{
		ID:             1,
		OwnerUserID:    10,
		Status:         SubsiteStatusActive,
		DiscountRate:   1.0,
		MaxMarkupRatio: 3.0,
	}
	repo := &autoSyncSubsiteRepoStub{
		subsites: map[int64]*Subsite{1: sub1},
		groups: []DistributableGroupItem{
			{ID: 101, Name: "ExistingDisabled", RateMultiplier: 0.10, EffectiveBaseRate: 0.10, SubsiteDistributable: true},
			{ID: 102, Name: "NewPercentFollow", RateMultiplier: 0.20, EffectiveBaseRate: 0.20, SubsiteDistributable: true},
			{ID: 103, Name: "NotDistributable", RateMultiplier: 0.30, EffectiveBaseRate: 0.30, SubsiteDistributable: false},
		},
		configs: map[int64]map[int64]SubsiteGroupConfigUpsertInput{
			1: {
				101: {Enabled: false, PricingMode: SubsitePricingModeFixed, RateMultiplier: 0.15},
			},
		},
	}
	svc := NewSubsiteService(repo, nil, nil, nil)

	res, err := svc.UpdateOwnerGroupAutoSyncRule(ctx, sub1, 10, SubsiteGroupAutoSyncUpdateInput{
		Enabled:       true,
		PricingMode:   SubsitePricingModeMarkupPercent,
		MarkupValue:   25,
		ApplyExisting: true,
	}, "127.0.0.1")
	require.NoError(t, err)
	require.True(t, res.Rule.Enabled)
	require.Equal(t, SubsitePricingModeMarkupPercent, res.Rule.PricingMode)
	require.InDelta(t, 25.0, res.Rule.MarkupValue, 1e-9)
	require.Equal(t, 1, res.AddedCount)
	require.Equal(t, 1, res.SkippedCount)

	// Manually disabled group 101 must NOT be overwritten.
	require.False(t, repo.configs[1][101].Enabled)
	require.Equal(t, SubsitePricingModeFixed, repo.configs[1][101].PricingMode)
	require.InDelta(t, 0.15, repo.configs[1][101].RateMultiplier, 1e-9)

	// New group 102 inherits bidirectional markup_percent pricing (+25% -> 0.25x).
	cfg102, ok := repo.configs[1][102]
	require.True(t, ok)
	require.True(t, cfg102.Enabled)
	require.Equal(t, SubsitePricingModeMarkupPercent, cfg102.PricingMode)
	require.InDelta(t, 25.0, cfg102.MarkupValue, 1e-9)
	require.InDelta(t, 0.25, cfg102.RateMultiplier, 1e-9)

	// Newly opened group 104 auto-enlists via AutoSyncDistributableGroupToSubsites.
	repo.groups = append(repo.groups, DistributableGroupItem{
		ID: 104, Name: "FreshGroup", RateMultiplier: 0.08, EffectiveBaseRate: 0.08, SubsiteDistributable: true,
	})
	added := svc.AutoSyncDistributableGroupToSubsites(ctx, 104)
	require.Equal(t, 1, added)
	cfg104 := repo.configs[1][104]
	require.True(t, cfg104.Enabled)
	require.Equal(t, SubsitePricingModeMarkupPercent, cfg104.PricingMode)
	require.InDelta(t, 0.10, cfg104.RateMultiplier, 1e-9)

	// Idempotent second call adds 0.
	require.Equal(t, 0, svc.AutoSyncDistributableGroupToSubsites(ctx, 104))
}

func TestSubsiteGroupAutoSync_ClampsMarkupDeltaToMaxMarkupRatio(t *testing.T) {
	sub := &Subsite{ID: 2, Status: SubsiteStatusActive, DiscountRate: 1.0, MaxMarkupRatio: 2.0}
	target := DistributableGroupItem{ID: 201, Name: "CheapGroup", EffectiveBaseRate: 0.10, SubsiteDistributable: true}

	in, ok := computeAutoSyncGroupUpsertInput(target, sub, SubsiteGroupAutoSyncRule{
		Enabled:     true,
		PricingMode: SubsitePricingModeMarkupDelta,
		MarkupValue: 0.50, // exceeds maxAllowed = 0.20
	})
	require.True(t, ok)
	require.Equal(t, SubsitePricingModeMarkupDelta, in.PricingMode)
	require.InDelta(t, 0.20, in.RateMultiplier, 1e-9)
	require.InDelta(t, 0.10, in.MarkupValue, 1e-9)
}
