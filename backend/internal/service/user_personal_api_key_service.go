package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ip"
)

const (
	personalKeyIDBytes       = 8
	personalKeySecretBytes   = 24
	personalKeyTouchInterval = time.Minute
	personalKeyMaxNameRunes  = 80
	personalKeyMaxDescRunes  = 256
)

var (
	ErrPersonalAPIKeyUnauthorized = errors.New("invalid or inactive personal api key")
	ErrPersonalAPIKeyIPDenied     = errors.New("personal api key access denied for client ip")
)

// PersonalAPIKeyUserLoader 加载并校验密钥所属用户的实时状态。
type PersonalAPIKeyUserLoader interface {
	GetByID(ctx context.Context, id int64) (*User, error)
}

// PersonalAPIKeyAuthResult 返回个人密钥认证通过后的密钥与实时用户信息。
type PersonalAPIKeyAuthResult struct {
	Key  *UserPersonalAPIKey
	User *User
}

// UserPersonalAPIKeyService 管理用户个人 / Partner 控制面 API 密钥。
type UserPersonalAPIKeyService struct {
	repo       UserPersonalAPIKeyRepository
	userLoader PersonalAPIKeyUserLoader
	now        func() time.Time

	touchMu   sync.Mutex
	lastTouch map[string]time.Time
}

// NewUserPersonalAPIKeyService 创建个人 API 密钥服务实例。
func NewUserPersonalAPIKeyService(
	repo UserPersonalAPIKeyRepository,
	userLoader PersonalAPIKeyUserLoader,
) *UserPersonalAPIKeyService {
	return &UserPersonalAPIKeyService{
		repo:       repo,
		userLoader: userLoader,
		now:        func() time.Time { return time.Now().UTC() },
		lastTouch:  make(map[string]time.Time),
	}
}

func (s *UserPersonalAPIKeyService) currentTime() time.Time {
	if s != nil && s.now != nil {
		return s.now().UTC()
	}
	return time.Now().UTC()
}

// Create 为指定用户创建个人 API 密钥，明文密钥仅此次返回。
func (s *UserPersonalAPIKeyService) Create(
	ctx context.Context,
	userID int64,
	input UserPersonalAPIKeyCreateInput,
) (*UserPersonalAPIKeyCreateResult, error) {
	if s == nil || s.repo == nil {
		return nil, errors.New("user personal api key service is not initialized")
	}
	if userID <= 0 {
		return nil, ErrPersonalAPIKeyInvalidInput
	}

	if s.userLoader != nil {
		if strings.TrimSpace(input.Password) == "" {
			return nil, ErrPersonalAPIKeyPasswordRequired
		}
		user, err := s.userLoader.GetByID(ctx, userID)
		if err != nil || user == nil {
			return nil, ErrPersonalAPIKeyUnauthorized
		}
		if strings.TrimSpace(user.PasswordHash) == "" {
			return nil, ErrPersonalAPIKeyPasswordNotSet
		}
		if !user.CheckPassword(input.Password) {
			return nil, ErrPersonalAPIKeyInvalidPassword
		}
	}

	name := strings.TrimSpace(input.Name)
	if name == "" || utf8.RuneCountInString(name) > personalKeyMaxNameRunes {
		return nil, ErrPersonalAPIKeyInvalidInput
	}
	desc := strings.TrimSpace(input.Description)
	if utf8.RuneCountInString(desc) > personalKeyMaxDescRunes {
		return nil, ErrPersonalAPIKeyInvalidInput
	}

	scopes, err := sanitizeAndValidatePersonalScopes(input.Scopes)
	if err != nil {
		return nil, err
	}
	allowedIPs, err := sanitizeAndValidatePersonalIPs(input.AllowedIPs)
	if err != nil {
		return nil, err
	}

	now := s.currentTime()
	var expiresAt *time.Time
	if input.ExpiresAt != nil && !input.ExpiresAt.IsZero() {
		exp := input.ExpiresAt.UTC()
		if !exp.After(now) {
			return nil, ErrPersonalAPIKeyInvalidInput
		}
		expiresAt = &exp
	}

	count, err := s.repo.CountActiveByUserID(ctx, userID)
	if err != nil {
		return nil, err
	}
	if count >= MaxPersonalAPIKeysPerUser {
		return nil, ErrPersonalAPIKeyLimitExceeded
	}

	keyID, err := randomHexToken(personalKeyIDBytes)
	if err != nil {
		return nil, err
	}
	secret, err := randomHexToken(personalKeySecretBytes)
	if err != nil {
		return nil, err
	}

	plaintext := PersonalAPIKeyPrefix + keyID + "." + secret
	prefixLen := min(8, len(keyID))
	keyPrefix := PersonalAPIKeyPrefix + keyID[:prefixLen] + "..."

	entity := &UserPersonalAPIKey{
		ID:          keyID,
		UserID:      userID,
		Name:        name,
		Description: desc,
		KeyPrefix:   keyPrefix,
		KeyHash:     sha256HexString(secret),
		Scopes:      scopes,
		AllowedIPs:  allowedIPs,
		Enabled:     true,
		ExpiresAt:   expiresAt,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	type personalAPIKeyCappedCreator interface {
		CreateWithLimit(ctx context.Context, key *UserPersonalAPIKey, maxKeys int) error
	}
	if capped, ok := s.repo.(personalAPIKeyCappedCreator); ok {
		if err := capped.CreateWithLimit(ctx, entity, MaxPersonalAPIKeysPerUser); err != nil {
			return nil, err
		}
	} else {
		if err := s.repo.Create(ctx, entity); err != nil {
			return nil, err
		}
	}
	return &UserPersonalAPIKeyCreateResult{
		Key:          entity,
		PlaintextKey: plaintext,
	}, nil
}

// List 列出用户全部未吊销的个人 API 密钥。
func (s *UserPersonalAPIKeyService) List(ctx context.Context, userID int64) ([]*UserPersonalAPIKey, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrPersonalAPIKeyInvalidInput
	}
	return s.repo.ListByUserID(ctx, userID)
}

// Update 更新指定用户的个人 API 密钥元数据（通过 SQL user_id 隔离防止跨用户越权）。
func (s *UserPersonalAPIKeyService) Update(
	ctx context.Context,
	userID int64,
	keyID string,
	patch UserPersonalAPIKeyUpdateInput,
) (*UserPersonalAPIKey, error) {
	if s == nil || s.repo == nil {
		return nil, errors.New("user personal api key service is not initialized")
	}
	keyID = strings.TrimSpace(keyID)
	if userID <= 0 || keyID == "" {
		return nil, ErrPersonalAPIKeyInvalidInput
	}

	sanitized := UserPersonalAPIKeyUpdateInput{
		Enabled:     patch.Enabled,
		ClearExpiry: patch.ClearExpiry,
	}
	hasField := patch.Enabled != nil || patch.ClearExpiry

	if patch.Name != nil {
		name := strings.TrimSpace(*patch.Name)
		if name == "" || utf8.RuneCountInString(name) > personalKeyMaxNameRunes {
			return nil, ErrPersonalAPIKeyInvalidInput
		}
		sanitized.Name = &name
		hasField = true
	}
	if patch.Description != nil {
		desc := strings.TrimSpace(*patch.Description)
		if utf8.RuneCountInString(desc) > personalKeyMaxDescRunes {
			return nil, ErrPersonalAPIKeyInvalidInput
		}
		sanitized.Description = &desc
		hasField = true
	}
	if patch.Scopes != nil {
		scopes, err := sanitizeAndValidatePersonalScopes(*patch.Scopes)
		if err != nil {
			return nil, err
		}
		sanitized.Scopes = &scopes
		hasField = true
	}
	if patch.AllowedIPs != nil {
		allowedIPs, err := sanitizeAndValidatePersonalIPs(*patch.AllowedIPs)
		if err != nil {
			return nil, err
		}
		sanitized.AllowedIPs = &allowedIPs
		hasField = true
	}

	now := s.currentTime()
	if !patch.ClearExpiry && patch.ExpiresAt != nil && !patch.ExpiresAt.IsZero() {
		exp := patch.ExpiresAt.UTC()
		if !exp.After(now) {
			return nil, ErrPersonalAPIKeyInvalidInput
		}
		sanitized.ExpiresAt = &exp
		hasField = true
	}
	if !hasField {
		return nil, ErrPersonalAPIKeyInvalidInput
	}

	return s.repo.Update(ctx, userID, keyID, &sanitized, now)
}

// Revoke 撤销指定用户的个人 API 密钥。
func (s *UserPersonalAPIKeyService) Revoke(ctx context.Context, userID int64, keyID string) error {
	if s == nil || s.repo == nil || userID <= 0 || strings.TrimSpace(keyID) == "" {
		return ErrPersonalAPIKeyInvalidInput
	}
	return s.repo.Revoke(ctx, userID, strings.TrimSpace(keyID), s.currentTime())
}

// Authenticate 验证 uak_<id>.<secret> 密钥、状态、有效期、IP 白名单与所属用户状态。
func (s *UserPersonalAPIKeyService) Authenticate(
	ctx context.Context,
	rawToken string,
	clientIP string,
) (*PersonalAPIKeyAuthResult, error) {
	if s == nil || s.repo == nil {
		return nil, ErrPersonalAPIKeyUnauthorized
	}

	keyID, secret, ok := parsePersonalAPIKeyToken(rawToken)
	if !ok {
		return nil, ErrPersonalAPIKeyUnauthorized
	}

	record, err := s.repo.GetByID(ctx, keyID)
	if err != nil || record == nil {
		return nil, ErrPersonalAPIKeyUnauthorized
	}

	expectedHash := sha256HexString(secret)
	if subtle.ConstantTimeCompare([]byte(record.KeyHash), []byte(expectedHash)) != 1 {
		return nil, ErrPersonalAPIKeyUnauthorized
	}

	now := s.currentTime()
	if !record.Enabled || record.RevokedAt != nil {
		return nil, ErrPersonalAPIKeyUnauthorized
	}
	if record.ExpiresAt != nil && !record.ExpiresAt.After(now) {
		return nil, ErrPersonalAPIKeyUnauthorized
	}

	if len(record.AllowedIPs) > 0 {
		allowed, _ := ip.CheckIPRestriction(clientIP, record.AllowedIPs, nil)
		if !allowed {
			return nil, ErrPersonalAPIKeyIPDenied
		}
	}

	var user *User
	if s.userLoader != nil {
		user, err = s.userLoader.GetByID(ctx, record.UserID)
		if err != nil || user == nil || !user.IsActive() {
			return nil, ErrPersonalAPIKeyUnauthorized
		}
	} else {
		user = &User{
			ID:     record.UserID,
			Status: StatusActive,
			Role:   RoleUser,
		}
	}

	if s.shouldTouchLastUsed(record.ID, now) {
		// best-effort 节流更新最近使用时间，失败不阻断合法调用
		_ = s.repo.TouchLastUsed(ctx, record.ID, record.KeyHash, clientIP, now, personalKeyTouchInterval)
	}

	return &PersonalAPIKeyAuthResult{
		Key:  record,
		User: user,
	}, nil
}

func (s *UserPersonalAPIKeyService) shouldTouchLastUsed(keyID string, now time.Time) bool {
	s.touchMu.Lock()
	defer s.touchMu.Unlock()
	if prev, ok := s.lastTouch[keyID]; ok && now.Sub(prev) < personalKeyTouchInterval {
		return false
	}
	if len(s.lastTouch) >= 4096 {
		for k, ts := range s.lastTouch {
			if now.Sub(ts) >= personalKeyTouchInterval {
				delete(s.lastTouch, k)
			}
		}
	}
	s.lastTouch[keyID] = now
	return true
}

func parsePersonalAPIKeyToken(raw string) (keyID, secret string, ok bool) {
	trimmed := strings.TrimSpace(raw)
	if !strings.HasPrefix(trimmed, PersonalAPIKeyPrefix) {
		return "", "", false
	}
	body := strings.TrimPrefix(trimmed, PersonalAPIKeyPrefix)
	dotIdx := strings.IndexByte(body, '.')
	if dotIdx <= 0 || dotIdx >= len(body)-1 {
		return "", "", false
	}
	keyID = body[:dotIdx]
	secret = body[dotIdx+1:]
	if keyID == "" || secret == "" || strings.ContainsAny(keyID, " \t\r\n") || strings.ContainsAny(secret, " \t\r\n") {
		return "", "", false
	}
	return keyID, secret, true
}

func sanitizeAndValidatePersonalScopes(scopes []string) ([]string, error) {
	if len(scopes) == 0 {
		return nil, ErrPersonalAPIKeyInvalidScope
	}
	seen := make(map[string]struct{}, len(scopes))
	out := make([]string, 0, len(scopes))
	for _, raw := range scopes {
		scope := strings.TrimSpace(raw)
		if scope == "" {
			continue
		}
		if !IsValidPersonalAPIKeyScope(scope) {
			return nil, ErrPersonalAPIKeyInvalidScope
		}
		if _, dup := seen[scope]; dup {
			continue
		}
		seen[scope] = struct{}{}
		out = append(out, scope)
	}
	if len(out) == 0 {
		return nil, ErrPersonalAPIKeyInvalidScope
	}
	return out, nil
}

func sanitizeAndValidatePersonalIPs(patterns []string) ([]string, error) {
	if len(patterns) == 0 {
		return []string{}, nil
	}
	seen := make(map[string]struct{}, len(patterns))
	out := make([]string, 0, len(patterns))
	for _, raw := range patterns {
		p := strings.TrimSpace(raw)
		if p == "" {
			continue
		}
		if _, dup := seen[p]; dup {
			continue
		}
		seen[p] = struct{}{}
		out = append(out, p)
	}
	if len(ip.ValidateIPPatterns(out)) > 0 {
		return nil, ErrPersonalAPIKeyInvalidIP
	}
	return out, nil
}

func randomHexToken(numBytes int) (string, error) {
	buf := make([]byte, numBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func sha256HexString(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}
