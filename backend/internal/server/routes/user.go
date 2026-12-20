package routes

import (
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"

	"github.com/gin-gonic/gin"
)

// RegisterUserRoutes 注册用户相关路由（需要认证）
func RegisterUserRoutes(
	v1 *gin.RouterGroup,
	h *handler.Handlers,
	jwtAuth middleware.JWTAuthMiddleware,
	auditLog middleware.AuditLogMiddleware,
	settingService *service.SettingService,
	panelRateLimiter *middleware.PanelRateLimiter,
) {
	authenticated := v1.Group("")
	authenticated.Use(gin.HandlerFunc(jwtAuth))
	authenticated.Use(middleware.BackendModeUserGuard(settingService))
	// 面板全局按用户限流：防止单个账号高频刷接口打爆数据库
	authenticated.Use(panelRateLimiter.Global())
	// 用户管理面变更类操作入审计（含 TOTP 启用/禁用、step-up 验证、密码修改等安全事件）
	authenticated.Use(gin.HandlerFunc(auditLog))
	{
		if h.Game != nil {
			game := authenticated.Group("/game")
			game.Use(panelRateLimiter.Heavy())
			game.GET("/ranking", h.Game.Ranking)
			game.GET("/points/:action", h.Game.Points)
			game.POST("/points/:action", h.Game.Points)
			game.GET("/lottery/state", h.Game.LotteryState)
			game.POST("/lottery/draw", h.Game.LotteryDraw)
			game.GET("/lottery/history", h.Game.LotteryHistory)
			game.GET("/lottery/winners", h.Game.LotteryWinners)
			game.GET("/engagement", h.Game.Engagement)
			game.POST("/engagement/practice", h.Game.SubmitPracticeScore)
			game.POST("/engagement/boss-egg", h.Game.ClaimBossEgg)
			game.POST("/engagement/kudos", h.Game.SendKudos)
			game.POST("/points/redeem", h.Game.RedeemPoints)
		}
		if h.Ticket != nil {
			tickets := authenticated.Group("/tickets")
			{
				tickets.GET("", h.Ticket.ListMyTickets)
				tickets.GET("/unread-count", h.Ticket.GetMyUnreadCount)
				tickets.GET("/invoiceable-orders", h.Ticket.ListInvoiceableOrders)
				tickets.POST("/invoice-profiles", h.Ticket.SaveInvoiceProfile)
				tickets.DELETE("/invoice-profiles/:profile_id", h.Ticket.DeleteInvoiceProfile)
				tickets.POST("", h.Ticket.CreateMyTicket)
				tickets.POST("/attachments", h.Ticket.UploadScreenshot)
				tickets.GET("/attachments/:attachment_id", h.Ticket.DownloadAttachment)
				tickets.GET("/:id", h.Ticket.GetMyTicket)
				tickets.POST("/:id/replies", h.Ticket.ReplyMyTicket)
				tickets.POST("/:id/close", h.Ticket.CloseMyTicket)
				tickets.GET("/:id/attachments/:attachment_id", h.Ticket.DownloadAttachment)
			}
		}
		if h.Team != nil {
			teams := authenticated.Group("/teams")
			{
				teams.GET("/apply/qualification", h.Team.GetQualification)
				teams.POST("/apply", h.Team.SubmitApplication)
				teams.POST("/join", h.Team.JoinByInviteCode)
				teams.GET("/invitations", h.Team.ListMyInvitations)
				teams.GET("", h.Team.ListMyTeams)
				teams.GET("/:id", h.Team.GetWorkspace)
				teams.POST("/:id/invitations/accept", h.Team.AcceptInvitation)
				teams.POST("/:id/invitations/decline", h.Team.DeclineInvitation)
				teams.PUT("/:id", h.Team.UpdateTeamSettings)
				teams.POST("/:id/invite-code", h.Team.RegenerateInviteCode)
				teams.POST("/:id/members", h.Team.AddMember)
				teams.PUT("/:id/members/:user_id", h.Team.UpdateMember)
				teams.DELETE("/:id/members/:user_id", h.Team.RemoveMember)
				teams.POST("/:id/keys", h.Team.CreateTeamKey)
				teams.DELETE("/:id/keys/:key_id", h.Team.DeleteTeamKey)
				teams.GET("/:id/usage/export", h.Team.ExportUsageCSV)
			}
		}
		// 用户接口
		user := authenticated.Group("/user")
		{
			user.GET("/profile", h.User.GetProfile)
			user.GET("/membership", h.Usage.Membership)
			user.GET("/points", h.Usage.PointsAccount)
			user.POST("/points", h.Usage.PointsAccount)
			user.POST("/points/:action", h.Usage.PointsAccount)
			user.GET("/points/redeem-items", h.Usage.PointsRedeemCatalog)
			user.POST("/points/redeem", h.Usage.PointsRedeem)
			user.GET("/points-bindings", h.Usage.PointsBindings)
			user.POST("/points-bindings/code", h.Usage.PointsBindings)
			user.DELETE("/points-bindings", h.Usage.PointsBindings)
			if h.MCPOAuth != nil {
				user.GET("/mcp/config", h.MCPOAuth.ConnectionConfig)
				user.GET("/mcp/grants", h.MCPOAuth.ListGrants)
				user.DELETE("/mcp/grants/:id", h.MCPOAuth.RevokeGrant)
				user.GET("/mcp/authorize", h.MCPOAuth.Preview)
				user.POST("/mcp/authorize", h.MCPOAuth.Decide)
			}
			user.PUT("/password", h.User.ChangePassword)
			user.PUT("", h.User.UpdateProfile)
			user.GET("/aff", h.User.GetAffiliate)
			user.GET("/aff/rebates", h.User.ListAffiliateRebates)
			user.POST("/aff/transfer", h.User.TransferAffiliateQuota)
			user.POST("/account-bindings/email/send-code", h.User.SendEmailBindingCode)
			user.POST("/account-bindings/email", h.User.BindEmailIdentity)
			user.DELETE("/account-bindings/:provider", h.User.UnbindIdentity)
			user.POST("/auth-identities/bind/start", h.User.StartIdentityBinding)
			user.GET("/api-keys/:id/usage/daily", panelRateLimiter.Heavy(), h.Usage.GetMyAPIKeyDailyUsage)
			user.GET("/platform-quotas", h.User.GetMyPlatformQuotas)
			user.GET("/ip-whitelist", h.User.GetMyIPWhitelist)
			user.POST("/ip-whitelist", h.User.SubmitMyIPWhitelist)
			user.DELETE("/ip-whitelist/:id", h.User.DeleteMyIPWhitelist)
			if h.Subsite != nil {
				user.GET("/subsite-application/status", h.Subsite.GetMyApplicationStatus)
				user.POST("/subsite-application", h.Subsite.SubmitApplication)
			}
			if h.SubsiteSelfOperated != nil {
				user.GET("/subsite-bonus/wallets", h.SubsiteSelfOperated.ListMyBonusWallets)
				user.GET("/subsite-bonus/ledger", h.SubsiteSelfOperated.ListMyBonusLedger)
			}

			// 通知邮箱管理
			notifyEmail := user.Group("/notify-email")
			{
				notifyEmail.POST("/send-code", h.User.SendNotifyEmailCode)
				notifyEmail.POST("/verify", h.User.VerifyNotifyEmail)
				notifyEmail.PUT("/toggle", h.User.ToggleNotifyEmail)
				notifyEmail.DELETE("", h.User.RemoveNotifyEmail)
			}

			// TOTP 双因素认证
			totp := user.Group("/totp")
			{
				totp.GET("/status", h.Totp.GetStatus)
				totp.GET("/verification-method", h.Totp.GetVerificationMethod)
				totp.POST("/send-code", h.Totp.SendVerifyCode)
				totp.POST("/setup", h.Totp.InitiateSetup)
				totp.POST("/enable", h.Totp.Enable)
				totp.POST("/disable", h.Totp.Disable)
				// 敏感操作二次验证：授予当前会话一段时间的 step-up 权限
				totp.POST("/step-up", h.Totp.StepUp)
			}

			passkeys := user.Group("/passkeys")
			{
				passkeys.GET("", h.Passkey.List)
				passkeys.POST("/register/begin", h.Passkey.BeginRegistration)
				passkeys.POST("/register/finish", h.Passkey.FinishRegistration)
				passkeys.PATCH("/:id", h.Passkey.Rename)
				passkeys.DELETE("/:id", h.Passkey.Delete)
			}

			if h.PersonalAPIKey != nil {
				personalKeys := user.Group("/personal-keys")
				{
					personalKeys.GET("", h.PersonalAPIKey.List)
					personalKeys.POST("", h.PersonalAPIKey.Create)
					personalKeys.PATCH("/:id", h.PersonalAPIKey.Update)
					personalKeys.DELETE("/:id", h.PersonalAPIKey.Revoke)
				}
			}
		}

		// API Key管理
		keys := authenticated.Group("/keys")
		{
			keys.GET("", h.APIKey.List)
			keys.GET("/:id", h.APIKey.GetByID)
			keys.POST("", h.APIKey.Create)
			keys.PUT("/:id", h.APIKey.Update)
			keys.DELETE("/:id", h.APIKey.Delete)
		}

		// 用户可用分组（非管理员接口）
		groups := authenticated.Group("/groups")
		{
			groups.GET("/available", h.APIKey.GetAvailableGroups)
			groups.GET("/rates", h.APIKey.GetUserGroupRates)
		}

		// 用户可用渠道（非管理员接口）
		channels := authenticated.Group("/channels")
		{
			channels.GET("/available", h.AvailableChannel.List)
		}

		// 使用记录（聚合统计属重查询，叠加更严格的按用户限流）
		usage := authenticated.Group("/usage")
		usage.Use(panelRateLimiter.Heavy())
		{
			usage.GET("", h.Usage.List)
			usage.GET("/errors", h.Usage.ListErrors)
			usage.GET("/errors/:id", h.Usage.GetErrorDetail)
			usage.GET("/:id", h.Usage.GetByID)
			usage.GET("/stats", h.Usage.Stats)
			// User dashboard endpoints
			usage.GET("/dashboard/stats", h.Usage.DashboardStats)
			usage.GET("/dashboard/trend", h.Usage.DashboardTrend)
			usage.GET("/dashboard/models", h.Usage.DashboardModels)
			usage.GET("/dashboard/snapshot-v2", h.Usage.DashboardSnapshotV2)
			usage.POST("/dashboard/api-keys-usage", h.Usage.DashboardAPIKeysUsage)
		}

		// 公告（用户可见）
		announcements := authenticated.Group("/announcements")
		{
			announcements.GET("", h.Announcement.List)
			announcements.POST("/:id/read", h.Announcement.MarkRead)
		}

		// 卡密兑换
		redeem := authenticated.Group("/redeem")
		{
			redeem.POST("", h.Redeem.Redeem)
			redeem.GET("/history", h.Redeem.GetHistory)
		}

		// 用户订阅
		subscriptions := authenticated.Group("/subscriptions")
		{
			subscriptions.GET("", h.Subscription.List)
			subscriptions.GET("/active", h.Subscription.GetActive)
			subscriptions.GET("/progress", h.Subscription.GetProgress)
			subscriptions.GET("/summary", h.Subscription.GetSummary)
		}

		// 渠道监控（用户只读）
		monitors := authenticated.Group("/channel-monitors")
		{
			monitors.GET("", h.ChannelMonitor.List)
			monitors.GET("/:id/status", h.ChannelMonitor.GetStatus)
		}

		// V2 passive views require feature on + mode=v2.
		monitorV2 := authenticated.Group("/channel-monitor-v2")
		monitorV2.Use(panelRateLimiter.Heavy())
		monitorV2.Use(channelMonitorModeV2Guard(settingService))
		{
			monitorV2.GET("/dimensions", h.ChannelMonitorV2.Dimensions)
			monitorV2.GET("/snapshot", h.ChannelMonitorV2.Snapshot)
			monitorV2.GET("/models", h.ChannelMonitorV2.Models)
			monitorV2.GET("/matrix", h.ChannelMonitorV2.Matrix)
			monitorV2.GET("/errors", h.ChannelMonitorV2.Errors)
			monitorV2.GET("/users", h.ChannelMonitorV2.Users)
		}
	}

	// 公开只读渠道监控 V2（供未登录游客直达 /monitor 查看实时状态；
	// 强制 IP 限流 + 重查询限流 + BackendMode 拦截 + 仅公开非专属分组，绝不暴露 /errors 与 /users）
	if h.ChannelMonitorV2 != nil {
		publicMonitorV2 := v1.Group("/public/channel-monitor-v2")
		if panelRateLimiter != nil {
			publicMonitorV2.Use(panelRateLimiter.PublicIP())
			publicMonitorV2.Use(panelRateLimiter.Heavy())
		}
		publicMonitorV2.Use(middleware.BackendModeUserGuard(settingService))
		publicMonitorV2.Use(channelMonitorModeV2Guard(settingService))
		{
			publicMonitorV2.GET("/dimensions", h.ChannelMonitorV2.PublicDimensions)
			publicMonitorV2.GET("/snapshot", h.ChannelMonitorV2.PublicSnapshot)
			publicMonitorV2.GET("/models", h.ChannelMonitorV2.PublicModels)
			publicMonitorV2.GET("/matrix", h.ChannelMonitorV2.PublicMatrix)
			publicMonitorV2.GET("/groups", h.ChannelMonitorV2.PublicGroups)
		}
	}
}
