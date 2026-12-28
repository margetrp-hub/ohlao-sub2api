package service

import (
	"context"
	"encoding/base64"
	"math"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/util/urlvalidator"
	"golang.org/x/net/idna"
)

const (
	SubsiteStatusPending   = "pending"
	SubsiteStatusActive    = "active"
	SubsiteStatusSuspended = "suspended"
	SubsiteStatusClosed    = "closed"

	SubsiteDomainStatusPendingDNS  = "pending_dns"
	SubsiteDomainStatusDNSVerified = "dns_verified"
	SubsiteDomainStatusActive      = "active"
	SubsiteDomainStatusDisabled    = "disabled"
	SubsiteDomainStatusRevoked     = "revoked"

	SubsiteCertStatusPendingDNS  = "pending_dns"
	SubsiteCertStatusPendingCert = "pending_cert"
	SubsiteCertStatusActive      = "active"
	SubsiteCertStatusError       = "error"

	SubsiteRebateModeSpreadOnly = "spread_only"
	SubsiteRebateModeHybrid     = "hybrid"

	SubsiteDefaultRebateMode          = SubsiteRebateModeHybrid
	SubsiteDefaultMaxMarkupRatio      = 3.0
	SubsiteDefaultCommissionFreezeDay = 7
	SubsiteDefaultDailyTransferLimit  = 1000.0
	SubsiteDefaultDiscountRate        = 1.0
	SubsiteMinDiscountRate            = 0.50
	SubsiteMaxDiscountRate            = 1.00

	SubsiteMaxMonetaryAmount             = 1e9
	SubsiteMaxRateMultiplier             = 1000.0
	SubsiteMinSelfOperatedRateMultiplier = 0.01
	subsiteMaxDBRateMultiplier           = 999999.0

	SubsiteApplicationStatusPending  = "pending"
	SubsiteApplicationStatusApproved = "approved"
	SubsiteApplicationStatusRejected = "rejected"
	SubsiteApplicationStatusClosed   = "closed"

	SubsiteQualificationCumulativeRecharge = "cumulative_recharge"
	SubsiteQualificationBalanceFee         = "balance_fee"

	SubsiteSettingKeyCnameTarget          = "subsite_cname_target"
	SubsiteSettingKeySelfApplyEnabled     = "subsite_self_apply_enabled"
	SubsiteSettingKeySelfApplyAutoApprove = "subsite_self_apply_auto_approve"
	SubsiteSettingKeySelfApplyMinRecharge = "subsite_self_apply_min_recharge"
	SubsiteSettingKeySelfApplyBalanceFee  = "subsite_self_apply_balance_fee"

	SubsiteSettingKeySelfOperatedBalanceFeeRate    = "subsite_self_operated_balance_fee_rate"
	SubsiteSettingKeySelfOperatedBonusBaseFeeRate  = "subsite_self_operated_bonus_base_fee_rate"
	SubsiteSettingKeySelfOperatedDefaultMaxAccount = "subsite_self_operated_default_max_accounts"
	SubsiteSettingKeySelfOperatedDefaultMaxGroup   = "subsite_self_operated_default_max_groups"

	SubsiteSettingKeyRefundFeeRate     = "subsite_refund_fee_rate"
	SubsiteSettingKeyRefundReviewHours = "subsite_refund_review_hours"
	SubsiteDefaultRefundFeeRate        = 0.0
	SubsiteMaxRefundFeeRate            = 0.50
	SubsiteDefaultRefundReviewHours    = 48
	SubsiteMinRefundReviewHours        = 1
	SubsiteMaxRefundReviewHours        = 168

	SubsiteReviewStatusNone             = "none"
	SubsiteReviewStatusPendingSubsite   = "pending_subsite"
	SubsiteReviewStatusSubsiteApproved  = "subsite_approved"
	SubsiteReviewStatusSubsiteRejected  = "subsite_rejected"
	SubsiteReviewStatusEscalatedToAdmin = "escalated_to_admin"

	SubsiteDefaultSelfOperatedBalanceFeeRate   = 0.04
	SubsiteDefaultCommissionFreezeDays         = 7
	SubsiteDefaultSelfOperatedBonusBaseFeeRate = 0.01
	SubsiteMaxSelfOperatedFeeRate              = 0.50
	SubsiteDefaultSelfOperatedMaxAccounts      = 10
	SubsiteDefaultSelfOperatedMaxGroups        = 5
	SubsiteMaxSelfOperatedAccountsLimit        = 500
	SubsiteMaxSelfOperatedGroupsLimit          = 200

	SubsiteRedeemFundingWallet  = "wallet"
	SubsiteRedeemFundingBalance = "balance"
	SubsiteRedeemPrefixWallet   = "SW-"
	SubsiteRedeemPrefixBalance  = "SB-"
	SubsiteRedeemPrefixBonus    = "SN-"

	SubsiteMaxLogoDecodedBytes = 300 * 1024
	SubsiteMaxLogoDataURIBytes = 420 * 1024

	SubsiteWalletAdjustCreditAvailable = "credit_available"
	SubsiteWalletAdjustDebitAvailable  = "debit_available"
	SubsiteWalletAdjustDebitFrozen     = "debit_frozen"
	SubsiteWalletAdjustAddDebt         = "add_debt"
	SubsiteWalletAdjustClearDebt       = "clear_debt"

	SubsitePaymentModePlatform   = "platform"
	SubsitePaymentModeRedeemOnly = "redeem_only"

	SubsiteLoginMediaTypeImage = "image"
	SubsiteLoginMediaTypeVideo = "video"

	SubsitePricingModeFixed         = "fixed"
	SubsitePricingModeMarkupPercent = "markup_percent"
	SubsitePricingModeMarkupDelta   = "markup_delta"
)

var (
	ErrSubsiteNotFound                   = infraerrors.NotFound("SUBSITE_NOT_FOUND", "subsite not found")
	ErrSubsiteAlreadyExists              = infraerrors.Conflict("SUBSITE_ALREADY_EXISTS", "user already owns a subsite")
	ErrSubsiteInactive                   = infraerrors.Forbidden("SUBSITE_INACTIVE", "subsite is not active")
	ErrSubsiteDomainInvalid              = infraerrors.BadRequest("SUBSITE_DOMAIN_INVALID", "invalid subsite domain")
	ErrSubsiteDomainReserved             = infraerrors.BadRequest("SUBSITE_DOMAIN_RESERVED", "domain is reserved")
	ErrSubsiteDomainExists               = infraerrors.Conflict("SUBSITE_DOMAIN_EXISTS", "domain is already registered")
	ErrSubsiteDomainNotFound             = infraerrors.NotFound("SUBSITE_DOMAIN_NOT_FOUND", "subsite domain not found")
	ErrSubsiteDomainNotVerified          = infraerrors.Forbidden("SUBSITE_DOMAIN_NOT_VERIFIED", "subsite domain dns ownership is not verified")
	ErrSubsiteTLSAskDenied               = infraerrors.Forbidden("SUBSITE_TLS_ASK_DENIED", "tls certificate issuance denied")
	ErrSubsiteBrandURLInvalid            = infraerrors.BadRequest("SUBSITE_BRAND_URL_INVALID", "invalid subsite brand url")
	ErrSubsiteDomainDisabledCannotDelete = infraerrors.Forbidden("SUBSITE_DOMAIN_DISABLED_CANNOT_DELETE", "disabled domain cannot be deleted")
	ErrSubsiteInsufficientBalance        = infraerrors.BadRequest("SUBSITE_INSUFFICIENT_BALANCE", "insufficient available balance")
	ErrSubsiteSelfApplyDisabled          = infraerrors.Forbidden("SUBSITE_SELF_APPLY_DISABLED", "subsite self-service application is currently disabled")
	ErrSubsiteDownstreamUserForbidden    = infraerrors.Forbidden("SUBSITE_DOWNSTREAM_USER_FORBIDDEN", "subsite users cannot apply for a subsite")
	ErrSubsiteTeamConflict               = infraerrors.Forbidden("SUBSITE_TEAM_CONFLICT", "enterprise team accounts cannot apply for a subsite")
	ErrSubsiteMainSiteOnly               = infraerrors.Forbidden("SUBSITE_MAIN_SITE_ONLY", "subsite self-service application is only available on the main site")
	ErrSubsiteApplicationPending         = infraerrors.Conflict("SUBSITE_APPLICATION_PENDING", "user already has a pending subsite application")
	ErrSubsiteApplicationNotFound        = infraerrors.NotFound("SUBSITE_APPLICATION_NOT_FOUND", "subsite application not found")
	ErrSubsiteApplicationNotPending      = infraerrors.Conflict("SUBSITE_APPLICATION_NOT_PENDING", "subsite application is no longer pending")
	ErrSubsiteApplyTermsChanged          = infraerrors.Conflict("SUBSITE_APPLY_TERMS_CHANGED", "subsite application fee terms changed; please review updated terms and submit again")
	ErrSubsiteInvalidInput               = infraerrors.BadRequest("SUBSITE_INVALID_INPUT", "invalid subsite request parameters")
	ErrSubsiteAccountMismatch            = infraerrors.Forbidden("SUBSITE_ACCOUNT_MISMATCH", "account does not belong to this site")
	ErrSubsiteGroupNotDistributable      = infraerrors.BadRequest("SUBSITE_GROUP_NOT_DISTRIBUTABLE", "group is not enabled for subsite distribution")
	ErrSubsiteRateOutOfRange             = infraerrors.BadRequest("SUBSITE_RATE_OUT_OF_RANGE", "group rate multiplier is outside allowed range")
	ErrSubsiteDailyTransferLimit         = infraerrors.BadRequest("SUBSITE_DAILY_TRANSFER_LIMIT_EXCEEDED", "daily commission transfer limit exceeded")
	ErrSubsiteWalletDebtExists           = infraerrors.BadRequest("SUBSITE_WALLET_DEBT_EXISTS", "outstanding wallet debt must be cleared before transfer")
	ErrSubsiteTargetUserNotFound         = infraerrors.NotFound("SUBSITE_TARGET_USER_NOT_FOUND", "target subsite user not found")
	ErrSubsiteAnnouncementNotFound       = infraerrors.NotFound("SUBSITE_ANNOUNCEMENT_NOT_FOUND", "subsite announcement not found")
	ErrSubsiteRedeemCodeMismatch         = infraerrors.Forbidden("SUBSITE_REDEEM_CODE_MISMATCH", "redeem code does not belong to this subsite")
	ErrSubsiteRedeemCodeNotFound         = infraerrors.NotFound("SUBSITE_REDEEM_CODE_NOT_FOUND", "subsite redeem code not found")
	ErrSubsiteRedeemCodeNotRevocable     = infraerrors.Conflict("SUBSITE_REDEEM_CODE_NOT_REVOCABLE", "only unused subsite redeem codes can be revoked")
	ErrSubsiteFeatureNotAuthorized       = infraerrors.Forbidden("SUBSITE_FEATURE_NOT_AUTHORIZED", "this feature has not been authorized by the main platform")
	ErrSubsitePlatformPaymentDisabled    = infraerrors.Forbidden("SUBSITE_PLATFORM_PAYMENT_DISABLED", "online payment is disabled on this site; please use redeem code or contact administrator")
	ErrSubsiteSelfOperatedDisabled       = infraerrors.Forbidden("SUBSITE_SELF_OPERATED_DISABLED", "subsite self-operated channel is disabled")
	ErrSubsiteSelfOperatedQuotaExceeded  = infraerrors.BadRequest("SUBSITE_SELF_OPERATED_QUOTA_EXCEEDED", "subsite self-operated quota exceeded")
	ErrSubsiteSelfOperatedModeMismatch   = infraerrors.BadRequest("SUBSITE_SELF_OPERATED_MODE_MISMATCH", "cannot fallback across different funding modes")
	ErrSubsiteBonusInsufficient          = infraerrors.Forbidden("SUBSITE_BONUS_INSUFFICIENT", "insufficient subsite bonus balance")
	ErrSubsiteOwnerFeeFundsInsufficient  = infraerrors.Forbidden("SUBSITE_OWNER_FEE_FUNDS_INSUFFICIENT", "subsite owner has insufficient funds for service fee")
	ErrSubsiteBonusCrossTenantForbidden  = infraerrors.Forbidden("SUBSITE_BONUS_CROSS_TENANT_FORBIDDEN", "subsite bonus is restricted to its issuing subsite")
)

var subsiteHTMLTagRe = regexp.MustCompile(`<[^>]*>`)

// SubsiteTenant represents the immutable resolved tenant context attached to a request.
type SubsiteTenant struct {
	ID                           int64    `json:"id"`
	OwnerUserID                  int64    `json:"owner_user_id"`
	Status                       string   `json:"status"`
	Domain                       string   `json:"domain"`
	DomainStatus                 string   `json:"domain_status"`
	SiteName                     string   `json:"site_name"`
	SiteSubtitle                 string   `json:"site_subtitle"`
	LogoURL                      string   `json:"logo_url"`
	ContactURL                   string   `json:"contact_url"`
	FooterText                   string   `json:"footer_text"`
	HomeTheme                    string   `json:"home_theme"`
	HomeCustomURL                string   `json:"home_custom_url"`
	DefaultThemePalette          string   `json:"default_theme_palette"`
	DefaultThemeMode             string   `json:"default_theme_mode"`
	TicketMinBalance             float64  `json:"ticket_min_balance"`
	ModelPlazaDescription        string   `json:"model_plaza_description"`
	ShowMainAnnouncements        *bool    `json:"show_main_announcements,omitempty"`
	ShowRateChangeHints          *bool    `json:"show_rate_change_hints,omitempty"`
	RebateMode                   string   `json:"rebate_mode"`
	InviteRebateEnabled          bool     `json:"invite_rebate_enabled"`
	InviteRebateRatePercent      *float64 `json:"invite_rebate_rate_percent,omitempty"`
	MaxMarkupRatio               float64  `json:"max_markup_ratio"`
	CommissionFreezeDays         int      `json:"commission_freeze_days"`
	DailyTransferLimit           float64  `json:"daily_transfer_limit"`
	DiscountRate                 float64  `json:"discount_rate"`
	AllowStudio                  bool     `json:"allow_studio"`
	StudioEnabled                bool     `json:"studio_enabled"`
	AllowGame                    bool     `json:"allow_game"`
	GameEnabled                  bool     `json:"game_enabled"`
	SMTPEnabled                  bool     `json:"smtp_enabled,omitempty"`
	LoginMediaURL                string   `json:"login_media_url,omitempty"`
	LoginMediaType               string   `json:"login_media_type,omitempty"`
	PaymentMode                  string   `json:"payment_mode,omitempty"`
	ExternalPurchaseURL          string   `json:"external_purchase_url,omitempty"`
	SelfOperatedEnabled          bool     `json:"self_operated_enabled"`
	SelfOperatedBalanceFeeRate   *float64 `json:"self_operated_balance_fee_rate,omitempty"`
	SelfOperatedBonusBaseFeeRate *float64 `json:"self_operated_bonus_base_fee_rate,omitempty"`
	SelfOperatedMaxAccounts      int      `json:"self_operated_max_accounts"`
	SelfOperatedMaxGroups        int      `json:"self_operated_max_groups"`
}

// NormalizeSubsitePaymentMode normalizes subsite recharge mode ("platform" or "redeem_only").
func NormalizeSubsitePaymentMode(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case SubsitePaymentModeRedeemOnly:
		return SubsitePaymentModeRedeemOnly
	default:
		return SubsitePaymentModePlatform
	}
}

// NormalizeSubsiteLoginMediaType normalizes custom login media kind ("image", "video", or "").
func NormalizeSubsiteLoginMediaType(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case SubsiteLoginMediaTypeImage:
		return SubsiteLoginMediaTypeImage
	case SubsiteLoginMediaTypeVideo:
		return SubsiteLoginMediaTypeVideo
	default:
		return ""
	}
}

// NormalizeSubsiteDiscountRate 归一化分站拿货折扣率，非法或空值回退为 1.0（原底价）。
func NormalizeSubsiteDiscountRate(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) || v <= 0 {
		return SubsiteDefaultDiscountRate
	}
	return math.Round(v*10000) / 10000
}

// ValidateSubsiteDiscountRate 校验分站拿货折扣率处于 [0.50, 1.00] 区间。
func ValidateSubsiteDiscountRate(v float64) error {
	if math.IsNaN(v) || math.IsInf(v, 0) || v < SubsiteMinDiscountRate-1e-9 || v > SubsiteMaxDiscountRate+1e-9 {
		return ErrSubsiteInvalidInput
	}
	return nil
}

// EffectiveSubsiteBaseRate 计算指定分站叠加拿货折扣率后的实际平台底价倍率。
func EffectiveSubsiteBaseRate(groupFloorRate, subsiteDiscountRate float64) float64 {
	if groupFloorRate <= 0 {
		return groupFloorRate
	}
	return QuantizeUsageBillingAmount(groupFloorRate * NormalizeSubsiteDiscountRate(subsiteDiscountRate))
}

// NormalizeSubsitePricingMode 归一化分站分组自动跟价模式，非法值回退为 fixed。
func NormalizeSubsitePricingMode(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case SubsitePricingModeMarkupPercent:
		return SubsitePricingModeMarkupPercent
	case SubsitePricingModeMarkupDelta:
		return SubsitePricingModeMarkupDelta
	default:
		return SubsitePricingModeFixed
	}
}

// ComputeSubsiteEffectiveGroupRate 根据分站定价模式与平台底价实时计算有效售价，
// 并严格执行 [floorBaseRate, capBaseRate * maxMarkup] 双端钳制。
// 返回有效售价以及在 fixed 模式下配置的固定价是否已被平台新底价击穿。
func ComputeSubsiteEffectiveGroupRate(
	pricingMode string,
	markupValue float64,
	fixedRate float64,
	floorBaseRate float64,
	capBaseRate float64,
	maxMarkup float64,
) (effectiveRate float64, floorBreached bool) {
	mode := NormalizeSubsitePricingMode(pricingMode)
	if maxMarkup < 1 {
		maxMarkup = 1
	}
	if capBaseRate < floorBaseRate {
		capBaseRate = floorBaseRate
	}
	maxAllowed := QuantizeUsageBillingAmount(capBaseRate * maxMarkup)
	if math.IsNaN(markupValue) || math.IsInf(markupValue, 0) || markupValue < 0 {
		markupValue = 0
	}

	var candidate float64
	switch mode {
	case SubsitePricingModeMarkupPercent:
		candidate = QuantizeUsageBillingAmount(floorBaseRate * (1.0 + markupValue/100.0))
	case SubsitePricingModeMarkupDelta:
		candidate = QuantizeUsageBillingAmount(floorBaseRate + markupValue)
	default:
		if fixedRate > 0 {
			candidate = fixedRate
			if fixedRate+1e-9 < floorBaseRate {
				floorBreached = true
			}
		} else {
			candidate = capBaseRate
		}
	}

	if candidate < floorBaseRate {
		candidate = floorBaseRate
	}
	if maxAllowed > 0 && candidate > maxAllowed {
		candidate = maxAllowed
	}
	return QuantizeUsageBillingAmount(candidate), floorBreached
}

func (t *SubsiteTenant) ShouldShowMainAnnouncements() bool {
	if t == nil || t.ShowMainAnnouncements == nil {
		return false
	}
	return *t.ShowMainAnnouncements
}

// ShouldShowRateChangeHints reports whether this subsite displays 48h group
// rate-change hints (↑/↓ delta) on user views (defaults to true when unset).
func (t *SubsiteTenant) ShouldShowRateChangeHints() bool {
	if t == nil || t.ShowRateChangeHints == nil {
		return true
	}
	return *t.ShowRateChangeHints
}

func (t *SubsiteTenant) IsActive() bool {
	if t == nil || t.ID <= 0 {
		return false
	}
	if t.Status != SubsiteStatusActive {
		return false
	}
	return t.DomainStatus == "" || t.DomainStatus == SubsiteDomainStatusActive
}

func (t *SubsiteTenant) IsBlocked() bool {
	if t == nil || t.ID <= 0 {
		return false
	}
	return t.Status == SubsiteStatusSuspended || t.Status == SubsiteStatusClosed
}

func (t *SubsiteTenant) DisplayName() string {
	if t == nil {
		return ""
	}
	if name := strings.TrimSpace(t.SiteName); name != "" {
		return name
	}
	return strings.TrimSpace(t.Domain)
}

type subsiteTenantContextKey struct{}

// WithSubsiteTenant attaches a resolved SubsiteTenant to ctx.
func WithSubsiteTenant(ctx context.Context, tenant *SubsiteTenant) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	if tenant == nil {
		return ctx
	}
	copyTenant := *tenant
	return context.WithValue(ctx, subsiteTenantContextKey{}, &copyTenant)
}

// WithoutSubsiteTenant clears any SubsiteTenant from ctx.
func WithoutSubsiteTenant(ctx context.Context) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	return context.WithValue(ctx, subsiteTenantContextKey{}, (*SubsiteTenant)(nil))
}

// SubsiteTenantFromContext extracts the resolved SubsiteTenant from ctx, if any.
func SubsiteTenantFromContext(ctx context.Context) (*SubsiteTenant, bool) {
	if ctx == nil {
		return nil, false
	}
	tenant, ok := ctx.Value(subsiteTenantContextKey{}).(*SubsiteTenant)
	if !ok || tenant == nil || tenant.ID <= 0 {
		return nil, false
	}
	copyTenant := *tenant
	return &copyTenant, true
}

// StripHostPort extracts the bare hostname from an HTTP Host header value.
func StripHostPort(rawHost string) (string, bool) {
	if hasUnsafeSubsiteChars(rawHost) {
		return "", false
	}
	rawHost = strings.TrimSpace(rawHost)
	if rawHost == "" || len(rawHost) > 300 || strings.ContainsAny(rawHost, " \t/@?#") || strings.HasPrefix(rawHost, "[") {
		return "", false
	}
	if strings.Contains(rawHost, ":") {
		host, portStr, err := net.SplitHostPort(rawHost)
		if err != nil || host == "" {
			return "", false
		}
		port, err := strconv.Atoi(portStr)
		if err != nil || port <= 0 || port > 65535 {
			return "", false
		}
		return host, true
	}
	return rawHost, true
}

// NormalizeSubsiteDomain validates and normalizes a domain into a lowercase ASCII/Punycode FQDN.
func NormalizeSubsiteDomain(raw string) (string, error) {
	if hasUnsafeSubsiteChars(raw) {
		return "", ErrSubsiteDomainInvalid
	}
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || strings.ContainsAny(trimmed, " \t:/?#@*\\[]%") {
		return "", ErrSubsiteDomainInvalid
	}
	trimmed = strings.TrimSuffix(trimmed, ".")
	if trimmed == "" || strings.HasPrefix(trimmed, ".") || strings.HasSuffix(trimmed, ".") || strings.Contains(trimmed, "..") {
		return "", ErrSubsiteDomainInvalid
	}

	ascii, err := idna.Lookup.ToASCII(trimmed)
	if err != nil {
		return "", ErrSubsiteDomainInvalid
	}
	ascii = strings.ToLower(strings.TrimSuffix(strings.TrimSpace(ascii), "."))
	if ascii == "" || len(ascii) > 253 {
		return "", ErrSubsiteDomainInvalid
	}

	if _, err := netip.ParseAddr(ascii); err == nil {
		return "", ErrSubsiteDomainInvalid
	}
	if net.ParseIP(ascii) != nil || looksLikeNonCanonicalIPv4(ascii) {
		return "", ErrSubsiteDomainInvalid
	}

	if ascii == "localhost" ||
		strings.HasSuffix(ascii, ".localhost") ||
		strings.HasSuffix(ascii, ".local") ||
		strings.HasSuffix(ascii, ".internal") ||
		strings.HasSuffix(ascii, ".invalid") ||
		strings.HasSuffix(ascii, ".arpa") {
		return "", ErrSubsiteDomainInvalid
	}

	labels := strings.Split(ascii, ".")
	if len(labels) < 2 {
		return "", ErrSubsiteDomainInvalid
	}
	tld := labels[len(labels)-1]
	if len(tld) < 2 || isAllASCIIHexOrDigits(tld, true) {
		return "", ErrSubsiteDomainInvalid
	}

	for _, label := range labels {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return "", ErrSubsiteDomainInvalid
		}
		for i := 0; i < len(label); i++ {
			c := label[i]
			if (c < 'a' || c > 'z') && (c < '0' || c > '9') && c != '-' {
				return "", ErrSubsiteDomainInvalid
			}
		}
	}

	return ascii, nil
}

// SanitizeSubsiteBrandURL validates an external HTTPS brand URL (logo or contact link).
func SanitizeSubsiteBrandURL(raw string, imageOnly bool) (string, error) {
	if hasUnsafeSubsiteChars(raw) {
		return "", ErrSubsiteBrandURLInvalid
	}
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	if len(trimmed) > 512 || strings.ContainsAny(trimmed, " \t\\") {
		return "", ErrSubsiteBrandURLInvalid
	}

	parsed, err := url.Parse(trimmed)
	if err != nil || !parsed.IsAbs() || parsed.Host == "" || parsed.User != nil || parsed.Opaque != "" {
		return "", ErrSubsiteBrandURLInvalid
	}
	if !strings.EqualFold(parsed.Scheme, "https") {
		return "", ErrSubsiteBrandURLInvalid
	}
	if hasUnsafeSubsiteChars(parsed.Path) || hasUnsafeSubsiteChars(parsed.RawQuery) || hasUnsafeSubsiteChars(parsed.Fragment) {
		return "", ErrSubsiteBrandURLInvalid
	}
	host := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(parsed.Hostname()), "."))
	if host == "" || looksLikeNonCanonicalIPv4(host) {
		return "", ErrSubsiteBrandURLInvalid
	}
	if _, err := urlvalidator.ValidateHTTPSURL(trimmed, urlvalidator.ValidationOptions{AllowPrivate: false}); err != nil {
		return "", ErrSubsiteBrandURLInvalid
	}

	lowerFull := strings.ToLower(trimmed)
	if strings.Contains(lowerFull, "image/svg") || strings.Contains(strings.ToLower(parsed.Path), "image/svg") {
		return "", ErrSubsiteBrandURLInvalid
	}
	for _, seg := range strings.Split(parsed.Path, "/") {
		if semi := strings.IndexByte(seg, ';'); semi >= 0 {
			seg = seg[:semi]
		}
		segLower := strings.ToLower(strings.TrimSpace(seg))
		if strings.HasSuffix(segLower, ".svg") || strings.HasSuffix(segLower, ".svgz") {
			return "", ErrSubsiteBrandURLInvalid
		}
	}
	ext := strings.ToLower(path.Ext(strings.TrimSpace(parsed.Path)))
	if ext == ".svg" || ext == ".svgz" {
		return "", ErrSubsiteBrandURLInvalid
	}
	for k, vals := range parsed.Query() {
		if hasUnsafeSubsiteChars(k) {
			return "", ErrSubsiteBrandURLInvalid
		}
		for _, v := range vals {
			if hasUnsafeSubsiteChars(v) {
				return "", ErrSubsiteBrandURLInvalid
			}
			if imageOnly {
				lv := strings.ToLower(strings.TrimSpace(v))
				if lv == "svg" || lv == "svgz" || strings.Contains(lv, "image/svg") || strings.HasSuffix(lv, ".svg") || strings.HasSuffix(lv, ".svgz") {
					return "", ErrSubsiteBrandURLInvalid
				}
			}
		}
	}
	return trimmed, nil
}

var subsiteLocalMediaPathRe = regexp.MustCompile(`^/api/v1/public/subsite-media/([1-9][0-9]*)/([a-zA-Z0-9_-]+\.(?:jpg|png|webp|mp4|webm))$`)

// SanitizeSubsiteLoginMediaURL validates a custom login background URL for a subsite.
// Empty string clears the override; relative local paths must match this subsite's uploaded media route;
// external URLs must be safe HTTPS URLs and never SVG.
func SanitizeSubsiteLoginMediaURL(subsiteID int64, raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	if len(trimmed) > 500 || hasUnsafeSubsiteChars(trimmed) {
		return "", ErrSubsiteBrandURLInvalid
	}
	if m := subsiteLocalMediaPathRe.FindStringSubmatch(trimmed); len(m) == 3 {
		parsedID, err := strconv.ParseInt(m[1], 10, 64)
		if err != nil || parsedID <= 0 || (subsiteID > 0 && parsedID != subsiteID) {
			return "", ErrSubsiteBrandURLInvalid
		}
		return trimmed, nil
	}
	return SanitizeSubsiteBrandURL(trimmed, true)
}

// SanitizeSubsiteLogoURL 校验分站 LOGO：支持 https:// 外链、站内 / 路径，或 <=300KB 位图 data URI（PNG/JPEG/WebP/GIF，严禁 SVG）。
func SanitizeSubsiteLogoURL(raw string) (string, error) {
	if hasUnsafeSubsiteChars(raw) {
		return "", ErrSubsiteBrandURLInvalid
	}
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "data:") {
		if len(trimmed) > SubsiteMaxLogoDataURIBytes || strings.ContainsAny(trimmed, " \t\r\n\\") {
			return "", ErrSubsiteBrandURLInvalid
		}
		idx := strings.Index(lower, ";base64,")
		if idx <= len("data:") {
			return "", ErrSubsiteBrandURLInvalid
		}
		declaredMIME := strings.TrimSpace(lower[len("data:"):idx])
		if declaredMIME == "image/jpg" {
			declaredMIME = "image/jpeg"
		}
		switch declaredMIME {
		case "image/png", "image/jpeg", "image/webp", "image/gif":
		default:
			return "", ErrSubsiteBrandURLInvalid
		}
		payload := trimmed[idx+len(";base64,"):]
		if payload == "" {
			return "", ErrSubsiteBrandURLInvalid
		}
		decoded, err := base64.StdEncoding.DecodeString(payload)
		if err != nil {
			decoded, err = base64.RawStdEncoding.DecodeString(payload)
			if err != nil {
				return "", ErrSubsiteBrandURLInvalid
			}
		}
		if len(decoded) == 0 || len(decoded) > SubsiteMaxLogoDecodedBytes {
			return "", ErrSubsiteBrandURLInvalid
		}
		detected := http.DetectContentType(decoded)
		if detected != declaredMIME {
			return "", ErrSubsiteBrandURLInvalid
		}
		return "data:" + detected + ";base64," + base64.StdEncoding.EncodeToString(decoded), nil
	}
	if strings.HasPrefix(trimmed, "/") {
		if strings.HasPrefix(trimmed, "//") || len(trimmed) > 512 || strings.ContainsAny(trimmed, " \t\\") || strings.Contains(trimmed, "..") {
			return "", ErrSubsiteBrandURLInvalid
		}
		if strings.HasSuffix(lower, ".svg") || strings.HasSuffix(lower, ".svgz") || strings.Contains(lower, "image/svg") {
			return "", ErrSubsiteBrandURLInvalid
		}
		return trimmed, nil
	}
	return SanitizeSubsiteBrandURL(trimmed, true)
}

// SanitizeSubsitePlainText strips HTML tags, control/bidi chars, and limits rune length.
func SanitizeSubsitePlainText(raw string, maxRunes int) string {
	cleaned := subsiteHTMLTagRe.ReplaceAllString(raw, "")
	var b strings.Builder
	b.Grow(len(cleaned))
	for _, r := range cleaned {
		if r == '\u200B' || r == '\u200C' || r == '\u200D' || r == '\uFEFF' {
			continue
		}
		if (r >= '\u202A' && r <= '\u202E') || (r >= '\u2066' && r <= '\u2069') {
			continue
		}
		if unicode.IsControl(r) && r != '\n' && r != '\t' {
			continue
		}
		_, _ = b.WriteRune(r)
	}
	out := strings.TrimSpace(b.String())
	if maxRunes > 0 && utf8.RuneCountInString(out) > maxRunes {
		runes := []rune(out)
		out = strings.TrimSpace(string(runes[:maxRunes]))
	}
	return out
}

func hasUnsafeSubsiteChars(value string) bool {
	for i := 0; i < len(value); i++ {
		c := value[i]
		if c < 0x20 || c == 0x7f || c == '\\' {
			return true
		}
	}
	return false
}

func looksLikeNonCanonicalIPv4(host string) bool {
	parts := strings.Split(host, ".")
	if len(parts) == 0 || len(parts) > 4 {
		return false
	}
	for _, p := range parts {
		if p == "" {
			return false
		}
		if strings.HasPrefix(p, "0x") || strings.HasPrefix(p, "0X") {
			if len(p) <= 2 || !isAllASCIIHexOrDigits(p[2:], false) {
				return false
			}
			continue
		}
		if !isAllASCIIHexOrDigits(p, true) {
			return false
		}
	}
	return true
}

func isAllASCIIHexOrDigits(s string, digitsOnly bool) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c >= '0' && c <= '9' {
			continue
		}
		if !digitsOnly && ((c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			continue
		}
		return false
	}
	return true
}
