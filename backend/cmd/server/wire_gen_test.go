package main

import (
	"os"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestProvideServiceBuildInfo(t *testing.T) {
	in := handler.BuildInfo{
		Version:   "v-test",
		BuildType: "release",
	}
	out := provideServiceBuildInfo(in)
	require.Equal(t, in.Version, out.Version)
	require.Equal(t, in.BuildType, out.BuildType)
}

func TestProvideCleanup_WithMinimalDependencies_NoPanic(t *testing.T) {
	cfg := &config.Config{}

	oauthSvc := service.NewOAuthService(nil, nil)
	openAIOAuthSvc := service.NewOpenAIOAuthService(nil, nil)
	geminiOAuthSvc := service.NewGeminiOAuthService(nil, nil, nil, nil, cfg)
	antigravityOAuthSvc := service.NewAntigravityOAuthService(nil)

	tokenRefreshSvc := service.NewTokenRefreshService(
		nil,
		oauthSvc,
		openAIOAuthSvc,
		geminiOAuthSvc,
		antigravityOAuthSvc,
		nil,
		nil,
		cfg,
		nil,
	)
	accountExpirySvc := service.NewAccountExpiryService(nil, time.Second)
	codexVersionSyncSvc := service.NewOpenAICodexVersionSyncService(nil, nil, nil, time.Second)
	claudeCodeVersionSyncSvc := service.NewClaudeCodeVersionSyncService(nil, nil, nil, time.Second)
	proxyExpirySvc := service.NewProxyExpiryService(nil, time.Second)
	accountHealthSvc := service.NewAccountHealthService(nil, nil, nil)
	subscriptionExpirySvc := service.NewSubscriptionExpiryService(nil, time.Second)
	pricingSvc := service.NewPricingService(cfg, nil)
	emailQueueSvc := service.NewEmailQueueService(nil, 1)
	billingCacheSvc := service.NewBillingCacheService(nil, nil, nil, nil, nil, nil, cfg, nil)
	idempotencyCleanupSvc := service.NewIdempotencyCleanupService(nil, cfg)
	schedulerSnapshotSvc := service.NewSchedulerSnapshotService(nil, nil, nil, nil, cfg)
	opsSystemLogSinkSvc := service.NewOpsSystemLogSink(nil)

	cleanup := provideCleanup(
		nil, // entClient
		nil, // redis
		&service.OpsMetricsCollector{},
		&service.OpsAggregationService{},
		&service.OpsAlertEvaluatorService{},
		&service.OpsCleanupService{},
		&service.OpsScheduledReportService{},
		opsSystemLogSinkSvc,
		nil, // opsService
		nil, // opsIngressRejectAggregator
		nil, // apiKeyService
		nil, // authCacheInvalidationWorker
		schedulerSnapshotSvc,
		tokenRefreshSvc,
		accountExpirySvc,
		nil, // cnProviderBalanceCheck
		codexVersionSyncSvc,
		claudeCodeVersionSyncSvc,
		proxyExpirySvc,
		accountHealthSvc,
		subscriptionExpirySvc,
		&service.UsageCleanupService{},
		idempotencyCleanupSvc,
		service.NewGeminiCachedContentService(nil, nil, cfg),
		&service.BatchImageCleanupService{},
		nil, // batchImageWorker
		pricingSvc,
		emailQueueSvc,
		billingCacheSvc,
		&service.UsageRecordWorkerPool{},
		nil, // usageBillingLanes
		service.ProvideBalanceNotifyService(nil, nil, nil, nil),
		service.NewDigestSessionStore(),
		&service.SubscriptionService{},
		oauthSvc,
		openAIOAuthSvc,
		geminiOAuthSvc,
		antigravityOAuthSvc,
		nil, // grokOAuth
		nil, // openAIGateway
		nil, // scheduledTestRunner
		nil, // backupSvc
		nil, // paymentOrderExpiry
		nil, // channelMonitorRunner
		nil, // channelMonitorV2Aggregator
		nil, // quotaFlusher
		nil, // upstreamBillingProbe
		nil, // upstreamModelRefresh
		nil, // ollamaCloudUsage
		nil, // opencodeGoUsage
		nil, // auditLog
		nil, // openAIAutoReset
		nil, // promptAudit
		nil, // pluginManager
		service.NewSubsiteService(nil, nil, cfg, nil),
		service.NewDeferredService(nil, nil, 0),
		nil, // channelService
		nil, // errorPassthroughService
		nil, // tlsFingerprintProfileService
	)

	require.NotPanics(t, func() {
		cleanup()
		cleanup() // idempotent across drain + final cleanup
	})
}

func TestProvideRuntimeWiring_MinimalDependenciesNoPanic(t *testing.T) {
	cfg := &config.Config{}
	subsiteSvc := service.NewSubsiteService(nil, nil, cfg, nil)
	selfOpSvc := service.NewSubsiteSelfOperatedService(nil, subsiteSvc, nil, nil)

	require.NotPanics(t, func() {
		w := provideRuntimeWiring(
			nil,
			cfg,
			nil,
			service.NewBillingCacheService(nil, nil, nil, nil, nil, nil, cfg, nil),
			service.NewUsageService(nil, nil, nil, nil),
			&service.EmailService{},
			&service.NotificationEmailService{},
			service.ProvideBalanceNotifyService(nil, nil, nil, nil),
			&service.AuthService{},
			&service.APIKeyService{},
			&service.GatewayService{},
			&service.OpenAIGatewayService{},
			&service.AnnouncementService{},
			&service.RedeemService{},
			&service.PaymentService{},
			nil,
			nil,
			subsiteSvc,
			selfOpSvc,
			&service.TicketService{},
			&service.TeamService{},
			nil,
		)
		require.NotNil(t, w)
	})
}

// TestWireGen_PreservesOHLAORuntimeWiringInvariants prevents future upstream
// merges or `wire` regenerations from silently dropping post-construction
// subsite, personal API key, cache-invalidation, and TLS-fingerprint bindings.
func TestWireGen_PreservesOHLAORuntimeWiringInvariants(t *testing.T) {
	raw, err := os.ReadFile("wire_gen.go")
	require.NoError(t, err)
	src := string(raw)

	required := []string{
		"repository.ProvideClaudeOAuthClient(",
		"service.ProvideOAuthService(",
		"handler.ProvideSubsiteAdminHandler(",
		"repository.NewUserPersonalAPIKeyRepository(",
		"service.ProvideUserPersonalAPIKeyService(",
		"handler.NewUserPersonalAPIKeyHandler(",
		"provideRuntimeWiring(",
		"authService.SetSubsiteService(subsiteService)",
		"paymentService.SetSubsiteService(subsiteService)",
		"apiKeyService.SetSubsiteService(subsiteService)",
		"apiKeyService.SetSubsiteSelfOperatedService(subsiteSelfOperatedService)",
		"gatewayService.SetSubsiteService(subsiteService)",
		"gatewayService.SetSubsiteSelfOperatedService(subsiteSelfOperatedService)",
		"openAIGatewayService.SetSubsiteService(subsiteService)",
		"openAIGatewayService.SetSubsiteSelfOperatedService(subsiteSelfOperatedService)",
		"announcementService.SetSubsiteService(subsiteService)",
		"redeemService.SetSubsiteService(subsiteService)",
		"redeemService.SetSubsiteSelfOperatedService(subsiteSelfOperatedService)",
		"billingCacheService.SetSubsiteBonusBalanceLoader(subsiteSelfOperatedService)",
		"emailService.SetSubsiteSMTPResolver(subsiteService.ResolveSubsiteSMTPConfig)",
		"notificationEmailService.SetSubsiteUserTenantResolver(subsiteService.ResolveActiveTenantByUserID)",
		"balanceNotifyService.SetSubsiteUserTenantResolver(subsiteService.ResolveActiveTenantByUserID)",
		"subsiteService.SetSecretEncryptor(secretEncryptor)",
		"subsiteService.SetMembershipCacheInvalidator(usageService.InvalidateAllUserMemberships)",
		"subsiteService.StartCommissionThawLoop()",
		"ticketService.StartOrphanAttachmentCleanupLoop()",
		"teamService.SetMembershipCacheInvalidator(usageService.InvalidateUserMembership)",
		"SetSubsiteGroupUpdateHook(subsiteService)",
		"SetModelCatalogCacheInvalidator(",
		"middleware.SetPersonalAPIKeyAuthDeps(",
	}
	for _, needle := range required {
		require.Contains(t, src, needle, "wire_gen.go is missing required OHLAO runtime wiring: %s", needle)
	}
}
