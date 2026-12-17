//go:build unit

package service

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type settingPublicRepoStub struct {
	values map[string]string
	err    error
}

func (s *settingPublicRepoStub) Get(ctx context.Context, key string) (*Setting, error) {
	panic("unexpected Get call")
}

func (s *settingPublicRepoStub) GetValue(ctx context.Context, key string) (string, error) {
	panic("unexpected GetValue call")
}

func (s *settingPublicRepoStub) Set(ctx context.Context, key, value string) error {
	panic("unexpected Set call")
}

func (s *settingPublicRepoStub) GetMultiple(ctx context.Context, keys []string) (map[string]string, error) {
	if s.err != nil {
		return nil, s.err
	}
	out := make(map[string]string, len(keys))
	for _, key := range keys {
		if value, ok := s.values[key]; ok {
			out[key] = value
		}
	}
	return out, nil
}

func (s *settingPublicRepoStub) SetMultiple(ctx context.Context, settings map[string]string) error {
	panic("unexpected SetMultiple call")
}

func (s *settingPublicRepoStub) GetAll(ctx context.Context) (map[string]string, error) {
	panic("unexpected GetAll call")
}

func (s *settingPublicRepoStub) Delete(ctx context.Context, key string) error {
	panic("unexpected Delete call")
}

func TestSettingService_GetPublicSettings_ExposesRegistrationEmailSuffixWhitelist(t *testing.T) {
	repo := &settingPublicRepoStub{
		values: map[string]string{
			SettingKeyRegistrationEnabled:              "true",
			SettingKeyEmailVerifyEnabled:               "true",
			SettingKeyRegistrationEmailSuffixWhitelist: `["@EXAMPLE.com"," @foo.bar ","*.EDU.CN","@invalid_domain",""]`,
		},
	}
	svc := NewSettingService(repo, &config.Config{})

	settings, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.Equal(t, []string{"@example.com", "@foo.bar", "*.edu.cn"}, settings.RegistrationEmailSuffixWhitelist)
}

func TestSettingService_GetPublicSettings_ExposesTablePreferences(t *testing.T) {
	repo := &settingPublicRepoStub{
		values: map[string]string{
			SettingKeyTableDefaultPageSize: "50",
			SettingKeyTablePageSizeOptions: "[20,50,100]",
		},
	}
	svc := NewSettingService(repo, &config.Config{})

	settings, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.Equal(t, 50, settings.TableDefaultPageSize)
	require.Equal(t, []int{20, 50, 100}, settings.TablePageSizeOptions)
}

func TestSettingService_GetPublicSettings_ExposesCompactHomeEnabled(t *testing.T) {
	repo := &settingPublicRepoStub{
		values: map[string]string{
			SettingKeyCompactHomeEnabled: "true",
		},
	}
	svc := NewSettingService(repo, &config.Config{})

	settings, err := svc.GetPublicSettings(context.Background())

	require.NoError(t, err)
	require.True(t, settings.CompactHomeEnabled)

	missingSettings, err := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{}).
		GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.False(t, missingSettings.CompactHomeEnabled)
}

func TestSettingService_ChannelMonitorHideThroughputDefaultsToPrivate(t *testing.T) {
	missing := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{}).GetChannelMonitorRuntime(context.Background())
	require.True(t, missing.HideThroughput)
	public, err := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{}).GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.True(t, public.ChannelMonitorHideThroughput)

	for _, value := range []string{"false", "0", "off", "disabled"} {
		runtime := NewSettingService(&settingPublicRepoStub{values: map[string]string{
			SettingKeyChannelMonitorHideThroughput: value,
		}}, &config.Config{}).GetChannelMonitorRuntime(context.Background())
		require.False(t, runtime.HideThroughput, "value=%q", value)
	}
}

func TestSettingService_ChannelMonitorShowQuotaFailsClosed(t *testing.T) {
	// 缺省（迁移插入 'false' / 老库无行）一律不展示。
	missingRuntime := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{}).GetChannelMonitorRuntime(context.Background())
	require.False(t, missingRuntime.ShowQuota)
	missingPublic, err := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{}).
		GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.False(t, missingPublic.ChannelMonitorShowQuota)

	// 仅字面 "true" 视为开启；其余值（含异常值）fail-closed。
	runtime := NewSettingService(&settingPublicRepoStub{values: map[string]string{
		SettingKeyChannelMonitorShowQuota: "true",
	}}, &config.Config{}).GetChannelMonitorRuntime(context.Background())
	require.True(t, runtime.ShowQuota)

	for _, value := range []string{"false", "TRUE", "1", "yes", "on", "garbage"} {
		rt := NewSettingService(&settingPublicRepoStub{values: map[string]string{
			SettingKeyChannelMonitorShowQuota: value,
		}}, &config.Config{}).GetChannelMonitorRuntime(context.Background())
		require.False(t, rt.ShowQuota, "value=%q", value)
	}
}

func TestSettingService_ChannelMonitorHideUserRankingDefaultsToVisible(t *testing.T) {
	missing := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{}).GetChannelMonitorRuntime(context.Background())
	require.False(t, missing.HideUserRanking)
	public, err := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{}).GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.False(t, public.ChannelMonitorHideUserRanking)

	for _, value := range []string{"true", "1", "on", "enabled"} {
		runtime := NewSettingService(&settingPublicRepoStub{values: map[string]string{
			SettingKeyChannelMonitorHideUserRanking: value,
		}}, &config.Config{}).GetChannelMonitorRuntime(context.Background())
		require.True(t, runtime.HideUserRanking, "value=%q", value)
	}
}

func TestSettingService_GetPublicSettings_ExposesForceEmailOnThirdPartySignup(t *testing.T) {
	repo := &settingPublicRepoStub{
		values: map[string]string{
			SettingKeyForceEmailOnThirdPartySignup: "true",
		},
	}
	svc := NewSettingService(repo, &config.Config{})

	settings, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.True(t, settings.ForceEmailOnThirdPartySignup)
}

func TestSettingService_GetPublicSettings_ExposesAllowUserViewErrorRequests(t *testing.T) {
	repo := &settingPublicRepoStub{
		values: map[string]string{
			SettingKeyAllowUserViewErrorRequests: "true",
		},
	}
	svc := NewSettingService(repo, &config.Config{})

	settings, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.True(t, settings.AllowUserViewErrorRequests)
}

func TestSettingService_GetPublicSettings_ExposesWeChatOAuthModeCapabilities(t *testing.T) {
	svc := NewSettingService(&settingPublicRepoStub{
		values: map[string]string{
			SettingKeyWeChatConnectEnabled:             "true",
			SettingKeyWeChatConnectAppID:               "wx-mp-app",
			SettingKeyWeChatConnectAppSecret:           "wx-mp-secret",
			SettingKeyWeChatConnectMode:                "mp",
			SettingKeyWeChatConnectScopes:              "snsapi_base",
			SettingKeyWeChatConnectOpenEnabled:         "true",
			SettingKeyWeChatConnectMPEnabled:           "true",
			SettingKeyWeChatConnectRedirectURL:         "https://api.example.com/api/v1/auth/oauth/wechat/callback",
			SettingKeyWeChatConnectFrontendRedirectURL: "/auth/wechat/callback",
		},
	}, &config.Config{})

	settings, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.True(t, settings.WeChatOAuthEnabled)
	require.True(t, settings.WeChatOAuthOpenEnabled)
	require.True(t, settings.WeChatOAuthMPEnabled)
}

func TestSettingService_GetPublicSettings_DoesNotExposeMobileOnlyWeChatAsWebOAuthAvailable(t *testing.T) {
	svc := NewSettingService(&settingPublicRepoStub{
		values: map[string]string{
			SettingKeyWeChatConnectEnabled:             "true",
			SettingKeyWeChatConnectMobileEnabled:       "true",
			SettingKeyWeChatConnectMode:                "mobile",
			SettingKeyWeChatConnectMobileAppID:         "wx-mobile-app",
			SettingKeyWeChatConnectMobileAppSecret:     "wx-mobile-secret",
			SettingKeyWeChatConnectFrontendRedirectURL: "/auth/wechat/callback",
		},
	}, &config.Config{})

	settings, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.False(t, settings.WeChatOAuthEnabled)
	require.False(t, settings.WeChatOAuthOpenEnabled)
	require.False(t, settings.WeChatOAuthMPEnabled)
	require.True(t, settings.WeChatOAuthMobileEnabled)
}

func TestSettingService_GetPublicSettings_FallsBackToConfigForWeChatOAuthCapabilities(t *testing.T) {
	svc := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, &config.Config{
		WeChat: config.WeChatConnectConfig{
			Enabled:             true,
			OpenEnabled:         true,
			OpenAppID:           "wx-open-config",
			OpenAppSecret:       "wx-open-secret",
			FrontendRedirectURL: "/auth/wechat/config-callback",
		},
	})

	settings, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.True(t, settings.WeChatOAuthEnabled)
	require.True(t, settings.WeChatOAuthOpenEnabled)
	require.False(t, settings.WeChatOAuthMPEnabled)
	require.False(t, settings.WeChatOAuthMobileEnabled)
}

// subscription_enabled gates the user-facing "My Subscriptions" sidebar entry and
// is opt-out: only an explicit "false" hides it.
func TestSettingService_GetPublicSettings_SubscriptionEnabledOnlyExplicitFalseDisables(t *testing.T) {
	cases := []struct {
		name   string
		values map[string]string
		want   bool
	}{
		{name: "missing key defaults to enabled", values: map[string]string{}, want: true},
		{name: "empty value stays enabled", values: map[string]string{SettingKeySubscriptionEnabled: ""}, want: true},
		{name: "explicit true", values: map[string]string{SettingKeySubscriptionEnabled: "true"}, want: true},
		{name: "explicit false disables", values: map[string]string{SettingKeySubscriptionEnabled: "false"}, want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			svc := NewSettingService(&settingPublicRepoStub{values: tc.values}, &config.Config{})

			settings, err := svc.GetPublicSettings(context.Background())
			require.NoError(t, err)
			require.Equal(t, tc.want, settings.SubscriptionEnabled)
		})
	}
}

// The SSR injection payload must mirror the switch so the opt-out flag does not
// flicker off on first render before the async public-settings fetch resolves.
func TestSettingService_GetPublicSettingsForInjection_MirrorsSubscriptionEnabled(t *testing.T) {
	for _, value := range []string{"false", "true"} {
		repo := &settingPublicRepoStub{values: map[string]string{SettingKeySubscriptionEnabled: value}}
		svc := NewSettingService(repo, &config.Config{})

		raw, err := svc.GetPublicSettingsForInjection(context.Background())
		require.NoError(t, err)
		payload, ok := raw.(*PublicSettingsInjectionPayload)
		require.True(t, ok)
		require.Equal(t, value == "true", payload.SubscriptionEnabled, "value=%q", value)
	}
}

func TestSettingService_GetPublicSettingsForInjection_DefersOnlyAgreementBodies(t *testing.T) {
	repo := &settingPublicRepoStub{values: map[string]string{
		SettingKeyLoginAgreementEnabled:   "true",
		SettingKeyLoginAgreementDocuments: `[{"id":"terms","title":"Terms","content_md":"# Complete terms\n\nKeep every paragraph."}]`,
	}}
	svc := NewSettingService(repo, &config.Config{})
	raw, err := svc.GetPublicSettingsForInjection(context.Background())
	require.NoError(t, err)
	payload := raw.(*PublicSettingsInjectionPayload)
	require.True(t, payload.LoginAgreementEnabled)
	require.True(t, payload.LoginAgreementContentDeferred)
	require.Equal(t, []LoginAgreementDocument{{ID: "terms", Title: "Terms"}}, payload.LoginAgreementDocuments)
	full, err := svc.GetPublicSettings(context.Background())
	require.NoError(t, err)
	require.Equal(t, "# Complete terms\n\nKeep every paragraph.", full.LoginAgreementDocuments[0].ContentMD)
	require.Equal(t, full.LoginAgreementRevision, payload.LoginAgreementRevision)
}

// payment_balance_disabled is exposed publicly so the user shell can derive the site
// billing mode (recharge & subscription / recharge only / subscription only) before any
// authenticated checkout call. Strict true, mirroring the payment-config parser.
func TestSettingService_GetPublicSettings_PaymentBalanceDisabledStrictTrue(t *testing.T) {
	cases := []struct {
		name  string
		value map[string]string
		want  bool
	}{
		{name: "missing key stays enabled", value: map[string]string{}, want: false},
		{name: "explicit false", value: map[string]string{SettingBalancePayDisabled: "false"}, want: false},
		{name: "explicit true disables balance recharge", value: map[string]string{SettingBalancePayDisabled: "true"}, want: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			svc := NewSettingService(&settingPublicRepoStub{values: tc.value}, &config.Config{})

			settings, err := svc.GetPublicSettings(context.Background())
			require.NoError(t, err)
			require.Equal(t, tc.want, settings.PaymentBalanceDisabled)

			raw, err := svc.GetPublicSettingsForInjection(context.Background())
			require.NoError(t, err)
			payload, ok := raw.(*PublicSettingsInjectionPayload)
			require.True(t, ok)
			require.Equal(t, tc.want, payload.PaymentBalanceDisabled)
		})
	}
}

func TestSettingService_GetPublicSettings_MCPEnabledFollowsExplicitPublicURL(t *testing.T) {
	for _, tc := range []struct {
		publicURL, frontendURL string
		want                   bool
	}{
		{"https://api.example.com/api/v1/mcp", "", true},
		// A frontend URL alone never enables MCP.
		{"", "https://platform.example.com", false},
		{"  ", "", false},
	} {
		cfg := &config.Config{MCP: config.MCPConfig{PublicURL: tc.publicURL}}
		cfg.Server.FrontendURL = tc.frontendURL
		settings, err := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, cfg).GetPublicSettings(context.Background())
		require.NoError(t, err)
		require.Equal(t, tc.want, settings.MCPEnabled, tc)
		payload, err := NewSettingService(&settingPublicRepoStub{values: map[string]string{}}, cfg).GetPublicSettingsForInjection(context.Background())
		require.NoError(t, err)
		encoded, err := json.Marshal(payload)
		require.NoError(t, err)
		require.Contains(t, string(encoded), fmt.Sprintf(`"mcp_enabled":%t`, tc.want))
	}
}

func TestSettingService_GetPublicSettings_SubsiteWhitelabelIsolationAndDefaultTheme(t *testing.T) {
	repo := &settingPublicRepoStub{
		values: map[string]string{
			SettingKeySiteName:                    "OH LAO",
			SettingKeySiteSubtitle:                "OH LAO API",
			SettingKeySiteLogo:                    "https://ohlao.cfd/ohlaoo-assets/site-logo-20261203.png",
			SettingKeyContactInfo:                 "QQ群: 1104213764",
			SettingKeyAPIBaseURL:                  "https://api.ohlao.cfd",
			SettingKeyDocURL:                      "https://ohlao.cfd/docs",
			SettingKeyHomeContent:                 "OH LAO home",
			SettingKeyPurchaseSubscriptionURL:     "https://catfk.com/shop/ohlao",
			SettingKeyCustomEndpoints:             `[{"name":"优化","endpoint":"https://cn.ohlao.cfd"}]`,
			SettingKeyCustomMenuItems:             `[{"id":"m1","label":"备用充值","url":"https://catfk.com/shop/ohlao","visibility":"user"}]`,
			SettingKeyBalanceLowNotifyRechargeURL: "https://ohlao.cfd/",
			SettingKeyTeamEnabled:                 "true",
			SettingKeyTeamSelfApplyEnabled:        "true",
			SettingKeySubsiteEnabled:              "true",
			SubsiteSettingKeySelfApplyEnabled:     "true",
		},
	}
	svc := NewSettingService(repo, &config.Config{})

	tenantCtx := WithSubsiteTenant(context.Background(), &SubsiteTenant{
		ID:                  42,
		Status:              SubsiteStatusActive,
		Domain:              "api.partner.example",
		DomainStatus:        SubsiteDomainStatusActive,
		SiteName:            "Partner Cloud",
		DefaultThemePalette: "black-gold",
		DefaultThemeMode:    "light",
	})

	pub, err := svc.GetPublicSettings(tenantCtx)
	require.NoError(t, err)
	require.True(t, pub.IsSubsite)
	require.Equal(t, "Partner Cloud", pub.SiteName)
	require.Empty(t, pub.SiteSubtitle)
	require.Empty(t, pub.SiteLogo)
	require.Empty(t, pub.ContactInfo)
	require.Equal(t, "https://api.partner.example", pub.APIBaseURL)
	require.Equal(t, "https://api.partner.example/purchase", pub.BalanceLowNotifyRechargeURL)
	require.Equal(t, "[]", pub.CustomEndpoints)
	require.Equal(t, "[]", pub.CustomMenuItems)
	require.Empty(t, pub.DocURL)
	require.Empty(t, pub.HomeContent)
	require.Empty(t, pub.PurchaseSubscriptionURL)
	require.False(t, pub.TeamEnabled)
	require.False(t, pub.TeamSelfApplyEnabled)
	require.False(t, pub.SubsiteSelfApplyEnabled)
	require.Equal(t, "black-gold", pub.SubsiteDefaultThemePalette)
	require.Equal(t, "light", pub.SubsiteDefaultThemeMode)

	raw, err := svc.GetPublicSettingsForInjection(tenantCtx)
	require.NoError(t, err)
	payload, ok := raw.(*PublicSettingsInjectionPayload)
	require.True(t, ok)
	require.Equal(t, "Partner Cloud", payload.SiteName)
	require.Equal(t, "https://api.partner.example", payload.APIBaseURL)
	require.Equal(t, "[]", string(payload.CustomEndpoints))
	require.Equal(t, "[]", string(payload.CustomMenuItems))
	require.False(t, payload.TeamEnabled)
	require.Equal(t, "black-gold", payload.SubsiteDefaultThemePalette)
	require.Equal(t, "light", payload.SubsiteDefaultThemeMode)
}

func TestSettingService_GetSiteName_SubsiteIsolation(t *testing.T) {
	svc := NewSettingService(&settingPublicRepoStub{}, &config.Config{})
	tenantCtx := WithSubsiteTenant(context.Background(), &SubsiteTenant{
		ID:           7,
		Status:       SubsiteStatusActive,
		Domain:       "sub.partner.example",
		DomainStatus: SubsiteDomainStatusActive,
		SiteName:     "Partner Hub",
	})
	require.Equal(t, "Partner Hub", svc.GetSiteName(tenantCtx))

	noNameCtx := WithSubsiteTenant(context.Background(), &SubsiteTenant{
		ID:           8,
		Status:       SubsiteStatusActive,
		Domain:       "fallback.partner.example",
		DomainStatus: SubsiteDomainStatusActive,
	})
	require.Equal(t, "fallback.partner.example", svc.GetSiteName(noNameCtx))
}
