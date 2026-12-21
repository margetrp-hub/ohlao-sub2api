package service

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
)

const (
	TicketCategoryBilling     = "billing"
	TicketCategoryAPIError    = "api_error"
	TicketCategoryAccount     = "account"
	TicketCategorySubsite     = "subsite"
	TicketCategoryInvoice     = "invoice"
	TicketCategoryIPWhitelist = "ip_whitelist"
	TicketCategoryOther       = "other"

	TicketInvoiceItemDefault        = "信息技术服务费"
	TicketInvoiceTypePersonalNormal = "personal_normal"
	TicketInvoiceTypeCompanyNormal  = "company_normal"
	TicketInvoiceTypeCompanySpecial = "company_special"
	TicketMaxInvoiceOrders          = 50
	TicketMaxInvoiceFeeAmount       = 1000000.0

	TicketPriorityLow    = "low"
	TicketPriorityNormal = "normal"
	TicketPriorityHigh   = "high"
	TicketPriorityUrgent = "urgent"

	TicketStatusOpen        = "open"
	TicketStatusInProgress  = "in_progress"
	TicketStatusWaitingUser = "waiting_user"
	TicketStatusResolved    = "resolved"
	TicketStatusClosed      = "closed"

	TicketHandlerScopeAdmin        = "admin"
	TicketHandlerScopeSubsiteOwner = "subsite_owner"

	TicketListScopeActive  = "active"
	TicketListScopeHistory = "history"

	TicketRoleUser         = "user"
	TicketRoleSubsiteOwner = "subsite_owner"
	TicketRoleAdmin        = "admin"
	TicketRoleSystem       = "system"

	TicketMaxAttachmentBytes          = 10 * 1024 * 1024 // 10MB per attachment (images / PDF)
	TicketMaxAttachmentsPerMessage    = 5
	TicketMaxOrphanAttachmentsPerUser = 20
	TicketOrphanAttachmentMaxAge      = 24 * time.Hour
	ticketOrphanCleanupInterval       = 1 * time.Hour
)

var (
	ErrTicketDisabled                = infraerrors.Forbidden("TICKET_DISABLED", "support ticket system is currently disabled")
	ErrTicketNotFound                = infraerrors.NotFound("TICKET_NOT_FOUND", "support ticket not found")
	ErrTicketForbidden               = infraerrors.Forbidden("TICKET_FORBIDDEN", "no permission to access this ticket")
	ErrTicketInvalidInput            = infraerrors.BadRequest("TICKET_INVALID_INPUT", "invalid support ticket input")
	ErrTicketAttachmentInvalid       = infraerrors.BadRequest("TICKET_ATTACHMENT_INVALID", "invalid attachment (only PNG/JPG/WebP/GIF/PDF supported)")
	ErrTicketAttachmentMissing       = infraerrors.NotFound("TICKET_ATTACHMENT_NOT_FOUND", "ticket attachment not found")
	ErrTicketAttachmentLimitExceeded = infraerrors.BadRequest("TICKET_ATTACHMENT_LIMIT", "too many pending unattached files")
	ErrTicketClosed                  = infraerrors.BadRequest("TICKET_CLOSED", "closed ticket cannot be modified")
	ErrTicketAlreadyEscalated        = infraerrors.BadRequest("TICKET_ALREADY_ESCALATED", "ticket has already been escalated to platform admin")
	ErrTicketInvoiceOrderInvalid     = infraerrors.BadRequest("TICKET_INVOICE_ORDER_INVALID", "invalid or non-invoiceable payment order")
	ErrTicketInvoiceAlreadyApplied   = infraerrors.Conflict("TICKET_INVOICE_ALREADY_APPLIED", "selected order has already been applied for invoice")
	ErrInvoiceProfileNotFound        = infraerrors.NotFound("INVOICE_PROFILE_NOT_FOUND", "invoice profile not found")
)

type TicketAttachment struct {
	ID                int64     `json:"id"`
	TicketID          *int64    `json:"ticket_id,omitempty"`
	MessageID         *int64    `json:"message_id,omitempty"`
	UploaderUserID    int64     `json:"uploader_user_id"`
	OriginalFilename  string    `json:"original_filename"`
	StorageKey        string    `json:"-"`
	MimeType          string    `json:"mime_type"`
	SizeBytes         int64     `json:"size_bytes"`
	IsInternalNote    bool      `json:"-"`
	MessageSenderRole string    `json:"-"`
	CreatedAt         time.Time `json:"created_at"`
}

type TicketMessage struct {
	ID             int64              `json:"id"`
	TicketID       int64              `json:"ticket_id"`
	SenderUserID   int64              `json:"sender_user_id"`
	SenderRole     string             `json:"sender_role"`
	SenderName     string             `json:"sender_name,omitempty"`
	SenderEmail    string             `json:"sender_email,omitempty"`
	Body           string             `json:"body"`
	IsInternalNote bool               `json:"is_internal_note"`
	Attachments    []TicketAttachment `json:"attachments,omitempty"`
	CreatedAt      time.Time          `json:"created_at"`
}

type SupportTicket struct {
	ID               int64              `json:"id"`
	TicketNo         string             `json:"ticket_no"`
	UserID           int64              `json:"user_id"`
	UserEmail        string             `json:"user_email,omitempty"`
	UserUsername     string             `json:"user_username,omitempty"`
	SubsiteID        *int64             `json:"subsite_id,omitempty"`
	SubsiteName      string             `json:"subsite_name,omitempty"`
	HandlerScope     string             `json:"handler_scope"`
	EscalatedAt      *time.Time         `json:"escalated_at,omitempty"`
	EscalatedBy      *int64             `json:"escalated_by,omitempty"`
	EscalationNote   string             `json:"escalation_note,omitempty"`
	Category         string             `json:"category"`
	Priority         string             `json:"priority"`
	Status           string             `json:"status"`
	Subject          string             `json:"subject"`
	RelatedOrderNo   string             `json:"related_order_no,omitempty"`
	RelatedRequestID string             `json:"related_request_id,omitempty"`
	LastReplyAt      *time.Time         `json:"last_reply_at,omitempty"`
	LastReplyRole    string             `json:"last_reply_role"`
	UserUnread       bool               `json:"user_unread"`
	StaffUnread      bool               `json:"staff_unread"`
	MessageCount     int64              `json:"message_count,omitempty"`
	AttachmentCount  int64              `json:"attachment_count,omitempty"`
	ResolvedAt       *time.Time         `json:"resolved_at,omitempty"`
	ClosedAt         *time.Time         `json:"closed_at,omitempty"`
	CreatedAt        time.Time          `json:"created_at"`
	UpdatedAt        time.Time          `json:"updated_at"`
	Invoice          *TicketInvoiceInfo `json:"invoice,omitempty"`
	Messages         []TicketMessage    `json:"messages,omitempty"`
}

type InvoiceableOrder struct {
	OrderID         int64      `json:"order_id"`
	OrderNo         string     `json:"order_no"`
	OrderType       string     `json:"order_type"`
	PaymentType     string     `json:"payment_type"`
	PayAmount       float64    `json:"pay_amount"`
	InvoiceableAmt  float64    `json:"invoiceable_amount"`
	PaidAt          *time.Time `json:"paid_at,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
	AlreadyInvoiced bool       `json:"already_invoiced"`
	InvoiceTicketNo string     `json:"invoice_ticket_no,omitempty"`
}

type InvoiceProfile struct {
	ID             int64  `json:"id,omitempty"`
	InvoiceType    string `json:"invoice_type"`
	Title          string `json:"title"`
	TaxID          string `json:"tax_id"`
	ReceiveEmail   string `json:"receive_email"`
	BankName       string `json:"bank_name"`
	BankAccount    string `json:"bank_account"`
	CompanyAddress string `json:"company_address"`
	CompanyPhone   string `json:"company_phone"`
	IsDefault      bool   `json:"is_default,omitempty"`
}

type TicketInvoiceOrderItem struct {
	PaymentOrderID int64      `json:"payment_order_id"`
	OrderNo        string     `json:"order_no"`
	OrderType      string     `json:"order_type"`
	PayAmount      float64    `json:"pay_amount"`
	PaidAt         *time.Time `json:"paid_at,omitempty"`
	Status         string     `json:"status"`
}

type TicketInvoiceInfo struct {
	InvoiceType    string                   `json:"invoice_type"`
	ItemName       string                   `json:"item_name"`
	Title          string                   `json:"title"`
	TaxID          string                   `json:"tax_id,omitempty"`
	ReceiveEmail   string                   `json:"receive_email"`
	BankName       string                   `json:"bank_name,omitempty"`
	BankAccount    string                   `json:"bank_account,omitempty"`
	CompanyAddress string                   `json:"company_address,omitempty"`
	CompanyPhone   string                   `json:"company_phone,omitempty"`
	Remark         string                   `json:"remark,omitempty"`
	OrdersAmount   float64                  `json:"orders_amount"`
	FeeAmount      float64                  `json:"fee_amount"`
	TotalAmount    float64                  `json:"total_amount"`
	OrderCount     int                      `json:"order_count"`
	OrderIDs       []int64                  `json:"order_ids,omitempty"`
	Orders         []TicketInvoiceOrderItem `json:"orders,omitempty"`
	CreatedAt      time.Time                `json:"created_at"`
}

type InvoiceableOrdersResult struct {
	Items           []InvoiceableOrder `json:"items"`
	LastProfile     *InvoiceProfile    `json:"last_profile,omitempty"`
	SavedProfiles   []InvoiceProfile   `json:"saved_profiles"`
	DefaultItemName string             `json:"default_item_name"`
}

type CreateTicketInvoiceInput struct {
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

type TicketSummary struct {
	Total       int64 `json:"total"`
	Open        int64 `json:"open"`
	InProgress  int64 `json:"in_progress"`
	WaitingUser int64 `json:"waiting_user"`
	Resolved    int64 `json:"resolved"`
	Closed      int64 `json:"closed"`
	Unread      int64 `json:"unread"`
}

type TicketListFilter struct {
	UserID          int64
	SubsiteID       int64
	Scope           string // "", "all", "active", "admin", "subsite_owner", "history"
	Status          string
	Category        string
	ExcludeCategory string
	Priority        string
	Search          string
	UnreadOnly      bool
	IncludeStats    bool
	Params          pagination.PaginationParams
}

type CreateTicketInput struct {
	UserID           int64
	Subject          string
	Category         string
	Priority         string
	Body             string
	RelatedOrderNo   string
	RelatedRequestID string
	AttachmentIDs    []int64
	Invoice          *CreateTicketInvoiceInput
}

type TicketReplyInput struct {
	TicketID       int64
	SenderUserID   int64
	SenderRole     string
	Body           string
	IsInternalNote bool
	AttachmentIDs  []int64
	NextStatus     string
}

type TicketNotificationTarget struct {
	UserEmail        string
	UserUsername     string
	SubsiteID        *int64
	SubsiteName      string
	SubsiteDomain    string
	SubsiteOwnerMail string
	HandlerScope     string
}

type TicketEmailSender interface {
	SendGuardedEmail(ctx context.Context, category, to, subject, body string) error
}

type TicketRepository interface {
	CreateTicketAtomic(ctx context.Context, ticket *SupportTicket, initialMsg *TicketMessage, attachmentIDs []int64) (*SupportTicket, error)
	GetTicketByID(ctx context.Context, id int64, includeInternalNotes bool) (*SupportTicket, error)
	ListTickets(ctx context.Context, filter TicketListFilter) ([]SupportTicket, *TicketSummary, *pagination.PaginationResult, error)
	CountUserUnread(ctx context.Context, userID int64) (int64, error)
	MarkTicketRead(ctx context.Context, id int64, markUserRead, markStaffRead bool) error
	AddReplyAtomic(ctx context.Context, input TicketReplyInput, setUserUnread, setStaffUnread *bool) (*TicketMessage, error)
	UpdateTicketStatusOrPriority(ctx context.Context, id int64, status, priority *string) (*SupportTicket, error)
	UpdateTicketInvoiceFee(ctx context.Context, ticketID int64, feeAmount float64) (*SupportTicket, error)
	EscalateTicketAtomic(ctx context.Context, id int64, actorUserID int64, note string) (*SupportTicket, error)

	CreateAttachment(ctx context.Context, att *TicketAttachment) (*TicketAttachment, error)
	GetAttachmentByID(ctx context.Context, id int64) (*TicketAttachment, error)
	CountOrphanAttachmentsByUser(ctx context.Context, userID int64) (int64, error)
	DeleteExpiredOrphanAttachments(ctx context.Context, cutoff time.Time, limit int) ([]string, error)
	HasActiveOrIssuedInvoiceForOrder(ctx context.Context, paymentOrderID int64) (bool, string, string, error)
	GetNotificationTargets(ctx context.Context, ticketID int64) (*TicketNotificationTarget, []string, error)
	ListInvoiceableOrders(ctx context.Context, userID int64) ([]InvoiceableOrder, *InvoiceProfile, error)
	ListInvoiceProfiles(ctx context.Context, userID int64) ([]InvoiceProfile, error)
	UpsertInvoiceProfile(ctx context.Context, userID int64, profile InvoiceProfile) (*InvoiceProfile, error)
	DeleteInvoiceProfile(ctx context.Context, userID, profileID int64) error
	GetUserBalance(ctx context.Context, userID int64) (float64, error)
	HasUserPaymentOrderByNo(ctx context.Context, userID int64, orderNo string) (bool, error)
}

type TicketService struct {
	repo        TicketRepository
	settingSvc  *SettingService
	emailSvc    TicketEmailSender
	subsiteSvc  *SubsiteService
	cfg         *config.Config
	storageDir  string
	notifyWG    sync.WaitGroup
	cleanupMu   sync.Mutex
	cleanupStop chan struct{}
	cleanupWG   sync.WaitGroup
}

func NewTicketService(
	repo TicketRepository,
	settingSvc *SettingService,
	emailSvc *EmailService,
	subsiteSvc *SubsiteService,
	cfg *config.Config,
) *TicketService {
	var sender TicketEmailSender
	if emailSvc != nil {
		sender = emailSvc
	}
	return &TicketService{
		repo:       repo,
		settingSvc: settingSvc,
		emailSvc:   sender,
		subsiteSvc: subsiteSvc,
		cfg:        cfg,
		storageDir: resolveTicketStorageDir(),
	}
}

// SetEmailSender overrides the guarded email sender (primarily for deterministic unit testing).
func (s *TicketService) SetEmailSender(sender TicketEmailSender) {
	if s != nil {
		s.emailSvc = sender
	}
}

// SetStorageDir overrides the screenshot root directory (primarily for unit tests).
func (s *TicketService) SetStorageDir(dir string) {
	if s != nil && strings.TrimSpace(dir) != "" {
		s.storageDir = filepath.Clean(dir)
	}
}

// WaitNotifications waits for in-flight async notification goroutines to complete (used in tests).
func (s *TicketService) WaitNotifications() {
	if s != nil {
		s.notifyWG.Wait()
	}
}

func resolveTicketStorageDir() string {
	base := strings.TrimSpace(os.Getenv("DATA_DIR"))
	if base == "" {
		base = "./data"
	}
	return filepath.Clean(filepath.Join(base, "tickets"))
}

func (s *TicketService) IsEnabled(ctx context.Context) bool {
	if s == nil || s.settingSvc == nil {
		return TicketEnabledDefault
	}
	return s.settingSvc.IsTicketEnabled(ctx)
}

// ResolveEffectiveMinBalance 计算当前用户在主站或所属分站下的工单发起最低余额门槛（USD，0 = 不限制）。
// 分站规则独立生效：分站设为 0 即分站不限制，不回退主站全局门槛。
func (s *TicketService) ResolveEffectiveMinBalance(ctx context.Context, subsiteID *int64) float64 {
	if s == nil {
		return 0
	}
	if subsiteID != nil && *subsiteID > 0 && s.subsiteSvc != nil {
		v, err := s.subsiteSvc.GetSubsiteTicketMinBalance(ctx, *subsiteID)
		if err != nil {
			return 0
		}
		if v > 0 {
			return v
		}
		return 0
	}
	if s.settingSvc != nil {
		return s.settingSvc.GetTicketMinBalance(ctx)
	}
	return 0
}

func (s *TicketService) isEmailNotifyEnabled(ctx context.Context) bool {
	if s == nil || s.settingSvc == nil {
		return TicketEmailNotifyEnabledDefault
	}
	return s.settingSvc.IsTicketEmailNotifyEnabled(ctx)
}

func normalizeTicketCategory(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case TicketCategoryBilling, TicketCategoryAPIError, TicketCategoryAccount, TicketCategorySubsite, TicketCategoryInvoice, TicketCategoryIPWhitelist, TicketCategoryOther:
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return TicketCategoryOther
	}
}

func normalizeTicketInvoiceType(raw string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case TicketInvoiceTypePersonalNormal, TicketInvoiceTypeCompanyNormal, TicketInvoiceTypeCompanySpecial:
		return strings.ToLower(strings.TrimSpace(raw)), true
	default:
		return "", false
	}
}

func dedupeOrderIDs(ids []int64) ([]int64, error) {
	if len(ids) == 0 {
		return nil, ErrTicketInvoiceOrderInvalid
	}
	out := make([]int64, 0, len(ids))
	for _, id := range ids {
		if id <= 0 || slices.Contains(out, id) {
			continue
		}
		out = append(out, id)
	}
	if len(out) == 0 || len(out) > TicketMaxInvoiceOrders {
		return nil, ErrTicketInvoiceOrderInvalid
	}
	return out, nil
}

func sanitizeInvoiceProfile(raw InvoiceProfile) (*InvoiceProfile, error) {
	invType, ok := normalizeTicketInvoiceType(raw.InvoiceType)
	if !ok {
		return nil, ErrTicketInvalidInput
	}
	title := SanitizeSubsitePlainText(raw.Title, 200)
	taxID := strings.ToUpper(SanitizeSubsitePlainText(raw.TaxID, 64))
	receiveEmail := SanitizeSubsitePlainText(raw.ReceiveEmail, 255)
	if title == "" || receiveEmail == "" || !strings.Contains(receiveEmail, "@") {
		return nil, ErrTicketInvalidInput
	}
	if invType != TicketInvoiceTypePersonalNormal && taxID == "" {
		return nil, ErrTicketInvalidInput
	}
	if invType == TicketInvoiceTypePersonalNormal {
		taxID = ""
	}
	return &InvoiceProfile{
		InvoiceType:    invType,
		Title:          title,
		TaxID:          taxID,
		ReceiveEmail:   receiveEmail,
		BankName:       SanitizeSubsitePlainText(raw.BankName, 120),
		BankAccount:    SanitizeSubsitePlainText(raw.BankAccount, 80),
		CompanyAddress: SanitizeSubsitePlainText(raw.CompanyAddress, 255),
		CompanyPhone:   SanitizeSubsitePlainText(raw.CompanyPhone, 64),
		IsDefault:      raw.IsDefault,
	}, nil
}

func (s *TicketService) ListUserInvoiceableOrders(ctx context.Context, userID int64) (*InvoiceableOrdersResult, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTicketDisabled
	}
	items, profile, err := s.repo.ListInvoiceableOrders(ctx, userID)
	if err != nil {
		return nil, err
	}
	saved, err := s.repo.ListInvoiceProfiles(ctx, userID)
	if err != nil {
		saved = []InvoiceProfile{}
	}
	if profile == nil && len(saved) > 0 {
		p := saved[0]
		profile = &p
	}
	return &InvoiceableOrdersResult{
		Items:           items,
		LastProfile:     profile,
		SavedProfiles:   saved,
		DefaultItemName: TicketInvoiceItemDefault,
	}, nil
}

func (s *TicketService) SaveUserInvoiceProfile(ctx context.Context, userID int64, input InvoiceProfile) (*InvoiceProfile, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTicketDisabled
	}
	clean, err := sanitizeInvoiceProfile(input)
	if err != nil {
		return nil, err
	}
	return s.repo.UpsertInvoiceProfile(ctx, userID, *clean)
}

func (s *TicketService) DeleteUserInvoiceProfile(ctx context.Context, userID, profileID int64) error {
	if s == nil || s.repo == nil || userID <= 0 || profileID <= 0 {
		return ErrTicketInvalidInput
	}
	return s.repo.DeleteInvoiceProfile(ctx, userID, profileID)
}

func normalizeTicketPriority(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case TicketPriorityLow, TicketPriorityNormal, TicketPriorityHigh, TicketPriorityUrgent:
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return TicketPriorityNormal
	}
}

func isValidTicketStatus(raw string) bool {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case TicketStatusOpen, TicketStatusInProgress, TicketStatusWaitingUser, TicketStatusResolved, TicketStatusClosed:
		return true
	default:
		return false
	}
}

func generateTicketNo(now time.Time) string {
	var b [3]byte
	_, _ = rand.Read(b[:])
	return fmt.Sprintf("TK%s-%s", now.UTC().Format("20060102"), strings.ToUpper(hex.EncodeToString(b[:])))
}

func dedupeAttachmentIDs(ids []int64) ([]int64, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	out := make([]int64, 0, len(ids))
	for _, id := range ids {
		if id <= 0 || slices.Contains(out, id) {
			continue
		}
		out = append(out, id)
	}
	if len(out) > TicketMaxAttachmentsPerMessage {
		return nil, ErrTicketAttachmentInvalid
	}
	return out, nil
}

// normalizeTicketInvoiceFeeAmount 校验并将加开票手续费规整到人民币分，拒绝 NaN/Inf/负数/超上限值。
func normalizeTicketInvoiceFeeAmount(raw float64) (float64, int64, error) {
	if math.IsNaN(raw) || math.IsInf(raw, 0) || raw < 0 || raw > TicketMaxInvoiceFeeAmount {
		return 0, 0, ErrTicketInvalidInput
	}
	cents := int64(math.Round(raw * 100))
	if cents < 0 {
		return 0, 0, ErrTicketInvalidInput
	}
	return float64(cents) / 100, cents, nil
}

// detectSafeAttachmentMIME 使用文件头魔数白名单识别附件类型（允许 PNG/JPG/WebP/GIF 与 PDF，拒绝 SVG/HTML 等可执行类型）。
func detectSafeAttachmentMIME(data []byte) (mime string, ext string, ok bool) {
	if len(data) == 0 || len(data) > TicketMaxAttachmentBytes {
		return "", "", false
	}
	if len(data) >= 8 && bytes.HasPrefix(data, []byte("%PDF-")) {
		return "application/pdf", ".pdf", true
	}
	// Check WebP RIFF....WEBP explicitly in case stdlib returns application/octet-stream
	if len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP" {
		return "image/webp", ".webp", true
	}
	detected := http.DetectContentType(data)
	switch detected {
	case "image/png":
		return "image/png", ".png", true
	case "image/jpeg":
		return "image/jpeg", ".jpg", true
	case "image/gif":
		return "image/gif", ".gif", true
	case "image/webp":
		return "image/webp", ".webp", true
	default:
		return "", "", false
	}
}

func (s *TicketService) UploadScreenshot(ctx context.Context, userID int64, origFilename string, data []byte) (*TicketAttachment, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTicketDisabled
	}
	if orphanCount, err := s.repo.CountOrphanAttachmentsByUser(ctx, userID); err == nil && orphanCount >= TicketMaxOrphanAttachmentsPerUser {
		return nil, ErrTicketAttachmentLimitExceeded
	}
	mime, ext, ok := detectSafeAttachmentMIME(data)
	if !ok {
		return nil, ErrTicketAttachmentInvalid
	}

	var randBuf [16]byte
	if _, err := rand.Read(randBuf[:]); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	relKey := fmt.Sprintf("%s/%s%s", now.Format("2006/01"), hex.EncodeToString(randBuf[:]), ext)
	fullPath := filepath.Join(s.storageDir, filepath.FromSlash(relKey))
	if err := os.MkdirAll(filepath.Dir(fullPath), 0o750); err != nil {
		return nil, fmt.Errorf("create ticket upload dir: %w", err)
	}
	if err := os.WriteFile(fullPath, data, 0o640); err != nil {
		return nil, fmt.Errorf("write ticket attachment: %w", err)
	}

	cleanName := SanitizeSubsitePlainText(filepath.Base(origFilename), 200)
	if cleanName == "" {
		if mime == "application/pdf" {
			cleanName = "attachment.pdf"
		} else {
			cleanName = "screenshot" + ext
		}
	}
	att, err := s.repo.CreateAttachment(ctx, &TicketAttachment{
		UploaderUserID:   userID,
		OriginalFilename: cleanName,
		StorageKey:       relKey,
		MimeType:         mime,
		SizeBytes:        int64(len(data)),
	})
	if err != nil {
		_ = os.Remove(fullPath)
		return nil, err
	}
	return att, nil
}

func (s *TicketService) CreateUserTicket(ctx context.Context, input CreateTicketInput) (*SupportTicket, error) {
	if s == nil || s.repo == nil || input.UserID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTicketDisabled
	}

	category := normalizeTicketCategory(input.Category)
	isInvoice := category == TicketCategoryInvoice || input.Invoice != nil
	if isInvoice && input.Invoice == nil {
		return nil, ErrTicketInvalidInput
	}

	subject := SanitizeSubsitePlainText(input.Subject, 200)
	body := strings.TrimSpace(input.Body)
	var invoiceInfo *TicketInvoiceInfo

	if isInvoice {
		category = TicketCategoryInvoice
		invType, ok := normalizeTicketInvoiceType(input.Invoice.InvoiceType)
		if !ok {
			return nil, ErrTicketInvalidInput
		}
		title := SanitizeSubsitePlainText(input.Invoice.Title, 200)
		taxID := strings.ToUpper(SanitizeSubsitePlainText(input.Invoice.TaxID, 64))
		receiveEmail := SanitizeSubsitePlainText(input.Invoice.ReceiveEmail, 255)
		if title == "" || receiveEmail == "" || !strings.Contains(receiveEmail, "@") {
			return nil, ErrTicketInvalidInput
		}
		if invType != TicketInvoiceTypePersonalNormal && taxID == "" {
			return nil, ErrTicketInvalidInput
		}
		if invType == TicketInvoiceTypePersonalNormal {
			taxID = ""
		}
		orderIDs, err := dedupeOrderIDs(input.Invoice.OrderIDs)
		if err != nil {
			return nil, err
		}
		feeAmount, feeCents, err := normalizeTicketInvoiceFeeAmount(input.Invoice.FeeAmount)
		if err != nil {
			return nil, err
		}
		invoiceInfo = &TicketInvoiceInfo{
			InvoiceType:    invType,
			ItemName:       TicketInvoiceItemDefault,
			Title:          title,
			TaxID:          taxID,
			ReceiveEmail:   receiveEmail,
			BankName:       SanitizeSubsitePlainText(input.Invoice.BankName, 120),
			BankAccount:    SanitizeSubsitePlainText(input.Invoice.BankAccount, 80),
			CompanyAddress: SanitizeSubsitePlainText(input.Invoice.CompanyAddress, 255),
			CompanyPhone:   SanitizeSubsitePlainText(input.Invoice.CompanyPhone, 64),
			Remark:         SanitizeSubsitePlainText(input.Invoice.Remark, 255),
			FeeAmount:      feeAmount,
			OrderCount:     len(orderIDs),
			OrderIDs:       orderIDs,
		}
		if subject == "" {
			subject = SanitizeSubsitePlainText(fmt.Sprintf("申请开票：%s（%s）", TicketInvoiceItemDefault, title), 200)
		}
		if body == "" {
			body = fmt.Sprintf("申请开具「%s」发票：抬头 %s，收票邮箱 %s，关联订单 %d 笔。", TicketInvoiceItemDefault, title, receiveEmail, len(orderIDs))
			if feeCents > 0 {
				body = fmt.Sprintf("%s 加开票手续费：¥%.2f。", body, feeAmount)
			}
		}
	}

	if subject == "" || body == "" || len([]rune(body)) > 10000 {
		return nil, ErrTicketInvalidInput
	}
	attIDs, err := dedupeAttachmentIDs(input.AttachmentIDs)
	if err != nil {
		return nil, err
	}

	var subsiteID *int64
	handlerScope := TicketHandlerScopeAdmin
	if s.subsiteSvc != nil {
		if sid, err := s.subsiteSvc.GetUserSubsiteID(ctx, input.UserID); err == nil && sid > 0 {
			v := sid
			subsiteID = &v
			if !isInvoice && category != TicketCategoryIPWhitelist {
				handlerScope = TicketHandlerScopeSubsiteOwner
			}
		}
	}

	// 仅在关联订单号经核验确属本人所有时才豁免最低余额门槛，避免伪造任意非空字符串绕过门槛
	relatedOrderNo := SanitizeSubsitePlainText(input.RelatedOrderNo, 100)
	exemptMinBalance := false
	minBalance := s.ResolveEffectiveMinBalance(ctx, subsiteID)
	if minBalance > 0 && relatedOrderNo != "" {
		ownsOrder, err := s.repo.HasUserPaymentOrderByNo(ctx, input.UserID, relatedOrderNo)
		if err != nil {
			return nil, err
		}
		exemptMinBalance = ownsOrder
	}
	if minBalance > 0 && !exemptMinBalance {
		balance, err := s.repo.GetUserBalance(ctx, input.UserID)
		if err != nil {
			return nil, err
		}
		if balance+1e-9 < minBalance {
			return nil, infraerrors.Forbidden(
				"TICKET_MIN_BALANCE_REQUIRED",
				fmt.Sprintf("账户余额满 $%.2f 才可发起工单，请先充值后再提交 · 当前余额 $%.2f", minBalance, balance),
			)
		}
	}

	now := time.Now().UTC()
	ticket := &SupportTicket{
		TicketNo:         generateTicketNo(now),
		UserID:           input.UserID,
		SubsiteID:        subsiteID,
		HandlerScope:     handlerScope,
		Category:         category,
		Priority:         normalizeTicketPriority(input.Priority),
		Status:           TicketStatusOpen,
		Subject:          subject,
		RelatedOrderNo:   SanitizeSubsitePlainText(input.RelatedOrderNo, 100),
		RelatedRequestID: SanitizeSubsitePlainText(input.RelatedRequestID, 120),
		LastReplyAt:      &now,
		LastReplyRole:    TicketRoleUser,
		UserUnread:       false,
		StaffUnread:      true,
		Invoice:          invoiceInfo,
	}
	initialMsg := &TicketMessage{
		SenderUserID: input.UserID,
		SenderRole:   TicketRoleUser,
		Body:         body,
	}

	created, err := s.repo.CreateTicketAtomic(ctx, ticket, initialMsg, attIDs)
	if err != nil {
		return nil, err
	}
	if isInvoice && input.Invoice != nil && input.Invoice.SaveProfile && created.Invoice != nil {
		_, _ = s.repo.UpsertInvoiceProfile(ctx, input.UserID, InvoiceProfile{
			InvoiceType:    created.Invoice.InvoiceType,
			Title:          created.Invoice.Title,
			TaxID:          created.Invoice.TaxID,
			ReceiveEmail:   created.Invoice.ReceiveEmail,
			BankName:       created.Invoice.BankName,
			BankAccount:    created.Invoice.BankAccount,
			CompanyAddress: created.Invoice.CompanyAddress,
			CompanyPhone:   created.Invoice.CompanyPhone,
			IsDefault:      true,
		})
	}
	notifyBody := body
	if created.Invoice != nil {
		if created.Invoice.FeeAmount > 0 {
			notifyBody = fmt.Sprintf("%s\n开票项目：%s · 订单金额：¥%.2f + 开票手续费：¥%.2f = 合计金额：¥%.2f（%d 笔）", body, created.Invoice.ItemName, created.Invoice.OrdersAmount, created.Invoice.FeeAmount, created.Invoice.TotalAmount, created.Invoice.OrderCount)
		} else {
			notifyBody = fmt.Sprintf("%s\n开票项目：%s · 合计金额：¥%.2f（%d 笔）", body, created.Invoice.ItemName, created.Invoice.TotalAmount, created.Invoice.OrderCount)
		}
	}
	s.notifyOnUserActivityAsync(ctx, created.ID, created.TicketNo, created.Subject, notifyBody, true)
	return created, nil
}

func (s *TicketService) ListUserTickets(ctx context.Context, userID int64, filter TicketListFilter) ([]SupportTicket, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return nil, nil, ErrTicketInvalidInput
	}
	filter.UserID = userID
	filter.SubsiteID = 0
	filter.IncludeStats = false
	items, _, pg, err := s.repo.ListTickets(ctx, filter)
	return items, pg, err
}

func (s *TicketService) CountUserUnreadTickets(ctx context.Context, userID int64) (int64, error) {
	if s == nil || s.repo == nil || userID <= 0 {
		return 0, nil
	}
	if !s.IsEnabled(ctx) {
		return 0, nil
	}
	return s.repo.CountUserUnread(ctx, userID)
}

func sanitizeTicketForUser(ticket *SupportTicket) {
	if ticket == nil {
		return
	}
	ticket.EscalatedBy = nil
	for i := range ticket.Messages {
		if ticket.Messages[i].SenderRole != TicketRoleUser {
			ticket.Messages[i].SenderUserID = 0
			ticket.Messages[i].SenderName = ""
			ticket.Messages[i].SenderEmail = ""
			for j := range ticket.Messages[i].Attachments {
				ticket.Messages[i].Attachments[j].UploaderUserID = 0
			}
		}
	}
}

func sanitizeTicketForSubsiteOwner(ticket *SupportTicket) {
	if ticket == nil {
		return
	}
	if len(ticket.Messages) > 0 {
		filtered := make([]TicketMessage, 0, len(ticket.Messages))
		for _, m := range ticket.Messages {
			if m.IsInternalNote && m.SenderRole == TicketRoleAdmin {
				continue
			}
			if m.SenderRole == TicketRoleAdmin {
				m.SenderUserID = 0
				m.SenderName = ""
				m.SenderEmail = ""
				for j := range m.Attachments {
					m.Attachments[j].UploaderUserID = 0
				}
			}
			filtered = append(filtered, m)
		}
		ticket.Messages = filtered
	}
}

func (s *TicketService) GetUserTicket(ctx context.Context, userID, ticketID int64) (*SupportTicket, error) {
	if s == nil || s.repo == nil || userID <= 0 || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, false)
	if err != nil {
		return nil, err
	}
	if ticket.UserID != userID {
		return nil, ErrTicketForbidden
	}
	if ticket.UserUnread {
		if err := s.repo.MarkTicketRead(ctx, ticketID, true, false); err == nil {
			ticket.UserUnread = false
		}
	}
	sanitizeTicketForUser(ticket)
	return ticket, nil
}

func (s *TicketService) ReplyAsUser(ctx context.Context, userID, ticketID int64, body string, attachmentIDs []int64) (*TicketMessage, error) {
	if s == nil || s.repo == nil || userID <= 0 || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	if !s.IsEnabled(ctx) {
		return nil, ErrTicketDisabled
	}
	cleanBody := strings.TrimSpace(body)
	attIDs, err := dedupeAttachmentIDs(attachmentIDs)
	if err != nil {
		return nil, err
	}
	if cleanBody == "" && len(attIDs) == 0 {
		return nil, ErrTicketInvalidInput
	}
	if len([]rune(cleanBody)) > 10000 {
		return nil, ErrTicketInvalidInput
	}

	ticket, err := s.repo.GetTicketByID(ctx, ticketID, false)
	if err != nil {
		return nil, err
	}
	if ticket.UserID != userID {
		return nil, ErrTicketForbidden
	}
	if ticket.Status == TicketStatusClosed {
		return nil, ErrTicketClosed
	}

	nextStatus := ticket.Status
	if ticket.Category == TicketCategoryInvoice && (ticket.Status == TicketStatusResolved || ticket.ResolvedAt != nil) {
		// 已开票/已解决的发票工单禁止用户回复后回退为 open，防止后续关单误释放开票订单锁
		nextStatus = TicketStatusResolved
	} else if ticket.Status == TicketStatusWaitingUser || ticket.Status == TicketStatusResolved {
		nextStatus = TicketStatusOpen
	}
	f, tVal := false, true
	msg, err := s.repo.AddReplyAtomic(ctx, TicketReplyInput{
		TicketID:      ticketID,
		SenderUserID:  userID,
		SenderRole:    TicketRoleUser,
		Body:          cleanBody,
		AttachmentIDs: attIDs,
		NextStatus:    nextStatus,
	}, &f, &tVal)
	if err != nil {
		return nil, err
	}
	s.notifyOnUserActivityAsync(ctx, ticket.ID, ticket.TicketNo, ticket.Subject, cleanBody, false)
	return msg, nil
}

func (s *TicketService) CloseAsUser(ctx context.Context, userID, ticketID int64) (*SupportTicket, error) {
	if s == nil || s.repo == nil || userID <= 0 || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, false)
	if err != nil {
		return nil, err
	}
	if ticket.UserID != userID {
		return nil, ErrTicketForbidden
	}
	if ticket.Status == TicketStatusClosed {
		sanitizeTicketForUser(ticket)
		return ticket, nil
	}
	closed := TicketStatusClosed
	updated, err := s.repo.UpdateTicketStatusOrPriority(ctx, ticketID, &closed, nil)
	if err != nil {
		return nil, err
	}
	sanitizeTicketForUser(updated)
	return updated, nil
}

// --- Subsite Owner Operations ---

func isSubsiteOwnerViewableTicket(ticket *SupportTicket, subsiteID int64) bool {
	return ticket != nil &&
		ticket.SubsiteID != nil &&
		*ticket.SubsiteID == subsiteID &&
		ticket.Category != TicketCategoryInvoice &&
		ticket.Category != TicketCategoryIPWhitelist
}

func isSubsiteOwnerAccessibleTicket(ticket *SupportTicket, subsiteID int64) bool {
	return isSubsiteOwnerViewableTicket(ticket, subsiteID) &&
		ticket.HandlerScope == TicketHandlerScopeSubsiteOwner
}

func (s *TicketService) ListSubsiteTickets(ctx context.Context, subsiteID int64, filter TicketListFilter) ([]SupportTicket, *TicketSummary, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 {
		return nil, nil, nil, ErrTicketInvalidInput
	}
	filter.UserID = 0
	filter.SubsiteID = subsiteID
	// Allow subsite owner to see active/history queues, subsite_owner queue, and escalated admin tickets (read-only).
	filter.Scope = strings.ToLower(strings.TrimSpace(filter.Scope))
	switch filter.Scope {
	case TicketHandlerScopeAdmin, TicketHandlerScopeSubsiteOwner, TicketListScopeActive, TicketListScopeHistory:
	default:
		filter.Scope = ""
	}
	filter.ExcludeCategory = TicketCategoryInvoice
	filter.IncludeStats = true
	return s.repo.ListTickets(ctx, filter)
}

func (s *TicketService) GetSubsiteTicket(ctx context.Context, subsiteID, ticketID int64) (*SupportTicket, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, true)
	if err != nil {
		return nil, err
	}
	if !isSubsiteOwnerViewableTicket(ticket, subsiteID) {
		return nil, ErrTicketForbidden
	}
	// 分站站长可查看自己及系统写入的内部备注，但隔离主站管理员的内部备注与管理员账号标识。
	sanitizeTicketForSubsiteOwner(ticket)
	if ticket.HandlerScope == TicketHandlerScopeSubsiteOwner && ticket.StaffUnread {
		if err := s.repo.MarkTicketRead(ctx, ticketID, false, true); err == nil {
			ticket.StaffUnread = false
		}
	}
	return ticket, nil
}

func (s *TicketService) ReplyAsSubsiteOwner(ctx context.Context, subsiteID, ownerUserID, ticketID int64, body string, isInternalNote bool, attachmentIDs []int64, nextStatus string) (*TicketMessage, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 || ownerUserID <= 0 || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	cleanBody := strings.TrimSpace(body)
	attIDs, err := dedupeAttachmentIDs(attachmentIDs)
	if err != nil {
		return nil, err
	}
	if cleanBody == "" && len(attIDs) == 0 {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, false)
	if err != nil {
		return nil, err
	}
	if !isSubsiteOwnerAccessibleTicket(ticket, subsiteID) {
		return nil, ErrTicketForbidden
	}
	if ticket.Status == TicketStatusClosed {
		return nil, ErrTicketClosed
	}

	resolvedNext := resolveStaffReplyNextStatus(ticket.Status, nextStatus, isInternalNote)
	var setUserUnread, setStaffUnread *bool
	f := false
	setStaffUnread = &f
	if !isInternalNote {
		tVal := true
		setUserUnread = &tVal
	}
	msg, err := s.repo.AddReplyAtomic(ctx, TicketReplyInput{
		TicketID:       ticketID,
		SenderUserID:   ownerUserID,
		SenderRole:     TicketRoleSubsiteOwner,
		Body:           cleanBody,
		IsInternalNote: isInternalNote,
		AttachmentIDs:  attIDs,
		NextStatus:     resolvedNext,
	}, setUserUnread, setStaffUnread)
	if err != nil {
		return nil, err
	}
	if !isInternalNote {
		s.notifyUserOnStaffReplyAsync(ctx, ticket.ID, ticket.TicketNo, ticket.Subject, cleanBody, resolvedNext)
	}
	return msg, nil
}

// resolveStaffReplyNextStatus resolves the target status after a staff reply or internal note:
// an explicit valid nextStatus always transitions the ticket, while omitting it only auto-advances
// non-internal replies from open/in_progress to waiting_user.
func resolveStaffReplyNextStatus(currentStatus, requestedNext string, isInternalNote bool) string {
	if isValidTicketStatus(requestedNext) {
		return strings.ToLower(strings.TrimSpace(requestedNext))
	}
	if !isInternalNote && (currentStatus == TicketStatusOpen || currentStatus == TicketStatusInProgress) {
		return TicketStatusWaitingUser
	}
	return currentStatus
}

func (s *TicketService) UpdateSubsiteTicketStatus(ctx context.Context, subsiteID, ticketID int64, status string) (*SupportTicket, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 || ticketID <= 0 || !isValidTicketStatus(status) {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, false)
	if err != nil {
		return nil, err
	}
	if !isSubsiteOwnerAccessibleTicket(ticket, subsiteID) {
		return nil, ErrTicketForbidden
	}
	norm := strings.ToLower(strings.TrimSpace(status))
	updated, err := s.repo.UpdateTicketStatusOrPriority(ctx, ticketID, &norm, nil)
	if err != nil {
		return nil, err
	}
	sanitizeTicketForSubsiteOwner(updated)
	return updated, nil
}

func (s *TicketService) EscalateToAdmin(ctx context.Context, subsiteID, ownerUserID, ticketID int64, note string) (*SupportTicket, error) {
	if s == nil || s.repo == nil || subsiteID <= 0 || ownerUserID <= 0 || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, false)
	if err != nil {
		return nil, err
	}
	if ticket.SubsiteID == nil || *ticket.SubsiteID != subsiteID || ticket.Category == TicketCategoryInvoice || ticket.Category == TicketCategoryIPWhitelist {
		return nil, ErrTicketForbidden
	}
	if ticket.HandlerScope == TicketHandlerScopeAdmin {
		return nil, ErrTicketAlreadyEscalated
	}
	if ticket.Status == TicketStatusClosed {
		return nil, ErrTicketClosed
	}
	cleanNote := SanitizeSubsitePlainText(note, 1000)
	updated, err := s.repo.EscalateTicketAtomic(ctx, ticketID, ownerUserID, cleanNote)
	if err != nil {
		return nil, err
	}
	s.notifyAdminsEscalatedAsync(ctx, updated.ID, updated.TicketNo, updated.Subject, cleanNote)
	sanitizeTicketForSubsiteOwner(updated)
	return updated, nil
}

// --- Platform Admin Operations ---

func (s *TicketService) ListAdminTickets(ctx context.Context, filter TicketListFilter) ([]SupportTicket, *TicketSummary, *pagination.PaginationResult, error) {
	if s == nil || s.repo == nil {
		return nil, nil, nil, ErrTicketInvalidInput
	}
	filter.UserID = 0
	filter.SubsiteID = 0
	filter.Scope = strings.ToLower(strings.TrimSpace(filter.Scope))
	switch filter.Scope {
	case "", "all", TicketListScopeActive, TicketHandlerScopeAdmin, TicketHandlerScopeSubsiteOwner, TicketListScopeHistory:
	default:
		filter.Scope = ""
	}
	filter.IncludeStats = true
	return s.repo.ListTickets(ctx, filter)
}

func (s *TicketService) GetAdminTicket(ctx context.Context, ticketID int64) (*SupportTicket, error) {
	if s == nil || s.repo == nil || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, true)
	if err != nil {
		return nil, err
	}
	if ticket.StaffUnread && ticket.HandlerScope == TicketHandlerScopeAdmin {
		if err := s.repo.MarkTicketRead(ctx, ticketID, false, true); err == nil {
			ticket.StaffUnread = false
		}
	}
	return ticket, nil
}

func (s *TicketService) ReplyAsAdmin(ctx context.Context, adminUserID, ticketID int64, body string, isInternalNote bool, attachmentIDs []int64, nextStatus string) (*TicketMessage, error) {
	if s == nil || s.repo == nil || adminUserID <= 0 || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	cleanBody := strings.TrimSpace(body)
	attIDs, err := dedupeAttachmentIDs(attachmentIDs)
	if err != nil {
		return nil, err
	}
	if cleanBody == "" && len(attIDs) == 0 {
		return nil, ErrTicketInvalidInput
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, true)
	if err != nil {
		return nil, err
	}
	if ticket.Status == TicketStatusClosed {
		return nil, ErrTicketClosed
	}

	resolvedNext := resolveStaffReplyNextStatus(ticket.Status, nextStatus, isInternalNote)
	var setUserUnread, setStaffUnread *bool
	f := false
	setStaffUnread = &f
	if !isInternalNote {
		tVal := true
		setUserUnread = &tVal
	}
	msg, err := s.repo.AddReplyAtomic(ctx, TicketReplyInput{
		TicketID:       ticketID,
		SenderUserID:   adminUserID,
		SenderRole:     TicketRoleAdmin,
		Body:           cleanBody,
		IsInternalNote: isInternalNote,
		AttachmentIDs:  attIDs,
		NextStatus:     resolvedNext,
	}, setUserUnread, setStaffUnread)
	if err != nil {
		return nil, err
	}
	if !isInternalNote {
		s.notifyUserOnStaffReplyAsync(ctx, ticket.ID, ticket.TicketNo, ticket.Subject, cleanBody, resolvedNext)
	}
	return msg, nil
}

func (s *TicketService) UpdateAdminTicket(ctx context.Context, ticketID int64, status, priority *string) (*SupportTicket, error) {
	if s == nil || s.repo == nil || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	var normStatus, normPriority *string
	if status != nil {
		if !isValidTicketStatus(*status) {
			return nil, ErrTicketInvalidInput
		}
		v := strings.ToLower(strings.TrimSpace(*status))
		normStatus = &v
	}
	if priority != nil {
		v := normalizeTicketPriority(*priority)
		normPriority = &v
	}
	if normStatus == nil && normPriority == nil {
		return nil, ErrTicketInvalidInput
	}
	return s.repo.UpdateTicketStatusOrPriority(ctx, ticketID, normStatus, normPriority)
}

// UpdateAdminTicketInvoiceFee 允许管理员调整开票工单的加开票手续费并重算总额。
func (s *TicketService) UpdateAdminTicketInvoiceFee(ctx context.Context, ticketID int64, feeAmount float64) (*SupportTicket, error) {
	if s == nil || s.repo == nil || ticketID <= 0 {
		return nil, ErrTicketInvalidInput
	}
	normFee, _, err := normalizeTicketInvoiceFeeAmount(feeAmount)
	if err != nil {
		return nil, err
	}
	ticket, err := s.repo.GetTicketByID(ctx, ticketID, true)
	if err != nil {
		return nil, err
	}
	if ticket.Category != TicketCategoryInvoice || ticket.Invoice == nil {
		return nil, ErrTicketInvalidInput
	}
	if ticket.Status == TicketStatusClosed {
		return nil, ErrTicketClosed
	}
	return s.repo.UpdateTicketInvoiceFee(ctx, ticketID, normFee)
}

// --- Private Screenshot Download Authorization ---

func (s *TicketService) OpenAttachment(ctx context.Context, viewerUserID int64, viewerIsAdmin bool, ownedSubsiteID int64, expectedTicketID int64, attachmentID int64) (*TicketAttachment, string, error) {
	if s == nil || s.repo == nil || viewerUserID <= 0 || attachmentID <= 0 {
		return nil, "", ErrTicketInvalidInput
	}
	att, err := s.repo.GetAttachmentByID(ctx, attachmentID)
	if err != nil {
		return nil, "", err
	}
	if expectedTicketID > 0 {
		if att.TicketID == nil || *att.TicketID != expectedTicketID {
			return nil, "", ErrTicketAttachmentMissing
		}
	}

	authorized := false
	if att.TicketID == nil {
		if att.IsInternalNote && !viewerIsAdmin {
			return nil, "", ErrTicketForbidden
		}
		authorized = viewerIsAdmin || att.UploaderUserID == viewerUserID
	} else if viewerIsAdmin {
		authorized = true
	} else {
		ticket, err := s.repo.GetTicketByID(ctx, *att.TicketID, false)
		if err != nil {
			return nil, "", err
		}
		if att.IsInternalNote {
			// 内部备注附件对普通用户一律隐藏；分站站长仅可访问所属分站工单中非主站管理员所写内部备注的附件。
			if ownedSubsiteID > 0 && isSubsiteOwnerViewableTicket(ticket, ownedSubsiteID) && att.MessageSenderRole != TicketRoleAdmin {
				authorized = true
			}
		} else if ticket.UserID == viewerUserID {
			authorized = true
		} else if ownedSubsiteID > 0 && isSubsiteOwnerViewableTicket(ticket, ownedSubsiteID) {
			authorized = true
		}
	}
	if !authorized {
		return nil, "", ErrTicketForbidden
	}

	rootAbs, err := filepath.Abs(s.storageDir)
	if err != nil {
		return nil, "", err
	}
	fullPath := filepath.Clean(filepath.Join(rootAbs, filepath.FromSlash(att.StorageKey)))
	if !strings.HasPrefix(fullPath, rootAbs+string(filepath.Separator)) {
		return nil, "", ErrTicketForbidden
	}
	return att, fullPath, nil
}

// HasActiveOrIssuedInvoiceForOrder 供支付退款联动检查：该支付订单是否关联有活跃锁定或已开具完成的开票申请。
func (s *TicketService) HasActiveOrIssuedInvoiceForOrder(ctx context.Context, paymentOrderID int64) (bool, string, string, error) {
	if s == nil || s.repo == nil || paymentOrderID <= 0 {
		return false, "", "", nil
	}
	return s.repo.HasActiveOrIssuedInvoiceForOrder(ctx, paymentOrderID)
}

// CleanupOrphanAttachments 清理超期未绑定工单的孤儿附件记录及对应磁盘文件。
func (s *TicketService) CleanupOrphanAttachments(ctx context.Context, maxAge time.Duration) (int, error) {
	if s == nil || s.repo == nil {
		return 0, nil
	}
	if maxAge <= 0 {
		maxAge = TicketOrphanAttachmentMaxAge
	}
	cutoff := time.Now().UTC().Add(-maxAge)
	keys, err := s.repo.DeleteExpiredOrphanAttachments(ctx, cutoff, 200)
	if err != nil {
		return 0, err
	}
	rootAbs, absErr := filepath.Abs(s.storageDir)
	if absErr == nil {
		for _, k := range keys {
			fullPath := filepath.Clean(filepath.Join(rootAbs, filepath.FromSlash(k)))
			if strings.HasPrefix(fullPath, rootAbs+string(filepath.Separator)) {
				_ = os.Remove(fullPath)
			}
		}
	}
	return len(keys), nil
}

// StartOrphanAttachmentCleanupLoop 启动定期清理超期未绑定工单附件的轻量后台协程。
func (s *TicketService) StartOrphanAttachmentCleanupLoop() {
	if s == nil || s.repo == nil {
		return
	}
	s.cleanupMu.Lock()
	if s.cleanupStop != nil {
		s.cleanupMu.Unlock()
		return
	}
	stopCh := make(chan struct{})
	s.cleanupStop = stopCh
	s.cleanupWG.Add(1)
	s.cleanupMu.Unlock()

	go func() {
		defer s.cleanupWG.Done()
		ticker := time.NewTicker(ticketOrphanCleanupInterval)
		defer ticker.Stop()
		for {
			select {
			case <-stopCh:
				return
			case <-ticker.C:
				ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
				_, _ = s.CleanupOrphanAttachments(ctx, TicketOrphanAttachmentMaxAge)
				cancel()
			}
		}
	}()
}

// Stop 停止工单服务后台清理任务。
func (s *TicketService) Stop() {
	if s == nil {
		return
	}
	s.cleanupMu.Lock()
	stopCh := s.cleanupStop
	s.cleanupStop = nil
	s.cleanupMu.Unlock()
	if stopCh != nil {
		close(stopCh)
	}
	s.cleanupWG.Wait()
}

// --- Async Email Notifications ---

func sanitizeEmailSubject(raw string) string {
	s := strings.ReplaceAll(strings.ReplaceAll(raw, "\r", " "), "\n", " ")
	return strings.TrimSpace(s)
}

func (s *TicketService) mainSiteBaseURL(ctx context.Context) string {
	if s.settingSvc != nil {
		if u := strings.TrimRight(strings.TrimSpace(s.settingSvc.GetMainFrontendURL(ctx)), "/"); u != "" {
			return u
		}
	}
	if s.cfg != nil {
		if u := strings.TrimRight(strings.TrimSpace(s.cfg.Server.FrontendURL), "/"); u != "" {
			return u
		}
	}
	return ""
}

func (s *TicketService) brandForTarget(ctx context.Context, tgt *TicketNotificationTarget) (siteName, userTicketURL, staffURL string) {
	siteName = "Sub2API"
	if s.settingSvc != nil {
		siteName = s.settingSvc.GetSiteName(ctx)
	}
	baseURL := s.mainSiteBaseURL(ctx)
	if tgt != nil && tgt.SubsiteID != nil && *tgt.SubsiteID > 0 {
		if strings.TrimSpace(tgt.SubsiteName) != "" {
			siteName = strings.TrimSpace(tgt.SubsiteName)
		}
		if strings.TrimSpace(tgt.SubsiteDomain) != "" {
			baseURL = "https://" + strings.TrimSpace(tgt.SubsiteDomain)
		}
	}
	if baseURL != "" {
		userTicketURL = baseURL + "/tickets"
	}
	if main := s.mainSiteBaseURL(ctx); main != "" {
		if tgt != nil && tgt.SubsiteID != nil && *tgt.SubsiteID > 0 && tgt.HandlerScope != TicketHandlerScopeAdmin {
			staffURL = main + "/subsite-admin"
		} else {
			staffURL = main + "/admin/tickets"
		}
	}
	return siteName, userTicketURL, staffURL
}

func (s *TicketService) withSubsiteMailContext(ctx context.Context, subsiteID *int64) context.Context {
	if _, ok := SubsiteTenantFromContext(ctx); ok {
		return ctx
	}
	if s == nil || s.subsiteSvc == nil || subsiteID == nil || *subsiteID <= 0 {
		return ctx
	}
	if tenant, ok, err := s.subsiteSvc.ResolveActiveTenantBySubsiteID(ctx, *subsiteID); err == nil && ok && tenant != nil {
		return WithSubsiteTenant(ctx, tenant)
	}
	return ctx
}

func (s *TicketService) sendMailAsync(ctx context.Context, buildFn func(notifyCtx context.Context) []struct {
	to, subject, body string
	mailCtx           context.Context
}) {
	if s == nil || s.emailSvc == nil || !s.isEmailNotifyEnabled(ctx) {
		return
	}
	bgCtx := context.WithoutCancel(ctx)
	s.notifyWG.Add(1)
	go func() {
		defer s.notifyWG.Done()
		notifyCtx, cancel := context.WithTimeout(bgCtx, 15*time.Second)
		defer cancel()
		items := buildFn(notifyCtx)
		for _, item := range items {
			addr := strings.TrimSpace(item.to)
			if addr == "" {
				continue
			}
			sendCtx := item.mailCtx
			if sendCtx == nil {
				sendCtx = notifyCtx
			}
			if err := s.emailSvc.SendGuardedEmail(sendCtx, "ticket_notify", addr, sanitizeEmailSubject(item.subject), item.body); err != nil {
				if !errors.Is(err, ErrEmailNotConfigured) {
					slog.Warn("ticket_email_notification_failed", "to", addr, "error", err)
				}
			}
		}
	}()
}

func buildTicketEmailHTML(siteName, heading, ticketNo, ticketSubject, summary, ctaURL, ctaLabel string) string {
	escSite := html.EscapeString(siteName)
	escHeading := html.EscapeString(heading)
	escNo := html.EscapeString(ticketNo)
	escSubj := html.EscapeString(ticketSubject)
	escSummary := html.EscapeString(summary)
	var btnHTML string
	if strings.HasPrefix(ctaURL, "https://") || strings.HasPrefix(ctaURL, "http://") {
		btnHTML = xuanPaperButton("#b83227", html.EscapeString(ctaURL), html.EscapeString(ctaLabel))
	}
	content := fmt.Sprintf(`<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;background:#faf6ee;border:1px solid #e7dcc8;border-radius:8px;">
  <tr><td style="padding:12px 16px;">
    <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:1.95;">
      <tr><td style="color:#7c7267;width:72px;">工单编号</td><td style="font-family:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;font-weight:600;color:#1f1b18;">%s</td></tr>
      <tr><td style="color:#7c7267;vertical-align:top;">工单主题</td><td style="font-weight:600;color:#1f1b18;">%s</td></tr>
    </table>
  </td></tr>
</table>
<div style="margin:0 0 18px;background:#fffaf1;border:1px solid #ede4d5;border-radius:8px;padding:14px 16px;font-size:14px;line-height:1.75;color:#433d37;white-space:pre-wrap;">%s</div>
%s`, escNo, escSubj, escSummary, btnHTML)

	return renderXuanPaperEmail(xuanPaperEmailSpec{
		SiteName: escSite,
		Locale:   notificationEmailLocaleChinese,
		Accent:   "#b83227",
		Badge:    "工单通知",
		SealChar: "笺",
		Title:    escHeading,
		Content:  content,
	})
}

func (s *TicketService) notifyOnUserActivityAsync(ctx context.Context, ticketID int64, ticketNo, ticketSubject, body string, isNew bool) {
	s.sendMailAsync(ctx, func(notifyCtx context.Context) []struct {
		to, subject, body string
		mailCtx           context.Context
	} {
		tgt, adminEmails, err := s.repo.GetNotificationTargets(notifyCtx, ticketID)
		if err != nil || tgt == nil {
			return nil
		}
		siteName, _, staffURL := s.brandForTarget(notifyCtx, tgt)
		preview := SanitizeSubsitePlainText(body, 280)
		if preview == "" {
			preview = "（附有截图附件，请登录查看）"
		}
		actionLabel := "用户追加了工单回复"
		if isNew {
			actionLabel = "收到新工单"
		}
		ticket, _ := s.repo.GetTicketByID(notifyCtx, ticketID, false)
		recipients := adminEmails
		var mailCtx context.Context
		if ticket != nil && ticket.HandlerScope == TicketHandlerScopeSubsiteOwner && strings.TrimSpace(tgt.SubsiteOwnerMail) != "" {
			recipients = []string{strings.TrimSpace(tgt.SubsiteOwnerMail)}
			mailCtx = s.withSubsiteMailContext(notifyCtx, tgt.SubsiteID)
		} else {
			if len(recipients) == 0 && s.cfg != nil && strings.TrimSpace(s.cfg.Default.AdminEmail) != "" {
				recipients = []string{strings.TrimSpace(s.cfg.Default.AdminEmail)}
			}
			mailCtx = WithoutSubsiteTenant(notifyCtx)
		}
		mailSubject := fmt.Sprintf("[%s] %s：%s (%s)", siteName, actionLabel, ticketSubject, ticketNo)
		mailBody := buildTicketEmailHTML(siteName, actionLabel, ticketNo, ticketSubject, preview, staffURL, "前往处理工单")
		out := make([]struct {
			to, subject, body string
			mailCtx           context.Context
		}, 0, len(recipients))
		for _, to := range recipients {
			out = append(out, struct {
				to, subject, body string
				mailCtx           context.Context
			}{to: to, subject: mailSubject, body: mailBody, mailCtx: mailCtx})
		}
		return out
	})
}

func (s *TicketService) notifyUserOnStaffReplyAsync(ctx context.Context, ticketID int64, ticketNo, ticketSubject, body, nextStatus string) {
	s.sendMailAsync(ctx, func(notifyCtx context.Context) []struct {
		to, subject, body string
		mailCtx           context.Context
	} {
		tgt, _, err := s.repo.GetNotificationTargets(notifyCtx, ticketID)
		if err != nil || tgt == nil || strings.TrimSpace(tgt.UserEmail) == "" {
			return nil
		}
		mailCtx := s.withSubsiteMailContext(notifyCtx, tgt.SubsiteID)
		siteName, userURL, _ := s.brandForTarget(mailCtx, tgt)
		preview := SanitizeSubsitePlainText(body, 280)
		if preview == "" {
			preview = "（客服附有截图说明，请登录查看）"
		}
		heading := "您的工单收到新回复"
		if nextStatus == TicketStatusResolved {
			heading = "您的工单已标记为已解决，请确认"
		}
		mailSubject := fmt.Sprintf("[%s] %s：%s (%s)", siteName, heading, ticketSubject, ticketNo)
		mailBody := buildTicketEmailHTML(siteName, heading, ticketNo, ticketSubject, preview, userURL, "查看工单详情")
		return []struct {
			to, subject, body string
			mailCtx           context.Context
		}{{to: tgt.UserEmail, subject: mailSubject, body: mailBody, mailCtx: mailCtx}}
	})
}

func (s *TicketService) notifyAdminsEscalatedAsync(ctx context.Context, ticketID int64, ticketNo, ticketSubject, note string) {
	s.sendMailAsync(ctx, func(notifyCtx context.Context) []struct {
		to, subject, body string
		mailCtx           context.Context
	} {
		tgt, adminEmails, err := s.repo.GetNotificationTargets(notifyCtx, ticketID)
		if err != nil || tgt == nil {
			return nil
		}
		if len(adminEmails) == 0 && s.cfg != nil && strings.TrimSpace(s.cfg.Default.AdminEmail) != "" {
			adminEmails = []string{strings.TrimSpace(s.cfg.Default.AdminEmail)}
		}
		mainCtx := WithoutSubsiteTenant(notifyCtx)
		mainSiteName := "Sub2API"
		if s.settingSvc != nil {
			mainSiteName = s.settingSvc.GetSiteName(mainCtx)
		}
		adminURL := ""
		if base := s.mainSiteBaseURL(mainCtx); base != "" {
			adminURL = base + "/admin/tickets"
		}
		summary := fmt.Sprintf("分站「%s」已将工单转交主站管理员处理。\n转交说明：%s", tgt.SubsiteName, note)
		mailSubject := fmt.Sprintf("[%s] 分站转交工单：%s (%s)", mainSiteName, ticketSubject, ticketNo)
		mailBody := buildTicketEmailHTML(mainSiteName, "收到分站转交工单", ticketNo, ticketSubject, summary, adminURL, "前往平台工单台")
		out := make([]struct {
			to, subject, body string
			mailCtx           context.Context
		}, 0, len(adminEmails))
		for _, to := range adminEmails {
			out = append(out, struct {
				to, subject, body string
				mailCtx           context.Context
			}{to: to, subject: mailSubject, body: mailBody, mailCtx: mainCtx})
		}
		return out
	})
}
