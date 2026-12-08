package service

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type personalAPIKeyRepoStub struct {
	mu         sync.Mutex
	items      map[string]*UserPersonalAPIKey
	touchCalls int
}

func newPersonalAPIKeyRepoStub() *personalAPIKeyRepoStub {
	return &personalAPIKeyRepoStub{
		items: make(map[string]*UserPersonalAPIKey),
	}
}

func clonePersonalKey(src *UserPersonalAPIKey) *UserPersonalAPIKey {
	if src == nil {
		return nil
	}
	cp := *src
	cp.Scopes = append([]string{}, src.Scopes...)
	cp.AllowedIPs = append([]string{}, src.AllowedIPs...)
	return &cp
}

func (r *personalAPIKeyRepoStub) Create(_ context.Context, key *UserPersonalAPIKey) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.items[key.ID] = clonePersonalKey(key)
	return nil
}

func (r *personalAPIKeyRepoStub) GetByID(_ context.Context, id string) (*UserPersonalAPIKey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	k, ok := r.items[id]
	if !ok || k.RevokedAt != nil {
		return nil, ErrPersonalAPIKeyNotFound
	}
	return clonePersonalKey(k), nil
}

func (r *personalAPIKeyRepoStub) ListByUserID(_ context.Context, userID int64) ([]*UserPersonalAPIKey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var out []*UserPersonalAPIKey
	for _, k := range r.items {
		if k.UserID == userID && k.RevokedAt == nil {
			out = append(out, clonePersonalKey(k))
		}
	}
	return out, nil
}

func (r *personalAPIKeyRepoStub) CountActiveByUserID(_ context.Context, userID int64) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	count := 0
	for _, k := range r.items {
		if k.UserID == userID && k.RevokedAt == nil {
			count++
		}
	}
	return count, nil
}

func (r *personalAPIKeyRepoStub) Update(_ context.Context, userID int64, id string, patch *UserPersonalAPIKeyUpdateInput, updatedAt time.Time) (*UserPersonalAPIKey, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	k, ok := r.items[id]
	if !ok || k.UserID != userID || k.RevokedAt != nil {
		return nil, ErrPersonalAPIKeyNotFound
	}
	if patch.Name != nil {
		k.Name = *patch.Name
	}
	if patch.Description != nil {
		k.Description = *patch.Description
	}
	if patch.Scopes != nil {
		k.Scopes = append([]string{}, *patch.Scopes...)
	}
	if patch.AllowedIPs != nil {
		k.AllowedIPs = append([]string{}, *patch.AllowedIPs...)
	}
	if patch.Enabled != nil {
		k.Enabled = *patch.Enabled
	}
	if patch.ClearExpiry {
		k.ExpiresAt = nil
	} else if patch.ExpiresAt != nil {
		exp := *patch.ExpiresAt
		k.ExpiresAt = &exp
	}
	k.UpdatedAt = updatedAt
	return clonePersonalKey(k), nil
}

func (r *personalAPIKeyRepoStub) Revoke(_ context.Context, userID int64, id string, revokedAt time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	k, ok := r.items[id]
	if !ok || k.UserID != userID || k.RevokedAt != nil {
		return ErrPersonalAPIKeyNotFound
	}
	ts := revokedAt
	k.RevokedAt = &ts
	k.Enabled = false
	k.UpdatedAt = ts
	return nil
}

func (r *personalAPIKeyRepoStub) TouchLastUsed(_ context.Context, id string, keyHash string, lastUsedIP string, now time.Time, _ time.Duration) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.touchCalls++
	if k, ok := r.items[id]; ok && k.KeyHash == keyHash && k.RevokedAt == nil {
		ts := now
		k.LastUsedAt = &ts
		k.LastUsedIP = lastUsedIP
	}
	return nil
}

type personalAPIKeyUserLoaderStub struct {
	users map[int64]*User
}

func (s *personalAPIKeyUserLoaderStub) GetByID(_ context.Context, id int64) (*User, error) {
	u, ok := s.users[id]
	if !ok {
		return nil, ErrPersonalAPIKeyNotFound
	}
	return u, nil
}

func TestUserPersonalAPIKeyService_CreateAuthAndThrottle(t *testing.T) {
	repo := newPersonalAPIKeyRepoStub()
	u11 := &User{ID: 11, Status: StatusActive, Role: RoleUser, Concurrency: 5, Email: "u11@example.com"}
	require.NoError(t, u11.SetPassword("StrongPass123!"))
	u22 := &User{ID: 22, Status: "disabled", Role: RoleUser, Concurrency: 5, Email: "u22@example.com"}
	require.NoError(t, u22.SetPassword("StrongPass123!"))
	u33NoPwd := &User{ID: 33, Status: StatusActive, Role: RoleUser, Concurrency: 5, Email: "u33@example.com"}
	users := &personalAPIKeyUserLoaderStub{
		users: map[int64]*User{
			11: u11,
			22: u22,
			33: u33NoPwd,
		},
	}
	svc := NewUserPersonalAPIKeyService(repo, users)
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	svc.now = func() time.Time { return now }

	ctx := context.Background()
	exp := now.Add(2 * time.Hour)

	// 未提供密码、错误密码及未设密码账户均应拒绝创建
	_, err := svc.Create(ctx, 11, UserPersonalAPIKeyCreateInput{
		Name:   "no-pwd",
		Scopes: []string{PersonalScopeProfileRead},
	})
	require.ErrorIs(t, err, ErrPersonalAPIKeyPasswordRequired)

	_, err = svc.Create(ctx, 11, UserPersonalAPIKeyCreateInput{
		Name:     "wrong-pwd",
		Scopes:   []string{PersonalScopeProfileRead},
		Password: "WrongPassword!",
	})
	require.ErrorIs(t, err, ErrPersonalAPIKeyInvalidPassword)

	_, err = svc.Create(ctx, 33, UserPersonalAPIKeyCreateInput{
		Name:     "oauth-only-no-pwd",
		Scopes:   []string{PersonalScopeProfileRead},
		Password: "AnyPassword123!",
	})
	require.ErrorIs(t, err, ErrPersonalAPIKeyPasswordNotSet)

	created, err := svc.Create(ctx, 11, UserPersonalAPIKeyCreateInput{
		Name:       "partner-sync",
		Scopes:     []string{PersonalScopeProfileRead, PersonalScopeUsageRead, PersonalScopeProfileRead},
		AllowedIPs: []string{"198.51.100.0/24", "203.0.113.5"},
		ExpiresAt:  &exp,
		Password:   "StrongPass123!",
	})
	require.NoError(t, err)
	require.True(t, strings.HasPrefix(created.PlaintextKey, PersonalAPIKeyPrefix))
	require.NotEqual(t, created.PlaintextKey, created.Key.KeyHash)
	require.Equal(t, []string{PersonalScopeProfileRead, PersonalScopeUsageRead}, created.Key.Scopes)
	require.Equal(t, []string{"198.51.100.0/24", "203.0.113.5"}, created.Key.AllowedIPs)

	// 正确凭证与白名单 CIDR 放行，第 1 次触发 TouchLastUsed
	res, err := svc.Authenticate(ctx, created.PlaintextKey, "198.51.100.42")
	require.NoError(t, err)
	require.Equal(t, int64(11), res.User.ID)
	require.Equal(t, 1, repo.touchCalls)

	// 1 分钟内第 2 次调用节流不重复写库
	now = now.Add(30 * time.Second)
	_, err = svc.Authenticate(ctx, created.PlaintextKey, "203.0.113.5")
	require.NoError(t, err)
	require.Equal(t, 1, repo.touchCalls)

	// 超过 1 分钟后再次更新 TouchLastUsed
	now = now.Add(31 * time.Second)
	_, err = svc.Authenticate(ctx, created.PlaintextKey, "203.0.113.5")
	require.NoError(t, err)
	require.Equal(t, 2, repo.touchCalls)

	// IP 不在白名单拒绝
	_, err = svc.Authenticate(ctx, created.PlaintextKey, "8.8.8.8")
	require.ErrorIs(t, err, ErrPersonalAPIKeyIPDenied)

	// 错误 secret 拒绝
	_, err = svc.Authenticate(ctx, PersonalAPIKeyPrefix+created.Key.ID+".wrong-secret", "203.0.113.5")
	require.ErrorIs(t, err, ErrPersonalAPIKeyUnauthorized)

	// 跨用户更新与吊销均被归属隔离拒绝
	newName := "hijack"
	_, err = svc.Update(ctx, 999, created.Key.ID, UserPersonalAPIKeyUpdateInput{Name: &newName})
	require.ErrorIs(t, err, ErrPersonalAPIKeyNotFound)
	require.ErrorIs(t, svc.Revoke(ctx, 999, created.Key.ID), ErrPersonalAPIKeyNotFound)

	// 禁用密钥拒绝
	disabled := false
	_, err = svc.Update(ctx, 11, created.Key.ID, UserPersonalAPIKeyUpdateInput{Enabled: &disabled})
	require.NoError(t, err)
	_, err = svc.Authenticate(ctx, created.PlaintextKey, "203.0.113.5")
	require.ErrorIs(t, err, ErrPersonalAPIKeyUnauthorized)

	// 重新启用后过期拒绝
	enabled := true
	_, err = svc.Update(ctx, 11, created.Key.ID, UserPersonalAPIKeyUpdateInput{Enabled: &enabled})
	require.NoError(t, err)
	now = exp.Add(time.Second)
	_, err = svc.Authenticate(ctx, created.PlaintextKey, "203.0.113.5")
	require.ErrorIs(t, err, ErrPersonalAPIKeyUnauthorized)

	// 停用用户的密钥即使不过期也应被拒绝
	now = time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	u22Key, err := svc.Create(ctx, 22, UserPersonalAPIKeyCreateInput{
		Name:     "disabled-user-key",
		Scopes:   []string{PersonalScopeProfileRead},
		Password: "StrongPass123!",
	})
	require.NoError(t, err)
	_, err = svc.Authenticate(ctx, u22Key.PlaintextKey, "1.1.1.1")
	require.ErrorIs(t, err, ErrPersonalAPIKeyUnauthorized)
}

func TestUserPersonalAPIKeyService_ValidationAndQuota(t *testing.T) {
	repo := newPersonalAPIKeyRepoStub()
	svc := NewUserPersonalAPIKeyService(repo, nil)
	ctx := context.Background()

	// 空 scope、越权 admin scope、非法 IP 均应拒绝
	_, err := svc.Create(ctx, 1, UserPersonalAPIKeyCreateInput{Name: "empty-scope"})
	require.ErrorIs(t, err, ErrPersonalAPIKeyInvalidScope)

	_, err = svc.Create(ctx, 1, UserPersonalAPIKeyCreateInput{
		Name:   "bad-scope",
		Scopes: []string{"admin:*"},
	})
	require.ErrorIs(t, err, ErrPersonalAPIKeyInvalidScope)

	_, err = svc.Create(ctx, 1, UserPersonalAPIKeyCreateInput{
		Name:       "bad-ip",
		Scopes:     []string{PersonalScopeProfileRead},
		AllowedIPs: []string{"not-an-ip"},
	})
	require.ErrorIs(t, err, ErrPersonalAPIKeyInvalidIP)

	// 单用户最多 MaxPersonalAPIKeysPerUser 个有效密钥
	for i := 0; i < MaxPersonalAPIKeysPerUser; i++ {
		_, err = svc.Create(ctx, 1, UserPersonalAPIKeyCreateInput{
			Name:   "key",
			Scopes: []string{PersonalScopeProfileRead},
		})
		require.NoError(t, err)
	}
	_, err = svc.Create(ctx, 1, UserPersonalAPIKeyCreateInput{
		Name:   "over-limit",
		Scopes: []string{PersonalScopeProfileRead},
	})
	require.ErrorIs(t, err, ErrPersonalAPIKeyLimitExceeded)
}
