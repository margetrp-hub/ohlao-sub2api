package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type smtpSubsiteSecretEncryptor struct{}

func (smtpSubsiteSecretEncryptor) Encrypt(plaintext string) (string, error) {
	return "cipher:" + plaintext, nil
}

func (smtpSubsiteSecretEncryptor) Decrypt(ciphertext string) (string, error) {
	return strings.TrimPrefix(ciphertext, "cipher:"), nil
}

type smtpSubsiteSettingRepoStub struct {
	mu     sync.Mutex
	values map[string]string
}

func (r *smtpSubsiteSettingRepoStub) Get(_ context.Context, key string) (*Setting, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if v, ok := r.values[key]; ok {
		return &Setting{Key: key, Value: v}, nil
	}
	return nil, ErrSettingNotFound
}

func (r *smtpSubsiteSettingRepoStub) GetValue(_ context.Context, key string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if v, ok := r.values[key]; ok {
		return v, nil
	}
	return "", ErrSettingNotFound
}

func (r *smtpSubsiteSettingRepoStub) Set(_ context.Context, key, value string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.values == nil {
		r.values = make(map[string]string)
	}
	r.values[key] = value
	return nil
}

func (r *smtpSubsiteSettingRepoStub) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make(map[string]string, len(keys))
	for _, k := range keys {
		if v, ok := r.values[k]; ok {
			out[k] = v
		}
	}
	return out, nil
}

func (r *smtpSubsiteSettingRepoStub) SetMultiple(_ context.Context, settings map[string]string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.values == nil {
		r.values = make(map[string]string)
	}
	for k, v := range settings {
		r.values[k] = v
	}
	return nil
}

func (r *smtpSubsiteSettingRepoStub) GetAll(_ context.Context) (map[string]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make(map[string]string, len(r.values))
	for k, v := range r.values {
		out[k] = v
	}
	return out, nil
}

func (r *smtpSubsiteSettingRepoStub) Delete(_ context.Context, key string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.values, key)
	return nil
}

type smtpSubsiteRepoStub struct {
	SubsiteRepository
	mu          sync.Mutex
	subsites    map[int64]*Subsite
	userSubsite map[int64]int64
	audits      []SubsiteAuditLog
}

func newSMTPSubsiteRepoStub() *smtpSubsiteRepoStub {
	return &smtpSubsiteRepoStub{
		subsites: map[int64]*Subsite{
			11: {
				ID:          11,
				OwnerUserID: 1001,
				Status:      SubsiteStatusActive,
				SiteName:    "Alpha Cloud",
				Domains: []SubsiteDomain{
					{ID: 1, SubsiteID: 11, Domain: "alpha.example.com", Status: SubsiteDomainStatusActive, IsPrimary: true},
				},
			},
			12: {
				ID:          12,
				OwnerUserID: 1002,
				Status:      SubsiteStatusActive,
				SiteName:    "Beta Redeem Only",
				PaymentMode: SubsitePaymentModeRedeemOnly,
				Domains: []SubsiteDomain{
					{ID: 2, SubsiteID: 12, Domain: "beta.example.com", Status: SubsiteDomainStatusActive, IsPrimary: true},
				},
			},
		},
		userSubsite: map[int64]int64{
			2001: 11,
			2002: 12,
		},
	}
}

func (r *smtpSubsiteRepoStub) GetSubsiteByID(_ context.Context, id int64) (*Subsite, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	sub, ok := r.subsites[id]
	if !ok || sub == nil {
		return nil, ErrSubsiteNotFound
	}
	cp := *sub
	cp.Domains = append([]SubsiteDomain(nil), sub.Domains...)
	return &cp, nil
}

func (r *smtpSubsiteRepoStub) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sid, ok := r.userSubsite[userID]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (r *smtpSubsiteRepoStub) CreateAuditLog(_ context.Context, entry *SubsiteAuditLog) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if entry != nil {
		r.audits = append(r.audits, *entry)
	}
	return nil
}

func (r *smtpSubsiteRepoStub) UpdateSubsiteSMTP(_ context.Context, subsiteID int64, input SubsiteSMTPUpdateInput) (*Subsite, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	sub, ok := r.subsites[subsiteID]
	if !ok {
		return nil, ErrSubsiteNotFound
	}
	sub.SMTPEnabled = input.Enabled
	sub.SMTPHost = input.Host
	sub.SMTPPort = input.Port
	sub.SMTPUsername = input.Username
	if input.PasswordEncrypted != nil {
		sub.SMTPPasswordEncrypted = *input.PasswordEncrypted
	}
	sub.SMTPPasswordConfigured = strings.TrimSpace(sub.SMTPPasswordEncrypted) != ""
	sub.SMTPFromEmail = input.FromEmail
	sub.SMTPFromName = input.FromName
	sub.SMTPUseTLS = input.UseTLS
	cp := *sub
	return &cp, nil
}

func (r *smtpSubsiteRepoStub) UpdateSubsiteLoginMedia(_ context.Context, subsiteID int64, mediaURL, mediaType string) (*Subsite, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	sub, ok := r.subsites[subsiteID]
	if !ok {
		return nil, ErrSubsiteNotFound
	}
	sub.LoginMediaURL = mediaURL
	sub.LoginMediaType = mediaType
	cp := *sub
	return &cp, nil
}

type smtpEmailCacheStub struct {
	EmailCache
}

func (s *smtpEmailCacheStub) GetVerificationCode(context.Context, string) (*VerificationCodeData, error) {
	return nil, nil
}
func (s *smtpEmailCacheStub) SetVerificationCode(context.Context, string, *VerificationCodeData, time.Duration) error {
	return nil
}

func TestSubsiteSMTPConfigEncryptionValidationAndResolution(t *testing.T) {
	ctx := context.Background()
	repo := newSMTPSubsiteRepoStub()
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)
	svc.SetSecretEncryptor(smtpSubsiteSecretEncryptor{})

	sub := repo.subsites[11]

	// 1. SSRF / loopback / private IP / invalid host must be rejected.
	for _, badHost := range []string{"localhost", "127.0.0.1", "10.0.0.8", "192.168.1.5", "smtp.internal"} {
		_, err := svc.UpdateOwnerSMTPConfig(ctx, sub, 1001, SubsiteSMTPUpdateInput{
			Enabled:   true,
			Host:      badHost,
			Port:      465,
			FromEmail: "noreply@alpha.example.com",
		}, "1.2.3.4")
		require.Error(t, err, "expected SSRF rejection for host=%s", badHost)
	}

	// 2. Saving valid config encrypts password with enc: prefix and does not leak secret in JSON.
	updated, err := svc.UpdateOwnerSMTPConfig(ctx, sub, 1001, SubsiteSMTPUpdateInput{
		Enabled:   true,
		Host:      "smtp.alpha.example.com",
		Port:      465,
		Username:  "mailer@alpha.example.com",
		Password:  "secret-pass-123",
		FromEmail: "mailer@alpha.example.com",
		FromName:  "Alpha Support",
		UseTLS:    true,
	}, "1.2.3.4")
	require.NoError(t, err)
	require.True(t, updated.SMTPEnabled)
	require.True(t, updated.SMTPPasswordConfigured)
	require.Equal(t, "enc:cipher:secret-pass-123", repo.subsites[11].SMTPPasswordEncrypted)

	rawJSON, err := json.Marshal(updated)
	require.NoError(t, err)
	require.NotContains(t, string(rawJSON), "secret-pass-123")
	require.NotContains(t, string(rawJSON), "enc:")

	// 3. Updating non-target fields (same host/port/username) without password preserves existing encrypted secret.
	updated, err = svc.UpdateOwnerSMTPConfig(ctx, updated, 1001, SubsiteSMTPUpdateInput{
		Enabled:   true,
		Host:      "smtp.alpha.example.com",
		Port:      465,
		Username:  "mailer@alpha.example.com",
		FromEmail: "mailer@alpha.example.com",
		FromName:  "Alpha Mail",
		UseTLS:    true,
	}, "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, "enc:cipher:secret-pass-123", repo.subsites[11].SMTPPasswordEncrypted)

	cfg, ok, err := svc.ResolveSubsiteSMTPConfig(ctx, 11)
	require.NoError(t, err)
	require.True(t, ok)
	require.Equal(t, "smtp.alpha.example.com", cfg.Host)
	require.Equal(t, 465, cfg.Port)
	require.Equal(t, "secret-pass-123", cfg.Password)

	// 3b. ResolveDraftSMTPConfig must NOT reuse stored password if host, port, or username changes.
	draftSame, err := svc.ResolveDraftSMTPConfig(updated, SubsiteSMTPTestInput{
		Host: "smtp.alpha.example.com", Port: 465, Username: "mailer@alpha.example.com",
	})
	require.NoError(t, err)
	require.Equal(t, "secret-pass-123", draftSame.Password)

	for _, tc := range []SubsiteSMTPTestInput{
		{Host: "attacker.example.com", Port: 465, Username: "mailer@alpha.example.com"},
		{Host: "smtp.alpha.example.com", Port: 587, Username: "mailer@alpha.example.com"},
		{Host: "smtp.alpha.example.com", Port: 465, Username: "other@alpha.example.com"},
	} {
		draftDiff, draftErr := svc.ResolveDraftSMTPConfig(updated, tc)
		require.NoError(t, draftErr)
		require.Empty(t, draftDiff.Password, "must not leak stored SMTP password when target changes: %+v", tc)
	}

	// 3c. UpdateOwnerSMTPConfig changing host/port without new password clears stored secret.
	updated, err = svc.UpdateOwnerSMTPConfig(ctx, updated, 1001, SubsiteSMTPUpdateInput{
		Enabled:   true,
		Host:      "smtp.alpha.example.com",
		Port:      587,
		Username:  "mailer@alpha.example.com",
		FromEmail: "mailer@alpha.example.com",
		FromName:  "Alpha Mail",
		UseTLS:    false,
	}, "1.2.3.4")
	require.NoError(t, err)
	require.Empty(t, repo.subsites[11].SMTPPasswordEncrypted)
	require.False(t, updated.SMTPPasswordConfigured)

	// Re-seed password for clear_password verification below.
	updated, err = svc.UpdateOwnerSMTPConfig(ctx, updated, 1001, SubsiteSMTPUpdateInput{
		Enabled:   true,
		Host:      "smtp.alpha.example.com",
		Port:      587,
		Username:  "mailer@alpha.example.com",
		Password:  "secret-pass-123",
		FromEmail: "mailer@alpha.example.com",
		UseTLS:    true,
	}, "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, "enc:cipher:secret-pass-123", repo.subsites[11].SMTPPasswordEncrypted)

	// 4. clear_password wipes secret.
	updated, err = svc.UpdateOwnerSMTPConfig(ctx, updated, 1001, SubsiteSMTPUpdateInput{
		Enabled:       true,
		Host:          "smtp.alpha.example.com",
		Port:          587,
		Username:      "mailer@alpha.example.com",
		ClearPassword: true,
		FromEmail:     "mailer@alpha.example.com",
		UseTLS:        true,
	}, "1.2.3.4")
	require.NoError(t, err)
	require.False(t, updated.SMTPPasswordConfigured)
	require.Empty(t, repo.subsites[11].SMTPPasswordEncrypted)

	cfg, ok, err = svc.ResolveSubsiteSMTPConfig(ctx, 11)
	require.NoError(t, err)
	require.True(t, ok)
	require.Empty(t, cfg.Password)
}

func TestEmailServiceSubsiteSMTPPriorityIsolationAndFallback(t *testing.T) {
	ctx := context.Background()
	subRepo := newSMTPSubsiteRepoStub()
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)
	subSvc.SetSecretEncryptor(smtpSubsiteSecretEncryptor{})

	_, err := subSvc.UpdateOwnerSMTPConfig(ctx, subRepo.subsites[11], 1001, SubsiteSMTPUpdateInput{
		Enabled:   true,
		Host:      "smtp.subsite11.example.com",
		Port:      465,
		Username:  "bot@alpha.example.com",
		Password:  "alpha-secret",
		FromEmail: "bot@alpha.example.com",
		FromName:  "Alpha Cloud",
		UseTLS:    true,
	}, "1.2.3.4")
	require.NoError(t, err)

	settingRepo := &smtpSubsiteSettingRepoStub{
		values: map[string]string{
			SettingKeySMTPHost:     "smtp.main.example.com",
			SettingKeySMTPPort:     "587",
			SettingKeySMTPFrom:     "main@ohlao.example.com",
			SettingKeySMTPFromName: "OHLAO",
			SettingKeySMTPRelays:   `[{"id":"relay1","enabled":true,"priority":1,"host":"relay.main.example.com","port":465,"use_tls":true}]`,
		},
	}

	emailSvc := NewEmailService(settingRepo, &smtpEmailCacheStub{})
	emailSvc.SetSubsiteSMTPResolver(subSvc.ResolveSubsiteSMTPConfig)

	subsiteDialFails := false
	var dialedMu sync.Mutex
	var dialedHosts []string
	var deliveredSubjects []string
	var deliveredBodies []string
	emailSvc.sendWithConfigFunc = func(cfg *SMTPConfig, to, subject, body string) error {
		dialedMu.Lock()
		dialedHosts = append(dialedHosts, cfg.Host)
		deliveredSubjects = append(deliveredSubjects, subject)
		deliveredBodies = append(deliveredBodies, body)
		dialedMu.Unlock()
		if cfg.Host == "smtp.subsite11.example.com" && subsiteDialFails {
			return errors.New("subsite smtp rejected auth")
		}
		return nil
	}

	// 1. Tenant with custom SMTP enabled sends via subsite SMTP only.
	tenant11 := subRepo.subsites[11].ToTenant("alpha.example.com", SubsiteDomainStatusActive)
	err = emailSvc.SendEmail(WithSubsiteTenant(ctx, tenant11), "u@example.com", "Hello", "<p>Body</p>")
	require.NoError(t, err)
	require.Equal(t, []string{"smtp.subsite11.example.com"}, dialedHosts)

	// 2. If custom subsite SMTP fails, it must NEVER fail over into main-site smtp_relays pool.
	dialedMu.Lock()
	dialedHosts = nil
	dialedMu.Unlock()
	subsiteDialFails = true
	err = emailSvc.SendEmail(WithSubsiteTenant(ctx, tenant11), "u@example.com", "Hello", "<p>Body</p>")
	require.Error(t, err)
	require.Equal(t, []string{"smtp.subsite11.example.com"}, dialedHosts)

	// 3. Tenant without custom SMTP falls back cleanly to main-site SMTP.
	dialedMu.Lock()
	dialedHosts = nil
	dialedMu.Unlock()
	subsiteDialFails = false
	tenant12 := subRepo.subsites[12].ToTenant("beta.example.com", SubsiteDomainStatusActive)
	err = emailSvc.SendEmail(WithSubsiteTenant(ctx, tenant12), "u@example.com", "Fallback", "<p>Body</p>")
	require.NoError(t, err)
	require.Equal(t, []string{"smtp.main.example.com"}, dialedHosts)

	// 4. EmailQueueService propagates SubsiteTenant into async worker context and NotificationEmailService resolves by userID.
	queueSvc := NewEmailQueueService(emailSvc, 1)
	defer queueSvc.Stop()
	dialedMu.Lock()
	dialedHosts = nil
	dialedMu.Unlock()
	err = queueSvc.EnqueueVerifyCodeWithContext(WithSubsiteTenant(ctx, tenant11), "queued@example.com", "Alpha Cloud")
	require.NoError(t, err)
	require.Eventually(t, func() bool {
		dialedMu.Lock()
		defer dialedMu.Unlock()
		return len(dialedHosts) > 0
	}, 2*time.Second, 20*time.Millisecond)
	dialedMu.Lock()
	require.Equal(t, "smtp.subsite11.example.com", dialedHosts[0])
	require.Contains(t, deliveredSubjects[len(deliveredSubjects)-1], "Alpha Cloud")
	require.NotContains(t, deliveredBodies[len(deliveredBodies)-1], "OHLAO")
	dialedMu.Unlock()

	notifSvc := NewNotificationEmailService(settingRepo, emailSvc)
	notifSvc.SetSubsiteUserTenantResolver(subSvc.ResolveActiveTenantByUserID)
	dialedMu.Lock()
	dialedHosts = nil
	deliveredBodies = nil
	dialedMu.Unlock()
	err = notifSvc.Send(ctx, NotificationEmailSendInput{
		UserID:         2001,
		RecipientEmail: "subuser@example.com",
		Event:          NotificationEmailEventBalanceRechargeSuccess,
		Locale:         "zh",
		Variables: map[string]string{
			"amount":         "$10.00",
			"new_balance":    "$20.00",
			"order_no":       "ORD-001",
			"payment_method": "Alipay",
		},
	})
	require.NoError(t, err)
	require.Equal(t, []string{"smtp.subsite11.example.com"}, dialedHosts)
	require.NotEmpty(t, deliveredBodies)
	require.Contains(t, deliveredBodies[0], "Alpha Cloud")
}

func TestSubsiteLoginMediaUploadValidationAndDeletion(t *testing.T) {
	ctx := context.Background()
	repo := newSMTPSubsiteRepoStub()
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)
	mediaDir := t.TempDir()
	svc.SetMediaDir(mediaDir)

	sub := repo.subsites[11]

	// Valid PNG magic bytes.
	pngData := append([]byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, bytes.Repeat([]byte{0x01}, 64)...)
	updated, err := svc.UploadOwnerLoginMedia(ctx, sub, 1001, "bg.png", pngData, "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, SubsiteLoginMediaTypeImage, updated.LoginMediaType)
	require.True(t, strings.HasPrefix(updated.LoginMediaURL, "/api/v1/public/subsite-media/11/"))

	filename := filepath.Base(updated.LoginMediaURL)
	absPath, contentType, err := svc.ResolveSubsiteMediaFile(11, filename)
	require.NoError(t, err)
	require.Equal(t, "image/png", contentType)
	_, statErr := os.Stat(absPath)
	require.NoError(t, statErr)

	// Path traversal / invalid filenames must be rejected.
	_, _, err = svc.ResolveSubsiteMediaFile(11, "../secret.png")
	require.ErrorIs(t, err, ErrSubsiteNotFound)
	_, _, err = svc.ResolveSubsiteMediaFile(11, "bad.svg")
	require.ErrorIs(t, err, ErrSubsiteNotFound)

	// Invalid file content / SVG blocked.
	_, err = svc.UploadOwnerLoginMedia(ctx, updated, 1001, "hack.svg", []byte("<svg></svg>"), "1.2.3.4")
	require.ErrorIs(t, err, ErrSubsiteMediaInvalid)
	_, err = svc.UploadOwnerLoginMedia(ctx, updated, 1001, "fake.png", []byte("not-a-png"), "1.2.3.4")
	require.ErrorIs(t, err, ErrSubsiteMediaInvalid)

	// Oversized image (>8MB) rejected.
	bigPNG := append([]byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, make([]byte, subsiteMaxLoginImageBytes+1)...)
	_, err = svc.UploadOwnerLoginMedia(ctx, updated, 1001, "huge.png", bigPNG, "1.2.3.4")
	require.ErrorIs(t, err, ErrSubsiteMediaTooLarge)

	// Valid MP4 header uploads and deletes old PNG.
	mp4Data := append([]byte{0x00, 0x00, 0x00, 0x18, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'}, make([]byte, 32)...)
	updated2, err := svc.UploadOwnerLoginMedia(ctx, updated, 1001, "clip.mp4", mp4Data, "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, SubsiteLoginMediaTypeVideo, updated2.LoginMediaType)
	_, statOldErr := os.Stat(absPath)
	require.True(t, os.IsNotExist(statOldErr))

	// Delete removes local file and clears fields.
	cleared, err := svc.DeleteOwnerLoginMedia(ctx, updated2, 1001, "1.2.3.4")
	require.NoError(t, err)
	require.Empty(t, cleared.LoginMediaURL)
	require.Empty(t, cleared.LoginMediaType)
}

func TestSubsiteRedeemOnlyBlocksOrderAndControlsPublicSettings(t *testing.T) {
	ctx := context.Background()
	subRepo := newSMTPSubsiteRepoStub()
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	settingRepo := &smtpSubsiteSettingRepoStub{
		values: map[string]string{
			SettingPaymentEnabled:                 "true",
			SettingKeySiteName:                    "OH LAO",
			SettingKeyPurchaseSubscriptionURL:     "https://main.example/shop",
			SettingKeyBalanceLowNotifyRechargeURL: "https://main.example/",
		},
	}

	payCfgSvc := NewPaymentConfigService(nil, settingRepo, nil)
	paySvc := NewPaymentService(nil, nil, nil, nil, nil, payCfgSvc, nil, nil, nil)
	paySvc.SetSubsiteService(subSvc)

	// Subsite 12 is redeem_only: CreateOrder must reject both via tenant context and via userID binding.
	tenantRedeem := subRepo.subsites[12].ToTenant("beta.example.com", SubsiteDomainStatusActive)
	_, err := paySvc.CreateOrder(WithSubsiteTenant(ctx, tenantRedeem), CreateOrderRequest{
		UserID:      2002,
		Amount:      10,
		PaymentType: "alipay",
	})
	require.ErrorIs(t, err, ErrSubsitePlatformPaymentDisabled)

	_, err = paySvc.CreateOrder(ctx, CreateOrderRequest{
		UserID:      2002,
		Amount:      10,
		PaymentType: "alipay",
	})
	require.ErrorIs(t, err, ErrSubsitePlatformPaymentDisabled)

	// PublicSettings under redeem_only forces PaymentEnabled=false and switches purchase URLs safely.
	settingSvc := NewSettingService(settingRepo, &config.Config{})
	tenantWithShop := &SubsiteTenant{
		ID:                  12,
		Status:              SubsiteStatusActive,
		Domain:              "beta.example.com",
		DomainStatus:        SubsiteDomainStatusActive,
		SiteName:            "Beta Redeem Only",
		PaymentMode:         SubsitePaymentModeRedeemOnly,
		ExternalPurchaseURL: "https://shop.beta.example.com/cards",
	}
	pub, err := settingSvc.GetPublicSettings(WithSubsiteTenant(ctx, tenantWithShop))
	require.NoError(t, err)
	require.False(t, pub.PaymentEnabled)
	require.Equal(t, SubsitePaymentModeRedeemOnly, pub.SubsitePaymentMode)
	require.True(t, pub.PurchaseSubscriptionEnabled)
	require.Equal(t, "https://shop.beta.example.com/cards", pub.PurchaseSubscriptionURL)
	require.Equal(t, "https://shop.beta.example.com/cards", pub.BalanceLowNotifyRechargeURL)
	require.Empty(t, pub.SubsiteLoginMediaURL)

	// Custom login media on tenant propagates to public settings.
	tenantWithMedia := &SubsiteTenant{
		ID:             12,
		Status:         SubsiteStatusActive,
		Domain:         "beta.example.com",
		DomainStatus:   SubsiteDomainStatusActive,
		SiteName:       "Beta Media",
		LoginMediaURL:  "https://cdn.beta.example.com/bg.mp4",
		LoginMediaType: SubsiteLoginMediaTypeVideo,
	}
	pubWithMedia, err := settingSvc.GetPublicSettings(WithSubsiteTenant(ctx, tenantWithMedia))
	require.NoError(t, err)
	require.Equal(t, "https://cdn.beta.example.com/bg.mp4", pubWithMedia.SubsiteLoginMediaURL)
	require.Equal(t, SubsiteLoginMediaTypeVideo, pubWithMedia.SubsiteLoginMediaType)

	// Without external purchase URL, falls back to /redeem and disables PurchaseSubscriptionEnabled.
	tenantNoShop := &SubsiteTenant{
		ID:           12,
		Status:       SubsiteStatusActive,
		Domain:       "beta.example.com",
		DomainStatus: SubsiteDomainStatusActive,
		SiteName:     "Beta Redeem Only",
		PaymentMode:  SubsitePaymentModeRedeemOnly,
	}
	pubNoShop, err := settingSvc.GetPublicSettings(WithSubsiteTenant(ctx, tenantNoShop))
	require.NoError(t, err)
	require.False(t, pubNoShop.PaymentEnabled)
	require.False(t, pubNoShop.PurchaseSubscriptionEnabled)
	require.Empty(t, pubNoShop.PurchaseSubscriptionURL)
	require.Equal(t, "https://beta.example.com/redeem", pubNoShop.BalanceLowNotifyRechargeURL)

	// Rate error helper preserves ErrSubsiteRateOutOfRange and formats group name + floor/cap bounds.
	rateErr := formatSubsiteRateOutOfRangeError("Claude Ultra", 0.06, 0.06, 2.0, 0.05)
	require.ErrorIs(t, rateErr, ErrSubsiteRateOutOfRange)
	require.Contains(t, rateErr.Error(), "Claude Ultra")
	require.Contains(t, rateErr.Error(), "0.06x")
	require.Contains(t, rateErr.Error(), "0.12x")
}

// Verify http.StatusForbidden status on ErrSubsitePlatformPaymentDisabled stays accurate.
func TestSubsitePlatformPaymentDisabledStatusCode(t *testing.T) {
	require.Equal(t, http.StatusForbidden, int(ErrSubsitePlatformPaymentDisabled.Code))
}
