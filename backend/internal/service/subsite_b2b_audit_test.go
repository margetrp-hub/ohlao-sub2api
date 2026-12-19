package service

import (
	"context"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type stubAuthInvalidator struct {
	mu      sync.Mutex
	userIDs []int64
}

func (s *stubAuthInvalidator) InvalidateAuthCacheByKey(context.Context, string)    {}
func (s *stubAuthInvalidator) InvalidateAuthCacheByGroupID(context.Context, int64) {}
func (s *stubAuthInvalidator) InvalidateAuthCacheByUserID(_ context.Context, uid int64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.userIDs = append(s.userIDs, uid)
}

type stubSubsitePubSub struct {
	mu      sync.Mutex
	failPub bool
	handler func(string)
	msgs    []string
}

func (p *stubSubsitePubSub) PublishSubsiteCacheInvalidation(_ context.Context, payload string) error {
	p.mu.Lock()
	fail := p.failPub
	h := p.handler
	p.msgs = append(p.msgs, payload)
	p.mu.Unlock()
	if fail {
		return errors.New("redis unavailable")
	}
	if h != nil {
		h(payload)
	}
	return nil
}

func (p *stubSubsitePubSub) SubscribeSubsiteCacheInvalidation(ctx context.Context, handler func(string)) error {
	p.mu.Lock()
	p.handler = handler
	p.mu.Unlock()
	<-ctx.Done()
	return ctx.Err()
}

type statusStubSubsiteRepo struct {
	*stubCommerceSubsiteRepo
	updatedStatus string
}

func (r *statusStubSubsiteRepo) UpdateSubsiteUserStatus(_ context.Context, _, _ int64, status string) error {
	r.updatedStatus = status
	return nil
}

func (r *statusStubSubsiteRepo) CreateAuditLog(_ context.Context, _ *SubsiteAuditLog) error {
	return nil
}

func TestSubsiteService_UpdateOwnerUserStatus_InvalidatesAuthCache(t *testing.T) {
	ctx := context.Background()
	repo := &statusStubSubsiteRepo{stubCommerceSubsiteRepo: newStubCommerceRepo()}
	inv := &stubAuthInvalidator{}
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)
	svc.SetAuthCacheInvalidator(inv)

	sub := &Subsite{ID: 10, OwnerUserID: 1}
	err := svc.UpdateOwnerUserStatus(ctx, sub, 1, 200, StatusDisabled, "127.0.0.1")
	require.NoError(t, err)
	require.Equal(t, StatusDisabled, repo.updatedStatus)
	require.Equal(t, []int64{200}, inv.userIDs)
}

func TestSubsiteService_ClusterCachePubSubInvalidation(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	pubsub := &stubSubsitePubSub{}
	repo1 := newStubCommerceRepo()
	repo1.userSubsite[100] = 10
	svc1 := NewSubsiteService(repo1, nil, &config.Config{}, nil)
	svc1.SetCacheInvalidationPubSub(pubsub)

	repo2 := newStubCommerceRepo()
	repo2.userSubsite[100] = 10
	svc2 := NewSubsiteService(repo2, nil, &config.Config{}, nil)
	svc2.SetCacheInvalidationPubSub(pubsub)
	svc2.StartCacheInvalidationSubscriber(ctx)
	t.Cleanup(svc2.Stop)

	// Wait briefly until subscriber registers handler
	require.Eventually(t, func() bool {
		pubsub.mu.Lock()
		defer pubsub.mu.Unlock()
		return pubsub.handler != nil
	}, time.Second, 10*time.Millisecond)

	// Warm svc2 local userCache
	sid, err := svc2.GetUserSubsiteID(ctx, 100)
	require.NoError(t, err)
	require.Equal(t, int64(10), sid)

	// Change underlying repo2 value; while cached it still returns 10
	repo2.mu.Lock()
	repo2.userSubsite[100] = 20
	repo2.mu.Unlock()
	sidBefore, _ := svc2.GetUserSubsiteID(ctx, 100)
	require.Equal(t, int64(10), sidBefore)

	// svc1 invalidates -> broadcasts via pubsub -> svc2 flushes local cache
	svc1.invalidateClusterCaches(ctx)
	sidAfter, err := svc2.GetUserSubsiteID(ctx, 100)
	require.NoError(t, err)
	require.Equal(t, int64(20), sidAfter)

	// Degrade gracefully when Redis Publish fails: svc1 local cache is still cleared
	pubsub.mu.Lock()
	pubsub.failPub = true
	pubsub.mu.Unlock()
	_, _ = svc1.GetUserSubsiteID(ctx, 100)
	repo1.mu.Lock()
	repo1.userSubsite[100] = 30
	repo1.mu.Unlock()
	svc1.invalidateClusterCaches(ctx)
	sidLocal, _ := svc1.GetUserSubsiteID(ctx, 100)
	require.Equal(t, int64(30), sidLocal)
}

func TestSubsiteService_HTTPSProbeClient_BlocksPrivateAddresses(t *testing.T) {
	svc := NewSubsiteService(nil, nil, &config.Config{}, nil)
	client, closeProbe := svc.acquireHTTPSProbeClient()
	defer closeProbe()
	req, err := http.NewRequest(http.MethodGet, "https://127.0.0.1/api/v1/settings/public", nil)
	require.NoError(t, err)
	_, err = client.Do(req)
	require.Error(t, err)
	require.Contains(t, err.Error(), "non-public IP blocked")
}

type stubTeamQuotaLoader struct {
	mu   sync.Mutex
	snap *TeamMemberQuotaSnapshot
	err  error
}

func (l *stubTeamQuotaLoader) GetTeamMemberQuotaByAPIKeyID(_ context.Context, _ int64, _ time.Time) (*TeamMemberQuotaSnapshot, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.err != nil {
		return nil, l.err
	}
	if l.snap == nil {
		return nil, nil
	}
	cp := *l.snap
	return &cp, nil
}

type stubTeamBillingCache struct {
	BillingCache
	mu         sync.Mutex
	mappings   map[int64][2]int64
	notTeam    map[int64]bool
	quotas     map[[2]int64]*TeamMemberQuotaSnapshot
	scopeInUse map[string]map[string]float64
}

func newStubTeamBillingCache() *stubTeamBillingCache {
	return &stubTeamBillingCache{
		mappings:   make(map[int64][2]int64),
		notTeam:    make(map[int64]bool),
		quotas:     make(map[[2]int64]*TeamMemberQuotaSnapshot),
		scopeInUse: make(map[string]map[string]float64),
	}
}

func (c *stubTeamBillingCache) GetUserBalance(context.Context, int64) (float64, error) {
	return 1000, nil
}
func (c *stubTeamBillingCache) SetUserBalance(context.Context, int64, float64) error { return nil }
func (c *stubTeamBillingCache) DeductUserBalance(context.Context, int64, float64) error {
	return nil
}
func (c *stubTeamBillingCache) InvalidateUserBalance(context.Context, int64) error { return nil }

func (c *stubTeamBillingCache) GetAPIKeyTeamMapping(_ context.Context, apiKeyID int64) (int64, int64, bool, bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.notTeam[apiKeyID] {
		return 0, 0, false, true, nil
	}
	if pair, ok := c.mappings[apiKeyID]; ok {
		return pair[0], pair[1], true, true, nil
	}
	return 0, 0, false, false, nil
}

func (c *stubTeamBillingCache) SetAPIKeyTeamMapping(_ context.Context, apiKeyID, teamID, memberUserID int64, _ time.Duration) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if teamID == 0 || memberUserID == 0 {
		c.notTeam[apiKeyID] = true
		return nil
	}
	c.mappings[apiKeyID] = [2]int64{teamID, memberUserID}
	return nil
}

func (c *stubTeamBillingCache) InvalidateAPIKeyTeamMapping(_ context.Context, apiKeyID int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.mappings, apiKeyID)
	delete(c.notTeam, apiKeyID)
	return nil
}

func (c *stubTeamBillingCache) GetTeamMemberQuotaCache(_ context.Context, teamID, memberUserID int64, _, _ string) (*TeamMemberQuotaSnapshot, bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	snap, ok := c.quotas[[2]int64{teamID, memberUserID}]
	if !ok {
		return nil, false, nil
	}
	cp := *snap
	return &cp, true, nil
}

func (c *stubTeamBillingCache) SetTeamMemberQuotaCache(_ context.Context, snap *TeamMemberQuotaSnapshot, _, _ string, _ time.Duration) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	cp := *snap
	c.quotas[[2]int64{snap.TeamID, snap.MemberUserID}] = &cp
	return nil
}

func (c *stubTeamBillingCache) IncrTeamMemberQuotaUsageCache(_ context.Context, teamID, memberUserID int64, _, _ string, cost float64, _ time.Duration) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if snap, ok := c.quotas[[2]int64{teamID, memberUserID}]; ok {
		snap.TodayUsed += cost
		snap.MonthUsed += cost
	}
	return nil
}

func (c *stubTeamBillingCache) InvalidateTeamMemberQuotaCache(_ context.Context, teamID, memberUserID int64) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.quotas, [2]int64{teamID, memberUserID})
	return nil
}

func (c *stubTeamBillingCache) ReserveInflightBalance(context.Context, int64, string, float64, float64, time.Duration) (bool, float64, error) {
	return true, 0, nil
}
func (c *stubTeamBillingCache) ReleaseInflightBalance(context.Context, int64, string) error {
	return nil
}

func (c *stubTeamBillingCache) ReserveInflightScope(_ context.Context, scope, reqID string, amount float64, _ time.Duration) (float64, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	m := c.scopeInUse[scope]
	if m == nil {
		m = make(map[string]float64)
		c.scopeInUse[scope] = m
	}
	var sum float64
	for _, v := range m {
		sum += v
	}
	m[reqID] = amount
	return sum, nil
}

func (c *stubTeamBillingCache) ReleaseInflightScope(_ context.Context, scope, reqID string) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if m := c.scopeInUse[scope]; m != nil {
		delete(m, reqID)
	}
	return nil
}

func (c *stubTeamBillingCache) GetInflightScopePending(_ context.Context, scope string) (float64, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	var sum float64
	for _, v := range c.scopeInUse[scope] {
		sum += v
	}
	return sum, nil
}

func TestBillingCacheService_TeamMemberAggregatedQuota_AndInflight(t *testing.T) {
	ctx := context.Background()
	cache := newStubTeamBillingCache()
	loader := &stubTeamQuotaLoader{
		snap: &TeamMemberQuotaSnapshot{
			TeamID:       7,
			MemberUserID: 42,
			TeamStatus:   TeamStatusActive,
			MemberStatus: TeamMemberStatusActive,
			DailyQuota:   10.0,
			MonthlyQuota: 50.0,
			TodayUsed:    8.0,
			MonthUsed:    20.0,
		},
	}
	cfg := &config.Config{
		Billing: config.BillingConfig{
			InflightReservation: config.InflightReservationConfig{
				Enabled:    true,
				TTLSeconds: 60,
			},
		},
	}
	bcs := NewBillingCacheService(cache, nil, nil, nil, nil, nil, cfg, nil)
	bcs.SetTeamQuotaLoader(loader)

	user := &User{ID: 1, Balance: 1000}
	key1 := &APIKey{ID: 1001, UserID: 1}
	key2 := &APIKey{ID: 1002, UserID: 1}

	// Within quota -> allowed
	require.NoError(t, bcs.CheckTeamMemberQuota(ctx, key1.ID))

	// Inflight reservation for key1 uses 1.5 (8.0 + 1.5 = 9.5 <= 10.0)
	res1, err := bcs.ReserveInflightForKey(ctx, user, key1, nil, nil, 1.5)
	require.NoError(t, err)
	require.NotNil(t, res1)

	// Concurrent request on key2 estimating 1.0 exceeds daily quota (8.0 + 1.5 + 1.0 = 10.5 > 10.0)
	_, err = bcs.ReserveInflightForKey(ctx, user, key2, nil, nil, 1.0)
	require.ErrorIs(t, err, ErrTeamMemberDailyQuotaExceeded)
	res1.Release()

	// Increment cache usage by 2.0 (simulating billing deduction on key1, e.g. even if key1 was later deleted)
	bcs.IncrementTeamMemberUsage(ctx, key1.ID, 2.0)

	// Now TodayUsed=10.0 >= DailyQuota=10.0 across both keys (even via key2)
	err = bcs.CheckBillingEligibility(ctx, user, key2, nil, nil, "")
	require.ErrorIs(t, err, ErrTeamMemberDailyQuotaExceeded)

	// Monthly quota check
	bcs.InvalidateTeamMemberQuotaCache(ctx, 7, 42)
	loader.mu.Lock()
	loader.snap.TodayUsed = 1.0
	loader.snap.MonthUsed = 50.0
	loader.mu.Unlock()
	err = bcs.CheckTeamMemberQuota(ctx, key2.ID)
	require.ErrorIs(t, err, ErrTeamMemberMonthlyQuotaExceeded)

	// Disabled member check
	bcs.InvalidateTeamMemberQuotaCache(ctx, 7, 42)
	loader.mu.Lock()
	loader.snap.MemberStatus = TeamMemberStatusDisabled
	loader.snap.MonthUsed = 1.0
	loader.mu.Unlock()
	err = bcs.CheckTeamMemberQuota(ctx, key2.ID)
	require.ErrorIs(t, err, ErrTeamMemberDisabled)
}

func TestUserMembership_And_C2CBonus_ExcludeTeamMember(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))

	// 1. GetUserMembership treats active enterprise team member as non-C2C ("企业团队成员", discount=1.0)
	usageSvc := &UsageService{entClient: client}
	now := time.Now().UTC()
	rows := sqlmock.NewRows([]string{
		"amount", "complete", "since", "as_of", "tiers",
		"subsite_id", "is_subsite_owner", "team_discount", "subsite_owner_discount", "is_team_member",
	}).AddRow(5000.0, true, now.Add(-time.Hour), now, "", nil, false, nil, nil, true)
	mock.ExpectQuery("SELECT COALESCE\\(t\\.amount, 0\\)").WithArgs(int64(301)).WillReturnRows(rows)

	membership, err := usageSvc.GetUserMembership(context.Background(), 301)
	require.NoError(t, err)
	require.Equal(t, "企业团队成员", membership.Tier.Name)
	require.InDelta(t, 1.0, membership.Tier.Discount, 1e-9)

	// 2. IsUserEligibleForC2CRechargeBonus returns false when query checks enterprise_team_members
	ps := &PaymentService{entClient: client}
	mock.ExpectQuery("enterprise_team_members").WithArgs(int64(301)).
		WillReturnRows(sqlmock.NewRows([]string{"eligible"}).AddRow(false))
	require.False(t, ps.IsUserEligibleForC2CRechargeBonus(context.Background(), 301))

	require.NoError(t, mock.ExpectationsWereMet())
}

func TestAudit268MigrationSQL(t *testing.T) {
	path := filepath.Join("..", "..", "migrations", "268_ohlao_audit_constraints.sql")
	raw, err := os.ReadFile(path)
	require.NoError(t, err)
	sqlText := string(raw)
	require.Contains(t, sqlText, "SET LOCAL lock_timeout")
	require.Contains(t, sqlText, "UPDATE subsites")
	require.Contains(t, sqlText, "ticket_min_balance = 0")
	require.Contains(t, sqlText, "chk_subsites_ticket_min_balance_nonneg")
	require.Contains(t, sqlText, "CHECK (ticket_min_balance >= 0)")
	require.Contains(t, sqlText, "pg_constraint")
}
