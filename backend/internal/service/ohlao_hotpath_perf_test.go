//go:build unit

package service

import (
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

const testMembershipTiersJSON = `[{"level":0,"name":"A","threshold":0,"discount":1},{"level":1,"name":"B","threshold":100,"discount":1},{"level":2,"name":"C","threshold":500,"discount":0.9},{"level":3,"name":"D","threshold":2000,"discount":0.85},{"level":4,"name":"E","threshold":5000,"discount":0.8},{"level":5,"name":"F","threshold":10000,"discount":0.75}]`

func TestGetUserMembership_L1CacheStaleFallbackAndInvalidation(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	entClient := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	usage := NewUsageService(nil, nil, entClient, nil)
	ctx := context.Background()
	now := time.Now().UTC()

	// 1. Cold miss on user 7 loads both membership and tiers from DB.
	mock.ExpectQuery("SELECT COALESCE.*SELECT value FROM settings").
		WithArgs(int64(7)).
		WillReturnRows(sqlmock.NewRows([]string{"total", "complete", "since", "now", "settings"}).
			AddRow(500.0, true, now, now, testMembershipTiersJSON))

	m1, err := usage.GetUserMembership(ctx, 7)
	require.NoError(t, err)
	require.Equal(t, 2, m1.Tier.Level)
	require.InDelta(t, 0.9, m1.Tier.Discount, 1e-9)

	// Mutating caller copy must not corrupt cached L1 entry.
	m1.Tier.Discount = 0.1
	m1.Tiers[0].Name = "mutated"

	// 2. Repeated hotpath calls hit L1 memory with 0 SQL queries.
	m2, err := usage.GetUserMembership(ctx, 7)
	require.NoError(t, err)
	require.InDelta(t, 0.9, m2.Tier.Discount, 1e-9)
	require.Equal(t, "A", m2.Tiers[0].Name)

	// 3. Another user (user 8) skips the settings subquery because tiersCache is warm.
	mock.ExpectQuery("SELECT COALESCE.*''::text").
		WithArgs(int64(8)).
		WillReturnRows(sqlmock.NewRows([]string{"total", "complete", "since", "now", "settings"}).
			AddRow(2500.0, true, now, now, ""))
	m8, err := usage.GetUserMembership(ctx, 8)
	require.NoError(t, err)
	require.Equal(t, 3, m8.Tier.Level)
	require.InDelta(t, 0.85, m8.Tier.Discount, 1e-9)

	// 4. Expire freshTill on user 7 while keeping staleTill valid: transient DB error degrades to stale snapshot (no 503).
	rawEntry, ok := usage.membershipCache.entries.Load(int64(7))
	require.True(t, ok)
	entry := rawEntry.(*cachedUserMembershipEntry)
	usage.membershipCache.entries.Store(int64(7), &cachedUserMembershipEntry{
		value:     entry.value,
		freshTill: time.Now().Add(-time.Second),
		staleTill: time.Now().Add(5 * time.Minute),
		epoch:     entry.epoch,
	})
	mock.ExpectQuery("SELECT COALESCE").
		WithArgs(int64(7)).
		WillReturnError(errors.New("transient pg timeout"))

	staleRes, err := usage.GetUserMembership(ctx, 7)
	require.NoError(t, err)
	require.InDelta(t, 0.9, staleRes.Tier.Discount, 1e-9)

	// 5. Cold cache error (user 9 never cached) still propagates error to preserve strict cold-start contract.
	mock.ExpectQuery("SELECT COALESCE").
		WithArgs(int64(9)).
		WillReturnError(errors.New("db down"))
	_, err = usage.GetUserMembership(ctx, 9)
	require.Error(t, err)

	// 6. Explicit InvalidateUserMembership(7) evicts entry and triggers fresh DB query.
	usage.InvalidateUserMembership(7)
	mock.ExpectQuery("SELECT COALESCE").
		WithArgs(int64(7)).
		WillReturnRows(sqlmock.NewRows([]string{"total", "complete", "since", "now", "settings"}).
			AddRow(6000.0, true, now, now, ""))
	refreshed, err := usage.GetUserMembership(ctx, 7)
	require.NoError(t, err)
	require.Equal(t, 4, refreshed.Tier.Level)
	require.InDelta(t, 0.8, refreshed.Tier.Discount, 1e-9)

	// 7. InvalidateAllUserMemberships clears both user snapshots and tiersCache.
	usage.InvalidateAllUserMemberships()
	require.Nil(t, usage.membershipCache.tiersCache.Load())

	require.NoError(t, mock.ExpectationsWereMet())
}

type stubHotpathSubsiteRepo struct {
	SubsiteRepository
	floorCalls   atomic.Int32
	byIDCalls    atomic.Int32
	userSubCalls atomic.Int32
	subsite      *Subsite
}

func (r *stubHotpathSubsiteRepo) GetMainGroupDistributionFloor(_ context.Context, _ int64) (bool, float64, bool, error) {
	r.floorCalls.Add(1)
	return true, 1.0, true, nil
}

func (r *stubHotpathSubsiteRepo) GetSubsiteByID(_ context.Context, id int64) (*Subsite, error) {
	r.byIDCalls.Add(1)
	if r.subsite != nil && r.subsite.ID == id {
		cp := *r.subsite
		return &cp, nil
	}
	return nil, ErrSubsiteNotFound
}

func (r *stubHotpathSubsiteRepo) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	r.userSubCalls.Add(1)
	if r.subsite != nil && userID == 200 {
		id := r.subsite.ID
		return &id, nil
	}
	return nil, nil
}

type stubHotpathSettingRepo struct {
	SettingRepository
	getMultiCalls atomic.Int32
	values        map[string]string
}

func (s *stubHotpathSettingRepo) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	s.getMultiCalls.Add(1)
	out := make(map[string]string, len(keys))
	for _, k := range keys {
		if v, ok := s.values[k]; ok {
			out[k] = v
		}
	}
	return out, nil
}

type stubHotpathSelfOpRepo struct {
	SubsiteSelfOperatedRepository
	ctxCalls     atomic.Int32
	fundingCalls atomic.Int32
	subsite      *Subsite
	group        *Group
	funding      *SubsiteSelfOperatedFeeFundingStatus
}

func (r *stubHotpathSelfOpRepo) ResolveGroupSelfOperatedContext(_ context.Context, _ int64) (*Subsite, *Group, error) {
	r.ctxCalls.Add(1)
	cpSub := *r.subsite
	cpGrp := *r.group
	return &cpSub, &cpGrp, nil
}

func (r *stubHotpathSelfOpRepo) GetSelfOperatedOwnerFeeFundingStatus(_ context.Context, _, _ int64) (*SubsiteSelfOperatedFeeFundingStatus, error) {
	r.fundingCalls.Add(1)
	cp := *r.funding
	return &cp, nil
}

func TestSubsiteHotpathCachesAndHTTPSProbeCleanup(t *testing.T) {
	ctx := context.Background()
	subID := int64(11)
	sub := &Subsite{
		ID:                  subID,
		OwnerUserID:         100,
		Status:              SubsiteStatusActive,
		DiscountRate:        0.8,
		SelfOperatedEnabled: true,
	}
	subRepo := &stubHotpathSubsiteRepo{subsite: sub}
	settingRepo := &stubHotpathSettingRepo{values: map[string]string{
		SubsiteSettingKeySelfOperatedBalanceFeeRate:   "0.05",
		SubsiteSettingKeySelfOperatedBonusBaseFeeRate: "0.02",
	}}
	subSvc := NewSubsiteService(subRepo, settingRepo, &config.Config{}, nil)

	var membershipInvalidated atomic.Int32
	subSvc.SetMembershipCacheInvalidator(func() {
		membershipInvalidated.Add(1)
	})

	// 1. ResolveOwnerMainGroupDiscountFactor caches floor:<groupID>.
	f1 := subSvc.ResolveOwnerMainGroupDiscountFactor(ctx, 55, 1.0, 0.8)
	f2 := subSvc.ResolveOwnerMainGroupDiscountFactor(ctx, 55, 1.0, 0.8)
	require.InDelta(t, 0.8, f1, 1e-9)
	require.InDelta(t, 0.8, f2, 1e-9)
	require.Equal(t, int32(1), subRepo.floorCalls.Load())

	// 2. ResolveSelfOperatedGlobalConfig caches self_op:global_cfg.
	cfg1 := subSvc.ResolveSelfOperatedGlobalConfig(ctx)
	cfg2 := subSvc.ResolveSelfOperatedGlobalConfig(ctx)
	require.InDelta(t, 0.05, cfg1.BalanceFeeRate, 1e-9)
	require.InDelta(t, 0.02, cfg2.BonusBaseFeeRate, 1e-9)
	require.Equal(t, int32(1), settingRepo.getMultiCalls.Load())

	// 3. GetSubsiteByIDCached caches subsite_by_id:<id>.
	got1, err := subSvc.GetSubsiteByIDCached(ctx, subID)
	require.NoError(t, err)
	got2, err := subSvc.GetSubsiteByIDCached(ctx, subID)
	require.NoError(t, err)
	require.Equal(t, subID, got1.ID)
	require.Equal(t, subID, got2.ID)
	require.Equal(t, int32(1), subRepo.byIDCalls.Load())

	// 4. SubsiteSelfOperatedService caches group context and short healthy debt check on non-enforced billing path.
	grp := &Group{
		ID:                      88,
		Name:                    "self-op-grp",
		Platform:                PlatformOpenAI,
		Status:                  StatusActive,
		RateMultiplier:          1.0,
		SubsiteID:               &subID,
		SelfOperatedFundingMode: SubsiteFundingModeBalanceOnly,
	}
	selfRepo := &stubHotpathSelfOpRepo{
		subsite: sub,
		group:   grp,
		funding: &SubsiteSelfOperatedFeeFundingStatus{
			TotalAvailableForFee: 50.0,
			DebtBalance:          0,
		},
	}
	selfSvc := NewSubsiteSelfOperatedService(selfRepo, subSvc, nil, nil)
	apiKey := &APIKey{ID: 1, UserID: 200, GroupID: &grp.ID, Group: grp}
	user := &User{ID: 200, Status: StatusActive}

	snap1, err := selfSvc.ResolveGatewaySelfOperatedSnapshot(ctx, apiKey, user, true)
	require.NoError(t, err)
	require.NotNil(t, snap1)
	snap2, err := selfSvc.ResolveGatewaySelfOperatedSnapshot(ctx, apiKey, user, true)
	require.NoError(t, err)
	require.NotNil(t, snap2)
	require.Equal(t, int32(1), selfRepo.ctxCalls.Load())
	require.Equal(t, int32(1), selfRepo.fundingCalls.Load())

	// 5. InvalidateLocalCaches flushes all L1 caches and triggers membership cache invalidator.
	subSvc.InvalidateLocalCaches()
	require.Equal(t, int32(1), membershipInvalidated.Load())
	_ = subSvc.ResolveOwnerMainGroupDiscountFactor(ctx, 55, 1.0, 0.8)
	_ = subSvc.ResolveSelfOperatedGlobalConfig(ctx)
	require.Equal(t, int32(2), subRepo.floorCalls.Load())
	require.Equal(t, int32(2), settingRepo.getMultiCalls.Load())

	// 6. acquireHTTPSProbeClient configures DisableKeepAlives and returns non-nil cleanup fn.
	probeClient, closeProbe := subSvc.acquireHTTPSProbeClient()
	require.NotNil(t, probeClient)
	require.NotNil(t, closeProbe)
	defer closeProbe()
	tr, ok := probeClient.Transport.(*http.Transport)
	require.True(t, ok)
	require.True(t, tr.DisableKeepAlives)
}

type stubTeamQuotaBillingCache struct {
	BillingCache
	mu                    sync.Mutex
	invalidatedKeyIDs     []int64
	invalidatedMemberKeys []int64
}

func (c *stubTeamQuotaBillingCache) GetAPIKeyTeamMapping(context.Context, int64) (int64, int64, bool, bool, error) {
	return 0, 0, false, false, nil
}
func (c *stubTeamQuotaBillingCache) SetAPIKeyTeamMapping(context.Context, int64, int64, int64, time.Duration) error {
	return nil
}
func (c *stubTeamQuotaBillingCache) InvalidateAPIKeyTeamMapping(_ context.Context, apiKeyID int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.invalidatedKeyIDs = append(c.invalidatedKeyIDs, apiKeyID)
	return nil
}
func (c *stubTeamQuotaBillingCache) GetTeamMemberQuotaCache(context.Context, int64, int64, string, string) (*TeamMemberQuotaSnapshot, bool, error) {
	return nil, false, nil
}
func (c *stubTeamQuotaBillingCache) SetTeamMemberQuotaCache(context.Context, *TeamMemberQuotaSnapshot, string, string, time.Duration) error {
	return nil
}
func (c *stubTeamQuotaBillingCache) IncrTeamMemberQuotaUsageCache(context.Context, int64, int64, string, string, float64, time.Duration) error {
	return nil
}
func (c *stubTeamQuotaBillingCache) InvalidateTeamMemberQuotaCache(_ context.Context, _, memberUserID int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.invalidatedMemberKeys = append(c.invalidatedMemberKeys, memberUserID)
	return nil
}

type stubTeamRepoForInvalidation struct {
	*fakeTeamRepo
	teamKey *EnterpriseTeamKey
	members []EnterpriseTeamMember
}

func (r *stubTeamRepoForInvalidation) GetTeamKeyByID(_ context.Context, teamID, teamKeyID int64) (*EnterpriseTeamKey, error) {
	if r.teamKey != nil && r.teamKey.TeamID == teamID && r.teamKey.ID == teamKeyID {
		return r.teamKey, nil
	}
	return nil, ErrAPIKeyNotFound
}

func (r *stubTeamRepoForInvalidation) AdminUpdateTeam(_ context.Context, teamID int64, status *string, discountRate *float64, _ *int, _ *[]int64) (*EnterpriseTeam, []string, error) {
	t := r.teamsByID[teamID]
	if status != nil {
		t.Status = *status
	}
	if discountRate != nil {
		t.DiscountRate = *discountRate
	}
	return t, []string{"sk-team-1"}, nil
}

func (r *stubTeamRepoForInvalidation) ListMembers(_ context.Context, _ int64) ([]EnterpriseTeamMember, error) {
	return append([]EnterpriseTeamMember(nil), r.members...), nil
}

func TestTeamService_DeleteTeamKeyAndAdminUpdateTeamInvalidations(t *testing.T) {
	ctx := context.Background()
	baseRepo := newFakeTeamRepo()
	baseRepo.teamsByID[10] = &EnterpriseTeam{
		ID:          10,
		Name:        "CoreTeam",
		OwnerUserID: 100,
		Status:      TeamStatusActive,
		DiscountRate: 0.9,
	}
	baseRepo.members[memberMapKey(10, 100)] = &EnterpriseTeamMember{
		TeamID: 10,
		UserID: 100,
		Role:   TeamRoleOwner,
		Status: TeamMemberStatusActive,
	}
	repo := &stubTeamRepoForInvalidation{
		fakeTeamRepo: baseRepo,
		teamKey: &EnterpriseTeamKey{
			ID:           501,
			TeamID:       10,
			MemberUserID: 101,
			APIKeyID:     9001,
		},
		members: []EnterpriseTeamMember{
			{TeamID: 10, UserID: 100, Role: TeamRoleOwner, Status: TeamMemberStatusActive},
			{TeamID: 10, UserID: 101, Role: TeamRoleMember, Status: TeamMemberStatusActive},
		},
	}

	keyRepo := &teamAPIKeyRepoStub{
		keysByID: map[int64]struct {
			key   string
			owner int64
		}{
			9001: {key: "sk-team-1", owner: 100},
		},
	}
	keyCache := &teamAPIKeyCacheStub{}
	apiKeySvc := NewAPIKeyService(keyRepo, nil, nil, nil, nil, keyCache, &config.Config{})
	quotaCache := &stubTeamQuotaBillingCache{}
	svc := NewTeamService(repo, nil, nil, apiKeySvc, quotaCache)

	var membershipInvalidated []int64
	svc.SetMembershipCacheInvalidator(func(uid int64) {
		membershipInvalidated = append(membershipInvalidated, uid)
	})

	// 1. DeleteTeamKey invalidates APIKey->Team mapping cache immediately.
	require.NoError(t, svc.DeleteTeamKey(ctx, 100, 10, 501))
	require.Equal(t, []int64{9001}, quotaCache.invalidatedKeyIDs)

	// 2. AdminUpdateTeam invalidates quota cache + membership cache across all members.
	newStatus := TeamStatusSuspended
	newDisc := 0.85
	_, err := svc.AdminUpdateTeam(ctx, 10, &newStatus, &newDisc, nil, nil)
	require.NoError(t, err)
	require.ElementsMatch(t, []int64{100, 101}, quotaCache.invalidatedMemberKeys)
	require.ElementsMatch(t, []int64{100, 101}, membershipInvalidated)
}

func TestPricingService_EpochIndexZeroSpamAndModelFallbacks(t *testing.T) {
	dir := t.TempDir()
	pricingPath := filepath.Join(dir, "model_prices_and_context_window.json")
	rawJSON := `{
		"openai/gpt-5.4": {"input_cost_per_token": 0.0000025, "output_cost_per_token": 0.000015, "litellm_provider": "openai", "mode": "chat"},
		"claude-sonnet-4-5-20250929": {"input_cost_per_token": 0.000003, "output_cost_per_token": 0.000015, "litellm_provider": "anthropic", "mode": "chat"}
	}`
	require.NoError(t, os.WriteFile(pricingPath, []byte(rawJSON), 0600))

	svc := NewPricingService(&config.Config{}, nil)
	require.NoError(t, svc.loadPricingData(pricingPath))
	epoch1 := svc.CatalogEpoch()
	require.Greater(t, epoch1, uint64(0))

	idx := svc.catalogIdx.Load()
	require.NotNil(t, idx)
	require.True(t, idx.immutable)

	// 1. Base-name index resolves openai/gpt-5.4 in O(1) and caches into resolvedFull.
	p54 := svc.GetModelPricing("gpt-5.4")
	require.NotNil(t, p54)
	require.InDelta(t, 2.5e-6, p54.InputCostPerToken, 1e-12)
	_, cachedOK := idx.resolvedFull.Load("gpt-5.4")
	require.True(t, cachedOK)

	// 2. gpt-6.3-sol resolves directly to dedicated SOL pricing (2e-6 / 10e-6) without default fallback spam.
	pSol := svc.GetModelPricing("gpt-6.3-sol")
	require.NotNil(t, pSol)
	require.InDelta(t, 2e-6, pSol.InputCostPerToken, 1e-12)
	require.InDelta(t, 10e-6, pSol.OutputCostPerToken, 1e-12)

	// 3. Bare gpt-image-2.5 resolves directly to openAIGPTImage25FallbackPricing without falling back to gpt-image-2.
	pImg := svc.GetModelPricing("gpt-image-2.5")
	require.NotNil(t, pImg)
	require.InDelta(t, openAIGPTImage25FallbackPricing.OutputCostPerImageToken, pImg.OutputCostPerImageToken, 1e-12)

	// 4. logPricingFallbackOnce deduplicates within the same epoch and resets on catalog reload.
	svc.logPricingFallbackOnce(idx, "test:key", "first msg")
	_, logged := idx.fallbackLogged.Load("test:key")
	require.True(t, logged)

	require.NoError(t, svc.loadPricingData(pricingPath))
	epoch2 := svc.CatalogEpoch()
	require.Greater(t, epoch2, epoch1)
	idx2 := svc.catalogIdx.Load()
	_, loggedAfterReload := idx2.fallbackLogged.Load("test:key")
	require.False(t, loggedAfterReload)
}

func TestModelPlazaService_SnapshotCacheAndInvalidation(t *testing.T) {
	dir := t.TempDir()
	pricingPath := filepath.Join(dir, "pricing.json")
	require.NoError(t, os.WriteFile(pricingPath, []byte(`{"claude-sonnet":{"input_cost_per_token":0.000003,"output_cost_per_token":0.000015,"litellm_provider":"anthropic","mode":"chat"}}`), 0600))

	pricingSvc := NewPricingService(&config.Config{}, nil)
	require.NoError(t, pricingSvc.loadPricingData(pricingPath))

	var listCalls atomic.Int32
	channelRepo := &mockChannelRepository{
		listAllFn: func(context.Context) ([]Channel, error) {
			listCalls.Add(1)
			return []Channel{plazaPricedChannel(1, "chA", []int64{10}, "anthropic", "claude-sonnet")}, nil
		},
	}
	groups := []Group{{ID: 10, Name: "g-main", Description: "orig", Platform: "anthropic", RateMultiplier: 1}}
	plaza := NewModelPlazaService(channelRepo, &stubGroupRepoForAvailable{activeGroups: groups}, pricingSvc, nil, nil, nil)

	// 1. First call populates cache; second call hits snapshot with 0 repo queries.
	out1, err := plaza.ListGroups(context.Background())
	require.NoError(t, err)
	require.Len(t, out1, 1)
	require.Equal(t, int32(1), listCalls.Load())

	// Mutating caller slice AND nested Pricing struct must not mutate cached snapshot.
	origInputPrice := *out1[0].Models[0].Pricing.InputPrice
	out1[0].Name = "mutated-group"
	out1[0].Models[0].Name = "mutated-model"
	poisonPrice := 999.0
	out1[0].Models[0].Pricing.InputPrice = &poisonPrice

	out2, err := plaza.ListGroups(context.Background())
	require.NoError(t, err)
	require.Equal(t, "g-main", out2[0].Name)
	require.Equal(t, "claude-sonnet", out2[0].Models[0].Name)
	require.InDelta(t, origInputPrice, *out2[0].Models[0].Pricing.InputPrice, 1e-12)
	require.Equal(t, int32(1), listCalls.Load())

	// 2. Explicit InvalidateCache() forces immediate refresh.
	plaza.InvalidateCache()
	_, err = plaza.ListGroups(context.Background())
	require.NoError(t, err)
	require.Equal(t, int32(2), listCalls.Load())

	// 3. PricingService reload bumps CatalogEpoch() and automatically invalidates Plaza snapshot.
	require.NoError(t, pricingSvc.loadPricingData(pricingPath))
	_, err = plaza.ListGroups(context.Background())
	require.NoError(t, err)
	require.Equal(t, int32(3), listCalls.Load())
}
