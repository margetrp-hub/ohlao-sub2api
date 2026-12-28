package routes

import (
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

// RegisterSubsiteAdminRoutes mounts the Subsite Owner Workspace (/api/v1/subsite-admin/*).
func RegisterSubsiteAdminRoutes(
	v1 *gin.RouterGroup,
	h *handler.Handlers,
	jwtAuth middleware.JWTAuthMiddleware,
	auditLog middleware.AuditLogMiddleware,
	subsiteOwnerAuth middleware.SubsiteOwnerAuthMiddleware,
	panelRateLimiter *middleware.PanelRateLimiter,
) {
	if h == nil || h.SubsiteAdmin == nil {
		return
	}

	group := v1.Group("/subsite-admin")
	group.Use(gin.HandlerFunc(jwtAuth))
	if panelRateLimiter != nil {
		group.Use(panelRateLimiter.Global())
	}
	if auditLog != nil {
		group.Use(gin.HandlerFunc(auditLog))
	}
	group.Use(gin.HandlerFunc(subsiteOwnerAuth))
	{
		group.GET("/overview", h.SubsiteAdmin.GetOverview)
		group.PUT("/brand", h.SubsiteAdmin.UpdateBranding)
		group.POST("/brand/login-media", h.SubsiteAdmin.UploadLoginMedia)
		group.DELETE("/brand/login-media", h.SubsiteAdmin.DeleteLoginMedia)

		group.PUT("/smtp", h.SubsiteAdmin.UpdateSMTP)
		group.POST("/smtp/test-connection", h.SubsiteAdmin.TestSMTPConnection)
		group.POST("/smtp/send-test-email", h.SubsiteAdmin.SendTestEmail)

		group.POST("/domains", h.SubsiteAdmin.AddDomain)
		group.POST("/domains/:id/verify-dns", h.SubsiteAdmin.VerifyDomainDNS)
		group.POST("/domains/:id/check-cname", h.SubsiteAdmin.CheckDomainCNAME)
		group.POST("/domains/:id/check-https", h.SubsiteAdmin.CheckDomainHTTPS)
		group.POST("/domains/:id/primary", h.SubsiteAdmin.SetPrimaryDomain)
		group.DELETE("/domains/:id", h.SubsiteAdmin.DeleteDomain)

		group.GET("/groups", h.SubsiteAdmin.ListGroups)
		group.PUT("/groups/auto-sync-rule", h.SubsiteAdmin.UpdateGroupAutoSyncRule)
		group.PUT("/groups/:group_id", h.SubsiteAdmin.UpsertGroup)
		group.POST("/groups/batch", h.SubsiteAdmin.BatchUpsertGroups)

		group.GET("/users", h.SubsiteAdmin.ListUsers)
		group.PUT("/users/:id/status", h.SubsiteAdmin.UpdateUserStatus)
		group.GET("/users/:id/group-rates", h.SubsiteAdmin.ListUserGroupRates)
		group.PUT("/users/:id/group-rates/:group_id", h.SubsiteAdmin.SetUserGroupRate)
		group.DELETE("/users/:id/group-rates/:group_id", h.SubsiteAdmin.DeleteUserGroupRate)
		group.POST("/users/:id/transfer-balance", h.SubsiteAdmin.TransferBalanceToUser)
		group.GET("/users/:id/reclaimable", h.SubsiteAdmin.GetUserReclaimable)
		group.POST("/users/:id/reclaim-balance", h.SubsiteAdmin.ReclaimUserBalance)
		group.POST("/users/:id/reclaim-bonus", h.SubsiteAdmin.ReclaimUserBonus)

		group.GET("/announcements", h.SubsiteAdmin.ListAnnouncements)
		group.POST("/announcements", h.SubsiteAdmin.CreateAnnouncement)
		group.PUT("/announcements/:id", h.SubsiteAdmin.UpdateAnnouncement)
		group.DELETE("/announcements/:id", h.SubsiteAdmin.DeleteAnnouncement)

		group.GET("/redeem-codes", h.SubsiteAdmin.ListRedeemCodes)
		group.POST("/redeem-codes", h.SubsiteAdmin.IssueRedeemCodes)
		group.POST("/redeem-codes/:id/revoke", h.SubsiteAdmin.RevokeRedeemCode)

		group.GET("/orders", h.SubsiteAdmin.ListOrders)
		group.POST("/orders/:id/refund-review", h.SubsiteAdmin.ReviewOrderRefund)

		group.GET("/commission-ledger", h.SubsiteAdmin.ListCommissionLedger)
		group.POST("/commission/thaw", h.SubsiteAdmin.ThawDueCommissions)
		group.POST("/commission/transfer-to-balance", h.SubsiteAdmin.TransferCommissionToBalance)
		group.GET("/usage-summary", h.SubsiteAdmin.GetUsageSummary)

		group.GET("/audit-logs", h.SubsiteAdmin.ListAuditLogs)

		if h.SubsiteSelfOperated != nil {
			selfOp := group.Group("/self-operated")
			{
				selfOp.GET("/overview", h.SubsiteSelfOperated.GetOwnerOverview)

				selfOp.GET("/accounts", h.SubsiteSelfOperated.ListOwnerAccounts)
				selfOp.POST("/accounts", h.SubsiteSelfOperated.CreateOwnerAccount)
				selfOp.PUT("/accounts/:id", h.SubsiteSelfOperated.UpdateOwnerAccount)
				selfOp.DELETE("/accounts/:id", h.SubsiteSelfOperated.DeleteOwnerAccount)

				selfOp.GET("/groups", h.SubsiteSelfOperated.ListOwnerGroups)
				selfOp.POST("/groups", h.SubsiteSelfOperated.CreateOwnerGroup)
				selfOp.PUT("/groups/:id", h.SubsiteSelfOperated.UpdateOwnerGroup)
				selfOp.DELETE("/groups/:id", h.SubsiteSelfOperated.DeleteOwnerGroup)
				selfOp.PUT("/groups/:id/accounts", h.SubsiteSelfOperated.BindOwnerGroupAccounts)

				selfOp.GET("/bonus-codes", h.SubsiteSelfOperated.ListOwnerBonusCodes)
				selfOp.POST("/bonus-codes", h.SubsiteSelfOperated.IssueOwnerBonusCodes)
				selfOp.POST("/bonus-codes/:id/revoke", h.SubsiteSelfOperated.RevokeOwnerBonusCode)
			}
		}

		if h.Ticket != nil {
			subTickets := group.Group("/tickets")
			{
				subTickets.GET("", h.Ticket.ListSubsiteTickets)
				subTickets.GET("/:id", h.Ticket.GetSubsiteTicket)
				subTickets.POST("/:id/replies", h.Ticket.ReplySubsiteTicket)
				subTickets.PUT("/:id/status", h.Ticket.UpdateSubsiteTicketStatus)
				subTickets.POST("/:id/escalate", h.Ticket.EscalateSubsiteTicket)
				subTickets.GET("/:id/attachments/:attachment_id", h.Ticket.DownloadSubsiteAttachment)
			}
		}
	}
}
