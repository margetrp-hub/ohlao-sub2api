package handler

import (
	"io"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// TicketHandler 处理终端用户工单、截图上传下载及分站长工单台接口。
type TicketHandler struct {
	ticketService *service.TicketService
}

func NewTicketHandler(ticketService *service.TicketService) *TicketHandler {
	return &TicketHandler{ticketService: ticketService}
}

type createTicketInvoiceRequest struct {
	InvoiceType    string  `json:"invoice_type"`
	Title          string  `json:"title"`
	TaxID          string  `json:"tax_id"`
	ReceiveEmail   string  `json:"receive_email"`
	BankName       string  `json:"bank_name"`
	BankAccount    string  `json:"bank_account"`
	CompanyAddress string  `json:"company_address"`
	CompanyPhone   string  `json:"company_phone"`
	Remark         string  `json:"remark"`
	FeeAmount      float64 `json:"fee_amount"`
	SaveProfile    bool    `json:"save_profile"`
	OrderIDs       []int64 `json:"order_ids"`
}

type saveInvoiceProfileRequest struct {
	ID             int64  `json:"id"`
	InvoiceType    string `json:"invoice_type" binding:"required"`
	Title          string `json:"title" binding:"required"`
	TaxID          string `json:"tax_id"`
	ReceiveEmail   string `json:"receive_email" binding:"required"`
	BankName       string `json:"bank_name"`
	BankAccount    string `json:"bank_account"`
	CompanyAddress string `json:"company_address"`
	CompanyPhone   string `json:"company_phone"`
	IsDefault      bool   `json:"is_default"`
}

type createTicketRequest struct {
	Subject          string                      `json:"subject"`
	Category         string                      `json:"category"`
	Priority         string                      `json:"priority"`
	Body             string                      `json:"body"`
	RelatedOrderNo   string                      `json:"related_order_no"`
	RelatedRequestID string                      `json:"related_request_id"`
	AttachmentIDs    []int64                     `json:"attachment_ids"`
	Invoice          *createTicketInvoiceRequest `json:"invoice"`
}

type ticketReplyRequest struct {
	Body           string  `json:"body"`
	IsInternalNote bool    `json:"is_internal_note"`
	AttachmentIDs  []int64 `json:"attachment_ids"`
	NextStatus     string  `json:"next_status"`
}

type updateTicketStatusRequest struct {
	Status string `json:"status" binding:"required"`
}

type escalateTicketRequest struct {
	Note string `json:"note"`
}

func parsePositiveIDParam(c *gin.Context, paramName string) (int64, bool) {
	v, err := strconv.ParseInt(strings.TrimSpace(c.Param(paramName)), 10, 64)
	if err != nil || v <= 0 {
		response.BadRequest(c, "Invalid "+paramName)
		return 0, false
	}
	return v, true
}

// ListMyTickets GET /api/v1/tickets
func (h *TicketHandler) ListMyTickets(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	items, pg, err := h.ticketService.ListUserTickets(c.Request.Context(), subject.UserID, service.TicketListFilter{
		Status:   strings.TrimSpace(c.Query("status")),
		Category: strings.TrimSpace(c.Query("category")),
		Search:   strings.TrimSpace(c.Query("search")),
		Params:   pagination.PaginationParams{Page: page, PageSize: pageSize},
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Paginated(c, items, pg.Total, pg.Page, pg.PageSize)
}

// GetMyUnreadCount GET /api/v1/tickets/unread-count
func (h *TicketHandler) GetMyUnreadCount(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	cnt, err := h.ticketService.CountUserUnreadTickets(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"unread_count": cnt})
}

// ListInvoiceableOrders GET /api/v1/tickets/invoiceable-orders
func (h *TicketHandler) ListInvoiceableOrders(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	res, err := h.ticketService.ListUserInvoiceableOrders(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, res)
}

// SaveInvoiceProfile POST /api/v1/tickets/invoice-profiles
func (h *TicketHandler) SaveInvoiceProfile(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	var req saveInvoiceProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	saved, err := h.ticketService.SaveUserInvoiceProfile(c.Request.Context(), subject.UserID, service.InvoiceProfile{
		ID:             req.ID,
		InvoiceType:    req.InvoiceType,
		Title:          req.Title,
		TaxID:          req.TaxID,
		ReceiveEmail:   req.ReceiveEmail,
		BankName:       req.BankName,
		BankAccount:    req.BankAccount,
		CompanyAddress: req.CompanyAddress,
		CompanyPhone:   req.CompanyPhone,
		IsDefault:      req.IsDefault,
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, saved)
}

// DeleteInvoiceProfile DELETE /api/v1/tickets/invoice-profiles/:profile_id
func (h *TicketHandler) DeleteInvoiceProfile(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	pid, ok := parsePositiveIDParam(c, "profile_id")
	if !ok {
		return
	}
	if err := h.ticketService.DeleteUserInvoiceProfile(c.Request.Context(), subject.UserID, pid); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"deleted": true})
}

// CreateMyTicket POST /api/v1/tickets
func (h *TicketHandler) CreateMyTicket(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	var req createTicketRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	var invoiceInput *service.CreateTicketInvoiceInput
	if req.Invoice != nil {
		invoiceInput = &service.CreateTicketInvoiceInput{
			InvoiceType:    req.Invoice.InvoiceType,
			Title:          req.Invoice.Title,
			TaxID:          req.Invoice.TaxID,
			ReceiveEmail:   req.Invoice.ReceiveEmail,
			BankName:       req.Invoice.BankName,
			BankAccount:    req.Invoice.BankAccount,
			CompanyAddress: req.Invoice.CompanyAddress,
			CompanyPhone:   req.Invoice.CompanyPhone,
			Remark:         req.Invoice.Remark,
			FeeAmount:      req.Invoice.FeeAmount,
			SaveProfile:    req.Invoice.SaveProfile,
			OrderIDs:       req.Invoice.OrderIDs,
		}
	}
	created, err := h.ticketService.CreateUserTicket(c.Request.Context(), service.CreateTicketInput{
		UserID:           subject.UserID,
		Subject:          req.Subject,
		Category:         req.Category,
		Priority:         req.Priority,
		Body:             req.Body,
		RelatedOrderNo:   req.RelatedOrderNo,
		RelatedRequestID: req.RelatedRequestID,
		AttachmentIDs:    req.AttachmentIDs,
		Invoice:          invoiceInput,
	})
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, created)
}

// GetMyTicket GET /api/v1/tickets/:id
func (h *TicketHandler) GetMyTicket(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	ticket, err := h.ticketService.GetUserTicket(c.Request.Context(), subject.UserID, ticketID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, ticket)
}

// ReplyMyTicket POST /api/v1/tickets/:id/replies
func (h *TicketHandler) ReplyMyTicket(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req ticketReplyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	msg, err := h.ticketService.ReplyAsUser(c.Request.Context(), subject.UserID, ticketID, req.Body, req.AttachmentIDs)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, msg)
}

// CloseMyTicket POST /api/v1/tickets/:id/close
func (h *TicketHandler) CloseMyTicket(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	ticket, err := h.ticketService.CloseAsUser(c.Request.Context(), subject.UserID, ticketID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, ticket)
}

// UploadScreenshot POST /api/v1/tickets/attachments
func (h *TicketHandler) UploadScreenshot(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, service.TicketMaxAttachmentBytes+1024*1024)
	file, header, err := c.Request.FormFile("file")
	if err != nil {
		response.BadRequest(c, "Missing or oversized attachment file")
		return
	}
	defer func() { _ = file.Close() }()

	data, err := io.ReadAll(io.LimitReader(file, service.TicketMaxAttachmentBytes+1))
	if err != nil || len(data) > service.TicketMaxAttachmentBytes {
		response.ErrorFrom(c, service.ErrTicketAttachmentInvalid)
		return
	}
	att, err := h.ticketService.UploadScreenshot(c.Request.Context(), subject.UserID, header.Filename, data)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, att)
}

// DownloadAttachment GET /api/v1/tickets/attachments/:attachment_id and /api/v1/tickets/:id/attachments/:attachment_id
func (h *TicketHandler) DownloadAttachment(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	attID, ok := parsePositiveIDParam(c, "attachment_id")
	if !ok {
		return
	}
	var expectedTicketID int64
	if rawTID := strings.TrimSpace(c.Param("id")); rawTID != "" {
		tid, ok := parsePositiveIDParam(c, "id")
		if !ok {
			return
		}
		expectedTicketID = tid
	}
	var ownedSubsiteID int64
	if subsite, ok := middleware2.GetOwnedSubsiteFromContext(c); ok && subsite != nil {
		ownedSubsiteID = subsite.ID
	}
	role, _ := middleware2.GetUserRoleFromContext(c)
	isAdmin := strings.EqualFold(role, service.RoleAdmin)

	att, fullPath, err := h.ticketService.OpenAttachment(c.Request.Context(), subject.UserID, isAdmin, ownedSubsiteID, expectedTicketID, attID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	serveTicketAttachment(c, att, fullPath)
}

func serveTicketAttachment(c *gin.Context, att *service.TicketAttachment, fullPath string) {
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, max-age=86400")
	c.Header("Content-Security-Policy", "default-src 'none'; sandbox")
	c.Header("Content-Type", att.MimeType)
	if att.MimeType == "application/pdf" {
		safeName := strings.NewReplacer("\r", "", "\n", "", "\x00", "").Replace(filepath.Base(strings.TrimSpace(att.OriginalFilename)))
		if safeName == "" || safeName == "." || safeName == ".." {
			safeName = "attachment.pdf"
		}
		if disp := mime.FormatMediaType("inline", map[string]string{"filename": safeName}); disp != "" {
			c.Header("Content-Disposition", disp)
		}
	}
	c.File(fullPath)
}

// --- Subsite Owner Endpoints (/api/v1/subsite-admin/tickets/*) ---

// ListSubsiteTickets GET /api/v1/subsite-admin/tickets
func (h *TicketHandler) ListSubsiteTickets(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	page, pageSize := response.ParsePagination(c)
	unreadRaw := strings.TrimSpace(c.Query("unread"))
	items, summary, pg, err := h.ticketService.ListSubsiteTickets(c.Request.Context(), subsite.ID, service.TicketListFilter{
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

// GetSubsiteTicket GET /api/v1/subsite-admin/tickets/:id
func (h *TicketHandler) GetSubsiteTicket(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	ticket, err := h.ticketService.GetSubsiteTicket(c.Request.Context(), subsite.ID, ticketID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, ticket)
}

// ReplySubsiteTicket POST /api/v1/subsite-admin/tickets/:id/replies
func (h *TicketHandler) ReplySubsiteTicket(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req ticketReplyRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	msg, err := h.ticketService.ReplyAsSubsiteOwner(
		c.Request.Context(), subsite.ID, actorID, ticketID,
		req.Body, req.IsInternalNote, req.AttachmentIDs, req.NextStatus,
	)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, msg)
}

// UpdateSubsiteTicketStatus PUT /api/v1/subsite-admin/tickets/:id/status
func (h *TicketHandler) UpdateSubsiteTicketStatus(c *gin.Context) {
	subsite, _, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req updateTicketStatusRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	updated, err := h.ticketService.UpdateSubsiteTicketStatus(c.Request.Context(), subsite.ID, ticketID, req.Status)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// EscalateSubsiteTicket POST /api/v1/subsite-admin/tickets/:id/escalate
func (h *TicketHandler) EscalateSubsiteTicket(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	var req escalateTicketRequest
	_ = c.ShouldBindJSON(&req)
	updated, err := h.ticketService.EscalateToAdmin(c.Request.Context(), subsite.ID, actorID, ticketID, req.Note)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, updated)
}

// DownloadSubsiteAttachment GET /api/v1/subsite-admin/tickets/:id/attachments/:attachment_id
func (h *TicketHandler) DownloadSubsiteAttachment(c *gin.Context) {
	subsite, actorID, ok := requireOwnedSubsiteContext(c)
	if !ok {
		return
	}
	ticketID, ok := parsePositiveIDParam(c, "id")
	if !ok {
		return
	}
	attID, ok := parsePositiveIDParam(c, "attachment_id")
	if !ok {
		return
	}
	role, _ := middleware2.GetUserRoleFromContext(c)
	isAdmin := strings.EqualFold(role, service.RoleAdmin)
	att, fullPath, err := h.ticketService.OpenAttachment(c.Request.Context(), actorID, isAdmin, subsite.ID, ticketID, attID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	serveTicketAttachment(c, att, fullPath)
}
