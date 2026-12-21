package service

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	NotificationEmailEventAuthVerifyCode              = "auth.verify_code"
	NotificationEmailEventAuthPasswordReset           = "auth.password_reset"
	NotificationEmailEventNotificationEmailVerifyCode = "notification_email.verify_code"
	NotificationEmailEventSubscriptionPurchaseSuccess = "subscription.purchase_success"
	NotificationEmailEventSubscriptionExpiryReminder  = "subscription.expiry_reminder"
	NotificationEmailEventBalanceLow                  = "balance.low"
	NotificationEmailEventBalanceRechargeSuccess      = "balance.recharge_success"
	NotificationEmailEventAccountQuotaAlert           = "account.quota_alert"
	NotificationEmailEventContentModerationViolation  = "content_moderation.violation_notice"
	NotificationEmailEventContentModerationDisabled   = "content_moderation.account_disabled"
	NotificationEmailEventCyberPolicyNotice           = "content_moderation.cyber_policy_notice"
	NotificationEmailEventOpsAlert                    = "ops.alert"
	NotificationEmailEventOpsScheduledReport          = "ops.scheduled_report"

	notificationEmailTemplateKeyPrefix    = "notification_email_template:"
	notificationEmailPreferenceKeyPrefix  = "notification_email_preference:"
	notificationEmailDeliveryKeyPrefix    = "notification_email_delivery:"
	notificationEmailLocaleUserKeyPrefix  = "notification_email_locale:user:"
	notificationEmailLocaleEmailKeyPrefix = "notification_email_locale:email:"
	notificationEmailUnsubscribeSecretKey = "notification_email_unsubscribe_secret"
	notificationEmailDefaultLocale        = "en"
	notificationEmailLocaleChinese        = "zh"
	notificationEmailMaxSubjectLength     = 200
	notificationEmailMaxHTMLLength        = 30000
	notificationEmailUnsubscribeTTL       = 365 * 24 * time.Hour
)

var (
	notificationEmailPlaceholderPattern = regexp.MustCompile(`{{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*}}`)
	notificationEmailLocales            = []string{notificationEmailDefaultLocale, notificationEmailLocaleChinese}
	notificationEmailCommonPlaceholders = []string{"site_name", "recipient_name", "recipient_email"}
	// Keep summary values separate so admins can rearrange or omit individual metrics in the template.
	notificationEmailOpsSummaryPlaceholders = []string{
		"report_summary_display",
		"report_total_requests",
		"report_success_count",
		"report_sla_error_count",
		"report_business_limited_count",
		"report_sla",
		"report_error_rate",
		"report_upstream_error_rate",
		"report_upstream_error_count_excl_429_529",
		"report_upstream_429_count",
		"report_upstream_529_count",
		"report_latency_p50",
		"report_latency_p99",
		"report_ttft_p50",
		"report_ttft_p99",
		"report_tokens",
		"report_qps_current",
		"report_qps_peak",
		"report_qps_avg",
		"report_tps_current",
		"report_tps_peak",
		"report_tps_avg",
	}
)

type SubsiteUserTenantResolverFunc func(ctx context.Context, userID int64) (*SubsiteTenant, bool, error)

type NotificationEmailService struct {
	settingRepo               SettingRepository
	emailService              *EmailService
	subsiteUserTenantResolver SubsiteUserTenantResolverFunc
}

func (s *NotificationEmailService) SetSubsiteUserTenantResolver(fn SubsiteUserTenantResolverFunc) {
	if s != nil {
		s.subsiteUserTenantResolver = fn
	}
}

type NotificationEmailEventInfo struct {
	Event        string   `json:"event"`
	Label        string   `json:"label"`
	Description  string   `json:"description"`
	Category     string   `json:"category"`
	Optional     bool     `json:"optional"`
	Placeholders []string `json:"placeholders"`
}

type NotificationEmailTemplate struct {
	Event        string     `json:"event"`
	Locale       string     `json:"locale"`
	Subject      string     `json:"subject"`
	HTML         string     `json:"html"`
	IsCustom     bool       `json:"is_custom"`
	UpdatedAt    *time.Time `json:"updated_at,omitempty"`
	Placeholders []string   `json:"placeholders"`
}

type NotificationEmailPreview struct {
	Subject string `json:"subject"`
	HTML    string `json:"html"`
}

type NotificationEmailPreviewInput struct {
	Event     string            `json:"event"`
	Locale    string            `json:"locale"`
	Subject   string            `json:"subject"`
	HTML      string            `json:"html"`
	Variables map[string]string `json:"variables,omitempty"`
}

type NotificationEmailSendInput struct {
	Event            string
	Locale           string
	RecipientEmail   string
	RecipientName    string
	UserID           int64
	SourceType       string
	SourceID         string
	ReminderKey      string
	Variables        map[string]string
	RawHTMLVariables map[string]string
}

type NotificationEmailUnsubscribeResult struct {
	Event string `json:"event"`
	Email string `json:"email"`
	Done  bool   `json:"done"`
}

type notificationEmailStoredTemplate struct {
	Subject   string    `json:"subject"`
	HTML      string    `json:"html"`
	UpdatedAt time.Time `json:"updated_at"`
}

type notificationEmailOfficialTemplate struct {
	Subject string
	HTML    string
}

type notificationEmailTemplateError struct {
	Err error
}

func (e notificationEmailTemplateError) Error() string {
	return e.Err.Error()
}

func (e notificationEmailTemplateError) Unwrap() error {
	return e.Err
}

type notificationEmailConfigError struct {
	Err error
}

func (e notificationEmailConfigError) Error() string {
	return e.Err.Error()
}

func (e notificationEmailConfigError) Unwrap() error {
	return e.Err
}

type notificationEmailDeliveryError struct {
	Err error
}

func (e notificationEmailDeliveryError) Error() string {
	return e.Err.Error()
}

func (e notificationEmailDeliveryError) Unwrap() error {
	return e.Err
}

type notificationEmailUnsubscribeClaims struct {
	Email string `json:"email"`
	Event string `json:"event"`
	Exp   int64  `json:"exp"`
}

func NewNotificationEmailService(settingRepo SettingRepository, emailService *EmailService) *NotificationEmailService {
	svc := &NotificationEmailService{settingRepo: settingRepo, emailService: emailService}
	if emailService != nil {
		emailService.SetNotificationEmailService(svc)
	}
	return svc
}

func notificationEmailTemplateErr(err error) error {
	if err == nil {
		return nil
	}
	return notificationEmailTemplateError{Err: err}
}

func notificationEmailConfigErr(err error) error {
	if err == nil {
		return nil
	}
	return notificationEmailConfigError{Err: err}
}

func notificationEmailDeliveryErr(err error) error {
	if err == nil {
		return nil
	}
	return notificationEmailDeliveryError{Err: err}
}

func shouldFallbackNotificationEmail(err error) bool {
	if err == nil {
		return false
	}
	var templateErr notificationEmailTemplateError
	if errors.As(err, &templateErr) {
		return true
	}
	var configErr notificationEmailConfigError
	return errors.As(err, &configErr)
}

func isNotificationEmailDeliveryError(err error) bool {
	var deliveryErr notificationEmailDeliveryError
	return errors.As(err, &deliveryErr)
}

func (s *NotificationEmailService) ListEventInfos() []NotificationEmailEventInfo {
	infos := make([]NotificationEmailEventInfo, 0, len(notificationEmailEventDefinitions))
	for _, event := range notificationEmailEventOrder {
		info := notificationEmailEventDefinitions[event]
		info.Placeholders = append([]string(nil), info.Placeholders...)
		infos = append(infos, info)
	}
	return infos
}

func (s *NotificationEmailService) SupportedLocales() []string {
	return append([]string(nil), notificationEmailLocales...)
}

func (s *NotificationEmailService) ListTemplates(ctx context.Context) ([]NotificationEmailTemplate, error) {
	items := make([]NotificationEmailTemplate, 0, len(notificationEmailEventOrder)*len(notificationEmailLocales))
	for _, event := range notificationEmailEventOrder {
		for _, locale := range notificationEmailLocales {
			tmpl, err := s.GetTemplate(ctx, event, locale)
			if err != nil {
				return nil, err
			}
			items = append(items, tmpl)
		}
	}
	return items, nil
}

func (s *NotificationEmailService) GetTemplate(ctx context.Context, event, locale string) (NotificationEmailTemplate, error) {
	info, normalizedEvent, err := s.eventInfo(event)
	if err != nil {
		return NotificationEmailTemplate{}, err
	}
	normalizedLocale := normalizeNotificationLocale(locale)
	official, ok := notificationEmailOfficialTemplates[normalizedEvent][normalizedLocale]
	if !ok {
		return NotificationEmailTemplate{}, fmt.Errorf("official template not found for %s/%s", normalizedEvent, normalizedLocale)
	}

	tmpl := NotificationEmailTemplate{
		Event:        normalizedEvent,
		Locale:       normalizedLocale,
		Subject:      official.Subject,
		HTML:         official.HTML,
		Placeholders: append([]string(nil), info.Placeholders...),
	}

	raw, err := s.settingRepo.GetValue(ctx, notificationEmailTemplateKey(normalizedEvent, normalizedLocale))
	if err != nil {
		if errors.Is(err, ErrSettingNotFound) {
			return tmpl, nil
		}
		return NotificationEmailTemplate{}, err
	}
	if strings.TrimSpace(raw) == "" {
		return tmpl, nil
	}

	var stored notificationEmailStoredTemplate
	if err := json.Unmarshal([]byte(raw), &stored); err != nil {
		return NotificationEmailTemplate{}, fmt.Errorf("decode email template override: %w", err)
	}
	if err := validateNotificationEmailTemplate(normalizedEvent, stored.Subject, stored.HTML); err != nil {
		return NotificationEmailTemplate{}, err
	}
	tmpl.Subject = stored.Subject
	tmpl.HTML = stored.HTML
	tmpl.IsCustom = true
	updatedAt := stored.UpdatedAt
	tmpl.UpdatedAt = &updatedAt
	return tmpl, nil
}

func (s *NotificationEmailService) UpdateTemplate(ctx context.Context, event, locale, subject, htmlBody string) (NotificationEmailTemplate, error) {
	_, normalizedEvent, err := s.eventInfo(event)
	if err != nil {
		return NotificationEmailTemplate{}, err
	}
	normalizedLocale := normalizeNotificationLocale(locale)
	if err := validateNotificationEmailTemplate(normalizedEvent, subject, htmlBody); err != nil {
		return NotificationEmailTemplate{}, err
	}
	stored := notificationEmailStoredTemplate{
		Subject:   strings.TrimSpace(subject),
		HTML:      htmlBody,
		UpdatedAt: time.Now().UTC(),
	}
	payload, err := json.Marshal(stored)
	if err != nil {
		return NotificationEmailTemplate{}, err
	}
	if err := s.settingRepo.Set(ctx, notificationEmailTemplateKey(normalizedEvent, normalizedLocale), string(payload)); err != nil {
		return NotificationEmailTemplate{}, err
	}
	return s.GetTemplate(ctx, normalizedEvent, normalizedLocale)
}

func (s *NotificationEmailService) RestoreOfficialTemplate(ctx context.Context, event, locale string) (NotificationEmailTemplate, error) {
	_, normalizedEvent, err := s.eventInfo(event)
	if err != nil {
		return NotificationEmailTemplate{}, err
	}
	normalizedLocale := normalizeNotificationLocale(locale)
	if err := s.settingRepo.Delete(ctx, notificationEmailTemplateKey(normalizedEvent, normalizedLocale)); err != nil && !errors.Is(err, ErrSettingNotFound) {
		return NotificationEmailTemplate{}, err
	}
	return s.GetTemplate(ctx, normalizedEvent, normalizedLocale)
}

func (s *NotificationEmailService) PreviewTemplate(ctx context.Context, input NotificationEmailPreviewInput) (NotificationEmailPreview, error) {
	_, normalizedEvent, err := s.eventInfo(input.Event)
	if err != nil {
		return NotificationEmailPreview{}, err
	}
	normalizedLocale := normalizeNotificationLocale(input.Locale)
	subject := input.Subject
	htmlBody := input.HTML
	if strings.TrimSpace(subject) == "" || strings.TrimSpace(htmlBody) == "" {
		tmpl, err := s.GetTemplate(ctx, normalizedEvent, normalizedLocale)
		if err != nil {
			return NotificationEmailPreview{}, err
		}
		if strings.TrimSpace(subject) == "" {
			subject = tmpl.Subject
		}
		if strings.TrimSpace(htmlBody) == "" {
			htmlBody = tmpl.HTML
		}
	}
	if err := validateNotificationEmailTemplate(normalizedEvent, subject, htmlBody); err != nil {
		return NotificationEmailPreview{}, err
	}
	variables := s.sampleVariables(ctx, normalizedEvent, normalizedLocale)
	for key, value := range input.Variables {
		variables[key] = value
	}
	return renderNotificationEmail(normalizedEvent, subject, htmlBody, variables, nil)
}

func (s *NotificationEmailService) Send(ctx context.Context, input NotificationEmailSendInput) error {
	if _, ok := SubsiteTenantFromContext(ctx); !ok && input.UserID > 0 && s != nil && s.subsiteUserTenantResolver != nil {
		if tenant, found, err := s.subsiteUserTenantResolver(ctx, input.UserID); err == nil && found && tenant != nil && tenant.IsActive() {
			ctx = WithSubsiteTenant(ctx, tenant)
		}
	}
	info, normalizedEvent, err := s.eventInfo(input.Event)
	if err != nil {
		return notificationEmailTemplateErr(err)
	}
	recipient := strings.TrimSpace(input.RecipientEmail)
	if recipient == "" {
		return nil
	}
	if info.Optional {
		unsubscribed, err := s.IsUnsubscribed(ctx, recipient, normalizedEvent)
		if err != nil {
			return err
		}
		if unsubscribed {
			slog.Info("notification email suppressed by unsubscribe preference", "event", normalizedEvent, "recipient_hash", notificationEmailHash(recipient))
			return nil
		}
	}

	locale := normalizeNotificationLocale(input.Locale)
	if strings.TrimSpace(input.Locale) == "" {
		locale = s.ResolveRecipientLocale(ctx, input.UserID, recipient)
	}
	tmpl, err := s.GetTemplate(ctx, normalizedEvent, locale)
	if err != nil {
		return notificationEmailTemplateErr(err)
	}
	variables := s.runtimeVariables(ctx, normalizedEvent, locale, input)
	rendered, err := renderNotificationEmail(normalizedEvent, tmpl.Subject, tmpl.HTML, variables, input.RawHTMLVariables)
	if err != nil {
		return notificationEmailTemplateErr(err)
	}

	deliveryKey := notificationEmailDeliveryKey(normalizedEvent, input.SourceType, input.SourceID, recipient, input.ReminderKey)
	if deliveryKey != "" {
		sent, err := s.deliveryExists(ctx, deliveryKey, legacyNotificationEmailDeliveryKey(normalizedEvent, input.SourceType, input.SourceID, recipient, input.ReminderKey))
		if err != nil {
			return err
		}
		if sent {
			return nil
		}
	}

	if s.emailService == nil {
		return notificationEmailConfigErr(errors.New("email service is not configured"))
	}
	if err := s.emailService.SendEmail(ctx, recipient, rendered.Subject, rendered.HTML); err != nil {
		return notificationEmailDeliveryErr(err)
	}
	if deliveryKey != "" {
		if err := s.settingRepo.Set(ctx, deliveryKey, time.Now().UTC().Format(time.RFC3339Nano)); err != nil {
			return err
		}
	}
	return nil
}

func (s *NotificationEmailService) RememberRecipientLocale(ctx context.Context, userID int64, email, acceptLanguage string) {
	locale := normalizeNotificationLocale(acceptLanguage)
	if strings.TrimSpace(acceptLanguage) == "" || s == nil || s.settingRepo == nil {
		return
	}
	if userID > 0 {
		_ = s.settingRepo.Set(ctx, notificationEmailLocaleUserKeyPrefix+strconv.FormatInt(userID, 10), locale)
	}
	if emailHash := notificationEmailHash(email); emailHash != "" {
		_ = s.settingRepo.Set(ctx, notificationEmailLocaleEmailKeyPrefix+emailHash, locale)
	}
}

func (s *NotificationEmailService) ResolveRecipientLocale(ctx context.Context, userID int64, email string) string {
	if s == nil || s.settingRepo == nil {
		return notificationEmailDefaultLocale
	}
	if userID > 0 {
		if locale, err := s.settingRepo.GetValue(ctx, notificationEmailLocaleUserKeyPrefix+strconv.FormatInt(userID, 10)); err == nil && strings.TrimSpace(locale) != "" {
			return normalizeNotificationLocale(locale)
		}
	}
	if emailHash := notificationEmailHash(email); emailHash != "" {
		if locale, err := s.settingRepo.GetValue(ctx, notificationEmailLocaleEmailKeyPrefix+emailHash); err == nil && strings.TrimSpace(locale) != "" {
			return normalizeNotificationLocale(locale)
		}
	}
	return notificationEmailDefaultLocale
}

func (s *NotificationEmailService) IsUnsubscribed(ctx context.Context, email, event string) (bool, error) {
	info, normalizedEvent, err := s.eventInfo(event)
	if err != nil {
		return false, err
	}
	if !info.Optional {
		return false, nil
	}
	for _, key := range []string{notificationEmailPreferenceKey(normalizedEvent, email), legacyNotificationEmailPreferenceKey(normalizedEvent, email)} {
		if strings.TrimSpace(key) == "" {
			continue
		}
		value, err := s.settingRepo.GetValue(ctx, key)
		if err == nil {
			return strings.EqualFold(strings.TrimSpace(value), "unsubscribed"), nil
		}
		if !errors.Is(err, ErrSettingNotFound) {
			return false, err
		}
	}
	return false, nil
}

func (s *NotificationEmailService) Unsubscribe(ctx context.Context, token string) (NotificationEmailUnsubscribeResult, error) {
	claims, err := s.parseUnsubscribeToken(ctx, token)
	if err != nil {
		return NotificationEmailUnsubscribeResult{}, err
	}
	info, normalizedEvent, err := s.eventInfo(claims.Event)
	if err != nil {
		return NotificationEmailUnsubscribeResult{}, err
	}
	if !info.Optional {
		return NotificationEmailUnsubscribeResult{}, fmt.Errorf("%s is transactional and cannot be unsubscribed", normalizedEvent)
	}
	if err := s.settingRepo.Set(ctx, notificationEmailPreferenceKey(normalizedEvent, claims.Email), "unsubscribed"); err != nil {
		return NotificationEmailUnsubscribeResult{}, err
	}
	return NotificationEmailUnsubscribeResult{Event: normalizedEvent, Email: claims.Email, Done: true}, nil
}

func (s *NotificationEmailService) eventInfo(event string) (NotificationEmailEventInfo, string, error) {
	normalized := strings.ToLower(strings.TrimSpace(event))
	info, ok := notificationEmailEventDefinitions[normalized]
	if !ok {
		return NotificationEmailEventInfo{}, "", fmt.Errorf("unsupported email template event: %s", event)
	}
	return info, normalized, nil
}

func (s *NotificationEmailService) sampleVariables(ctx context.Context, event, locale string) map[string]string {
	info := notificationEmailEventDefinitions[event]
	variables := make(map[string]string, len(info.Placeholders))
	for key, value := range notificationEmailSampleVariables(locale) {
		variables[key] = value
	}
	variables["site_name"] = s.siteName(ctx)
	if variables["unsubscribe_url"] == "" && info.Optional {
		variables["unsubscribe_url"] = "https://example.com/unsubscribe"
	}
	return variables
}

func (s *NotificationEmailService) runtimeVariables(ctx context.Context, event, locale string, input NotificationEmailSendInput) map[string]string {
	variables := s.sampleVariables(ctx, event, locale)
	for key, value := range input.Variables {
		variables[key] = value
	}
	if event == NotificationEmailEventOpsScheduledReport {
		// Scheduled reports may be sent by integrations that only provide report_html.
		// Do not let preview sample values appear in a live email in that case.
		if _, ok := input.Variables["report_html"]; !ok {
			variables["report_html"] = ""
		}
		if _, ok := input.Variables["report_detail_display"]; !ok {
			// Keep legacy/custom templates useful when they only render report_html.
			variables["report_detail_display"] = "block"
		}
		hasSummaryValues := false
		for _, placeholder := range notificationEmailOpsSummaryPlaceholders {
			if _, ok := input.Variables[placeholder]; ok {
				if placeholder != "report_summary_display" {
					hasSummaryValues = true
				}
				continue
			}
			variables[placeholder] = "-"
		}
		if _, ok := input.Variables["report_summary_display"]; !ok {
			if hasSummaryValues {
				variables["report_summary_display"] = "block"
			} else {
				variables["report_summary_display"] = "none"
			}
		}
	}
	variables["site_name"] = s.siteName(ctx)
	variables["recipient_email"] = input.RecipientEmail
	if strings.TrimSpace(input.RecipientName) != "" {
		variables["recipient_name"] = input.RecipientName
	}
	if notificationEmailEventDefinitions[event].Optional {
		if unsubscribeURL, err := s.buildUnsubscribeURL(ctx, input.RecipientEmail, event); err == nil {
			variables["unsubscribe_url"] = unsubscribeURL
		}
	}
	return variables
}

func (s *NotificationEmailService) siteName(ctx context.Context) string {
	if tenant, ok := SubsiteTenantFromContext(ctx); ok && tenant != nil && tenant.IsActive() {
		if v := strings.TrimSpace(tenant.SiteName); v != "" {
			return v
		}
		if d := strings.TrimSpace(tenant.Domain); d != "" {
			return d
		}
	}
	if s == nil || s.settingRepo == nil {
		return defaultSiteName
	}
	name, err := s.settingRepo.GetValue(ctx, SettingKeySiteName)
	if err != nil || strings.TrimSpace(name) == "" {
		return defaultSiteName
	}
	return strings.TrimSpace(name)
}

func (s *NotificationEmailService) baseURL(ctx context.Context) string {
	if tenant, ok := SubsiteTenantFromContext(ctx); ok && tenant != nil && tenant.IsActive() {
		if d := strings.TrimSpace(tenant.Domain); d != "" {
			return "https://" + d
		}
	}
	if s == nil || s.settingRepo == nil {
		return ""
	}
	for _, key := range []string{SettingKeyAPIBaseURL, SettingKeyFrontendURL} {
		value, err := s.settingRepo.GetValue(ctx, key)
		if err == nil && strings.TrimSpace(value) != "" {
			return strings.TrimRight(strings.TrimSpace(value), "/")
		}
	}
	return ""
}

func (s *NotificationEmailService) buildUnsubscribeURL(ctx context.Context, email, event string) (string, error) {
	token, err := s.createUnsubscribeToken(ctx, email, event)
	if err != nil {
		return "", err
	}
	path := "/api/v1/settings/email-unsubscribe?token=" + url.QueryEscape(token)
	baseURL := s.baseURL(ctx)
	if baseURL == "" {
		return path, nil
	}
	return baseURL + path, nil
}

func (s *NotificationEmailService) createUnsubscribeToken(ctx context.Context, email, event string) (string, error) {
	secret, err := s.unsubscribeSecret(ctx)
	if err != nil {
		return "", err
	}
	claims := notificationEmailUnsubscribeClaims{Email: strings.TrimSpace(email), Event: event, Exp: time.Now().Add(notificationEmailUnsubscribeTTL).Unix()}
	payload, err := json.Marshal(claims)
	if err != nil {
		return "", err
	}
	encodedPayload := base64.RawURLEncoding.EncodeToString(payload)
	signature := signNotificationEmailToken(secret, encodedPayload)
	return encodedPayload + "." + signature, nil
}

func (s *NotificationEmailService) parseUnsubscribeToken(ctx context.Context, token string) (notificationEmailUnsubscribeClaims, error) {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return notificationEmailUnsubscribeClaims{}, errors.New("invalid unsubscribe token")
	}
	secret, err := s.unsubscribeSecret(ctx)
	if err != nil {
		return notificationEmailUnsubscribeClaims{}, err
	}
	expected := signNotificationEmailToken(secret, parts[0])
	if !hmac.Equal([]byte(expected), []byte(parts[1])) {
		return notificationEmailUnsubscribeClaims{}, errors.New("invalid unsubscribe token signature")
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return notificationEmailUnsubscribeClaims{}, errors.New("invalid unsubscribe token payload")
	}
	var claims notificationEmailUnsubscribeClaims
	if err := json.Unmarshal(payload, &claims); err != nil {
		return notificationEmailUnsubscribeClaims{}, errors.New("invalid unsubscribe token payload")
	}
	if strings.TrimSpace(claims.Email) == "" || strings.TrimSpace(claims.Event) == "" {
		return notificationEmailUnsubscribeClaims{}, errors.New("invalid unsubscribe token claims")
	}
	if claims.Exp <= time.Now().Unix() {
		return notificationEmailUnsubscribeClaims{}, errors.New("unsubscribe token expired")
	}
	return claims, nil
}

func (s *NotificationEmailService) unsubscribeSecret(ctx context.Context) (string, error) {
	secret, err := s.settingRepo.GetValue(ctx, notificationEmailUnsubscribeSecretKey)
	if err == nil && strings.TrimSpace(secret) != "" {
		return strings.TrimSpace(secret), nil
	}
	if err != nil && !errors.Is(err, ErrSettingNotFound) {
		return "", err
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	secret = base64.RawURLEncoding.EncodeToString(buf)
	if err := s.settingRepo.Set(ctx, notificationEmailUnsubscribeSecretKey, secret); err != nil {
		return "", err
	}
	return secret, nil
}

func (s *NotificationEmailService) deliveryExists(ctx context.Context, keys ...string) (bool, error) {
	for _, key := range keys {
		if strings.TrimSpace(key) == "" {
			continue
		}
		_, err := s.settingRepo.GetValue(ctx, key)
		if err == nil {
			return true, nil
		}
		if !errors.Is(err, ErrSettingNotFound) {
			return false, err
		}
	}
	return false, nil
}

func validateNotificationEmailTemplate(event, subject, htmlBody string) error {
	subject = strings.TrimSpace(subject)
	if subject == "" {
		return errors.New("email subject cannot be empty")
	}
	if len([]rune(subject)) > notificationEmailMaxSubjectLength {
		return fmt.Errorf("email subject cannot exceed %d characters", notificationEmailMaxSubjectLength)
	}
	if strings.TrimSpace(htmlBody) == "" {
		return errors.New("email html cannot be empty")
	}
	if len([]byte(htmlBody)) > notificationEmailMaxHTMLLength {
		return fmt.Errorf("email html cannot exceed %d bytes", notificationEmailMaxHTMLLength)
	}
	allowed := notificationEmailAllowedPlaceholderSet(event)
	for _, placeholder := range notificationEmailPlaceholdersIn(subject + "\n" + htmlBody) {
		if _, ok := allowed[placeholder]; !ok {
			return fmt.Errorf("unsupported placeholder {{%s}} for event %s", placeholder, event)
		}
	}
	return nil
}

func renderNotificationEmail(event, subject, htmlBody string, variables map[string]string, rawHTMLVariables map[string]string) (NotificationEmailPreview, error) {
	if err := validateNotificationEmailTemplate(event, subject, htmlBody); err != nil {
		return NotificationEmailPreview{}, err
	}
	renderedSubject, err := renderNotificationEmailString(event, subject, variables, nil, false)
	if err != nil {
		return NotificationEmailPreview{}, err
	}
	renderedHTML, err := renderNotificationEmailString(event, htmlBody, variables, rawHTMLVariables, true)
	if err != nil {
		return NotificationEmailPreview{}, err
	}
	return NotificationEmailPreview{Subject: sanitizeEmailHeader(renderedSubject), HTML: renderedHTML}, nil
}

func renderNotificationEmailString(event, raw string, variables map[string]string, rawHTMLVariables map[string]string, escapeHTML bool) (string, error) {
	allowed := notificationEmailAllowedPlaceholderSet(event)
	var renderErr error
	rendered := notificationEmailPlaceholderPattern.ReplaceAllStringFunc(raw, func(match string) string {
		if renderErr != nil {
			return ""
		}
		parts := notificationEmailPlaceholderPattern.FindStringSubmatch(match)
		if len(parts) != 2 {
			return ""
		}
		name := parts[1]
		if _, ok := allowed[name]; !ok {
			renderErr = fmt.Errorf("unsupported placeholder {{%s}} for event %s", name, event)
			return ""
		}
		value := variables[name]
		if escapeHTML && notificationEmailRawHTMLAllowed(event, name) {
			if rawHTMLVariables != nil {
				if rawValue, ok := rawHTMLVariables[name]; ok {
					return rawValue
				}
			}
		}
		if strings.HasSuffix(name, "_url") && !isSafeNotificationEmailURL(value) {
			value = ""
		}
		if escapeHTML {
			return html.EscapeString(value)
		}
		return sanitizeEmailHeader(value)
	})
	if renderErr != nil {
		return "", renderErr
	}
	return rendered, nil
}

func notificationEmailRawHTMLAllowed(event, placeholder string) bool {
	return event == NotificationEmailEventOpsScheduledReport && placeholder == "report_html"
}

func notificationEmailAllowedPlaceholderSet(event string) map[string]struct{} {
	info := notificationEmailEventDefinitions[event]
	allowed := make(map[string]struct{}, len(info.Placeholders))
	for _, placeholder := range info.Placeholders {
		allowed[placeholder] = struct{}{}
	}
	return allowed
}

func notificationEmailPlaceholdersIn(raw string) []string {
	matches := notificationEmailPlaceholderPattern.FindAllStringSubmatch(raw, -1)
	seen := make(map[string]struct{}, len(matches))
	out := make([]string, 0, len(matches))
	for _, match := range matches {
		if len(match) != 2 {
			continue
		}
		if _, exists := seen[match[1]]; exists {
			continue
		}
		seen[match[1]] = struct{}{}
		out = append(out, match[1])
	}
	return out
}

func normalizeNotificationLocale(raw string) string {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	if trimmed == "" {
		return notificationEmailDefaultLocale
	}
	for _, part := range strings.Split(trimmed, ",") {
		tag := strings.TrimSpace(strings.Split(part, ";")[0])
		if strings.HasPrefix(tag, "zh") || tag == "cn" {
			return notificationEmailLocaleChinese
		}
		if strings.HasPrefix(tag, "en") {
			return notificationEmailDefaultLocale
		}
	}
	return notificationEmailDefaultLocale
}

func notificationEmailTemplateKey(event, locale string) string {
	return notificationEmailTemplateKeyPrefix + event + ":" + locale
}

func notificationEmailPreferenceKey(event, email string) string {
	if strings.TrimSpace(event) == "" || strings.TrimSpace(email) == "" {
		return ""
	}
	identity := strings.TrimSpace(event) + "\x00" + strings.ToLower(strings.TrimSpace(email))
	return notificationEmailPreferenceKeyPrefix + "v2:" + notificationEmailHash(identity)
}

func legacyNotificationEmailPreferenceKey(event, email string) string {
	return notificationEmailPreferenceKeyPrefix + event + ":" + notificationEmailHash(email)
}

func notificationEmailDeliveryKey(event, sourceType, sourceID, recipient, reminderKey string) string {
	if strings.TrimSpace(sourceType) == "" || strings.TrimSpace(sourceID) == "" || strings.TrimSpace(recipient) == "" {
		return ""
	}
	identity := strings.Join([]string{
		strings.ToLower(strings.TrimSpace(event)),
		safeNotificationEmailKeyPart(sourceType),
		safeNotificationEmailKeyPart(sourceID),
		strings.ToLower(strings.TrimSpace(recipient)),
		safeNotificationEmailKeyPart(reminderKey),
	}, "\x00")
	return notificationEmailDeliveryKeyPrefix + "v2:" + notificationEmailHash(identity)
}

func legacyNotificationEmailDeliveryKey(event, sourceType, sourceID, recipient, reminderKey string) string {
	if strings.TrimSpace(sourceType) == "" || strings.TrimSpace(sourceID) == "" || strings.TrimSpace(recipient) == "" {
		return ""
	}
	parts := []string{notificationEmailDeliveryKeyPrefix, event, ":", safeNotificationEmailKeyPart(sourceType), ":", safeNotificationEmailKeyPart(sourceID), ":", notificationEmailHash(recipient)}
	if strings.TrimSpace(reminderKey) != "" {
		parts = append(parts, ":", safeNotificationEmailKeyPart(reminderKey))
	}
	return strings.Join(parts, "")
}

func notificationEmailHash(value string) string {
	trimmed := strings.ToLower(strings.TrimSpace(value))
	if trimmed == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(trimmed))
	return hex.EncodeToString(sum[:])
}

func safeNotificationEmailKeyPart(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	var builder strings.Builder
	for _, r := range value {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' || r == '-' || r == '.' {
			_, _ = builder.WriteRune(r)
		} else {
			_, _ = builder.WriteRune('_')
		}
	}
	return builder.String()
}

func signNotificationEmailToken(secret, payload string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func isSafeNotificationEmailURL(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return true
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return false
	}
	if parsed.IsAbs() {
		scheme := strings.ToLower(parsed.Scheme)
		return scheme == "http" || scheme == "https" || scheme == "mailto"
	}
	return strings.HasPrefix(trimmed, "/")
}

func notificationEmailSampleVariables(locale string) map[string]string {
	if normalizeNotificationLocale(locale) == notificationEmailLocaleChinese {
		variables := map[string]string{
			"site_name":           defaultSiteName,
			"recipient_name":      "张三",
			"recipient_email":     "user@example.com",
			"verification_code":   "123456",
			"expires_in_minutes":  "15",
			"reset_url":           "https://example.com/reset-password?token=preview",
			"subscription_group":  "Claude Pro",
			"subscription_days":   "30",
			"expiry_time":         "2026-06-18 12:00",
			"days_remaining":      "3",
			"current_balance":     "12.34",
			"threshold":           "20.00",
			"recharge_url":        "https://example.com/recharge",
			"recharge_amount":     "50.00",
			"order_id":            "1024",
			"unsubscribe_url":     "https://example.com/unsubscribe",
			"account_id":          "1001",
			"account_name":        "openai-main",
			"platform":            "openai",
			"quota_dimension":     "每日额度",
			"quota_used":          "80.00",
			"quota_limit":         "100.00",
			"quota_remaining":     "20.00",
			"quota_threshold":     "20%",
			"triggered_at":        "2026-05-20 12:00:00",
			"group_name":          "默认分组",
			"moderation_category": "violence",
			"moderation_score":    "0.982",
			"violation_count":     "2",
			"ban_threshold":       "3",
			"rule_name":           "错误率过高",
			"severity":            "critical",
			"alert_status":        "firing",
			"metric_type":         "error_rate",
			"operator":            ">=",
			"metric_value":        "12.50",
			"threshold_value":     "10.00",
			"alert_description":   "最近 10 分钟错误率超过阈值",
			"report_name":         "日报",
			"report_type":         "daily_summary",
			"report_start_time":   "2026-07-18T01:00:26Z",
			"report_end_time":     "2026-07-19T01:00:26Z",
			"report_html":         "<h2>日报</h2><p>请求量：2,374</p>",
		}
		addNotificationEmailOpsSummarySampleVariables(variables)
		return variables
	}
	variables := map[string]string{
		"site_name":           defaultSiteName,
		"recipient_name":      "Alex",
		"recipient_email":     "user@example.com",
		"verification_code":   "123456",
		"expires_in_minutes":  "15",
		"reset_url":           "https://example.com/reset-password?token=preview",
		"subscription_group":  "Claude Pro",
		"subscription_days":   "30",
		"expiry_time":         "2026-06-18 12:00",
		"days_remaining":      "3",
		"current_balance":     "12.34",
		"threshold":           "20.00",
		"recharge_url":        "https://example.com/recharge",
		"recharge_amount":     "50.00",
		"order_id":            "1024",
		"unsubscribe_url":     "https://example.com/unsubscribe",
		"account_id":          "1001",
		"account_name":        "openai-main",
		"platform":            "openai",
		"quota_dimension":     "Daily quota",
		"quota_used":          "80.00",
		"quota_limit":         "100.00",
		"quota_remaining":     "20.00",
		"quota_threshold":     "20%",
		"triggered_at":        "2026-05-20 12:00:00",
		"group_name":          "Default group",
		"moderation_category": "violence",
		"moderation_score":    "0.982",
		"violation_count":     "2",
		"ban_threshold":       "3",
		"rule_name":           "High error rate",
		"severity":            "critical",
		"alert_status":        "firing",
		"metric_type":         "error_rate",
		"operator":            ">=",
		"metric_value":        "12.50",
		"threshold_value":     "10.00",
		"alert_description":   "Error rate exceeded threshold in the last 10 minutes.",
		"report_name":         "Daily summary",
		"report_type":         "daily_summary",
		"report_start_time":   "2026-07-18T01:00:26Z",
		"report_end_time":     "2026-07-19T01:00:26Z",
		"report_html":         "<h2>Daily summary</h2><p>Requests: 2,374</p>",
	}
	addNotificationEmailOpsSummarySampleVariables(variables)
	return variables
}

func addNotificationEmailOpsSummarySampleVariables(variables map[string]string) {
	variables["report_summary_display"] = "block"
	variables["report_detail_display"] = "none"
	variables["report_total_requests"] = "2,374"
	variables["report_success_count"] = "1,451"
	variables["report_sla_error_count"] = "2"
	variables["report_business_limited_count"] = "921"
	variables["report_sla"] = "99.86%"
	variables["report_error_rate"] = "0.14%"
	variables["report_upstream_error_rate"] = "0.28%"
	variables["report_upstream_error_count_excl_429_529"] = "4"
	variables["report_upstream_429_count"] = "0"
	variables["report_upstream_529_count"] = "0"
	variables["report_latency_p50"] = "8,231 ms"
	variables["report_latency_p99"] = "151,260 ms"
	variables["report_ttft_p50"] = "1,674 ms"
	variables["report_ttft_p99"] = "11,222 ms"
	variables["report_tokens"] = "121,550,190"
	variables["report_qps_current"] = "0.0"
	variables["report_qps_peak"] = "1.2"
	variables["report_qps_avg"] = "0.0"
	variables["report_tps_current"] = "0.0"
	variables["report_tps_peak"] = "133421.2"
	variables["report_tps_avg"] = "1406.8"
}

var notificationEmailEventOrder = []string{
	NotificationEmailEventAuthVerifyCode,
	NotificationEmailEventAuthPasswordReset,
	NotificationEmailEventNotificationEmailVerifyCode,
	NotificationEmailEventSubscriptionPurchaseSuccess,
	NotificationEmailEventSubscriptionExpiryReminder,
	NotificationEmailEventBalanceLow,
	NotificationEmailEventBalanceRechargeSuccess,
	NotificationEmailEventAccountQuotaAlert,
	NotificationEmailEventContentModerationViolation,
	NotificationEmailEventContentModerationDisabled,
	NotificationEmailEventCyberPolicyNotice,
	NotificationEmailEventOpsAlert,
	NotificationEmailEventOpsScheduledReport,
}

var notificationEmailEventDefinitions = map[string]NotificationEmailEventInfo{
	NotificationEmailEventAuthVerifyCode: {
		Event:        NotificationEmailEventAuthVerifyCode,
		Label:        "Email verification code",
		Description:  "Sent for registration, email binding, OAuth pending email, and TOTP verification flows.",
		Category:     "auth",
		Optional:     false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...), "verification_code", "expires_in_minutes"),
	},
	NotificationEmailEventAuthPasswordReset: {
		Event:        NotificationEmailEventAuthPasswordReset,
		Label:        "Password reset",
		Description:  "Sent when a user requests a password reset link.",
		Category:     "auth",
		Optional:     false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...), "reset_url", "expires_in_minutes"),
	},
	NotificationEmailEventNotificationEmailVerifyCode: {
		Event:        NotificationEmailEventNotificationEmailVerifyCode,
		Label:        "Notification email verification code",
		Description:  "Sent when a user verifies an extra notification email address.",
		Category:     "auth",
		Optional:     false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...), "verification_code", "expires_in_minutes"),
	},
	NotificationEmailEventSubscriptionPurchaseSuccess: {
		Event:        NotificationEmailEventSubscriptionPurchaseSuccess,
		Label:        "Subscription purchase success",
		Description:  "Sent after a subscription purchase is fulfilled.",
		Category:     "subscription",
		Optional:     false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...), "subscription_group", "subscription_days", "expiry_time", "order_id"),
	},
	NotificationEmailEventSubscriptionExpiryReminder: {
		Event:        NotificationEmailEventSubscriptionExpiryReminder,
		Label:        "Subscription expiry reminder",
		Description:  "Optional reminder sent before an active subscription expires.",
		Category:     "subscription",
		Optional:     true,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...), "subscription_group", "expiry_time", "days_remaining", "unsubscribe_url"),
	},
	NotificationEmailEventBalanceLow: {
		Event:        NotificationEmailEventBalanceLow,
		Label:        "Low balance alert",
		Description:  "Optional alert sent when balance crosses the configured low-balance threshold.",
		Category:     "billing",
		Optional:     true,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...), "current_balance", "threshold", "recharge_url", "unsubscribe_url"),
	},
	NotificationEmailEventBalanceRechargeSuccess: {
		Event:        NotificationEmailEventBalanceRechargeSuccess,
		Label:        "Balance recharge success",
		Description:  "Sent after a balance recharge order is fulfilled.",
		Category:     "billing",
		Optional:     false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...), "recharge_amount", "current_balance", "order_id"),
	},
	NotificationEmailEventAccountQuotaAlert: {
		Event:       NotificationEmailEventAccountQuotaAlert,
		Label:       "Account quota alert",
		Description: "Sent to configured admin notification emails when an upstream account quota threshold is crossed.",
		Category:    "admin",
		Optional:    false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...),
			"account_id", "account_name", "platform", "quota_dimension", "quota_used", "quota_limit", "quota_remaining", "quota_threshold"),
	},
	NotificationEmailEventContentModerationViolation: {
		Event:       NotificationEmailEventContentModerationViolation,
		Label:       "Risk control violation notice",
		Description: "Sent to users when a request triggers content moderation/risk control rules.",
		Category:    "risk_control",
		Optional:    false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...),
			"triggered_at", "group_name", "moderation_category", "moderation_score", "violation_count", "ban_threshold"),
	},
	NotificationEmailEventContentModerationDisabled: {
		Event:       NotificationEmailEventContentModerationDisabled,
		Label:       "Risk control account disabled",
		Description: "Sent to users when content moderation automatically disables their account.",
		Category:    "risk_control",
		Optional:    false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...),
			"triggered_at", "group_name", "moderation_category", "moderation_score", "violation_count", "ban_threshold"),
	},
	NotificationEmailEventCyberPolicyNotice: {
		Event:       NotificationEmailEventCyberPolicyNotice,
		Label:       "Cyber policy notice",
		Description: "Sent to users when an upstream request is blocked by cyber-security policy (cyber_policy).",
		Category:    "risk_control",
		Optional:    false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...),
			"triggered_at", "model", "group_name", "upstream_message"),
	},
	NotificationEmailEventOpsAlert: {
		Event:       NotificationEmailEventOpsAlert,
		Label:       "Ops alert",
		Description: "Sent to configured operations recipients when an ops alert rule fires.",
		Category:    "ops",
		Optional:    false,
		Placeholders: append(append([]string{}, notificationEmailCommonPlaceholders...),
			"rule_name", "severity", "alert_status", "metric_type", "operator", "metric_value", "threshold_value", "triggered_at", "alert_description"),
	},
	NotificationEmailEventOpsScheduledReport: {
		Event:       NotificationEmailEventOpsScheduledReport,
		Label:       "Ops scheduled report",
		Description: "Sent to configured operations recipients for scheduled daily/weekly/error/account-health reports.",
		Category:    "ops",
		Optional:    false,
		Placeholders: append(
			append(
				append([]string{}, notificationEmailCommonPlaceholders...),
				"report_name", "report_type", "report_start_time", "report_end_time",
			),
			append(append([]string{}, notificationEmailOpsSummaryPlaceholders...), "report_detail_display", "report_html")...,
		),
	},
}

var notificationEmailOfficialTemplates = map[string]map[string]notificationEmailOfficialTemplate{
	NotificationEmailEventAuthVerifyCode: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Email verification code",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#b83227", "Security", "V", "Email Verification", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.8;color:#433d37;">Please enter the 6-digit verification code below to verify your email address on <strong style="color:#1f1b18;">{{site_name}}</strong>:</p>
`+xuanPaperCodeBox("#b83227", "VERIFICATION CODE", "{{verification_code}}", "Valid for {{expires_in_minutes}} minutes. Do not share this code with anyone.")+`
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">If you did not request this code, you can safely ignore this email.</p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 邮箱验证码",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#b83227", "安全验证", "验", "邮箱安全验证", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.85;color:#433d37;">您正在 <strong style="color:#1f1b18;">{{site_name}}</strong> 进行邮箱安全验证，请在页面中填入下方六位验证码：</p>
`+xuanPaperCodeBox("#a62c22", "〔 本次安全验证码 〕", "{{verification_code}}", "{{expires_in_minutes}} 分钟内有效，仅限本次使用，请勿转告他人")+`
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">若非您本人发起的操作，可直接忽略此函，您的账户安全不会受到影响。</p>`),
		},
	},
	NotificationEmailEventAuthPasswordReset: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Password reset request",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#b83227", "Account Security", "S", "Reset Your Password", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.8;color:#433d37;">We received a request to reset your <strong style="color:#1f1b18;">{{site_name}}</strong> password. Click the button below to choose a new password:</p>
`+xuanPaperButton("#b83227", "{{reset_url}}", "Reset Password")+`
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 14px;font-size:12px;line-height:1.7;color:#7c7267;word-break:break-all;">This link expires in <strong style="color:#1f1b18;">{{expires_in_minutes}}</strong> minutes. If the button does not work, copy this link into your browser:<br><span style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{reset_url}}</span></td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">If you did not request this, you can safely ignore this email and your password will remain unchanged.</p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 密码重置请求",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#b83227", "账号安全", "安", "重置登录密码", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.85;color:#433d37;">我们收到了重置您 <strong style="color:#1f1b18;">{{site_name}}</strong> 登录密码的请求，请点击下方按钮重新设定密码：</p>
`+xuanPaperButton("#b83227", "{{reset_url}}", "立即重置密码")+`
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 14px;font-size:12px;line-height:1.7;color:#7c7267;word-break:break-all;">此链接将在 <strong style="color:#1f1b18;">{{expires_in_minutes}}</strong> 分钟后失效。若按钮无法打开，请复制以下链接至浏览器：<br><span style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{reset_url}}</span></td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">若非本人操作，忽略本函即可，您的原密码不会被修改。</p>`),
		},
	},
	NotificationEmailEventNotificationEmailVerifyCode: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Notification email verification code",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#275457", "Notification Email", "V", "Verify Notification Email", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.8;color:#433d37;">You are adding this address as a notification email for <strong style="color:#1f1b18;">{{site_name}}</strong>. Enter the verification code below:</p>
`+xuanPaperCodeBox("#275457", "VERIFICATION CODE", "{{verification_code}}", "Valid for {{expires_in_minutes}} minutes.")+`
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">If you did not request this, please ignore this email.</p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 通知邮箱验证码",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#275457", "邮箱绑定", "验", "通知邮箱安全验证", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.85;color:#433d37;">您正在将此地址绑定为 <strong style="color:#1f1b18;">{{site_name}}</strong> 的附加通知邮箱，请填入下方验证码完成确认：</p>
`+xuanPaperCodeBox("#275457", "〔 通知邮箱验证码 〕", "{{verification_code}}", "{{expires_in_minutes}} 分钟内有效，请勿向他人泄露")+`
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">若非您本人操作，可直接忽略此函。</p>`),
		},
	},
	NotificationEmailEventSubscriptionPurchaseSuccess: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Subscription purchase successful",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#275457", "Subscription", "S", "Subscription Activated", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.8;color:#433d37;">Your subscription on <strong style="color:#1f1b18;">{{site_name}}</strong> has been activated.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:14px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:2;">
      <tr><td style="color:#7c7267;">Plan Group</td><td align="right" style="font-weight:600;color:#1f1b18;">{{subscription_group}}</td></tr>
      <tr><td style="color:#7c7267;border-top:1px solid #ece3d2;padding-top:6px;">Duration</td><td align="right" style="font-weight:600;color:#1f1b18;border-top:1px solid #ece3d2;padding-top:6px;">{{subscription_days}} days</td></tr>
      <tr><td style="color:#7c7267;">Expiry Time</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{expiry_time}}</td></tr>
      <tr><td style="color:#7c7267;">Order ID</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{order_id}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 订阅购买成功",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#275457", "订阅凭单", "订", "订阅已成功开通", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.85;color:#433d37;">您在 <strong style="color:#1f1b18;">{{site_name}}</strong> 订购的分组套餐已开通生效，详情如下：</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:14px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:2.05;">
      <tr><td style="color:#7c7267;">订阅分组</td><td align="right" style="font-weight:600;color:#1f1b18;">{{subscription_group}}</td></tr>
      <tr><td style="color:#7c7267;border-top:1px solid #ece3d2;padding-top:6px;">有效时长</td><td align="right" style="font-weight:600;color:#275457;border-top:1px solid #ece3d2;padding-top:6px;">{{subscription_days}} 天</td></tr>
      <tr><td style="color:#7c7267;">到期时间</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{expiry_time}}</td></tr>
      <tr><td style="color:#7c7267;">订单编号</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{order_id}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
	},
	NotificationEmailEventSubscriptionExpiryReminder: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Subscription expires in {{days_remaining}} day(s)",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#b45309", "Reminder", "R", "Subscription Expiry Reminder", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.8;color:#433d37;">Your <strong style="color:#1f1b18;">{{subscription_group}}</strong> subscription will expire in <strong style="color:#b45309;">{{days_remaining}}</strong> day(s).</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;font-size:13px;color:#433d37;">Expiry time: <strong style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#1f1b18;">{{expiry_time}}</strong></td></tr>
</table>
<p style="margin:0;font-size:12px;color:#7c7267;"><a href="{{unsubscribe_url}}" style="color:#7c7267;text-decoration:underline;">Unsubscribe from optional subscription reminders</a></p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 订阅将在 {{days_remaining}} 天后到期",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#b45309", "续期提醒", "续", "订阅即将到期", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.85;color:#433d37;">您的 <strong style="color:#1f1b18;">{{subscription_group}}</strong> 订阅将在 <strong style="color:#b45309;">{{days_remaining}}</strong> 天后到期，如需继续使用请提前续期。</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;font-size:13px;color:#433d37;">到期时间：<strong style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#1f1b18;">{{expiry_time}}</strong></td></tr>
</table>
<p style="margin:0;font-size:12px;color:#7c7267;"><a href="{{unsubscribe_url}}" style="color:#7c7267;text-decoration:underline;">退订此类订阅提醒</a></p>`),
		},
	},
	NotificationEmailEventBalanceLow: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Low balance alert",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#b45309", "Balance Alert", "B", "Low Balance Notice", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.8;color:#433d37;">Your current balance is <strong style="color:#b45309;">${{current_balance}}</strong>, which is below your alert threshold of <strong style="color:#1f1b18;">${{threshold}}</strong>. Please top up in time to avoid service interruption.</p>
`+xuanPaperButton("#b83227", "{{recharge_url}}", "Recharge Now")+`
<p style="margin:0;font-size:12px;color:#7c7267;"><a href="{{unsubscribe_url}}" style="color:#7c7267;text-decoration:underline;">Unsubscribe from optional balance alerts</a></p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 余额不足提醒",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#b45309", "余额提醒", "余", "账户余额不足提醒", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.85;color:#433d37;">您的账户当前可用余额为 <strong style="color:#b45309;">${{current_balance}}</strong>，已低于提醒阈值 <strong style="color:#1f1b18;">${{threshold}}</strong>，建议及时充值以免影响调用。</p>
`+xuanPaperButton("#b83227", "{{recharge_url}}", "前往立即充值")+`
<p style="margin:0;font-size:12px;color:#7c7267;"><a href="{{unsubscribe_url}}" style="color:#7c7267;text-decoration:underline;">退订此类余额提醒</a></p>`),
		},
	},
	NotificationEmailEventBalanceRechargeSuccess: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Balance recharge successful",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#275457", "Billing", "B", "Recharge Completed", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.8;color:#433d37;">Your balance recharge on <strong style="color:#1f1b18;">{{site_name}}</strong> has been credited to your account.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:14px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:2;">
      <tr><td style="color:#7c7267;">Recharged Amount</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;font-weight:700;font-size:16px;color:#275457;">+${{recharge_amount}}</td></tr>
      <tr><td style="color:#7c7267;border-top:1px solid #ece3d2;padding-top:6px;">Current Balance</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;font-weight:600;color:#1f1b18;border-top:1px solid #ece3d2;padding-top:6px;">${{current_balance}}</td></tr>
      <tr><td style="color:#7c7267;">Order ID</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{order_id}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 余额充值成功",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#275457", "账务凭单", "账", "充值已成功入账", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 18px;font-size:14px;line-height:1.85;color:#433d37;">您的 <strong style="color:#1f1b18;">{{site_name}}</strong> 账户充值已确认入账，即可用于全部模型与 API 服务：</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:14px 16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:2.05;">
      <tr><td style="color:#7c7267;">本次入账金额</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;font-weight:700;font-size:16px;color:#275457;">+${{recharge_amount}}</td></tr>
      <tr><td style="color:#7c7267;border-top:1px solid #ece3d2;padding-top:6px;">当前可用余额</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;font-weight:600;color:#1f1b18;border-top:1px solid #ece3d2;padding-top:6px;">${{current_balance}}</td></tr>
      <tr><td style="color:#7c7267;">订单编号</td><td align="right" style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;color:#433d37;">{{order_id}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
	},
	NotificationEmailEventAccountQuotaAlert: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Account quota alert - {{account_name}}",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#991b1b", "Quota Alert", "!", "Account Quota Alert", `
<p style="margin:0 0 16px;font-size:14px;line-height:1.8;color:#433d37;">The upstream account <strong style="color:#1f1b18;">{{account_name}}</strong> has crossed its configured quota alert threshold.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">Account ID</td><td align="right" style="color:#1f1b18;">{{account_id}}</td></tr>
      <tr><td style="color:#7c7267;">Platform</td><td align="right" style="color:#1f1b18;">{{platform}}</td></tr>
      <tr><td style="color:#7c7267;">Dimension</td><td align="right" style="color:#1f1b18;">{{quota_dimension}}</td></tr>
      <tr><td style="color:#7c7267;">Used / Limit</td><td align="right" style="color:#1f1b18;">{{quota_used}} / {{quota_limit}}</td></tr>
      <tr><td style="color:#7c7267;">Remaining</td><td align="right" style="color:#1f1b18;">{{quota_remaining}}</td></tr>
      <tr><td style="color:#7c7267;">Threshold</td><td align="right" style="color:#991b1b;font-weight:600;">{{quota_threshold}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 账号限额告警 - {{account_name}}",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#991b1b", "额度告警", "警", "上游账号限额告警", `
<p style="margin:0 0 16px;font-size:14px;line-height:1.85;color:#433d37;">上游账号 <strong style="color:#1f1b18;">{{account_name}}</strong> 已触发配置的额度告警阈值：</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">账号 ID</td><td align="right" style="color:#1f1b18;">{{account_id}}</td></tr>
      <tr><td style="color:#7c7267;">平台</td><td align="right" style="color:#1f1b18;">{{platform}}</td></tr>
      <tr><td style="color:#7c7267;">维度</td><td align="right" style="color:#1f1b18;">{{quota_dimension}}</td></tr>
      <tr><td style="color:#7c7267;">已用 / 限额</td><td align="right" style="color:#1f1b18;">{{quota_used}} / {{quota_limit}}</td></tr>
      <tr><td style="color:#7c7267;">剩余额度</td><td align="right" style="color:#1f1b18;">{{quota_remaining}}</td></tr>
      <tr><td style="color:#7c7267;">告警阈值</td><td align="right" style="color:#991b1b;font-weight:600;">{{quota_threshold}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
	},
	NotificationEmailEventContentModerationViolation: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Risk control notice",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#b83227", "Risk Control", "!", "Risk Control Notice", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.8;color:#433d37;">Your API request triggered the platform content moderation and risk-control policy.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">Triggered at</td><td align="right" style="color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="color:#7c7267;">Group</td><td align="right" style="color:#1f1b18;">{{group_name}}</td></tr>
      <tr><td style="color:#7c7267;">Category / Score</td><td align="right" style="color:#1f1b18;">{{moderation_category}} / {{moderation_score}}</td></tr>
      <tr><td style="color:#7c7267;">Violation count</td><td align="right" style="color:#b83227;font-weight:600;">{{violation_count}} / {{ban_threshold}}</td></tr>
    </table>
  </td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">Please review your request content to avoid future service interruptions.</p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 账户风控提醒",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#b83227", "风控提醒", "警", "账户风控提醒", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.85;color:#433d37;">您的 API 请求触发了平台内容审核与风控策略：</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">触发时间</td><td align="right" style="color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="color:#7c7267;">所属分组</td><td align="right" style="color:#1f1b18;">{{group_name}}</td></tr>
      <tr><td style="color:#7c7267;">命中类别 / 分数</td><td align="right" style="color:#1f1b18;">{{moderation_category}} / {{moderation_score}}</td></tr>
      <tr><td style="color:#7c7267;">累计触发次数</td><td align="right" style="color:#b83227;font-weight:600;">{{violation_count}} / {{ban_threshold}}</td></tr>
    </table>
  </td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">请及时排查请求内容，避免后续服务受到影响。</p>`),
		},
	},
	NotificationEmailEventContentModerationDisabled: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Account disabled by risk control",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#991b1b", "Account Status", "!", "Account Disabled", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.8;color:#433d37;">Your account has repeatedly triggered platform risk-control rules and has been automatically disabled.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">Disabled at</td><td align="right" style="color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="color:#7c7267;">Group</td><td align="right" style="color:#1f1b18;">{{group_name}}</td></tr>
      <tr><td style="color:#7c7267;">Category / Score</td><td align="right" style="color:#1f1b18;">{{moderation_category}} / {{moderation_score}}</td></tr>
      <tr><td style="color:#7c7267;">Violation count</td><td align="right" style="color:#991b1b;font-weight:600;">{{violation_count}} / {{ban_threshold}}</td></tr>
    </table>
  </td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">Please contact the administrator if you need to appeal or restore access.</p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 账户已被禁用",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#991b1b", "账户状态", "禁", "账户已被风控禁用", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.85;color:#433d37;">您的账户在统计周期内多次触发平台内容审核与风控规则，系统已自动暂停该账户：</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">禁用时间</td><td align="right" style="color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="color:#7c7267;">所属分组</td><td align="right" style="color:#1f1b18;">{{group_name}}</td></tr>
      <tr><td style="color:#7c7267;">命中类别 / 分数</td><td align="right" style="color:#1f1b18;">{{moderation_category}} / {{moderation_score}}</td></tr>
      <tr><td style="color:#7c7267;">累计触发次数</td><td align="right" style="color:#991b1b;font-weight:600;">{{violation_count}} / {{ban_threshold}}</td></tr>
    </table>
  </td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">如需申诉或申请恢复使用，请联系平台管理员处理。</p>`),
		},
	},
	NotificationEmailEventCyberPolicyNotice: {
		notificationEmailDefaultLocale: {
			Subject: "[{{site_name}}] Cyber-security policy notice",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#b83227", "Policy Notice", "!", "Cyber-Security Policy Notice", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.8;color:#433d37;">Hello {{recipient_name}},</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.8;color:#433d37;">Your request was blocked by the upstream provider's cyber-security policy.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px;line-height:1.85;">
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">Triggered at</td><td style="overflow-wrap:anywhere;word-break:break-word;color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">Model</td><td style="overflow-wrap:anywhere;word-break:break-word;color:#1f1b18;">{{model}}</td></tr>
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">Group</td><td style="overflow-wrap:anywhere;word-break:break-word;color:#1f1b18;">{{group_name}}</td></tr>
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">Upstream message</td><td style="overflow-wrap:anywhere;word-break:break-all;white-space:pre-wrap;color:#433d37;">{{upstream_message}}</td></tr>
    </table>
  </td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">If you believe this is a mistake, try rephrasing your request, or apply for authorized security access.</p>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[{{site_name}}] 网络安全策略拦截提醒",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#b83227", "策略拦截", "策", "网络安全策略拦截提醒", `
<p style="margin:0 0 12px;font-size:14px;line-height:1.85;color:#433d37;">{{recipient_name}}，您好：</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.85;color:#433d37;">您的请求触发了上游服务商的网络安全策略（cyber policy）拦截：</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px;line-height:1.85;">
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">触发时间</td><td style="overflow-wrap:anywhere;word-break:break-word;color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">模型</td><td style="overflow-wrap:anywhere;word-break:break-word;color:#1f1b18;">{{model}}</td></tr>
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">所属分组</td><td style="overflow-wrap:anywhere;word-break:break-word;color:#1f1b18;">{{group_name}}</td></tr>
      <tr><td style="width:128px;vertical-align:top;color:#7c7267;">上游说明</td><td style="overflow-wrap:anywhere;word-break:break-all;white-space:pre-wrap;color:#433d37;">{{upstream_message}}</td></tr>
    </table>
  </td></tr>
</table>
<p style="margin:0;font-size:13px;line-height:1.75;color:#7c7267;">如认为系误判，可调整请求措辞后重试，或申请授权安全访问权限。</p>`),
		},
	},
	NotificationEmailEventOpsAlert: {
		notificationEmailDefaultLocale: {
			Subject: "[Ops Alert][{{severity}}] {{rule_name}}",
			HTML: xuanPaperTemplate(notificationEmailDefaultLocale, "#b45309", "Ops Alert", "!", "Operations Alert", `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">Rule</td><td align="right" style="font-weight:600;color:#1f1b18;">{{rule_name}}</td></tr>
      <tr><td style="color:#7c7267;">Severity</td><td align="right" style="font-weight:600;color:#b45309;">{{severity}}</td></tr>
      <tr><td style="color:#7c7267;">Status</td><td align="right" style="color:#1f1b18;">{{alert_status}}</td></tr>
      <tr><td style="color:#7c7267;">Metric</td><td align="right" style="color:#1f1b18;">{{metric_type}} {{operator}} {{metric_value}} (threshold {{threshold_value}})</td></tr>
      <tr><td style="color:#7c7267;">Fired at</td><td align="right" style="color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="color:#7c7267;">Description</td><td align="right" style="color:#433d37;">{{alert_description}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
		notificationEmailLocaleChinese: {
			Subject: "[运维告警][{{severity}}] {{rule_name}}",
			HTML: xuanPaperTemplate(notificationEmailLocaleChinese, "#b45309", "运维告警", "运", "运维告警通知", `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table style="width:100%;border-collapse:collapse;font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;">规则名称</td><td align="right" style="font-weight:600;color:#1f1b18;">{{rule_name}}</td></tr>
      <tr><td style="color:#7c7267;">严重级别</td><td align="right" style="font-weight:600;color:#b45309;">{{severity}}</td></tr>
      <tr><td style="color:#7c7267;">当前状态</td><td align="right" style="color:#1f1b18;">{{alert_status}}</td></tr>
      <tr><td style="color:#7c7267;">触发指标</td><td align="right" style="color:#1f1b18;">{{metric_type}} {{operator}} {{metric_value}}（阈值 {{threshold_value}}）</td></tr>
      <tr><td style="color:#7c7267;">触发时间</td><td align="right" style="color:#1f1b18;">{{triggered_at}}</td></tr>
      <tr><td style="color:#7c7267;">详细说明</td><td align="right" style="color:#433d37;">{{alert_description}}</td></tr>
    </table>
  </td></tr>
</table>`),
		},
	},
	NotificationEmailEventOpsScheduledReport: {
		notificationEmailDefaultLocale: {
			Subject: "[Ops Report] {{report_name}}",
			HTML:    notificationEmailOpsScheduledReportTemplate(notificationEmailDefaultLocale),
		},
		notificationEmailLocaleChinese: {
			Subject: "[运维报表] {{report_name}}",
			HTML:    notificationEmailOpsScheduledReportTemplate(notificationEmailLocaleChinese),
		},
	},
}

func notificationEmailOpsScheduledReportTemplate(locale string) string {
	if normalizeNotificationLocale(locale) == notificationEmailLocaleChinese {
		return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { margin: 0; padding: 24px 12px; background: #f4f6f8; color: #1f2937; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
    .container { width: 100%; max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #dfe7ea; border-radius: 8px; overflow: hidden; }
    .header { padding: 28px 32px 24px; background: #0f766e; color: #ffffff; }
    .eyebrow { margin: 0 0 8px; color: #ccfbf1; font-size: 12px; font-weight: 700; letter-spacing: 0; text-transform: uppercase; }
    h1 { margin: 0; font-size: 26px; line-height: 1.3; }
    .header p { margin: 8px 0 0; color: #e6fffb; font-size: 14px; }
    .content { padding: 28px 32px 32px; }
    .meta { width: 100%; margin: 0 0 20px; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; }
    .meta td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; vertical-align: top; }
    .meta tr:last-child td { border-bottom: 0; }
    .meta-label { width: 112px; color: #64748b; font-weight: 600; }
    .section-title { margin: 28px 0 12px; color: #0f172a; font-size: 16px; line-height: 1.4; }
    .metric-grid { width: 100%; border-collapse: separate; border-spacing: 8px; margin: -8px; }
    .metric-cell { width: 50%; padding: 14px 16px; border: 1px solid #e2e8f0; background: #ffffff; vertical-align: top; }
    .metric-label { display: block; color: #64748b; font-size: 12px; line-height: 1.4; }
    .metric-value { display: block; margin-top: 6px; color: #0f172a; font-size: 20px; font-weight: 700; line-height: 1.2; }
    .metric-value.good { color: #15803d; }
    .metric-value.alert { color: #b91c1c; }
    .detail { width: 100%; border-collapse: collapse; }
    .detail td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
    .detail td:first-child { width: 56%; color: #475569; }
    .detail td:last-child { color: #0f172a; font-weight: 600; text-align: right; }
    .report-detail { margin-top: 28px; }
    .report-detail:empty { display: none; }
    .footer { padding: 18px 32px; background: #f8fafc; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 12px; line-height: 1.6; }
    @media only screen and (max-width: 620px) {
      body { padding: 0; }
      .container { border: 0; border-radius: 0; }
      .header, .content, .footer { padding-left: 20px; padding-right: 20px; }
      .metric-grid, .metric-grid tbody, .metric-grid tr, .metric-cell { display: block; width: 100% !important; box-sizing: border-box; }
      .metric-cell { margin: 8px 0; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <p class="eyebrow">运维报表</p>
      <h1>{{report_name}}</h1>
      <p>{{site_name}} 的运行概览</p>
    </div>
    <div class="content">
      <table class="meta" role="presentation">
        <tr><td class="meta-label">报表</td><td>{{report_name}}</td></tr>
        <tr><td class="meta-label">类型</td><td>{{report_type}}</td></tr>
        <tr><td class="meta-label">统计周期</td><td>{{report_start_time}} 至 {{report_end_time}} (UTC)</td></tr>
      </table>

      <div style="display: {{report_summary_display}};">
      <h2 class="section-title">请求概览</h2>
      <table class="metric-grid" role="presentation"><tr>
        <td class="metric-cell"><span class="metric-label">总请求数</span><span class="metric-value">{{report_total_requests}}</span></td>
        <td class="metric-cell"><span class="metric-label">成功请求</span><span class="metric-value good">{{report_success_count}}</span></td>
      </tr><tr>
        <td class="metric-cell"><span class="metric-label">SLA 错误</span><span class="metric-value alert">{{report_sla_error_count}}</span></td>
        <td class="metric-cell"><span class="metric-label">业务限流</span><span class="metric-value">{{report_business_limited_count}}</span></td>
      </tr></table>

      <h2 class="section-title">可靠性</h2>
      <table class="detail" role="presentation">
        <tr><td>SLA</td><td>{{report_sla}}</td></tr>
        <tr><td>错误率</td><td>{{report_error_rate}}</td></tr>
        <tr><td>上游错误率（不含 429 / 529）</td><td>{{report_upstream_error_rate}}</td></tr>
        <tr><td>上游错误（不含 429 / 529）</td><td>{{report_upstream_error_count_excl_429_529}}</td></tr>
        <tr><td>上游 429 / 529</td><td>{{report_upstream_429_count}} / {{report_upstream_529_count}}</td></tr>
      </table>

      <h2 class="section-title">延迟表现</h2>
      <table class="detail" role="presentation">
        <tr><td>请求延迟 p50 / p99</td><td>{{report_latency_p50}} / {{report_latency_p99}}</td></tr>
        <tr><td>首 Token 时间 p50 / p99</td><td>{{report_ttft_p50}} / {{report_ttft_p99}}</td></tr>
      </table>

      <h2 class="section-title">吞吐量</h2>
      <table class="detail" role="presentation">
        <tr><td>Token 消耗</td><td>{{report_tokens}}</td></tr>
        <tr><td>QPS（当前 / 峰值 / 平均）</td><td>{{report_qps_current}} / {{report_qps_peak}} / {{report_qps_avg}}</td></tr>
        <tr><td>TPS（当前 / 峰值 / 平均）</td><td>{{report_tps_current}} / {{report_tps_peak}} / {{report_tps_avg}}</td></tr>
      </table>

      </div>
      <div class="report-detail" style="display: {{report_detail_display}};">{{report_html}}</div>
    </div>
    <div class="footer">此邮件由 {{site_name}} 自动发送，请勿直接回复。</div>
  </div>
</body>
</html>`
	}

	return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { margin: 0; padding: 24px 12px; background: #f4f6f8; color: #1f2937; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .container { width: 100%; max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #dfe7ea; border-radius: 8px; overflow: hidden; }
    .header { padding: 28px 32px 24px; background: #0f766e; color: #ffffff; }
    .eyebrow { margin: 0 0 8px; color: #ccfbf1; font-size: 12px; font-weight: 700; letter-spacing: 0; text-transform: uppercase; }
    h1 { margin: 0; font-size: 26px; line-height: 1.3; }
    .header p { margin: 8px 0 0; color: #e6fffb; font-size: 14px; }
    .content { padding: 28px 32px 32px; }
    .meta { width: 100%; margin: 0 0 20px; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; }
    .meta td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; vertical-align: top; }
    .meta tr:last-child td { border-bottom: 0; }
    .meta-label { width: 112px; color: #64748b; font-weight: 600; }
    .section-title { margin: 28px 0 12px; color: #0f172a; font-size: 16px; line-height: 1.4; }
    .metric-grid { width: 100%; border-collapse: separate; border-spacing: 8px; margin: -8px; }
    .metric-cell { width: 50%; padding: 14px 16px; border: 1px solid #e2e8f0; background: #ffffff; vertical-align: top; }
    .metric-label { display: block; color: #64748b; font-size: 12px; line-height: 1.4; }
    .metric-value { display: block; margin-top: 6px; color: #0f172a; font-size: 20px; font-weight: 700; line-height: 1.2; }
    .metric-value.good { color: #15803d; }
    .metric-value.alert { color: #b91c1c; }
    .detail { width: 100%; border-collapse: collapse; }
    .detail td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; font-size: 13px; }
    .detail td:first-child { width: 56%; color: #475569; }
    .detail td:last-child { color: #0f172a; font-weight: 600; text-align: right; }
    .report-detail { margin-top: 28px; }
    .report-detail:empty { display: none; }
    .footer { padding: 18px 32px; background: #f8fafc; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 12px; line-height: 1.6; }
    @media only screen and (max-width: 620px) {
      body { padding: 0; }
      .container { border: 0; border-radius: 0; }
      .header, .content, .footer { padding-left: 20px; padding-right: 20px; }
      .metric-grid, .metric-grid tbody, .metric-grid tr, .metric-cell { display: block; width: 100% !important; box-sizing: border-box; }
      .metric-cell { margin: 8px 0; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <p class="eyebrow">Operations report</p>
      <h1>{{report_name}}</h1>
      <p>{{site_name}} runtime overview</p>
    </div>
    <div class="content">
      <table class="meta" role="presentation">
        <tr><td class="meta-label">Report</td><td>{{report_name}}</td></tr>
        <tr><td class="meta-label">Type</td><td>{{report_type}}</td></tr>
        <tr><td class="meta-label">Reporting period</td><td>{{report_start_time}} to {{report_end_time}} (UTC)</td></tr>
      </table>

      <div style="display: {{report_summary_display}};">
      <h2 class="section-title">Request Overview</h2>
      <table class="metric-grid" role="presentation"><tr>
        <td class="metric-cell"><span class="metric-label">Total Requests</span><span class="metric-value">{{report_total_requests}}</span></td>
        <td class="metric-cell"><span class="metric-label">Successful Requests</span><span class="metric-value good">{{report_success_count}}</span></td>
      </tr><tr>
        <td class="metric-cell"><span class="metric-label">SLA Errors</span><span class="metric-value alert">{{report_sla_error_count}}</span></td>
        <td class="metric-cell"><span class="metric-label">Business Limited</span><span class="metric-value">{{report_business_limited_count}}</span></td>
      </tr></table>

      <h2 class="section-title">Reliability</h2>
      <table class="detail" role="presentation">
        <tr><td>SLA</td><td>{{report_sla}}</td></tr>
        <tr><td>Error Rate</td><td>{{report_error_rate}}</td></tr>
        <tr><td>Upstream Error Rate (excluding 429 / 529)</td><td>{{report_upstream_error_rate}}</td></tr>
        <tr><td>Upstream Errors (excluding 429 / 529)</td><td>{{report_upstream_error_count_excl_429_529}}</td></tr>
        <tr><td>Upstream 429 / 529</td><td>{{report_upstream_429_count}} / {{report_upstream_529_count}}</td></tr>
      </table>

      <h2 class="section-title">Latency</h2>
      <table class="detail" role="presentation">
        <tr><td>Request Latency p50 / p99</td><td>{{report_latency_p50}} / {{report_latency_p99}}</td></tr>
        <tr><td>Time to First Token p50 / p99</td><td>{{report_ttft_p50}} / {{report_ttft_p99}}</td></tr>
      </table>

      <h2 class="section-title">Throughput</h2>
      <table class="detail" role="presentation">
        <tr><td>Tokens Consumed</td><td>{{report_tokens}}</td></tr>
        <tr><td>QPS (current / peak / average)</td><td>{{report_qps_current}} / {{report_qps_peak}} / {{report_qps_avg}}</td></tr>
        <tr><td>TPS (current / peak / average)</td><td>{{report_tps_current}} / {{report_tps_peak}} / {{report_tps_avg}}</td></tr>
      </table>

      </div>
      <div class="report-detail" style="display: {{report_detail_display}};">{{report_html}}</div>
    </div>
    <div class="footer">This email was sent automatically by {{site_name}}. Please do not reply directly.</div>
  </div>
</body>
</html>`
}

type xuanPaperEmailSpec struct {
	SiteName string
	Locale   string
	Accent   string
	Badge    string
	SealChar string
	Title    string
	Content  string
}

func xuanPaperCodeBox(accent, label, code, hint string) string {
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;background-color:#fcf7ec;background-image:radial-gradient(ellipse at center,rgba(215,194,154,0.16) 0%,rgba(252,247,236,0) 72%);border:1px dashed #cdb894;border-radius:8px;overflow:hidden;">` +
		`<tr><td style="height:2px;background:` + accent + `;font-size:0;line-height:0;">&nbsp;</td></tr>` +
		`<tr><td align="center" style="padding:18px 14px 20px;">` +
		`<div style="font-family:'Songti SC','STSong','Noto Serif SC','SimSun',Georgia,serif;font-size:12px;letter-spacing:0.18em;color:#82725e;margin-bottom:8px;">` + label + `</div>` +
		`<div style="font-family:ui-monospace,'SFMono-Regular',Menlo,Monaco,Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:10px;line-height:1.25;color:#231d18;padding-left:10px;">` + code + `</div>` +
		`<div style="margin-top:9px;font-size:12px;color:#827667;">` + hint + `</div>` +
		`</td></tr></table>`
}

func xuanPaperButton(accent, href, label string) string {
	return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;">` +
		`<tr><td style="border-radius:6px;background:` + accent + `;">` +
		`<a href="` + href + `" style="display:inline-block;padding:11px 24px;font-size:14px;font-weight:600;letter-spacing:0.06em;color:#fffaf2;text-decoration:none;border-radius:6px;">` + label + `</a>` +
		`</td></tr></table>`
}

func xuanPaperSeal(char string, filled bool) string {
	if filled {
		return `<span style="display:inline-block;width:22px;height:22px;line-height:20px;text-align:center;font-family:'Songti SC','STSong','Noto Serif SC','SimSun',Georgia,serif;font-size:12px;font-weight:700;background:#a62c22;color:#fffaf2;border:1.5px solid #8f231a;border-radius:3px;vertical-align:middle;">` + char + `</span>`
	}
	return `<span style="display:inline-block;width:22px;height:22px;line-height:20px;text-align:center;font-family:'Songti SC','STSong','Noto Serif SC','SimSun',Georgia,serif;font-size:12px;font-weight:700;background:#fff8f5;color:#a62c22;border:1.5px solid #a62c22;border-radius:3px;vertical-align:middle;">` + char + `</span>`
}

func xuanPaperTemplate(locale, accent, badge, sealChar, title, content string) string {
	return renderXuanPaperEmail(xuanPaperEmailSpec{
		SiteName: "{{site_name}}",
		Locale:   locale,
		Accent:   accent,
		Badge:    badge,
		SealChar: sealChar,
		Title:    title,
		Content:  content,
	})
}

func renderXuanPaperEmail(spec xuanPaperEmailSpec) string {
	isZh := normalizeNotificationLocale(spec.Locale) == notificationEmailLocaleChinese
	lang := "en"
	headerSeal := "S"
	signOffRow := ""
	footerText := `Sent automatically by <strong style="color:#463e36;font-weight:500;">` + spec.SiteName + `</strong>. Please do not reply directly.`
	if isZh {
		lang = "zh-CN"
		headerSeal = "笺"
		signOffRow = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px;padding-top:14px;border-top:1px solid #e8decb;">` +
			`<tr>` +
			`<td style="font-family:'Songti SC','STSong','Noto Serif SC','SimSun',Georgia,serif;font-size:12px;letter-spacing:0.10em;color:#827667;">此致 敬安 &middot; ` + spec.SiteName + ` 敬启</td>` +
			`<td align="right" style="font-size:12px;">` + xuanPaperSeal(spec.SealChar, true) + `</td>` +
			`</tr></table>`
		footerText = `此函由 <strong style="color:#463e36;font-weight:500;">` + spec.SiteName + `</strong> 系统自动寄出，请勿直接回复。`
	}

	outerBgStyle := "margin:0;padding:26px 12px;background-color:#efe7d8;background-image:radial-gradient(circle at 14% 12%,rgba(166,44,34,0.05) 0%,transparent 46%),radial-gradient(circle at 86% 88%,rgba(186,154,102,0.12) 0%,transparent 50%),linear-gradient(180deg,#f4ede0 0%,#eae0ce 100%);font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei UI','Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#463e36;"
	bodyPaperStyle := "padding:24px 26px 20px;background-color:#fffcf5;background-image:radial-gradient(ellipse at top center,rgba(215,194,154,0.14) 0%,rgba(255,252,245,0) 60%),repeating-linear-gradient(180deg,transparent 0px,transparent 31px,rgba(215,200,176,0.18) 31px,rgba(215,200,176,0.18) 32px);"

	return `<!DOCTYPE html>
<html lang="` + lang + `">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="` + outerBgStyle + `">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background-color:#fffcf5;border:1px solid #d4c3a7;border-radius:10px;overflow:hidden;border-collapse:separate;">
    <tr><td style="height:3px;background:` + spec.Accent + `;font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr><td style="height:1px;background:#d8c29d;font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr>
      <td style="padding:7px;background-color:#fffcf5;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#fffcf5;border:1px solid #e6dac4;border-radius:6px;overflow:hidden;border-collapse:separate;">
          <tr>
            <td align="center" style="background-color:#fcf8ee;background-image:radial-gradient(ellipse at center,rgba(214,191,150,0.22) 0%,rgba(252,248,238,0) 72%);padding:20px 24px 16px;border-bottom:1px solid #e8decb;">
              <div style="margin-bottom:6px;">
                <span style="font-family:'Songti SC','STSong','Noto Serif SC','SimSun',Georgia,serif;font-size:17px;font-weight:700;letter-spacing:0.14em;color:#231d18;vertical-align:middle;">` + spec.SiteName + `</span>
                <span style="display:inline-block;width:7px;"></span>
                ` + xuanPaperSeal(headerSeal, false) + `
              </div>
              <div style="font-family:'Songti SC','STSong','Noto Serif SC','SimSun',Georgia,serif;font-size:12px;letter-spacing:0.20em;color:#82725e;">── ` + spec.Badge + ` ──</div>
            </td>
          </tr>
          <tr>
            <td style="` + bodyPaperStyle + `">
              <h1 style="margin:0 0 14px;font-family:'Songti SC','STSong','Noto Serif SC','SimSun',Georgia,serif;font-size:20px;font-weight:700;line-height:1.4;letter-spacing:0.06em;color:#231d18;">` + spec.Title + `</h1>
              ` + spec.Content + `
              ` + signOffRow + `
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8f2e6;padding:13px 26px;border-top:1px solid #e8decb;font-size:12px;line-height:1.65;color:#827667;text-align:center;">` + footerText + `</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

func notificationEmailCard(accent, title, content string) string {
	return xuanPaperTemplate(notificationEmailDefaultLocale, accent, "Notice", "N", title, content)
}
