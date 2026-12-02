//go:build unit

package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
	"github.com/stretchr/testify/require"
)

type fallbackGroupRepo struct {
	GroupRepository
	groups map[int64]*Group
}

func (r *fallbackGroupRepo) GetByID(_ context.Context, id int64) (*Group, error) {
	if group := r.groups[id]; group != nil {
		return group, nil
	}
	return nil, ErrGroupNotFound
}

func (r *fallbackGroupRepo) GetByIDLite(ctx context.Context, id int64) (*Group, error) {
	return r.GetByID(ctx, id)
}

type fallbackSubRepo struct {
	UserSubscriptionRepository
	subs map[int64]*UserSubscription
}

func (r *fallbackSubRepo) GetActiveByUserIDAndGroupID(_ context.Context, userID, groupID int64) (*UserSubscription, error) {
	if sub := r.subs[groupID]; sub != nil && sub.UserID == userID {
		return sub, nil
	}
	return nil, ErrSubscriptionNotFound
}

type fallbackRateRepo struct {
	UserGroupRateRepository
	rates map[int64]float64
	err   error
}

func (r *fallbackRateRepo) GetByUserID(context.Context, int64) (map[int64]float64, error) {
	return r.rates, r.err
}

type fallbackKeyRepo struct {
	APIKeyRepository
	key     *APIKey
	writes  []APIKeyUpdateFields
	creates int
}

func (r *fallbackKeyRepo) GetByID(context.Context, int64) (*APIKey, error) {
	clone := *r.key
	clone.FallbackGroupIDs = append([]int64{}, r.key.FallbackGroupIDs...)
	return &clone, nil
}

func (r *fallbackKeyRepo) Create(_ context.Context, key *APIKey) error {
	r.creates++
	r.key = key
	key.ID = 99
	return nil
}

func (r *fallbackKeyRepo) Update(_ context.Context, key *APIKey, fields APIKeyUpdateFields) error {
	r.writes = append(r.writes, fields)
	r.key = key
	return nil
}

func fallbackFixture() (*APIKeyService, *fallbackKeyRepo, *fallbackGroupRepo) {
	groupID := int64(1)
	user := &User{ID: 7, Status: StatusActive}
	groups := &fallbackGroupRepo{groups: map[int64]*Group{
		1: {ID: 1, Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 4},
		2: {ID: 2, Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 2},
		3: {ID: 3, Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 3},
		4: {ID: 4, Platform: PlatformAnthropic, Status: StatusActive, RateMultiplier: 1},
		5: {ID: 5, Platform: PlatformOpenAI, Status: StatusDisabled, RateMultiplier: 1},
		6: {ID: 6, Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 1, IsExclusive: true},
	}}
	repo := &fallbackKeyRepo{key: &APIKey{ID: 99, UserID: user.ID, User: user, GroupID: &groupID, Group: groups.groups[1], Key: "sk-fallback-test", Status: StatusActive}}
	svc := &APIKeyService{apiKeyRepo: repo, userRepo: &visibilityUserRepo{user: user}, groupRepo: groups, cfg: &config.Config{}}
	return svc, repo, groups
}

func TestAPIKeyGroupFallbackCreateAndValidation(t *testing.T) {
	for _, tc := range []struct {
		name    string
		enabled bool
		ids     []int64
		valid   bool
	}{
		{"default disabled", false, nil, true},
		{"enabled", true, []int64{3, 2}, true},
		{"disabled retains candidates", false, []int64{2}, true},
		{"enabled empty", true, nil, false},
		{"duplicate", true, []int64{2, 2}, false},
		{"primary included", true, []int64{1}, false},
		{"nonpositive", true, []int64{0}, false},
		{"cross platform", true, []int64{4}, false},
		{"inactive", true, []int64{5}, false},
		{"unauthorized", true, []int64{6}, false},
		{"missing", true, []int64{987}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			svc, repo, _ := fallbackFixture()
			key, err := svc.Create(context.Background(), 7, CreateAPIKeyRequest{Name: "fallback", GroupID: repo.key.GroupID, GroupFallbackEnabled: tc.enabled, FallbackGroupIDs: tc.ids})
			if !tc.valid {
				require.Error(t, err)
				require.Zero(t, repo.creates)
				return
			}
			require.NoError(t, err)
			require.Equal(t, tc.enabled, key.GroupFallbackEnabled)
			require.Equal(t, append([]int64{}, tc.ids...), key.FallbackGroupIDs)
			require.Equal(t, 1, repo.creates)
		})
	}
}

func TestAPIKeyGroupFallbackRequiresPrimaryWhenConfigured(t *testing.T) {
	for _, req := range []CreateAPIKeyRequest{
		{Name: "missing primary", GroupFallbackEnabled: true, FallbackGroupIDs: []int64{2}},
		{Name: "disabled draft missing primary", FallbackGroupIDs: []int64{2}},
	} {
		svc, repo, _ := fallbackFixture()
		_, err := svc.Create(context.Background(), 7, req)
		require.Error(t, err)
		require.Zero(t, repo.creates)
	}
	svc, _, _ := fallbackFixture()
	key, err := svc.Create(context.Background(), 7, CreateAPIKeyRequest{Name: "existing unbound default"})
	require.NoError(t, err)
	require.Nil(t, key.GroupID)
	require.False(t, key.GroupFallbackEnabled)
}

func TestAPIKeyGroupFallbackUpdateIsAtomicAndPrecise(t *testing.T) {
	svc, repo, _ := fallbackFixture()
	on, off := true, false
	ids := []int64{2, 3}
	_, err := svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{GroupFallbackEnabled: &on, FallbackGroupIDs: &ids})
	require.NoError(t, err)
	require.Equal(t, APIKeyUpdateFields{GroupFallbackEnabled: true, FallbackGroupIDs: true}, repo.writes[0])
	name := "must not be written"
	badIDs := []int64{4}
	_, err = svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{Name: &name, FallbackGroupIDs: &badIDs})
	require.Error(t, err)
	require.Len(t, repo.writes, 1)
	require.NotEqual(t, name, repo.key.Name)
	require.Equal(t, ids, repo.key.FallbackGroupIDs)

	// A revoked stored candidate must not prevent switching the feature off.
	repo.key.FallbackGroupIDs = []int64{404}
	_, err = svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{GroupFallbackEnabled: &off, GroupID: repo.key.GroupID})
	require.NoError(t, err)
	require.False(t, repo.key.GroupFallbackEnabled)
	require.Equal(t, []int64{404}, repo.key.FallbackGroupIDs)
	require.False(t, repo.writes[1].FallbackGroupIDs)
	require.False(t, repo.writes[1].QuotaUsed)
	require.False(t, repo.writes[1].RateLimitUsage)
	_, err = svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{GroupFallbackEnabled: &on})
	require.Error(t, err)
	require.Len(t, repo.writes, 2)
	clear := []int64{}
	_, err = svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{FallbackGroupIDs: &clear})
	require.NoError(t, err)
	require.Empty(t, repo.key.FallbackGroupIDs)
}

func TestAPIKeyGroupFallbackPrimaryChangeRevalidatesSavedCandidates(t *testing.T) {
	svc, repo, _ := fallbackFixture()
	repo.key.FallbackGroupIDs = []int64{2, 3}
	newPrimary := int64(2)
	_, err := svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{GroupID: &newPrimary})
	require.Error(t, err)
	require.Empty(t, repo.writes)
	require.Equal(t, int64(1), *repo.key.GroupID)
	remaining := []int64{3}
	_, err = svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{GroupID: &newPrimary, FallbackGroupIDs: &remaining})
	require.NoError(t, err)
	require.Equal(t, newPrimary, *repo.key.GroupID)
}

func TestResolveGroupFallbackCandidatesPrimaryFirstAndCurrentAuthorization(t *testing.T) {
	svc, repo, groups := fallbackFixture()
	repo.key.GroupFallbackEnabled = true
	repo.key.FallbackGroupIDs = []int64{3, 2, 4, 5, 6, 404, 2, 1}
	svc.userGroupRateRepo = &fallbackRateRepo{rates: map[int64]float64{3: 0}}
	primaryRPM := 99
	repo.key.User.UserGroupRPMOverride, repo.key.User.UserGroupRPMOverrideGroupID = &primaryRPM, 1
	got, err := svc.ResolveGroupFallbackCandidates(context.Background(), repo.key, time.Now())
	require.NoError(t, err)
	require.Len(t, got, 3)
	require.Equal(t, []int64{1, 3, 2}, []int64{got[0].Group.ID, got[1].Group.ID, got[2].Group.ID})
	require.Zero(t, got[1].EffectiveRateMultiplier)
	require.Nil(t, got[1].APIKey.User.UserGroupRPMOverride)
	require.Zero(t, got[1].APIKey.User.UserGroupRPMOverrideGroupID)
	require.Equal(t, &primaryRPM, repo.key.User.UserGroupRPMOverride)
	require.NotSame(t, repo.key, got[0].APIKey)
	*got[1].APIKey.GroupID = 100
	got[1].APIKey.FallbackGroupIDs[0] = 100
	require.Equal(t, int64(1), *repo.key.GroupID)
	require.Equal(t, int64(3), repo.key.FallbackGroupIDs[0])
	groups.groups[3].Status = StatusDisabled
	got, err = svc.ResolveGroupFallbackCandidates(context.Background(), repo.key, time.Now())
	require.NoError(t, err)
	require.Equal(t, int64(1), got[0].Group.ID, "every new request starts at the original group")
	require.Len(t, got, 2)
}

func TestResolveGroupFallbackCandidatesSubscriptionAndPeakSnapshot(t *testing.T) {
	svc, repo, groups := fallbackFixture()
	repo.key.GroupFallbackEnabled = true
	repo.key.FallbackGroupIDs = []int64{3, 2, 6}
	groups.groups[3].SubscriptionType = SubscriptionTypeSubscription
	groups.groups[3].PeakRateEnabled = true
	groups.groups[3].PeakStart, groups.groups[3].PeakEnd = "10:00", "12:00"
	groups.groups[3].RateMultiplier, groups.groups[3].PeakRateMultiplier = 1, 3
	groups.groups[6].SubscriptionType = SubscriptionTypeSubscription
	sub := &UserSubscription{ID: 30, UserID: 7, GroupID: 3, Status: SubscriptionStatusActive, ExpiresAt: time.Now().Add(time.Hour)}
	svc.userSubRepo = &fallbackSubRepo{subs: map[int64]*UserSubscription{3: sub}}
	at := time.Date(2026, 11, 10, 11, 0, 0, 0, timezone.Location())
	peak, err := svc.ResolveGroupFallbackCandidates(context.Background(), repo.key, at)
	require.NoError(t, err)
	require.Len(t, peak, 3, "the unsubscribed group must be skipped")
	require.Equal(t, int64(2), peak[1].Group.ID)
	require.Equal(t, sub, peak[2].Subscription)
	require.Equal(t, 3.0, peak[2].EffectiveRateMultiplier)
	offPeak, err := svc.ResolveGroupFallbackCandidates(context.Background(), repo.key, at.Add(2*time.Hour))
	require.NoError(t, err)
	require.Equal(t, int64(3), offPeak[1].Group.ID)
	require.Equal(t, 1.0, offPeak[1].EffectiveRateMultiplier)
}

func TestAPIKeyGroupFallbackAuthSnapshotRoundTrip(t *testing.T) {
	svc, repo, _ := fallbackFixture()
	repo.key.GroupFallbackEnabled, repo.key.FallbackGroupIDs = true, []int64{2, 3}
	snapshot := svc.snapshotFromAPIKey(context.Background(), repo.key)
	require.Equal(t, apiKeyAuthSnapshotVersion, snapshot.Version)
	restored := svc.snapshotToAPIKey(repo.key.Key, snapshot)
	require.True(t, restored.GroupFallbackEnabled)
	require.Equal(t, []int64{2, 3}, restored.FallbackGroupIDs)
	restored.FallbackGroupIDs[0] = 100
	require.Equal(t, []int64{2, 3}, snapshot.FallbackGroupIDs)
	require.Equal(t, []int64{2, 3}, repo.key.FallbackGroupIDs)
	legacy := *snapshot
	legacy.Version = 27
	_, used, err := svc.applyAuthCacheEntry(repo.key.Key, &APIKeyAuthCacheEntry{Snapshot: &legacy})
	require.NoError(t, err)
	require.False(t, used, "pre-fallback snapshots must be refreshed")
}

func TestResolveGroupFallbackCandidatesDoesNotGuessUnknownPrices(t *testing.T) {
	svc, repo, _ := fallbackFixture()
	repo.key.GroupFallbackEnabled, repo.key.FallbackGroupIDs = true, []int64{2}
	failure := errors.New("rate lookup unavailable")
	svc.userGroupRateRepo = &fallbackRateRepo{err: failure}
	candidates, err := svc.ResolveGroupFallbackCandidates(context.Background(), repo.key, time.Now())
	require.ErrorIs(t, err, failure)
	require.Nil(t, candidates)
}

func TestAPIKeyGroupFallbackUsesCurrentUserPermissions(t *testing.T) {
	svc, repo, _ := fallbackFixture()
	repo.key.GroupFallbackEnabled, repo.key.FallbackGroupIDs = true, []int64{2, 3}
	// The auth object still permits public groups, but the owner was restricted.
	svc.userRepo = &visibilityUserRepo{user: &User{ID: 7, Status: StatusActive, RestrictPublicGroups: true, AllowedGroups: []int64{1, 2}}}
	candidates, err := svc.ResolveGroupFallbackCandidates(context.Background(), repo.key, time.Now())
	require.NoError(t, err)
	require.Len(t, candidates, 2)
	require.Equal(t, int64(2), candidates[1].Group.ID)
	require.False(t, repo.key.User.RestrictPublicGroups, "do not mutate the authenticated key snapshot")
	_, err = svc.Update(context.Background(), 99, 7, UpdateAPIKeyRequest{FallbackGroupIDs: &repo.key.FallbackGroupIDs})
	require.ErrorIs(t, err, ErrGroupNotAllowed)
	require.Empty(t, repo.writes)
}

func TestAPIKeyGroupFallbackRequiresOwnedActiveSubscription(t *testing.T) {
	for _, tc := range []struct {
		name    string
		userID  int64
		expires time.Time
		allowed bool
	}{
		{"owned active", 7, time.Now().Add(time.Hour), true},
		{"another user", 8, time.Now().Add(time.Hour), false},
		{"expired", 7, time.Now().Add(-time.Hour), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			svc, repo, groups := fallbackFixture()
			groups.groups[2].SubscriptionType = SubscriptionTypeSubscription
			svc.userSubRepo = &fallbackSubRepo{subs: map[int64]*UserSubscription{2: {ID: 22, UserID: tc.userID, GroupID: 2, Status: SubscriptionStatusActive, ExpiresAt: tc.expires}}}
			_, err := svc.Create(context.Background(), 7, CreateAPIKeyRequest{Name: "subscription", GroupID: repo.key.GroupID, GroupFallbackEnabled: true, FallbackGroupIDs: []int64{2}})
			if tc.allowed {
				require.NoError(t, err)
			} else {
				require.ErrorIs(t, err, ErrGroupNotAllowed)
				require.Zero(t, repo.creates)
			}
		})
	}
}
