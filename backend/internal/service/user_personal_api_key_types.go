package service

import (
	"context"
	"errors"
	"strings"
	"time"
)

const (
	// PersonalAPIKeyPrefix 是个人 / Partner 界面 API 密钥固定前缀。
	// 格式为 uak_<id>.<secret>，与网关 sk-... 及受限管理 sak_... 完全隔离。
	PersonalAPIKeyPrefix = "uak_"

	// MaxPersonalAPIKeysPerUser 限制单用户最多保留的未吊销个人密钥数量。
	MaxPersonalAPIKeysPerUser = 20
)

var (
	ErrPersonalAPIKeyNotFound         = errors.New("personal api key not found")
	ErrPersonalAPIKeyLimitExceeded    = errors.New("personal api key count limit exceeded")
	ErrPersonalAPIKeyInvalidScope     = errors.New("personal api key contains unsupported scope")
	ErrPersonalAPIKeyInvalidIP        = errors.New("personal api key contains invalid allowed_ips entry")
	ErrPersonalAPIKeyInvalidInput     = errors.New("personal api key input is invalid")
	ErrPersonalAPIKeyPasswordRequired = errors.New("login password is required to create personal api key")
	ErrPersonalAPIKeyInvalidPassword  = errors.New("invalid login password")
	ErrPersonalAPIKeyPasswordNotSet   = errors.New("account has no login password set")
)

// 支持的个人 / Partner 密钥最小权限作用域白名单。
// 严格排除改密、2FA、Passkey、返利提现及 personal-keys 自身管理，防自我提权。
const (
	PersonalScopeProfileRead       = "profile:read"
	PersonalScopeKeysRead          = "keys:read"
	PersonalScopeKeysWrite         = "keys:write"
	PersonalScopeUsageRead         = "usage:read"
	PersonalScopeRedeemWrite       = "redeem:write"
	PersonalScopeGroupsRead        = "groups:read"
	PersonalScopeSubscriptionsRead = "subscriptions:read"
	PersonalScopeAnnouncementsRead = "announcements:read"
)

var allowedPersonalAPIKeyScopes = map[string]struct{}{
	PersonalScopeProfileRead:       {},
	PersonalScopeKeysRead:          {},
	PersonalScopeKeysWrite:         {},
	PersonalScopeUsageRead:         {},
	PersonalScopeRedeemWrite:       {},
	PersonalScopeGroupsRead:        {},
	PersonalScopeSubscriptionsRead: {},
	PersonalScopeAnnouncementsRead: {},
}

// AllowedPersonalAPIKeyScopes 返回所有允许授予的个人密钥 scope 列表（有序只读拷贝）。
func AllowedPersonalAPIKeyScopes() []string {
	return []string{
		PersonalScopeProfileRead,
		PersonalScopeKeysRead,
		PersonalScopeKeysWrite,
		PersonalScopeUsageRead,
		PersonalScopeRedeemWrite,
		PersonalScopeGroupsRead,
		PersonalScopeSubscriptionsRead,
		PersonalScopeAnnouncementsRead,
	}
}

// IsValidPersonalAPIKeyScope 判断单个 scope 是否在允许白名单内。
func IsValidPersonalAPIKeyScope(scope string) bool {
	_, ok := allowedPersonalAPIKeyScopes[strings.TrimSpace(scope)]
	return ok
}

// UserPersonalAPIKey 表示用户的个人 / Partner 控制面密钥实体（不存储明文密钥）。
type UserPersonalAPIKey struct {
	ID          string     `json:"id"`
	UserID      int64      `json:"user_id"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	KeyPrefix   string     `json:"key_prefix"`
	KeyHash     string     `json:"-"`
	Scopes      []string   `json:"scopes"`
	AllowedIPs  []string   `json:"allowed_ips"`
	Enabled     bool       `json:"enabled"`
	ExpiresAt   *time.Time `json:"expires_at,omitempty"`
	LastUsedAt  *time.Time `json:"last_used_at,omitempty"`
	LastUsedIP  string     `json:"last_used_ip,omitempty"`
	RevokedAt   *time.Time `json:"revoked_at,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
}

// HasScope 检查密钥是否拥有目标作用域（必须严格命中，不支持通配符提权）。
func (k *UserPersonalAPIKey) HasScope(scope string) bool {
	if k == nil || scope == "" {
		return false
	}
	for _, s := range k.Scopes {
		if s == scope {
			return true
		}
	}
	return false
}

// UserPersonalAPIKeyCreateInput 创建个人密钥入参。
type UserPersonalAPIKeyCreateInput struct {
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Scopes      []string   `json:"scopes"`
	AllowedIPs  []string   `json:"allowed_ips"`
	ExpiresAt   *time.Time `json:"expires_at"`
	Password    string     `json:"password"`
}

// UserPersonalAPIKeyUpdateInput 更新个人密钥入参（nil 字段保持不变）。
type UserPersonalAPIKeyUpdateInput struct {
	Name        *string    `json:"name"`
	Description *string    `json:"description"`
	Scopes      *[]string  `json:"scopes"`
	AllowedIPs  *[]string  `json:"allowed_ips"`
	Enabled     *bool      `json:"enabled"`
	ExpiresAt   *time.Time `json:"expires_at"`
	ClearExpiry bool       `json:"clear_expiry"`
}

// UserPersonalAPIKeyCreateResult 创建密钥的响应（PlaintextKey 仅此次返回）。
type UserPersonalAPIKeyCreateResult struct {
	Key          *UserPersonalAPIKey `json:"key"`
	PlaintextKey string              `json:"plaintext_key"`
}

// UserPersonalAPIKeyRepository 定义个人控制面密钥持久化接口。
type UserPersonalAPIKeyRepository interface {
	Create(ctx context.Context, key *UserPersonalAPIKey) error
	GetByID(ctx context.Context, id string) (*UserPersonalAPIKey, error)
	ListByUserID(ctx context.Context, userID int64) ([]*UserPersonalAPIKey, error)
	CountActiveByUserID(ctx context.Context, userID int64) (int, error)
	Update(ctx context.Context, userID int64, id string, patch *UserPersonalAPIKeyUpdateInput, updatedAt time.Time) (*UserPersonalAPIKey, error)
	Revoke(ctx context.Context, userID int64, id string, revokedAt time.Time) error
	TouchLastUsed(ctx context.Context, id string, keyHash string, lastUsedIP string, now time.Time, minInterval time.Duration) error
}
