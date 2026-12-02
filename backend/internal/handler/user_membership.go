package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func (h *UsageHandler) Membership(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "User not authenticated")
		return
	}
	membership, err := h.usageService.GetUserMembership(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, membership)
}

func (h *UsageHandler) GetMembershipSettings(c *gin.Context) {
	tiers, err := h.usageService.GetMembershipTiers(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"tiers": tiers})
}

func (h *UsageHandler) SaveMembershipSettings(c *gin.Context) {
	var input struct {
		Tiers []service.MembershipTier `json:"tiers" binding:"required"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.BadRequest(c, "Invalid membership settings")
		return
	}
	if err := h.usageService.SaveMembershipTiers(c.Request.Context(), input.Tiers); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"tiers": input.Tiers})
}
