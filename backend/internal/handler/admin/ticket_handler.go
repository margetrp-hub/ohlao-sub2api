package admin

import (
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// TicketHandler 处理主站超级管理员工单台接口 (/api/v1/admin/tickets/*)。
type TicketHandler struct {
	ticketService *service.TicketService
}

func NewTicketHandler(ticketService *service.TicketService) *TicketHandler {
	return &TicketHandler{ticketService: ticketService}
}

type adminTicketReplyRequest struct {
	Body           string  `json:"body"`
	IsInternalNote bool    `json:"is_internal_note"`
	AttachmentIDs  []int64 `json:"attachment_ids"`
	NextStatus     string  `json:"next_status"`
}

type adminUpdateTicketRequest struct {
	Status   *string `json:"status"`
	Priority *string `json:"priority"`
}

type adminUpdateTicketInvoiceFeeRequest struct {
	FeeAmount float64 `json:"fee_amount"`
}

// List GET /api/v1/admin/tickets
func (h *TicketHandler) List(c *gin.Context) {
	page, pageSize := response.ParsePagination(c)
	unreadRaw := strings.TrimSpace(c.Query("unread"))
	items, summary, pg, err := h.ticketService.ListAdminTickets(c.Request.Context(), service.TicketListFilter{
		Scope:      strings.TrimSpace(c.Query("scope")),
		Status:     strings.TrimSpace(c.Query("status")),
		Category:   strings.TrimSpace(c.Query("category")),
		Priority:   strings.TrimSpace(c.Query("priority")),
		Search:     strings.TrimSpace(c.Query("search")),
		UnreadOnly: unreadRaw == "1" || strings.EqualFold(unreadRaw, "true"),
		Params:     pagination.PaginationParams{Page: page, PageSize: pageSize},
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"items":     items,
		"summary":   summary,
		"total":     pg.Total,
		"page":      pg.Page,
		"page_size": pg.PageSize,
		"pages":     pg.Pages,
	})
}

// Get GET /api/v1/admin/tickets/:id
func (h *TicketHandler) Get(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid id")
		return
	}
	ticket, err := h.ticketService.GetAdminTicket(c.Request.Context(), id)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, ticket)
}

// Reply POST /api/v1/admin/tickets/:id/replies
func (h *TicketHandler) Reply(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid id")
		return
	}
	subject, ok := middleware2.GetAuthSubjectFromContext(c)
	if !ok || subject.UserID <= 0 {
		response.Unauthorized(c, "Admin user not found")
		return
	}
	var req adminTicketReplyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	msg, err := h.ticketService.ReplyAsAdmin(
		c.Request.Context(), subject.UserID, id,
		req.Body, req.IsInternalNote, req.AttachmentIDs, req.NextStatus,
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, msg)
}

// Update PUT /api/v1/admin/tickets/:id/status
func (h *TicketHandler) Update(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid id")
		return
	}
	var req adminUpdateTicketRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	updated, err := h.ticketService.UpdateAdminTicket(c.Request.Context(), id, req.Status, req.Priority)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// UpdateInvoiceFee PUT /api/v1/admin/tickets/:id/invoice-fee
func (h *TicketHandler) UpdateInvoiceFee(c *gin.Context) {
	id, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid id")
		return
	}
	var req adminUpdateTicketInvoiceFeeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	updated, err := h.ticketService.UpdateAdminTicketInvoiceFee(c.Request.Context(), id, req.FeeAmount)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}
