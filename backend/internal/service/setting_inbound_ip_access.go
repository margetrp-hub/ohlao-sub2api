package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/netip"
	"sort"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

const (
	UserIPWhitelistStatusApproved = "approved"
	UserIPWhitelistStatusPending  = "pending"
	UserIPWhitelistStatusRejected = "rejected"

	inboundIPAccessCacheTTL  = 60 * time.Second
	inboundIPAccessErrorTTL  = 5 * time.Second
	inboundIPAccessDBTimeout = 5 * time.Second

	maxPendingUserIPWhitelistPerUser = 3
	maxUserIPWhitelistEntriesTotal   = 5000
	maxInboundIPRulesPerList         = 2000
)

var (
	// protectedInboundNetworks 包含回环、私网、链路本地、Tailscale CGNAT 以及 Cloudflare 官方回源段，
	// 黑名单与用户自助提交严禁命中这些网段，防止反代或管理链路被自锁。
	protectedInboundNetworks = mustParseInboundPrefixes([]string{
		"127.0.0.0/8",
		"::1/128",
		"10.0.0.0/8",
		"172.16.0.0/12",
		"192.168.0.0/16",
		"169.254.0.0/16",
		"100.64.0.0/10",
		"fc00::/7",
		"fe80::/10",
		// Official Cloudflare IPv4
		"173.245.48.0/20",
		"103.21.244.0/22",
		"103.22.200.0/22",
		"103.31.4.0/22",
		"141.101.64.0/18",
		"108.162.192.0/18",
		"190.93.240.0/20",
		"188.114.96.0/20",
		"197.234.240.0/22",
		"198.41.128.0/17",
		"162.158.0.0/15",
		"104.16.0.0/13",
		"104.24.0.0/14",
		"172.64.0.0/13",
		"131.0.72.0/22",
		// Official Cloudflare IPv6
		"2400:cb00::/32",
		"2606:4700::/32",
		"2803:f800::/32",
		"2405:b500::/32",
		"2405:8100::/32",
		"2a06:98c0::/29",
		"2c0f:f248::/32",
	})
)

func mustParseInboundPrefixes(cidrs []string) []netip.Prefix {
	out := make([]netip.Prefix, 0, len(cidrs))
	for _, c := range cidrs {
		p, err := netip.ParsePrefix(c)
		if err == nil {
			out = append(out, p.Masked())
		}
	}
	return out
}

// BlockedIPEntry 表示一条静态或从 Cloudflare 同步的黑名单 IP / CIDR 记录。
type BlockedIPEntry struct {
	Value     string `json:"value"`
	Note      string `json:"note"`
	CreatedAt string `json:"created_at"`
	CFRuleID  string `json:"cf_rule_id,omitempty"`
}

// InvalidAuthAbuseRuntimeSettings 表示后台可热调节的无效 API Key 滥用拦截配置。
type InvalidAuthAbuseRuntimeSettings struct {
	Enabled       bool `json:"enabled"`
	Threshold     int  `json:"threshold"`
	WindowSeconds int  `json:"window_seconds"`
	BlockSeconds  int  `json:"block_seconds"`
	Capacity      int  `json:"capacity"`
}

// UserIPWhitelistPolicy 表示左侧导航「IP 白名单申请」的充值自动审批与配额策略。
type UserIPWhitelistPolicy struct {
	Enabled                   bool    `json:"enabled"`
	RechargePerSlot           float64 `json:"recharge_per_slot"`
	MaxSlotsPerUser           int     `json:"max_slots_per_user"`
	AllowManualReview         bool    `json:"allow_manual_review"`
	SyncWhitelistToCloudflare bool    `json:"sync_whitelist_to_cloudflare"`
}

// CloudflareIPSyncSettings 表示 Sub2API 与 Cloudflare Zone IP Access Rules 同步配置。
type CloudflareIPSyncSettings struct {
	Enabled           bool   `json:"enabled"`
	ZoneID            string `json:"zone_id"`
	APITokenEncrypted string `json:"api_token_encrypted,omitempty"`
	LastSyncedAt      string `json:"last_synced_at,omitempty"`
	LastSyncStatus    string `json:"last_sync_status,omitempty"`
	LastSyncMessage   string `json:"last_sync_message,omitempty"`
	apiTokenPlain     string
}

// InboundIPAccessSettings 为 Sub2API 入站 IP 访问控制的完整持久化设置。
type InboundIPAccessSettings struct {
	Enabled          bool                            `json:"enabled"`
	TrustedIPs       []string                        `json:"trusted_ips"`
	BlockedIPs       []BlockedIPEntry                `json:"blocked_ips"`
	InvalidAuthAbuse InvalidAuthAbuseRuntimeSettings `json:"invalid_auth_abuse"`
	SelfService      UserIPWhitelistPolicy           `json:"self_service"`
	Cloudflare       CloudflareIPSyncSettings        `json:"cloudflare"`
}

// InboundIPAccessUpdateInput 为管理员更新设置时的输入结构（支持显式更新或清空 CF Token）。
type InboundIPAccessUpdateInput struct {
	Enabled          bool                            `json:"enabled"`
	TrustedIPs       []string                        `json:"trusted_ips"`
	BlockedIPs       []BlockedIPEntry                `json:"blocked_ips"`
	InvalidAuthAbuse InvalidAuthAbuseRuntimeSettings `json:"invalid_auth_abuse"`
	SelfService      UserIPWhitelistPolicy           `json:"self_service"`
	Cloudflare       struct {
		Enabled       bool   `json:"enabled"`
		ZoneID        string `json:"zone_id"`
		APIToken      string `json:"api_token"`
		ClearAPIToken bool   `json:"clear_api_token"`
	} `json:"cloudflare"`
	CurrentClientIP string `json:"-"`
}

// UserIPWhitelistEntry 为用户提交的单个公网 IP 白名单申请记录。
type UserIPWhitelistEntry struct {
	ID           string `json:"id"`
	UserID       int64  `json:"user_id"`
	UserEmail    string `json:"user_email"`
	IP           string `json:"ip"`
	Note         string `json:"note"`
	Status       string `json:"status"` // approved | pending | rejected
	AutoApproved bool   `json:"auto_approved"`
	CFRuleID     string `json:"cf_rule_id,omitempty"`
	RejectReason string `json:"reject_reason,omitempty"`
	CreatedAt    string `json:"created_at"`
	ReviewedAt   string `json:"reviewed_at,omitempty"`
	ReviewedBy   int64  `json:"reviewed_by,omitempty"`
}

// UserIPWhitelistOverview 为用户侧白名单申请页面返回值。
type UserIPWhitelistOverview struct {
	Enabled            bool                   `json:"enabled"`
	RechargePerSlot    float64                `json:"recharge_per_slot"`
	MaxSlotsPerUser    int                    `json:"max_slots_per_user"`
	AllowManualReview  bool                   `json:"allow_manual_review"`
	TotalRecharged     float64                `json:"total_recharged"`
	AutoQuota          int                    `json:"auto_quota"`
	ApprovedCount      int                    `json:"approved_count"`
	PendingCount       int                    `json:"pending_count"`
	RemainingAutoSlots int                    `json:"remaining_auto_slots"`
	CurrentClientIP    string                 `json:"current_client_ip"`
	Entries            []UserIPWhitelistEntry `json:"entries"`
}

// InboundIPAccessDecision 为入口中间件的快速判定结果。
type InboundIPAccessDecision struct {
	Allowed bool
	Trusted bool
	Blocked bool
}

type compiledInboundIPAccess struct {
	settings  InboundIPAccessSettings
	trusted   []netip.Prefix
	blocked   []netip.Prefix
	expiresAt int64
}

// DefaultInboundIPAccessSettings 返回入站 IP 访问控制的默认配置。
func DefaultInboundIPAccessSettings(cfg *config.Config) *InboundIPAccessSettings {
	abuse := InvalidAuthAbuseRuntimeSettings{
		Enabled:       true,
		Threshold:     120,
		WindowSeconds: 60,
		BlockSeconds:  60,
		Capacity:      16384,
	}
	if cfg != nil {
		c := cfg.APIKeyAuth.InvalidAbuse
		if c.Threshold > 0 {
			abuse.Enabled = c.Enabled
			abuse.Threshold = c.Threshold
			abuse.WindowSeconds = c.WindowSeconds
			abuse.BlockSeconds = c.BlockSeconds
			abuse.Capacity = c.Capacity
		}
	}
	return &InboundIPAccessSettings{
		Enabled:          true,
		TrustedIPs:       []string{},
		BlockedIPs:       []BlockedIPEntry{},
		InvalidAuthAbuse: abuse,
		SelfService: UserIPWhitelistPolicy{
			Enabled:                   true,
			RechargePerSlot:           100,
			MaxSlotsPerUser:           5,
			AllowManualReview:         true,
			SyncWhitelistToCloudflare: true,
		},
		Cloudflare: CloudflareIPSyncSettings{
			Enabled: false,
		},
	}
}

func normalizeInvalidAuthAbuseRuntimeSettings(s *InvalidAuthAbuseRuntimeSettings, cfg *config.Config) {
	if s == nil {
		return
	}
	def := DefaultInboundIPAccessSettings(cfg).InvalidAuthAbuse
	if s.Threshold == 0 {
		s.Threshold = def.Threshold
	} else if s.Threshold < 10 {
		s.Threshold = 10
	} else if s.Threshold > 10000 {
		s.Threshold = 10000
	}
	if s.WindowSeconds == 0 {
		s.WindowSeconds = def.WindowSeconds
	} else if s.WindowSeconds < 1 {
		s.WindowSeconds = 1
	} else if s.WindowSeconds > 3600 {
		s.WindowSeconds = 3600
	}
	if s.BlockSeconds == 0 {
		s.BlockSeconds = def.BlockSeconds
	} else if s.BlockSeconds < 1 {
		s.BlockSeconds = 1
	} else if s.BlockSeconds > 3600 {
		s.BlockSeconds = 3600
	}
	if s.Capacity == 0 {
		s.Capacity = def.Capacity
	} else if s.Capacity < 256 {
		s.Capacity = 256
	} else if s.Capacity > 1000000 {
		s.Capacity = 1000000
	}
}

func normalizeUserIPWhitelistPolicy(p *UserIPWhitelistPolicy) {
	if p == nil {
		return
	}
	if p.RechargePerSlot < 0 || math.IsNaN(p.RechargePerSlot) || math.IsInf(p.RechargePerSlot, 0) {
		p.RechargePerSlot = 0
	}
	if p.RechargePerSlot > 1000000 {
		p.RechargePerSlot = 1000000
	}
	if p.MaxSlotsPerUser < 1 {
		p.MaxSlotsPerUser = 1
	} else if p.MaxSlotsPerUser > 50 {
		p.MaxSlotsPerUser = 50
	}
}

func normalizeIPOrCIDR(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "", fmt.Errorf("IP 或 CIDR 不能为空")
	}
	if strings.Contains(s, "/") {
		p, err := netip.ParsePrefix(s)
		if err != nil {
			return "", fmt.Errorf("无效 CIDR: %s", s)
		}
		return p.Masked().String(), nil
	}
	addr, err := netip.ParseAddr(s)
	if err != nil {
		return "", fmt.Errorf("无效 IP 地址: %s", s)
	}
	return addr.Unmap().String(), nil
}

func toPrefix(raw string) (netip.Prefix, error) {
	s := strings.TrimSpace(raw)
	if strings.Contains(s, "/") {
		p, err := netip.ParsePrefix(s)
		if err != nil {
			return netip.Prefix{}, err
		}
		return p.Masked(), nil
	}
	addr, err := netip.ParseAddr(s)
	if err != nil {
		return netip.Prefix{}, err
	}
	addr = addr.Unmap()
	bits := 32
	if addr.Is6() {
		bits = 128
	}
	return netip.PrefixFrom(addr, bits), nil
}

func isProtectedPrefix(p netip.Prefix) bool {
	p = p.Masked()
	addr := p.Addr().Unmap()
	if addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast() || addr.IsLinkLocalMulticast() || addr.IsMulticast() || addr.IsUnspecified() {
		return true
	}
	for _, prot := range protectedInboundNetworks {
		if prot.Addr().Is4() == p.Addr().Is4() && prot.Overlaps(p) {
			return true
		}
	}
	return false
}

// validateInboundRuleTarget 校验黑名单（allowCIDR=true）或用户白名单（allowCIDR=false）。
func validateInboundRuleTarget(raw string, allowCIDR bool) (string, error) {
	norm, err := normalizeIPOrCIDR(raw)
	if err != nil {
		return "", err
	}
	if !allowCIDR && strings.Contains(norm, "/") {
		return "", fmt.Errorf("自助白名单仅支持单个公网 IP，不支持 CIDR 网段: %s", raw)
	}
	p, err := toPrefix(norm)
	if err != nil {
		return "", err
	}
	if p.Addr().Is4() && p.Bits() < 16 {
		return "", fmt.Errorf("IPv4 CIDR 前缀长度不能小于 /16: %s", norm)
	}
	if p.Addr().Is6() && p.Bits() < 32 {
		return "", fmt.Errorf("IPv6 CIDR 前缀长度不能小于 /32: %s", norm)
	}
	if isProtectedPrefix(p) {
		return "", fmt.Errorf("禁止操作回环、内网、Tailscale 或 Cloudflare 回源地址: %s", norm)
	}
	return norm, nil
}

func compilePrefixes(values []string) []netip.Prefix {
	out := make([]netip.Prefix, 0, len(values))
	for _, v := range values {
		if p, err := toPrefix(v); err == nil {
			out = append(out, p)
		}
	}
	return out
}

func matchesAnyPrefix(addr netip.Addr, prefixes []netip.Prefix) bool {
	addr = addr.Unmap()
	for _, p := range prefixes {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}

func randomEntryID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("ipwl-%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b)
}

func (s *SettingService) decryptCFAPIToken(stored string) string {
	stored = strings.TrimSpace(stored)
	if stored == "" || s == nil || s.cfg == nil {
		return ""
	}
	key, err := payment.ProvideEncryptionKey(s.cfg)
	if err != nil || len(key) != payment.AES256KeySize {
		return ""
	}
	m, err := payment.DecryptProviderConfig(stored, key)
	if err != nil || m == nil {
		return ""
	}
	return strings.TrimSpace(m["api_token"])
}

func (s *SettingService) encryptCFAPIToken(plain string) (string, error) {
	plain = strings.TrimSpace(plain)
	if plain == "" {
		return "", nil
	}
	if s == nil || s.cfg == nil || !s.cfg.Totp.EncryptionKeyConfigured {
		return "", infraerrors.BadRequest("ENCRYPTION_KEY_NOT_CONFIGURED",
			"未配置固定 TOTP_ENCRYPTION_KEY，无法安全加密存储 Cloudflare API Token")
	}
	key, err := payment.ProvideEncryptionKey(s.cfg)
	if err != nil || len(key) != payment.AES256KeySize {
		return "", infraerrors.BadRequest("ENCRYPTION_KEY_NOT_CONFIGURED",
			"固定 TOTP_ENCRYPTION_KEY 无效或长度不足 32 字节，无法加密存储 Cloudflare API Token")
	}
	enc, err := payment.EncryptProviderConfig(map[string]string{"api_token": plain}, key)
	if err != nil {
		return "", fmt.Errorf("encrypt cloudflare api_token: %w", err)
	}
	return enc, nil
}

// GetInboundIPAccessSettings 读取入站 IP 访问控制配置（直读 DB）。
func (s *SettingService) GetInboundIPAccessSettings(ctx context.Context) (*InboundIPAccessSettings, error) {
	def := DefaultInboundIPAccessSettings(nil)
	if s != nil {
		def = DefaultInboundIPAccessSettings(s.cfg)
	}
	if s == nil || s.settingRepo == nil {
		return def, nil
	}
	raw, err := s.settingRepo.GetValue(ctx, SettingKeyInboundIPAccessSettings)
	if err != nil {
		if errors.Is(err, ErrSettingNotFound) {
			return def, nil
		}
		return nil, fmt.Errorf("get inbound ip access settings: %w", err)
	}
	if strings.TrimSpace(raw) == "" {
		return def, nil
	}
	parsed := DefaultInboundIPAccessSettings(s.cfg)
	if err := json.Unmarshal([]byte(raw), parsed); err != nil {
		slog.Warn("failed to unmarshal inbound ip access settings, falling back to defaults", "error", err)
		return def, nil
	}
	if parsed.TrustedIPs == nil {
		parsed.TrustedIPs = []string{}
	}
	if parsed.BlockedIPs == nil {
		parsed.BlockedIPs = []BlockedIPEntry{}
	}
	normalizeInvalidAuthAbuseRuntimeSettings(&parsed.InvalidAuthAbuse, s.cfg)
	normalizeUserIPWhitelistPolicy(&parsed.SelfService)
	parsed.Cloudflare.apiTokenPlain = s.decryptCFAPIToken(parsed.Cloudflare.APITokenEncrypted)
	return parsed, nil
}

// ListUserIPWhitelistEntries 读取所有用户提交的白名单记录（按时间倒序）。
func (s *SettingService) ListUserIPWhitelistEntries(ctx context.Context) ([]UserIPWhitelistEntry, error) {
	if s == nil || s.settingRepo == nil {
		return []UserIPWhitelistEntry{}, nil
	}
	raw, err := s.settingRepo.GetValue(ctx, SettingKeyUserIPWhitelistEntries)
	if err != nil {
		if errors.Is(err, ErrSettingNotFound) {
			return []UserIPWhitelistEntry{}, nil
		}
		return nil, fmt.Errorf("get user ip whitelist entries: %w", err)
	}
	if strings.TrimSpace(raw) == "" {
		return []UserIPWhitelistEntry{}, nil
	}
	var entries []UserIPWhitelistEntry
	if err := json.Unmarshal([]byte(raw), &entries); err != nil {
		slog.Warn("failed to unmarshal user ip whitelist entries, returning empty", "error", err)
		return []UserIPWhitelistEntry{}, nil
	}
	if entries == nil {
		entries = []UserIPWhitelistEntry{}
	}
	sort.SliceStable(entries, func(i, j int) bool {
		return entries[i].CreatedAt > entries[j].CreatedAt
	})
	return entries, nil
}

func (s *SettingService) saveInboundIPAccessSettingsLocked(ctx context.Context, settings *InboundIPAccessSettings) error {
	data, err := json.Marshal(settings)
	if err != nil {
		return fmt.Errorf("marshal inbound ip access settings: %w", err)
	}
	return s.settingRepo.Set(ctx, SettingKeyInboundIPAccessSettings, string(data))
}

func (s *SettingService) saveUserIPWhitelistEntriesLocked(ctx context.Context, entries []UserIPWhitelistEntry) error {
	if entries == nil {
		entries = []UserIPWhitelistEntry{}
	}
	data, err := json.Marshal(entries)
	if err != nil {
		return fmt.Errorf("marshal user ip whitelist entries: %w", err)
	}
	return s.settingRepo.Set(ctx, SettingKeyUserIPWhitelistEntries, string(data))
}

func (s *SettingService) storeInboundIPAccessCache(settings InboundIPAccessSettings, entries []UserIPWhitelistEntry, ttl time.Duration) {
	trustedVals := make([]string, 0, len(settings.TrustedIPs)+len(entries))
	trustedVals = append(trustedVals, settings.TrustedIPs...)
	for _, e := range entries {
		if e.Status == UserIPWhitelistStatusApproved {
			trustedVals = append(trustedVals, e.IP)
		}
	}
	blockedVals := make([]string, 0, len(settings.BlockedIPs))
	for _, b := range settings.BlockedIPs {
		blockedVals = append(blockedVals, b.Value)
	}
	s.inboundIPAccessCache.Store(&compiledInboundIPAccess{
		settings:  settings,
		trusted:   compilePrefixes(trustedVals),
		blocked:   compilePrefixes(blockedVals),
		expiresAt: time.Now().Add(ttl).UnixNano(),
	})
}

func (s *SettingService) notifyInboundIPAccessUpdate(settings InboundIPAccessSettings) {
	if s == nil {
		return
	}
	s.onInboundIPAccessUpdateMu.Lock()
	cb := s.onInboundIPAccessUpdate
	s.onInboundIPAccessUpdateMu.Unlock()
	if cb != nil {
		cb(settings)
	}
}

// SetOnInboundIPAccessUpdate 注册配置变更后的热更新回调（如更新 APIKeyService.invalidAuthAbuse）。
func (s *SettingService) SetOnInboundIPAccessUpdate(fn func(InboundIPAccessSettings)) {
	if s == nil {
		return
	}
	s.onInboundIPAccessUpdateMu.Lock()
	s.onInboundIPAccessUpdate = fn
	s.onInboundIPAccessUpdateMu.Unlock()
}

func (s *SettingService) getCompiledInboundIPAccessCached(ctx context.Context) *compiledInboundIPAccess {
	if s == nil || s.settingRepo == nil {
		def := *DefaultInboundIPAccessSettings(nil)
		return &compiledInboundIPAccess{settings: def}
	}
	if cached, ok := s.inboundIPAccessCache.Load().(*compiledInboundIPAccess); ok && cached != nil {
		if time.Now().UnixNano() < cached.expiresAt {
			return cached
		}
	}
	res, _, _ := s.inboundIPAccessSF.Do("inbound_ip_access", func() (any, error) {
		if cached, ok := s.inboundIPAccessCache.Load().(*compiledInboundIPAccess); ok && cached != nil {
			if time.Now().UnixNano() < cached.expiresAt {
				return cached, nil
			}
		}
		dbCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), inboundIPAccessDBTimeout)
		defer cancel()

		settings, err1 := s.GetInboundIPAccessSettings(dbCtx)
		entries, err2 := s.ListUserIPWhitelistEntries(dbCtx)
		if err1 != nil || err2 != nil {
			if prior, ok := s.inboundIPAccessCache.Load().(*compiledInboundIPAccess); ok && prior != nil {
				refreshed := *prior
				refreshed.expiresAt = time.Now().Add(inboundIPAccessErrorTTL).UnixNano()
				s.inboundIPAccessCache.Store(&refreshed)
				return &refreshed, nil
			}
			def := *DefaultInboundIPAccessSettings(s.cfg)
			s.storeInboundIPAccessCache(def, nil, inboundIPAccessErrorTTL)
			return &compiledInboundIPAccess{settings: def}, nil
		}
		s.storeInboundIPAccessCache(*settings, entries, inboundIPAccessCacheTTL)
		compiled, _ := s.inboundIPAccessCache.Load().(*compiledInboundIPAccess)
		return compiled, nil
	})
	if compiled, ok := res.(*compiledInboundIPAccess); ok && compiled != nil {
		return compiled
	}
	def := *DefaultInboundIPAccessSettings(s.cfg)
	return &compiledInboundIPAccess{settings: def}
}

// GetInboundIPAccessSettingsCached 返回 60s 缓存中的入站 IP 控制配置（无 DB 阻塞）。
func (s *SettingService) GetInboundIPAccessSettingsCached(ctx context.Context) InboundIPAccessSettings {
	return s.getCompiledInboundIPAccessCached(ctx).settings
}

// CheckInboundIPAccess 在中间件热路径判定指定 IP 是否允许通行。
// 优先级：受保护网段（回环/私网/CF 回源） > 管理员与用户已批准白名单 > 管理员黑名单。
func (s *SettingService) CheckInboundIPAccess(ctx context.Context, clientIP string) InboundIPAccessDecision {
	compiled := s.getCompiledInboundIPAccessCached(ctx)
	if !compiled.settings.Enabled {
		return InboundIPAccessDecision{Allowed: true}
	}
	addr, err := netip.ParseAddr(strings.TrimSpace(clientIP))
	if err != nil {
		return InboundIPAccessDecision{Allowed: true}
	}
	addr = addr.Unmap()
	if isProtectedPrefix(netip.PrefixFrom(addr, func() int {
		if addr.Is6() {
			return 128
		}
		return 32
	}())) {
		return InboundIPAccessDecision{Allowed: true}
	}
	if matchesAnyPrefix(addr, compiled.trusted) {
		return InboundIPAccessDecision{Allowed: true, Trusted: true}
	}
	if matchesAnyPrefix(addr, compiled.blocked) {
		return InboundIPAccessDecision{Allowed: false, Blocked: true}
	}
	return InboundIPAccessDecision{Allowed: true}
}

// IsTrustedInboundIP 判断给定 IP 是否在生效的可信白名单（含已批准用户申请）中。
func (s *SettingService) IsTrustedInboundIP(ctx context.Context, clientIP string) bool {
	return s.CheckInboundIPAccess(ctx, clientIP).Trusted
}

// SetInboundIPAccessSettings 保存管理员配置、校验防自锁、更新热缓存并按需推送 Cloudflare。
func (s *SettingService) SetInboundIPAccessSettings(ctx context.Context, input InboundIPAccessUpdateInput) (*InboundIPAccessSettings, *CloudflareSyncResult, error) {
	if s == nil || s.settingRepo == nil {
		return nil, nil, fmt.Errorf("setting service not initialized")
	}

	s.inboundIPAccessMu.Lock()
	defer s.inboundIPAccessMu.Unlock()

	existing, err := s.GetInboundIPAccessSettings(ctx)
	if err != nil {
		return nil, nil, err
	}
	entries, err := s.ListUserIPWhitelistEntries(ctx)
	if err != nil {
		return nil, nil, err
	}

	if len(input.TrustedIPs) > maxInboundIPRulesPerList || len(input.BlockedIPs) > maxInboundIPRulesPerList {
		return nil, nil, infraerrors.BadRequest("TOO_MANY_IP_RULES", fmt.Sprintf("单列表最多支持 %d 条规则", maxInboundIPRulesPerList))
	}

	// 校验并去重白名单
	seenTrusted := make(map[string]struct{}, len(input.TrustedIPs))
	trustedOut := make([]string, 0, len(input.TrustedIPs))
	for _, raw := range input.TrustedIPs {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		norm, err := normalizeIPOrCIDR(trimmed)
		if err != nil {
			return nil, nil, infraerrors.BadRequest("INVALID_TRUSTED_IP", err.Error())
		}
		if _, dup := seenTrusted[norm]; dup {
			continue
		}
		seenTrusted[norm] = struct{}{}
		trustedOut = append(trustedOut, norm)
	}

	// 校验并去重黑名单，同时记录被删掉条目的 CFRuleID
	oldBlockedCF := make(map[string]string, len(existing.BlockedIPs))
	for _, b := range existing.BlockedIPs {
		if b.CFRuleID != "" {
			oldBlockedCF[b.Value] = b.CFRuleID
		}
	}
	seenBlocked := make(map[string]struct{}, len(input.BlockedIPs))
	blockedOut := make([]BlockedIPEntry, 0, len(input.BlockedIPs))
	nowStr := time.Now().UTC().Format(time.RFC3339)
	for _, item := range input.BlockedIPs {
		trimmed := strings.TrimSpace(item.Value)
		if trimmed == "" {
			continue
		}
		norm, err := validateInboundRuleTarget(trimmed, true)
		if err != nil {
			return nil, nil, infraerrors.BadRequest("INVALID_BLOCKED_IP", err.Error())
		}
		if _, dup := seenBlocked[norm]; dup {
			continue
		}
		seenBlocked[norm] = struct{}{}
		createdAt := strings.TrimSpace(item.CreatedAt)
		if createdAt == "" {
			createdAt = nowStr
		}
		cfID := strings.TrimSpace(item.CFRuleID)
		if cfID == "" {
			cfID = oldBlockedCF[norm]
		}
		blockedOut = append(blockedOut, BlockedIPEntry{
			Value:     norm,
			Note:      sanitizeCFNotes(item.Note),
			CreatedAt: createdAt,
			CFRuleID:  cfID,
		})
	}
	deletedRuleIDs := make([]string, 0)
	for val, rid := range oldBlockedCF {
		if _, stillPresent := seenBlocked[val]; !stillPresent {
			deletedRuleIDs = append(deletedRuleIDs, rid)
		}
	}

	// 防自锁校验：当前操作管理员 IP 不得被新配置拦截
	if input.Enabled && strings.TrimSpace(input.CurrentClientIP) != "" {
		if addr, err := netip.ParseAddr(strings.TrimSpace(input.CurrentClientIP)); err == nil {
			trustedPfx := compilePrefixes(trustedOut)
			for _, e := range entries {
				if e.Status == UserIPWhitelistStatusApproved {
					if p, err := toPrefix(e.IP); err == nil {
						trustedPfx = append(trustedPfx, p)
					}
				}
			}
			blockedPfx := compilePrefixes(func() []string {
				vals := make([]string, len(blockedOut))
				for i, b := range blockedOut {
					vals[i] = b.Value
				}
				return vals
			}())
			if !matchesAnyPrefix(addr, trustedPfx) && matchesAnyPrefix(addr, blockedPfx) {
				return nil, nil, infraerrors.BadRequest("SELF_LOCKOUT_PREVENTED",
					fmt.Sprintf("禁止将当前管理会话 IP（%s）加入封禁黑名单，防止自锁后台", addr.Unmap().String()))
			}
		}
	}

	// Cloudflare 配置与加密 Token 处理
	cfSettings := existing.Cloudflare
	cfSettings.Enabled = input.Cloudflare.Enabled
	cfSettings.ZoneID = strings.TrimSpace(input.Cloudflare.ZoneID)
	if cfSettings.ZoneID != "" && !cfZoneIDPattern.MatchString(cfSettings.ZoneID) {
		return nil, nil, infraerrors.BadRequest("INVALID_CF_ZONE_ID", "Cloudflare Zone ID 必须为 32 位十六进制字符串")
	}
	if input.Cloudflare.ClearAPIToken {
		cfSettings.APITokenEncrypted = ""
		cfSettings.apiTokenPlain = ""
	} else if strings.TrimSpace(input.Cloudflare.APIToken) != "" {
		enc, err := s.encryptCFAPIToken(input.Cloudflare.APIToken)
		if err != nil {
			return nil, nil, err
		}
		cfSettings.APITokenEncrypted = enc
		cfSettings.apiTokenPlain = strings.TrimSpace(input.Cloudflare.APIToken)
	}
	if cfSettings.Enabled && (cfSettings.ZoneID == "" || cfSettings.apiTokenPlain == "") {
		return nil, nil, infraerrors.BadRequest("CF_SYNC_INCOMPLETE", "启用 Cloudflare 自动同步需同时配置有效的 Zone ID 与 API Token")
	}

	next := InboundIPAccessSettings{
		Enabled:          input.Enabled,
		TrustedIPs:       trustedOut,
		BlockedIPs:       blockedOut,
		InvalidAuthAbuse: input.InvalidAuthAbuse,
		SelfService:      input.SelfService,
		Cloudflare:       cfSettings,
	}
	normalizeInvalidAuthAbuseRuntimeSettings(&next.InvalidAuthAbuse, s.cfg)
	normalizeUserIPWhitelistPolicy(&next.SelfService)

	var syncSummary *CloudflareSyncResult
	if next.Cloudflare.Enabled && next.Cloudflare.ZoneID != "" && next.Cloudflare.apiTokenPlain != "" {
		_, entriesChanged, res := syncInboundIPAccessWithCloudflare(ctx, s.cloudflareSyncClient, &next, entries, "push", deletedRuleIDs)
		syncSummary = &res
		next.Cloudflare.LastSyncedAt = res.SyncedAt
		if res.Success {
			next.Cloudflare.LastSyncStatus = "ok"
		} else {
			next.Cloudflare.LastSyncStatus = "warn"
		}
		next.Cloudflare.LastSyncMessage = res.Message
		if entriesChanged {
			if err := s.saveUserIPWhitelistEntriesLocked(ctx, entries); err != nil {
				return nil, nil, err
			}
		}
	}

	if err := s.saveInboundIPAccessSettingsLocked(ctx, &next); err != nil {
		return nil, nil, err
	}
	s.storeInboundIPAccessCache(next, entries, inboundIPAccessCacheTTL)
	s.notifyInboundIPAccessUpdate(next)
	return &next, syncSummary, nil
}

// SyncInboundIPAccessCloudflare 手动触发与 Cloudflare 的 push / pull / both 同步。
func (s *SettingService) SyncInboundIPAccessCloudflare(ctx context.Context, direction string) (*InboundIPAccessSettings, *CloudflareSyncResult, error) {
	if s == nil || s.settingRepo == nil {
		return nil, nil, fmt.Errorf("setting service not initialized")
	}
	dir := strings.ToLower(strings.TrimSpace(direction))
	if dir != "push" && dir != "pull" && dir != "both" {
		dir = "both"
	}

	s.inboundIPAccessMu.Lock()
	defer s.inboundIPAccessMu.Unlock()

	settings, err := s.GetInboundIPAccessSettings(ctx)
	if err != nil {
		return nil, nil, err
	}
	if !cfZoneIDPattern.MatchString(strings.TrimSpace(settings.Cloudflare.ZoneID)) || strings.TrimSpace(settings.Cloudflare.apiTokenPlain) == "" {
		return nil, nil, infraerrors.BadRequest("CF_SYNC_INCOMPLETE", "请先配置并保存有效的 Cloudflare Zone ID 与 API Token")
	}
	entries, err := s.ListUserIPWhitelistEntries(ctx)
	if err != nil {
		return nil, nil, err
	}

	_, entriesChanged, res := syncInboundIPAccessWithCloudflare(ctx, s.cloudflareSyncClient, settings, entries, dir, nil)
	settings.Cloudflare.LastSyncedAt = res.SyncedAt
	if res.Success {
		settings.Cloudflare.LastSyncStatus = "ok"
	} else {
		settings.Cloudflare.LastSyncStatus = "warn"
	}
	settings.Cloudflare.LastSyncMessage = res.Message

	if entriesChanged {
		if err := s.saveUserIPWhitelistEntriesLocked(ctx, entries); err != nil {
			return nil, nil, err
		}
	}
	if err := s.saveInboundIPAccessSettingsLocked(ctx, settings); err != nil {
		return nil, nil, err
	}
	s.storeInboundIPAccessCache(*settings, entries, inboundIPAccessCacheTTL)
	return settings, &res, nil
}

// ComputeUserAutoIPQuota 根据用户累计实充额度与后台规则计算自动审批槽位数。
func ComputeUserAutoIPQuota(totalRecharged float64, policy UserIPWhitelistPolicy) int {
	if !policy.Enabled || policy.RechargePerSlot <= 0 || totalRecharged <= 0 {
		return 0
	}
	slots := int(math.Floor((totalRecharged + 1e-9) / policy.RechargePerSlot))
	if slots < 0 {
		return 0
	}
	if policy.MaxSlotsPerUser > 0 && slots > policy.MaxSlotsPerUser {
		slots = policy.MaxSlotsPerUser
	}
	return slots
}

// GetUserIPWhitelistOverview 获取指定用户的白名单配额与提交列表。
func (s *SettingService) GetUserIPWhitelistOverview(ctx context.Context, user *User, currentClientIP string) (*UserIPWhitelistOverview, error) {
	if user == nil || user.ID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "User not authenticated")
	}
	settings, err := s.GetInboundIPAccessSettings(ctx)
	if err != nil {
		return nil, err
	}
	entries, err := s.ListUserIPWhitelistEntries(ctx)
	if err != nil {
		return nil, err
	}

	mine := make([]UserIPWhitelistEntry, 0)
	approvedCount := 0
	pendingCount := 0
	for _, e := range entries {
		if e.UserID != user.ID {
			continue
		}
		mine = append(mine, e)
		switch e.Status {
		case UserIPWhitelistStatusApproved:
			approvedCount++
		case UserIPWhitelistStatusPending:
			pendingCount++
		}
	}

	autoQuota := ComputeUserAutoIPQuota(user.TotalRecharged, settings.SelfService)
	remaining := autoQuota - approvedCount
	if remaining < 0 {
		remaining = 0
	}

	return &UserIPWhitelistOverview{
		Enabled:            settings.SelfService.Enabled,
		RechargePerSlot:    settings.SelfService.RechargePerSlot,
		MaxSlotsPerUser:    settings.SelfService.MaxSlotsPerUser,
		AllowManualReview:  settings.SelfService.AllowManualReview,
		TotalRecharged:     user.TotalRecharged,
		AutoQuota:          autoQuota,
		ApprovedCount:      approvedCount,
		PendingCount:       pendingCount,
		RemainingAutoSlots: remaining,
		CurrentClientIP:    strings.TrimSpace(currentClientIP),
		Entries:            mine,
	}, nil
}

// SubmitUserIPWhitelist 提交用户自助白名单申请：达实充配额立即自动通过，否则按策略进入待人工审批或拒绝。
func (s *SettingService) SubmitUserIPWhitelist(ctx context.Context, user *User, rawIP, rawNote string) (*UserIPWhitelistEntry, error) {
	if s == nil || s.settingRepo == nil {
		return nil, fmt.Errorf("setting service not initialized")
	}
	if user == nil || user.ID <= 0 {
		return nil, infraerrors.Unauthorized("UNAUTHORIZED", "User not authenticated")
	}
	normIP, err := validateInboundRuleTarget(rawIP, false)
	if err != nil {
		return nil, infraerrors.BadRequest("INVALID_WHITELIST_IP", err.Error())
	}
	note := sanitizeCFNotes(rawNote)
	if len([]rune(note)) > 80 {
		note = string([]rune(note)[:80])
	}

	s.inboundIPAccessMu.Lock()
	defer s.inboundIPAccessMu.Unlock()

	settings, err := s.GetInboundIPAccessSettings(ctx)
	if err != nil {
		return nil, err
	}
	if !settings.SelfService.Enabled {
		return nil, infraerrors.Forbidden("WHITELIST_SELF_SERVICE_DISABLED", "管理员暂未开启 IP 白名单申请功能")
	}

	// 严禁黑名单 IP 借助自助申请绕过封禁
	if addr, err := netip.ParseAddr(normIP); err == nil {
		blockedVals := make([]string, len(settings.BlockedIPs))
		for i, b := range settings.BlockedIPs {
			blockedVals[i] = b.Value
		}
		if matchesAnyPrefix(addr, compilePrefixes(blockedVals)) {
			return nil, infraerrors.Forbidden("IP_BLOCKED_CANNOT_WHITELIST", "该 IP 已被管理员列入封禁黑名单，无法自助申请加白")
		}
	}

	entries, err := s.ListUserIPWhitelistEntries(ctx)
	if err != nil {
		return nil, err
	}

	approvedCount := 0
	pendingCount := 0
	for _, e := range entries {
		if e.UserID != user.ID {
			continue
		}
		if e.IP == normIP && (e.Status == UserIPWhitelistStatusApproved || e.Status == UserIPWhitelistStatusPending) {
			return nil, infraerrors.BadRequest("DUPLICATE_WHITELIST_IP", fmt.Sprintf("IP %s 已在您的白名单或审核队列中", normIP))
		}
		switch e.Status {
		case UserIPWhitelistStatusApproved:
			approvedCount++
		case UserIPWhitelistStatusPending:
			pendingCount++
		}
	}

	autoQuota := ComputeUserAutoIPQuota(user.TotalRecharged, settings.SelfService)
	nowStr := time.Now().UTC().Format(time.RFC3339)

	entry := UserIPWhitelistEntry{
		ID:        randomEntryID(),
		UserID:    user.ID,
		UserEmail: user.Email,
		IP:        normIP,
		Note:      note,
		CreatedAt: nowStr,
	}

	if approvedCount < autoQuota {
		entry.Status = UserIPWhitelistStatusApproved
		entry.AutoApproved = true
		entry.ReviewedAt = nowStr
	} else if approvedCount >= settings.SelfService.MaxSlotsPerUser {
		return nil, infraerrors.BadRequest("WHITELIST_QUOTA_MAXED",
			fmt.Sprintf("已达到单用户最大白名单数量上限（%d 个）", settings.SelfService.MaxSlotsPerUser))
	} else if !settings.SelfService.AllowManualReview {
		return nil, infraerrors.BadRequest("RECHARGE_REQUIRED_FOR_WHITELIST",
			fmt.Sprintf("当前累计实充 %.2f 仅支持自动审批 %d 个白名单（每满 %.2f 获 1 个），请先充值或删除旧 IP 后重试",
				user.TotalRecharged, autoQuota, settings.SelfService.RechargePerSlot))
	} else if pendingCount >= maxPendingUserIPWhitelistPerUser {
		return nil, infraerrors.BadRequest("TOO_MANY_PENDING_REQUESTS",
			fmt.Sprintf("您最多同时保有 %d 条待审核申请，请等待审核或撤回后再试", maxPendingUserIPWhitelistPerUser))
	} else {
		entry.Status = UserIPWhitelistStatusPending
		entry.AutoApproved = false
	}

	if len(entries) >= maxUserIPWhitelistEntriesTotal {
		entries = entries[:maxUserIPWhitelistEntriesTotal-1]
	}
	updatedEntries := append([]UserIPWhitelistEntry{entry}, entries...)

	if entry.Status == UserIPWhitelistStatusApproved && settings.Cloudflare.Enabled && settings.SelfService.SyncWhitelistToCloudflare {
		_, _, res := syncInboundIPAccessWithCloudflare(ctx, s.cloudflareSyncClient, settings, updatedEntries, "push", nil)
		settings.Cloudflare.LastSyncedAt = res.SyncedAt
		if res.Success {
			settings.Cloudflare.LastSyncStatus = "ok"
		} else {
			settings.Cloudflare.LastSyncStatus = "warn"
		}
		settings.Cloudflare.LastSyncMessage = res.Message
		_ = s.saveInboundIPAccessSettingsLocked(ctx, settings)
		entry = updatedEntries[0]
	}

	if err := s.saveUserIPWhitelistEntriesLocked(ctx, updatedEntries); err != nil {
		return nil, err
	}
	s.storeInboundIPAccessCache(*settings, updatedEntries, inboundIPAccessCacheTTL)
	return &entry, nil
}

// DeleteUserIPWhitelist 删除本人白名单条目（如已同步 Cloudflare 会联动撤销）。
func (s *SettingService) DeleteUserIPWhitelist(ctx context.Context, userID int64, entryID string) error {
	if s == nil || s.settingRepo == nil {
		return fmt.Errorf("setting service not initialized")
	}
	if userID <= 0 || strings.TrimSpace(entryID) == "" {
		return infraerrors.BadRequest("INVALID_REQUEST", "无效的白名单记录")
	}

	s.inboundIPAccessMu.Lock()
	defer s.inboundIPAccessMu.Unlock()

	settings, err := s.GetInboundIPAccessSettings(ctx)
	if err != nil {
		return err
	}
	entries, err := s.ListUserIPWhitelistEntries(ctx)
	if err != nil {
		return err
	}

	kept := make([]UserIPWhitelistEntry, 0, len(entries))
	var removed *UserIPWhitelistEntry
	for _, e := range entries {
		if e.ID == entryID && e.UserID == userID {
			copyE := e
			removed = &copyE
			continue
		}
		kept = append(kept, e)
	}
	if removed == nil {
		return infraerrors.NotFound("WHITELIST_ENTRY_NOT_FOUND", "未找到对应的白名单记录")
	}

	if settings.Cloudflare.Enabled && settings.SelfService.SyncWhitelistToCloudflare && shouldDeleteUserWhitelistCFRule(settings, kept, removed.IP, removed.CFRuleID) {
		deletedIDs := []string{removed.CFRuleID}
		_, _, res := syncInboundIPAccessWithCloudflare(ctx, s.cloudflareSyncClient, settings, kept, "push", deletedIDs)
		settings.Cloudflare.LastSyncedAt = res.SyncedAt
		if res.Success {
			settings.Cloudflare.LastSyncStatus = "ok"
		} else {
			settings.Cloudflare.LastSyncStatus = "warn"
		}
		settings.Cloudflare.LastSyncMessage = res.Message
		_ = s.saveInboundIPAccessSettingsLocked(ctx, settings)
	}

	if err := s.saveUserIPWhitelistEntriesLocked(ctx, kept); err != nil {
		return err
	}
	s.storeInboundIPAccessCache(*settings, kept, inboundIPAccessCacheTTL)
	return nil
}

// ReviewUserIPWhitelistEntry 管理员审批、拒绝或删除指定用户白名单申请。
func (s *SettingService) ReviewUserIPWhitelistEntry(ctx context.Context, adminUserID int64, entryID, action, rejectReason string) (*UserIPWhitelistEntry, error) {
	if s == nil || s.settingRepo == nil {
		return nil, fmt.Errorf("setting service not initialized")
	}
	act := strings.ToLower(strings.TrimSpace(action))
	if act != "approve" && act != "reject" && act != "delete" {
		return nil, infraerrors.BadRequest("INVALID_REVIEW_ACTION", "action 必须为 approve、reject 或 delete")
	}

	s.inboundIPAccessMu.Lock()
	defer s.inboundIPAccessMu.Unlock()

	settings, err := s.GetInboundIPAccessSettings(ctx)
	if err != nil {
		return nil, err
	}
	entries, err := s.ListUserIPWhitelistEntries(ctx)
	if err != nil {
		return nil, err
	}

	targetIdx := -1
	for i := range entries {
		if entries[i].ID == entryID {
			targetIdx = i
			break
		}
	}
	if targetIdx < 0 {
		return nil, infraerrors.NotFound("WHITELIST_ENTRY_NOT_FOUND", "未找到对应的白名单记录")
	}

	nowStr := time.Now().UTC().Format(time.RFC3339)
	deletedRuleIDs := make([]string, 0, 1)
	var resultEntry *UserIPWhitelistEntry

	switch act {
	case "delete":
		removedIP := entries[targetIdx].IP
		removedRuleID := entries[targetIdx].CFRuleID
		entries = append(entries[:targetIdx], entries[targetIdx+1:]...)
		if shouldDeleteUserWhitelistCFRule(settings, entries, removedIP, removedRuleID) {
			deletedRuleIDs = append(deletedRuleIDs, removedRuleID)
		}
	case "approve":
		entries[targetIdx].Status = UserIPWhitelistStatusApproved
		entries[targetIdx].AutoApproved = false
		entries[targetIdx].RejectReason = ""
		entries[targetIdx].ReviewedAt = nowStr
		entries[targetIdx].ReviewedBy = adminUserID
		copyE := entries[targetIdx]
		resultEntry = &copyE
	default:
		removedIP := entries[targetIdx].IP
		removedRuleID := entries[targetIdx].CFRuleID
		entries[targetIdx].CFRuleID = ""
		entries[targetIdx].Status = UserIPWhitelistStatusRejected
		entries[targetIdx].RejectReason = sanitizeCFNotes(rejectReason)
		entries[targetIdx].ReviewedAt = nowStr
		entries[targetIdx].ReviewedBy = adminUserID
		if shouldDeleteUserWhitelistCFRule(settings, entries, removedIP, removedRuleID) {
			deletedRuleIDs = append(deletedRuleIDs, removedRuleID)
		}
		copyE := entries[targetIdx]
		resultEntry = &copyE
	}

	if settings.Cloudflare.Enabled && settings.SelfService.SyncWhitelistToCloudflare && (len(deletedRuleIDs) > 0 || act == "approve") {
		_, _, res := syncInboundIPAccessWithCloudflare(ctx, s.cloudflareSyncClient, settings, entries, "push", deletedRuleIDs)
		settings.Cloudflare.LastSyncedAt = res.SyncedAt
		if res.Success {
			settings.Cloudflare.LastSyncStatus = "ok"
		} else {
			settings.Cloudflare.LastSyncStatus = "warn"
		}
		settings.Cloudflare.LastSyncMessage = res.Message
		_ = s.saveInboundIPAccessSettingsLocked(ctx, settings)
		if resultEntry != nil && targetIdx < len(entries) {
			copyE := entries[targetIdx]
			resultEntry = &copyE
		}
	}

	if err := s.saveUserIPWhitelistEntriesLocked(ctx, entries); err != nil {
		return nil, err
	}
	s.storeInboundIPAccessCache(*settings, entries, inboundIPAccessCacheTTL)
	return resultEntry, nil
}

// shouldDeleteUserWhitelistCFRule 仅当被移除条目的 CF Rule ID 非空，且该归一化 IP 不再属于
// 管理员 TrustedIPs 且无任何其他已批准用户条目共享该 IP 或同一 CF Rule ID 时才允许删除 CF 规则。
func shouldDeleteUserWhitelistCFRule(settings *InboundIPAccessSettings, remaining []UserIPWhitelistEntry, removedIP, cfRuleID string) bool {
	if strings.TrimSpace(cfRuleID) == "" {
		return false
	}
	normRemoved, normErr := validateInboundRuleTarget(removedIP, false)
	if settings != nil && normErr == nil {
		for _, trusted := range settings.TrustedIPs {
			if normTrusted, err := validateInboundRuleTarget(trusted, true); err == nil && normTrusted == normRemoved {
				return false
			}
		}
	}
	for _, e := range remaining {
		if e.Status != UserIPWhitelistStatusApproved {
			continue
		}
		if e.CFRuleID != "" && e.CFRuleID == cfRuleID {
			return false
		}
		if normErr == nil {
			if normEntry, err := validateInboundRuleTarget(e.IP, false); err == nil && normEntry == normRemoved {
				return false
			}
		}
	}
	return true
}
