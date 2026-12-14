package middleware

import (
	"errors"
	"net/http"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

const (
	ContextKeyOwnedSubsite   ContextKey = "owned_subsite"
	ContextKeyOwnedSubsiteID ContextKey = "owned_subsite_id"
)

// SubsiteOwnerAuthMiddleware 强类型分站长工作台鉴权中间件
type SubsiteOwnerAuthMiddleware gin.HandlerFunc

// NewSubsiteOwnerAuthMiddleware 创建分站长工作台鉴权中间件
func NewSubsiteOwnerAuthMiddleware(subsiteSvc *service.SubsiteService) SubsiteOwnerAuthMiddleware {
	return SubsiteOwnerAuthMiddleware(SubsiteOwnerAuth(subsiteSvc))
}

// SubsiteOwnerAuth ensures the authenticated user owns a subsite workspace.
// Closed subsites are blocked from all workspace endpoints; non-active subsites
// (e.g. suspended) allow read-only GET inspection but block mutations.
func SubsiteOwnerAuth(subsiteSvc *service.SubsiteService) gin.HandlerFunc {
	return func(c *gin.Context) {
		if IsPersonalAPIKeyAuth(c) {
			AbortWithError(c, http.StatusForbidden, "SUBSITE_JWT_ONLY", "Personal API keys cannot access subsite workspace")
			return
		}
		if subsiteSvc == nil {
			AbortWithError(c, http.StatusServiceUnavailable, "SUBSITE_UNAVAILABLE", "Subsite service is unavailable")
			return
		}
		subject, ok := GetAuthSubjectFromContext(c)
		if !ok || subject.UserID <= 0 {
			AbortWithError(c, http.StatusUnauthorized, "UNAUTHORIZED", "User not found in context")
			return
		}

		subsite, err := subsiteSvc.GetOwnerSubsite(c.Request.Context(), subject.UserID)
		if err != nil {
			// 非分站长（没有自己的分站）属于正常的无权限场景，应按 403 处理，
			// 而不是 500；仅真正的查询故障才返回 500。
			if errors.Is(err, service.ErrSubsiteNotFound) {
				AbortWithError(c, http.StatusForbidden, "SUBSITE_OWNER_REQUIRED", "Subsite owner access required")
				return
			}
			AbortWithError(c, http.StatusInternalServerError, "SUBSITE_LOOKUP_FAILED", "Failed to resolve owned subsite")
			return
		}
		if subsite == nil {
			AbortWithError(c, http.StatusForbidden, "SUBSITE_OWNER_REQUIRED", "Subsite owner access required")
			return
		}
		if subsite.Status == service.SubsiteStatusClosed {
			AbortWithError(c, http.StatusForbidden, "SUBSITE_INACTIVE", "Subsite has been closed")
			return
		}
		if subsite.Status != service.SubsiteStatusActive && isSubsiteMutationMethod(c.Request.Method) {
			AbortWithError(c, http.StatusForbidden, "SUBSITE_INACTIVE", "Subsite is not active for write operations")
			return
		}

		c.Set(string(ContextKeyOwnedSubsite), subsite)
		c.Set(string(ContextKeyOwnedSubsiteID), subsite.ID)
		c.Next()
	}
}

// GetOwnedSubsiteFromContext returns the subsite resolved by SubsiteOwnerAuth.
func GetOwnedSubsiteFromContext(c *gin.Context) (*service.Subsite, bool) {
	if c == nil {
		return nil, false
	}
	val, exists := c.Get(string(ContextKeyOwnedSubsite))
	if !exists {
		return nil, false
	}
	subsite, ok := val.(*service.Subsite)
	return subsite, ok && subsite != nil
}

func isSubsiteMutationMethod(method string) bool {
	switch method {
	case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		return true
	default:
		return false
	}
}
