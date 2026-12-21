package service

import (
	"bytes"
	"context"
	"math"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/stretchr/testify/require"
)

type stubTicketRepo struct {
	mu             sync.Mutex
	nextTicket     int64
	nextMsg        int64
	nextAtt        int64
	nextProfile    int64
	tickets        map[int64]*SupportTicket
	attachments    map[int64]*TicketAttachment
	orders         map[int64]*InvoiceableOrder
	invoicedOrders map[int64]string
	lastProfile    map[int64]*InvoiceProfile
	savedProfiles  map[int64][]InvoiceProfile
	ownerEmail     string
	adminEmails    []string
	userEmails     map[int64]string
	userBalances   map[int64]float64
	ownedOrderNos  map[int64]map[string]bool
}

func newStubTicketRepo() *stubTicketRepo {
	return &stubTicketRepo{
		nextTicket:     1,
		nextMsg:        1,
		nextAtt:        1,
		nextProfile:    1,
		tickets:        make(map[int64]*SupportTicket),
		attachments:    make(map[int64]*TicketAttachment),
		orders:         make(map[int64]*InvoiceableOrder),
		invoicedOrders: make(map[int64]string),
		lastProfile:    make(map[int64]*InvoiceProfile),
		savedProfiles:  make(map[int64][]InvoiceProfile),
		ownerEmail:     "owner@subsite.example.com",
		adminEmails:    []string{"admin@main.example.com"},
		userEmails: map[int64]string{
			100: "mainuser@example.com",
			200: "subuser@example.com",
		},
		userBalances:  make(map[int64]float64),
		ownedOrderNos: make(map[int64]map[string]bool),
	}
}

func (r *stubTicketRepo) cloneTicket(t *SupportTicket, includeInternal bool) *SupportTicket {
	if t == nil {
		return nil
	}
	cp := *t
	if t.Invoice != nil {
		invCopy := *t.Invoice
		invCopy.OrderIDs = append([]int64(nil), t.Invoice.OrderIDs...)
		invCopy.Orders = append([]TicketInvoiceOrderItem(nil), t.Invoice.Orders...)
		cp.Invoice = &invCopy
	}
	msgs := make([]TicketMessage, 0, len(t.Messages))
	for _, m := range t.Messages {
		if !includeInternal && m.IsInternalNote {
			continue
		}
		mc := m
		mc.Attachments = append([]TicketAttachment(nil), m.Attachments...)
		msgs = append(msgs, mc)
	}
	cp.Messages = msgs
	return &cp
}

func (r *stubTicketRepo) CreateTicketAtomic(_ context.Context, ticket *SupportTicket, initialMsg *TicketMessage, attachmentIDs []int64) (*SupportTicket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id := r.nextTicket
	r.nextTicket++
	now := time.Now().UTC()
	t := *ticket
	t.ID = id
	t.CreatedAt = now
	t.UpdatedAt = now
	if ticket.Invoice != nil {
		invCopy := *ticket.Invoice
		var totalCents int64
		invCopy.Orders = make([]TicketInvoiceOrderItem, 0, len(ticket.Invoice.OrderIDs))
		for _, oid := range ticket.Invoice.OrderIDs {
			ord, ok := r.orders[oid]
			if !ok || ord.InvoiceableAmt <= 0 {
				return nil, ErrTicketInvoiceOrderInvalid
			}
			if _, exists := r.invoicedOrders[oid]; exists {
				return nil, ErrTicketInvoiceAlreadyApplied
			}
			cents := int64(math.Round(ord.InvoiceableAmt * 100))
			totalCents += cents
			invCopy.Orders = append(invCopy.Orders, TicketInvoiceOrderItem{
				PaymentOrderID: ord.OrderID,
				OrderNo:        ord.OrderNo,
				OrderType:      ord.OrderType,
				PayAmount:      float64(cents) / 100,
				PaidAt:         ord.PaidAt,
				Status:         "active",
			})
		}
		for _, oid := range ticket.Invoice.OrderIDs {
			r.invoicedOrders[oid] = t.TicketNo
		}
		ordersAmount := float64(totalCents) / 100
		feeCents := int64(math.Round(ticket.Invoice.FeeAmount * 100))
		if feeCents < 0 {
			return nil, ErrTicketInvalidInput
		}
		feeAmount := float64(feeCents) / 100
		invCopy.OrdersAmount = ordersAmount
		invCopy.FeeAmount = feeAmount
		invCopy.TotalAmount = float64(totalCents+feeCents) / 100
		invCopy.OrderCount = len(invCopy.Orders)
		invCopy.CreatedAt = now
		t.Invoice = &invCopy
		r.lastProfile[t.UserID] = &InvoiceProfile{
			InvoiceType:    invCopy.InvoiceType,
			Title:          invCopy.Title,
			TaxID:          invCopy.TaxID,
			ReceiveEmail:   invCopy.ReceiveEmail,
			BankName:       invCopy.BankName,
			BankAccount:    invCopy.BankAccount,
			CompanyAddress: invCopy.CompanyAddress,
			CompanyPhone:   invCopy.CompanyPhone,
		}
	}
	msg := *initialMsg
	msg.ID = r.nextMsg
	r.nextMsg++
	msg.TicketID = id
	msg.CreatedAt = now
	for _, aid := range attachmentIDs {
		att, ok := r.attachments[aid]
		if !ok || att.UploaderUserID != initialMsg.SenderUserID || att.TicketID != nil {
			return nil, ErrTicketAttachmentInvalid
		}
		tid, mid := id, msg.ID
		att.TicketID = &tid
		att.MessageID = &mid
		msg.Attachments = append(msg.Attachments, *att)
	}
	t.Messages = []TicketMessage{msg}
	r.tickets[id] = &t
	return r.cloneTicket(&t, true), nil
}

func (r *stubTicketRepo) GetTicketByID(_ context.Context, id int64, includeInternalNotes bool) (*SupportTicket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.tickets[id]
	if !ok {
		return nil, ErrTicketNotFound
	}
	return r.cloneTicket(t, includeInternalNotes), nil
}

func (r *stubTicketRepo) ListTickets(_ context.Context, filter TicketListFilter) ([]SupportTicket, *TicketSummary, *pagination.PaginationResult, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]SupportTicket, 0)
	for _, t := range r.tickets {
		if filter.UserID > 0 && t.UserID != filter.UserID {
			continue
		}
		if filter.SubsiteID > 0 && (t.SubsiteID == nil || *t.SubsiteID != filter.SubsiteID) {
			continue
		}
		switch filter.Scope {
		case TicketListScopeHistory:
			if t.Status != TicketStatusClosed {
				continue
			}
		case TicketListScopeActive:
			if t.Status == TicketStatusClosed {
				continue
			}
		case TicketHandlerScopeAdmin, TicketHandlerScopeSubsiteOwner:
			if t.HandlerScope != filter.Scope {
				continue
			}
			if filter.Status != TicketStatusClosed && t.Status == TicketStatusClosed {
				continue
			}
		default:
			if filter.Scope != "" && filter.Scope != "all" && t.HandlerScope != filter.Scope {
				continue
			}
		}
		if filter.Status != "" && filter.Scope != TicketListScopeHistory && t.Status != filter.Status {
			continue
		}
		if filter.ExcludeCategory != "" && t.Category == filter.ExcludeCategory {
			continue
		}
		out = append(out, *r.cloneTicket(t, false))
	}
	return out, &TicketSummary{Total: int64(len(out))}, &pagination.PaginationResult{Total: int64(len(out)), Page: 1, PageSize: 20, Pages: 1}, nil
}

func (r *stubTicketRepo) CountUserUnread(_ context.Context, userID int64) (int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var n int64
	for _, t := range r.tickets {
		if t.UserID == userID && t.UserUnread {
			n++
		}
	}
	return n, nil
}

func (r *stubTicketRepo) MarkTicketRead(_ context.Context, id int64, markUserRead, markStaffRead bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.tickets[id]
	if !ok {
		return ErrTicketNotFound
	}
	if markUserRead {
		t.UserUnread = false
	}
	if markStaffRead {
		t.StaffUnread = false
	}
	return nil
}

func (r *stubTicketRepo) AddReplyAtomic(_ context.Context, input TicketReplyInput, setUserUnread, setStaffUnread *bool) (*TicketMessage, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.tickets[input.TicketID]
	if !ok {
		return nil, ErrTicketNotFound
	}
	now := time.Now().UTC()
	msg := TicketMessage{
		ID:             r.nextMsg,
		TicketID:       input.TicketID,
		SenderUserID:   input.SenderUserID,
		SenderRole:     input.SenderRole,
		Body:           input.Body,
		IsInternalNote: input.IsInternalNote,
		CreatedAt:      now,
	}
	r.nextMsg++
	for _, aid := range input.AttachmentIDs {
		att, ok := r.attachments[aid]
		if !ok || att.UploaderUserID != input.SenderUserID || att.TicketID != nil {
			return nil, ErrTicketAttachmentInvalid
		}
		tid, mid := input.TicketID, msg.ID
		att.TicketID = &tid
		att.MessageID = &mid
		att.IsInternalNote = input.IsInternalNote
		att.MessageSenderRole = input.SenderRole
		msg.Attachments = append(msg.Attachments, *att)
	}
	oldStatus := t.Status
	t.Messages = append(t.Messages, msg)
	if input.NextStatus != "" {
		t.Status = input.NextStatus
		if input.NextStatus == TicketStatusResolved && t.ResolvedAt == nil {
			t.ResolvedAt = &now
		}
	}
	if t.Category == TicketCategoryInvoice && oldStatus != TicketStatusResolved && t.ResolvedAt == nil && input.NextStatus == TicketStatusClosed && t.Invoice != nil {
		for _, oid := range t.Invoice.OrderIDs {
			delete(r.invoicedOrders, oid)
		}
		for i := range t.Invoice.Orders {
			t.Invoice.Orders[i].Status = "released"
		}
	}
	if setUserUnread != nil {
		t.UserUnread = *setUserUnread
	}
	if setStaffUnread != nil {
		t.StaffUnread = *setStaffUnread
	}
	cp := msg
	return &cp, nil
}

func (r *stubTicketRepo) UpdateTicketStatusOrPriority(_ context.Context, id int64, status, priority *string) (*SupportTicket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.tickets[id]
	if !ok {
		return nil, ErrTicketNotFound
	}
	oldStatus := t.Status
	if status != nil {
		t.Status = *status
		if *status == TicketStatusResolved && t.ResolvedAt == nil {
			now := time.Now().UTC()
			t.ResolvedAt = &now
		}
	}
	if priority != nil {
		t.Priority = *priority
	}
	if t.Category == TicketCategoryInvoice && oldStatus != TicketStatusResolved && t.ResolvedAt == nil && status != nil && *status == TicketStatusClosed && t.Invoice != nil {
		for _, oid := range t.Invoice.OrderIDs {
			delete(r.invoicedOrders, oid)
		}
		for i := range t.Invoice.Orders {
			t.Invoice.Orders[i].Status = "released"
		}
	}
	return r.cloneTicket(t, true), nil
}

func (r *stubTicketRepo) UpdateTicketInvoiceFee(_ context.Context, ticketID int64, feeAmount float64) (*SupportTicket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.tickets[ticketID]
	if !ok {
		return nil, ErrTicketNotFound
	}
	if t.Invoice == nil {
		return nil, ErrTicketInvalidInput
	}
	ordersCents := int64(math.Round(t.Invoice.OrdersAmount * 100))
	feeCents := int64(math.Round(feeAmount * 100))
	if feeCents < 0 || ordersCents+feeCents <= 0 {
		return nil, ErrTicketInvalidInput
	}
	t.Invoice.FeeAmount = float64(feeCents) / 100
	t.Invoice.TotalAmount = float64(ordersCents+feeCents) / 100
	t.UpdatedAt = time.Now().UTC()
	return r.cloneTicket(t, true), nil
}

func (r *stubTicketRepo) EscalateTicketAtomic(_ context.Context, id int64, actorUserID int64, note string) (*SupportTicket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.tickets[id]
	if !ok {
		return nil, ErrTicketNotFound
	}
	if t.HandlerScope == TicketHandlerScopeAdmin {
		return nil, ErrTicketAlreadyEscalated
	}
	now := time.Now().UTC()
	t.HandlerScope = TicketHandlerScopeAdmin
	t.EscalatedAt = &now
	t.EscalatedBy = &actorUserID
	t.EscalationNote = note
	t.StaffUnread = true
	t.Messages = append(t.Messages, TicketMessage{
		ID:             r.nextMsg,
		TicketID:       id,
		SenderUserID:   actorUserID,
		SenderRole:     TicketRoleSystem,
		Body:           "escalated: " + note,
		IsInternalNote: true,
		CreatedAt:      now,
	})
	r.nextMsg++
	return r.cloneTicket(t, true), nil
}

func (r *stubTicketRepo) CreateAttachment(_ context.Context, att *TicketAttachment) (*TicketAttachment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id := r.nextAtt
	r.nextAtt++
	cp := *att
	cp.ID = id
	cp.CreatedAt = time.Now().UTC()
	r.attachments[id] = &cp
	out := cp
	return &out, nil
}

func (r *stubTicketRepo) GetAttachmentByID(_ context.Context, id int64) (*TicketAttachment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	att, ok := r.attachments[id]
	if !ok {
		return nil, ErrTicketAttachmentMissing
	}
	cp := *att
	return &cp, nil
}

func (r *stubTicketRepo) CountOrphanAttachmentsByUser(_ context.Context, userID int64) (int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var cnt int64
	for _, att := range r.attachments {
		if att.UploaderUserID == userID && att.TicketID == nil {
			cnt++
		}
	}
	return cnt, nil
}

func (r *stubTicketRepo) DeleteExpiredOrphanAttachments(_ context.Context, cutoff time.Time, limit int) ([]string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	keys := make([]string, 0)
	for id, att := range r.attachments {
		if att.TicketID == nil && att.CreatedAt.Before(cutoff) {
			keys = append(keys, att.StorageKey)
			delete(r.attachments, id)
			if limit > 0 && len(keys) >= limit {
				break
			}
		}
	}
	return keys, nil
}

func (r *stubTicketRepo) HasActiveOrIssuedInvoiceForOrder(_ context.Context, paymentOrderID int64) (bool, string, string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if ticketNo, ok := r.invoicedOrders[paymentOrderID]; ok {
		for _, t := range r.tickets {
			if t.TicketNo == ticketNo {
				return true, ticketNo, t.Status, nil
			}
		}
		return true, ticketNo, TicketStatusOpen, nil
	}
	return false, "", "", nil
}

func (r *stubTicketRepo) ListInvoiceableOrders(_ context.Context, userID int64) ([]InvoiceableOrder, *InvoiceProfile, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make([]InvoiceableOrder, 0, len(r.orders))
	for _, ord := range r.orders {
		cp := *ord
		if tNo, ok := r.invoicedOrders[ord.OrderID]; ok {
			cp.AlreadyInvoiced = true
			cp.InvoiceTicketNo = tNo
		}
		out = append(out, cp)
	}
	return out, r.lastProfile[userID], nil
}

func (r *stubTicketRepo) ListInvoiceProfiles(_ context.Context, userID int64) ([]InvoiceProfile, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]InvoiceProfile(nil), r.savedProfiles[userID]...), nil
}

func (r *stubTicketRepo) UpsertInvoiceProfile(_ context.Context, userID int64, profile InvoiceProfile) (*InvoiceProfile, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	list := r.savedProfiles[userID]
	for i := range list {
		if (profile.ID > 0 && list[i].ID == profile.ID) ||
			(list[i].InvoiceType == profile.InvoiceType && list[i].Title == profile.Title && list[i].TaxID == profile.TaxID) {
			profile.ID = list[i].ID
			list[i] = profile
			r.savedProfiles[userID] = list
			cp := profile
			return &cp, nil
		}
	}
	profile.ID = r.nextProfile
	r.nextProfile++
	r.savedProfiles[userID] = append([]InvoiceProfile{profile}, list...)
	cp := profile
	return &cp, nil
}

func (r *stubTicketRepo) DeleteInvoiceProfile(_ context.Context, userID, profileID int64) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	list := r.savedProfiles[userID]
	out := make([]InvoiceProfile, 0, len(list))
	for _, p := range list {
		if p.ID != profileID {
			out = append(out, p)
		}
	}
	r.savedProfiles[userID] = out
	return nil
}

func (r *stubTicketRepo) GetNotificationTargets(_ context.Context, ticketID int64) (*TicketNotificationTarget, []string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	t, ok := r.tickets[ticketID]
	if !ok {
		return nil, nil, ErrTicketNotFound
	}
	tgt := &TicketNotificationTarget{
		UserEmail:        r.userEmails[t.UserID],
		UserUsername:     "tester",
		SubsiteID:        t.SubsiteID,
		SubsiteName:      "Subsite Alpha",
		SubsiteDomain:    "alpha.example.com",
		SubsiteOwnerMail: r.ownerEmail,
	}
	return tgt, append([]string(nil), r.adminEmails...), nil
}

func (r *stubTicketRepo) GetUserBalance(_ context.Context, userID int64) (float64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if bal, ok := r.userBalances[userID]; ok {
		return bal, nil
	}
	return 100.0, nil
}

func (r *stubTicketRepo) HasUserPaymentOrderByNo(_ context.Context, userID int64, orderNo string) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if orders, ok := r.ownedOrderNos[userID]; ok {
		return orders[strings.TrimSpace(orderNo)], nil
	}
	return false, nil
}

type stubTicketEmailSender struct {
	mu    sync.Mutex
	calls []struct{ category, to, subject, body string }
}

func (s *stubTicketEmailSender) SendGuardedEmail(_ context.Context, category, to, subject, body string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.calls = append(s.calls, struct{ category, to, subject, body string }{category, to, subject, body})
	return nil
}

func TestTicketService_RoutingScreenshotsEscalationAndNotifications(t *testing.T) {
	ctx := context.Background()
	settingValues := map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "true",
		SettingKeySiteName:                 "Sub2API",
		SettingKeyFrontendURL:              "https://api.example.com",
	}
	settingRepo := &stubSubsiteSettingRepo{values: settingValues}
	settingSvc := NewSettingService(settingRepo, nil)

	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	ticketRepo := newStubTicketRepo()
	mailer := &stubTicketEmailSender{}
	svc := NewTicketService(ticketRepo, settingSvc, nil, subSvc, &config.Config{})
	svc.SetEmailSender(mailer)
	tmpDir := t.TempDir()
	svc.SetStorageDir(tmpDir)

	// 1. Screenshot upload validation: reject SVG & accept real PNG header
	_, err := svc.UploadScreenshot(ctx, 200, "xss.svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`))
	require.ErrorIs(t, err, ErrTicketAttachmentInvalid)

	pngBytes := append([]byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, bytes.Repeat([]byte{0x00}, 32)...)
	att, err := svc.UploadScreenshot(ctx, 200, "err<script>.png", pngBytes)
	require.NoError(t, err)
	require.Equal(t, "image/png", att.MimeType)
	require.True(t, strings.HasSuffix(att.StorageKey, ".png"))
	_, statErr := os.Stat(filepath.Join(tmpDir, filepath.FromSlash(att.StorageKey)))
	require.NoError(t, statErr)

	// 2. Subsite user creates ticket -> routed to subsite_owner + notifies subsite owner email
	subTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:        200,
		Subject:       "额度异常 <script>alert(1)</script>",
		Category:      TicketCategoryAPIError,
		Priority:      TicketPriorityHigh,
		Body:          "请求报错请协助核查",
		AttachmentIDs: []int64{att.ID},
	})
	require.NoError(t, err)
	require.NotNil(t, subTicket.SubsiteID)
	require.Equal(t, int64(10), *subTicket.SubsiteID)
	require.Equal(t, TicketHandlerScopeSubsiteOwner, subTicket.HandlerScope)
	require.Len(t, subTicket.Messages, 1)
	require.Len(t, subTicket.Messages[0].Attachments, 1)
	svc.WaitNotifications()

	mailer.mu.Lock()
	require.Len(t, mailer.calls, 1)
	require.Equal(t, "owner@subsite.example.com", mailer.calls[0].to)
	require.NotContains(t, mailer.calls[0].body, "<script>alert(1)</script>")
	mailer.mu.Unlock()

	// 3. Other subsite owner (20) cannot read or download attachments of subsite 10
	_, err = svc.GetSubsiteTicket(ctx, 20, subTicket.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, _, err = svc.OpenAttachment(ctx, 2000, false, 20, subTicket.ID, att.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)

	// Owning subsite (10) & ticket author (200) & admin can read attachment
	_, path, err := svc.OpenAttachment(ctx, 1000, false, 10, subTicket.ID, att.ID)
	require.NoError(t, err)
	require.NotEmpty(t, path)

	// 4. Escalate to main admin -> hides internal note from end user & notifies admin
	escalated, err := svc.EscalateToAdmin(ctx, 10, 1000, subTicket.ID, "需主站排查上游通道日志")
	require.NoError(t, err)
	require.Equal(t, TicketHandlerScopeAdmin, escalated.HandlerScope)
	svc.WaitNotifications()

	mailer.mu.Lock()
	require.Len(t, mailer.calls, 2)
	require.Equal(t, "admin@main.example.com", mailer.calls[1].to)
	mailer.mu.Unlock()

	userView, err := svc.GetUserTicket(ctx, 200, subTicket.ID)
	require.NoError(t, err)
	for _, m := range userView.Messages {
		require.False(t, m.IsInternalNote)
	}

	// 5. Admin replies -> notifies user using subsite brand/domain, then notify switch off disables mail
	_, err = svc.ReplyAsAdmin(ctx, 1, subTicket.ID, "已联系上游恢复，请重试", false, nil, TicketStatusResolved)
	require.NoError(t, err)
	svc.WaitNotifications()
	mailer.mu.Lock()
	require.Len(t, mailer.calls, 3)
	require.Equal(t, "subuser@example.com", mailer.calls[2].to)
	require.Contains(t, mailer.calls[2].subject, "Subsite Alpha")
	require.Contains(t, mailer.calls[2].body, "https://alpha.example.com/tickets")
	mailer.mu.Unlock()

	// Main-site user ticket routes straight to admin; when email notify disabled, no email fires
	settingValues[SettingKeyTicketEmailNotifyEnabled] = "false"
	mainTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:  100,
		Subject: "主站充值核对",
		Body:    "订单未到账",
	})
	require.NoError(t, err)
	require.Nil(t, mainTicket.SubsiteID)
	require.Equal(t, TicketHandlerScopeAdmin, mainTicket.HandlerScope)
	svc.WaitNotifications()
	mailer.mu.Lock()
	require.Len(t, mailer.calls, 3)
	mailer.mu.Unlock()

	// 6. Disabling ticket master switch blocks new ticket creation
	settingValues[SettingKeyTicketEnabled] = "false"
	_, err = svc.CreateUserTicket(ctx, CreateTicketInput{UserID: 100, Subject: "x", Body: "y"})
	require.ErrorIs(t, err, ErrTicketDisabled)
}

func TestTicketService_InvoiceMultiOrderAndDeduplication(t *testing.T) {
	repo := newStubTicketRepo()
	now := time.Now().UTC()
	repo.orders[501] = &InvoiceableOrder{
		OrderID:        501,
		OrderNo:        "PAY20261201001",
		OrderType:      "balance",
		PaymentType:    "alipay",
		PayAmount:      100.00,
		InvoiceableAmt: 100.00,
		PaidAt:         &now,
		CreatedAt:      now,
	}
	repo.orders[502] = &InvoiceableOrder{
		OrderID:        502,
		OrderNo:        "PAY20261201002",
		OrderType:      "subscription",
		PaymentType:    "wxpay",
		PayAmount:      49.50,
		InvoiceableAmt: 49.50,
		PaidAt:         &now,
		CreatedAt:      now,
	}

	settingRepo := &stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "true",
		SettingKeySiteName:                 "Sub2API Demo",
		SettingKeyFrontendURL:              "https://api.example.com",
	}}
	settingSvc := NewSettingService(settingRepo, nil)
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)
	mailer := &stubTicketEmailSender{}
	svc := NewTicketService(repo, settingSvc, nil, subSvc, &config.Config{})
	svc.SetEmailSender(mailer)
	ctx := context.Background()

	// 1. Company invoice without tax_id must fail
	_, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Category: TicketCategoryInvoice,
		Invoice: &CreateTicketInvoiceInput{
			InvoiceType:  TicketInvoiceTypeCompanyNormal,
			Title:        "星河科技有限公司",
			ReceiveEmail: "finance@xinghe.test",
			OrderIDs:     []int64{501},
		},
	})
	require.ErrorIs(t, err, ErrTicketInvalidInput)

	// 2. Multi-order invoice creates ticket with fixed "信息技术服务费" and routes to admin even for subsite user
	created, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Category: TicketCategoryInvoice,
		Invoice: &CreateTicketInvoiceInput{
			InvoiceType:  TicketInvoiceTypeCompanyNormal,
			Title:        "星河科技有限公司",
			TaxID:        "91310000MA1K12345X",
			ReceiveEmail: "finance@xinghe.test",
			OrderIDs:     []int64{501, 502, 501},
		},
	})
	require.NoError(t, err)
	require.Equal(t, TicketCategoryInvoice, created.Category)
	require.Equal(t, TicketHandlerScopeAdmin, created.HandlerScope)
	require.NotNil(t, created.Invoice)
	require.Equal(t, TicketInvoiceItemDefault, created.Invoice.ItemName)
	require.Equal(t, 2, created.Invoice.OrderCount)
	require.InDelta(t, 149.50, created.Invoice.TotalAmount, 0.001)
	svc.WaitNotifications()

	mailer.mu.Lock()
	require.Len(t, mailer.calls, 1)
	require.Equal(t, "admin@main.example.com", mailer.calls[0].to)
	require.Contains(t, mailer.calls[0].body, TicketInvoiceItemDefault)
	mailer.mu.Unlock()

	// 3. Reusing already-invoiced order fails with conflict
	_, err = svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Category: TicketCategoryInvoice,
		Invoice: &CreateTicketInvoiceInput{
			InvoiceType:  TicketInvoiceTypeCompanyNormal,
			Title:        "星河科技有限公司",
			TaxID:        "91310000MA1K12345X",
			ReceiveEmail: "finance@xinghe.test",
			OrderIDs:     []int64{502},
		},
	})
	require.ErrorIs(t, err, ErrTicketInvoiceAlreadyApplied)

	// 4. ListUserInvoiceableOrders reports both orders invoiced + last_profile remembered
	listRes, err := svc.ListUserInvoiceableOrders(ctx, 200)
	require.NoError(t, err)
	require.Equal(t, TicketInvoiceItemDefault, listRes.DefaultItemName)
	require.NotNil(t, listRes.LastProfile)
	require.Equal(t, "星河科技有限公司", listRes.LastProfile.Title)
	for _, ord := range listRes.Items {
		require.True(t, ord.AlreadyInvoiced)
		require.Equal(t, created.TicketNo, ord.InvoiceTicketNo)
	}

	// 5. Save, update, list & delete reusable invoice profiles
	saved1, err := svc.SaveUserInvoiceProfile(ctx, 200, InvoiceProfile{
		InvoiceType:  TicketInvoiceTypeCompanySpecial,
		Title:        "未来计算有限公司",
		TaxID:        "91110000MA0012345Y",
		ReceiveEmail: "ap@future.test",
		BankName:     "招商银行北京分行",
		IsDefault:    true,
	})
	require.NoError(t, err)
	require.Greater(t, saved1.ID, int64(0))

	listAfterSave, err := svc.ListUserInvoiceableOrders(ctx, 200)
	require.NoError(t, err)
	require.Len(t, listAfterSave.SavedProfiles, 1)
	require.Equal(t, "未来计算有限公司", listAfterSave.SavedProfiles[0].Title)

	require.NoError(t, svc.DeleteUserInvoiceProfile(ctx, 200, saved1.ID))
	listAfterDel, err := svc.ListUserInvoiceableOrders(ctx, 200)
	require.NoError(t, err)
	require.Empty(t, listAfterDel.SavedProfiles)
}

func TestCreateUserTicket_MinBalanceThreshold(t *testing.T) {
	ctx := context.Background()
	settingValues := map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "false",
		SettingKeyTicketMinBalance:         "20",
	}
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: settingValues}, nil)

	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10 // 分站 10 默认 TicketMinBalance = 0
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	ticketRepo := newStubTicketRepo()
	ticketRepo.userBalances[100] = -0.05 // 主站用户余额不足 20
	ticketRepo.userBalances[200] = -0.05 // 分站用户余额不足 20

	svc := NewTicketService(ticketRepo, settingSvc, nil, subSvc, &config.Config{})

	// 1. 主站用户余额 -0.05 < 20 -> 拒绝
	_, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   100,
		Subject:  "主站余额不足拦截",
		Category: TicketCategoryBilling,
		Body:     "测试拦截",
	})
	require.Error(t, err)
	require.Contains(t, err.Error(), "20.00")

	// 主站用户余额满 20 -> 放行
	ticketRepo.userBalances[100] = 20.0
	mainOK, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   100,
		Subject:  "主站余额达标",
		Category: TicketCategoryBilling,
		Body:     "测试放行",
	})
	require.NoError(t, err)
	require.NotNil(t, mainOK)

	// 2. 主站设 50，但分站 10 设为 0 -> 分站用户独立生效，-0.05 仍放行
	settingValues[SettingKeyTicketMinBalance] = "50"
	subOK, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "分站关闭门槛",
		Category: TicketCategoryAPIError,
		Body:     "分站为0放行",
	})
	require.NoError(t, err)
	require.NotNil(t, subOK)

	// 3. 分站 10 独立设为 20 -> 19.99 拦截，20.00 放行
	subRepo.subsites[10].TicketMinBalance = 20
	ticketRepo.userBalances[200] = 19.99
	_, err = svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "分站余额不足",
		Category: TicketCategoryAPIError,
		Body:     "应被拦截",
	})
	require.Error(t, err)
	require.Contains(t, err.Error(), "20.00")

	ticketRepo.userBalances[200] = 20.0
	subOK2, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "分站余额达标",
		Category: TicketCategoryAPIError,
		Body:     "应放行",
	})
	require.NoError(t, err)
	require.NotNil(t, subOK2)
}

func TestTicketService_SubsiteIsolation_InternalAttachment_AndInvoiceRelease(t *testing.T) {
	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "false",
	}}, nil)
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	repo := newStubTicketRepo()
	repo.orders[601] = &InvoiceableOrder{OrderID: 601, OrderNo: "ORD-601", PayAmount: 100, InvoiceableAmt: 100}
	svc := NewTicketService(repo, settingSvc, nil, subSvc, &config.Config{})
	svc.SetStorageDir(t.TempDir())

	// Create invoice ticket for subsite user -> handler_scope=admin, category=invoice, subsite_id=10
	invTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Category: TicketCategoryInvoice,
		Invoice: &CreateTicketInvoiceInput{
			InvoiceType:  TicketInvoiceTypeCompanyNormal,
			Title:        "星河科技",
			TaxID:        "91310000MA1K12345X",
			ReceiveEmail: "fin@xinghe.test",
			OrderIDs:     []int64{601},
		},
	})
	require.NoError(t, err)

	// Subsite owner cannot list, view, reply, close, or escalate invoice tickets.
	items, _, _, err := svc.ListSubsiteTickets(ctx, 10, TicketListFilter{})
	require.NoError(t, err)
	require.Empty(t, items)

	_, err = svc.GetSubsiteTicket(ctx, 10, invTicket.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, err = svc.ReplyAsSubsiteOwner(ctx, 10, 1, invTicket.ID, "hi", false, nil, "")
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, err = svc.UpdateSubsiteTicketStatus(ctx, 10, invTicket.ID, TicketStatusClosed)
	require.ErrorIs(t, err, ErrTicketForbidden)

	// Closing non-resolved invoice ticket by admin releases locked order; active check reflects release.
	hasInv, _, _, err := svc.HasActiveOrIssuedInvoiceForOrder(ctx, 601)
	require.NoError(t, err)
	require.True(t, hasInv)

	closedStatus := TicketStatusClosed
	_, err = svc.UpdateAdminTicket(ctx, invTicket.ID, &closedStatus, nil)
	require.NoError(t, err)
	hasInvAfter, _, _, err := svc.HasActiveOrIssuedInvoiceForOrder(ctx, 601)
	require.NoError(t, err)
	require.False(t, hasInvAfter)

	// Internal note attachment is hidden from both ticket owner and subsite owner, readable by admin.
	pngHeader := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 0}
	att, err := svc.UploadScreenshot(ctx, 1, "secret.png", pngHeader)
	require.NoError(t, err)
	normalTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "普通工单",
		Category: TicketCategoryAPIError,
		Body:     "帮看看",
	})
	require.NoError(t, err)
	_, err = svc.ReplyAsAdmin(ctx, 1, normalTicket.ID, "内部截图", true, []int64{att.ID}, "")
	require.NoError(t, err)

	_, _, err = svc.OpenAttachment(ctx, 200, false, 0, normalTicket.ID, att.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, _, err = svc.OpenAttachment(ctx, 999, false, 10, normalTicket.ID, att.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, _, err = svc.OpenAttachment(ctx, 1, true, 0, normalTicket.ID, att.ID)
	require.NoError(t, err)

	// Orphan attachment quota per user & expired orphan cleanup
	for i := 0; i < TicketMaxOrphanAttachmentsPerUser; i++ {
		_, upErr := svc.UploadScreenshot(ctx, 777, "shot.png", pngHeader)
		require.NoError(t, upErr)
	}
	_, overErr := svc.UploadScreenshot(ctx, 777, "over.png", pngHeader)
	require.ErrorIs(t, overErr, ErrTicketAttachmentLimitExceeded)

	repo.mu.Lock()
	for _, a := range repo.attachments {
		if a.UploaderUserID == 777 {
			a.CreatedAt = time.Now().UTC().Add(-48 * time.Hour)
		}
	}
	repo.mu.Unlock()
	cleaned, err := svc.CleanupOrphanAttachments(ctx, 24*time.Hour)
	require.NoError(t, err)
	require.Equal(t, TicketMaxOrphanAttachmentsPerUser, cleaned)
}

func TestTicketService_IPWhitelistCategoryRoutesToPlatformAdmin(t *testing.T) {
	t.Parallel()
	require.Equal(t, TicketCategoryIPWhitelist, normalizeTicketCategory(" IP_WHITELIST "))

	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "false",
	}}, nil)
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	repo := newStubTicketRepo()
	repo.userBalances[200] = 50
	svc := NewTicketService(repo, settingSvc, nil, subSvc, &config.Config{})

	ipTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "申请额外 IP 白名单",
		Category: TicketCategoryIPWhitelist,
		Body:     "需要申请公司出口网段 203.0.113.0/24",
	})
	require.NoError(t, err)
	require.Equal(t, TicketCategoryIPWhitelist, ipTicket.Category)
	require.Equal(t, TicketHandlerScopeAdmin, ipTicket.HandlerScope)
	require.NotNil(t, ipTicket.SubsiteID)
	require.Equal(t, int64(10), *ipTicket.SubsiteID)

	// 分站站长不可查看、回复或操作 IP 白名单工单
	_, err = svc.GetSubsiteTicket(ctx, 10, ipTicket.ID)
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, err = svc.ReplyAsSubsiteOwner(ctx, 10, 1, ipTicket.ID, "hi", false, nil, "")
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, err = svc.UpdateSubsiteTicketStatus(ctx, 10, ipTicket.ID, TicketStatusClosed)
	require.ErrorIs(t, err, ErrTicketForbidden)
	_, err = svc.EscalateToAdmin(ctx, 10, 1, ipTicket.ID, "note")
	require.ErrorIs(t, err, ErrTicketForbidden)

	// 管理员队列可见
	adminItems, _, _, err := svc.ListAdminTickets(ctx, TicketListFilter{Scope: TicketHandlerScopeAdmin})
	require.NoError(t, err)
	require.Len(t, adminItems, 1)
	require.Equal(t, ipTicket.ID, adminItems[0].ID)
}

func TestTicketService_PDFAttachmentAndInvoiceFee(t *testing.T) {
	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "true",
		SettingKeySiteName:                 "Sub2API Demo",
		SettingKeyFrontendURL:              "https://api.example.com",
	}}, nil)
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	repo := newStubTicketRepo()
	now := time.Now().UTC()
	repo.orders[701] = &InvoiceableOrder{
		OrderID:        701,
		OrderNo:        "PAY20261205001",
		OrderType:      "balance",
		PayAmount:      100.00,
		InvoiceableAmt: 100.00,
		PaidAt:         &now,
		CreatedAt:      now,
	}
	repo.orders[702] = &InvoiceableOrder{
		OrderID:        702,
		OrderNo:        "PAY20261205002",
		OrderType:      "subscription",
		PayAmount:      49.50,
		InvoiceableAmt: 49.50,
		PaidAt:         &now,
		CreatedAt:      now,
	}

	mailer := &stubTicketEmailSender{}
	svc := NewTicketService(repo, settingSvc, nil, subSvc, &config.Config{})
	svc.SetEmailSender(mailer)
	tmpDir := t.TempDir()
	svc.SetStorageDir(tmpDir)

	// 1. 合法 PDF 上传放行，伪造 .pdf（HTML）与超 10MB 均拒绝
	fakePDF := []byte("<html><script>alert(1)</script></html>")
	_, err := svc.UploadScreenshot(ctx, 200, "evil.pdf", fakePDF)
	require.ErrorIs(t, err, ErrTicketAttachmentInvalid)

	oversizedPDF := append([]byte("%PDF-1.4\n"), bytes.Repeat([]byte{'A'}, TicketMaxAttachmentBytes)...)
	_, err = svc.UploadScreenshot(ctx, 200, "huge.pdf", oversizedPDF)
	require.ErrorIs(t, err, ErrTicketAttachmentInvalid)

	validPDF := []byte("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n")
	pdfAtt, err := svc.UploadScreenshot(ctx, 200, "invoice-voucher.pdf", validPDF)
	require.NoError(t, err)
	require.Equal(t, "application/pdf", pdfAtt.MimeType)
	require.True(t, strings.HasSuffix(pdfAtt.StorageKey, ".pdf"))

	// 2. 非法加开票手续费（负数 / NaN / 超上限）应拒绝
	for _, invalidFee := range []float64{-1, math.NaN(), TicketMaxInvoiceFeeAmount + 1} {
		_, err = svc.CreateUserTicket(ctx, CreateTicketInput{
			UserID:   200,
			Category: TicketCategoryInvoice,
			Invoice: &CreateTicketInvoiceInput{
				InvoiceType:  TicketInvoiceTypeCompanyNormal,
				Title:        "星河科技",
				TaxID:        "91310000MA1K12345X",
				ReceiveEmail: "fin@xinghe.test",
				FeeAmount:    invalidFee,
				OrderIDs:     []int64{701},
			},
		})
		require.ErrorIs(t, err, ErrTicketInvalidInput)
	}

	// 3. 携带加开票手续费与 PDF 附件创建开票工单 -> 订单总额 149.50 + 手续费 12.50 = 162.00
	created, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:        200,
		Category:      TicketCategoryInvoice,
		AttachmentIDs: []int64{pdfAtt.ID},
		Invoice: &CreateTicketInvoiceInput{
			InvoiceType:  TicketInvoiceTypeCompanyNormal,
			Title:        "星河科技有限公司",
			TaxID:        "91310000MA1K12345X",
			ReceiveEmail: "fin@xinghe.test",
			FeeAmount:    12.50,
			OrderIDs:     []int64{701, 702},
		},
	})
	require.NoError(t, err)
	require.NotNil(t, created.Invoice)
	require.InDelta(t, 149.50, created.Invoice.OrdersAmount, 0.001)
	require.InDelta(t, 12.50, created.Invoice.FeeAmount, 0.001)
	require.InDelta(t, 162.00, created.Invoice.TotalAmount, 0.001)
	require.Len(t, created.Messages[0].Attachments, 1)
	require.Equal(t, "application/pdf", created.Messages[0].Attachments[0].MimeType)
	svc.WaitNotifications()

	mailer.mu.Lock()
	require.Len(t, mailer.calls, 1)
	require.Contains(t, mailer.calls[0].body, "12.50")
	require.Contains(t, mailer.calls[0].body, "162.00")
	mailer.mu.Unlock()

	// 用户与管理员可读取该 PDF 附件
	openedAtt, fullPath, err := svc.OpenAttachment(ctx, 200, false, 0, created.ID, pdfAtt.ID)
	require.NoError(t, err)
	require.Equal(t, "application/pdf", openedAtt.MimeType)
	require.NotEmpty(t, fullPath)

	// 4. 管理员调整开票手续费 -> 重算总金额；非开票工单与已关闭工单拒绝调整
	updated, err := svc.UpdateAdminTicketInvoiceFee(ctx, created.ID, 18.80)
	require.NoError(t, err)
	require.InDelta(t, 149.50, updated.Invoice.OrdersAmount, 0.001)
	require.InDelta(t, 18.80, updated.Invoice.FeeAmount, 0.001)
	require.InDelta(t, 168.30, updated.Invoice.TotalAmount, 0.001)

	normalTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "普通工单",
		Category: TicketCategoryBilling,
		Body:     "普通问题",
	})
	require.NoError(t, err)
	_, err = svc.UpdateAdminTicketInvoiceFee(ctx, normalTicket.ID, 5)
	require.ErrorIs(t, err, ErrTicketInvalidInput)

	closedStatus := TicketStatusClosed
	_, err = svc.UpdateAdminTicket(ctx, created.ID, &closedStatus, nil)
	require.NoError(t, err)
	_, err = svc.UpdateAdminTicketInvoiceFee(ctx, created.ID, 20)
	require.ErrorIs(t, err, ErrTicketClosed)
}

func TestTicketService_InternalNoteCanCloseAndReleaseInvoice(t *testing.T) {
	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "true",
		SettingKeySiteName:                 "Sub2API Demo",
		SettingKeyFrontendURL:              "https://api.example.com",
	}}, nil)
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	repo := newStubTicketRepo()
	now := time.Now().UTC()
	repo.orders[801] = &InvoiceableOrder{
		OrderID:        801,
		OrderNo:        "PAY20261206001",
		OrderType:      "balance",
		PayAmount:      35.00,
		InvoiceableAmt: 35.00,
		PaidAt:         &now,
		CreatedAt:      now,
	}

	mailer := &stubTicketEmailSender{}
	svc := NewTicketService(repo, settingSvc, nil, subSvc, &config.Config{})
	svc.SetEmailSender(mailer)

	invTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "内部备注关单测试",
		Category: TicketCategoryInvoice,
		Body:     "测试订单开票",
		Invoice: &CreateTicketInvoiceInput{
			InvoiceType:  TicketInvoiceTypeCompanyNormal,
			Title:        "测试抬头",
			TaxID:        "91310000MA1K12345X",
			ReceiveEmail: "billing@example.test",
			FeeAmount:    0,
			OrderIDs:     []int64{801},
		},
	})
	require.NoError(t, err)
	svc.WaitNotifications()

	mailer.mu.Lock()
	mailer.calls = nil
	mailer.mu.Unlock()

	_, err = svc.ReplyAsAdmin(ctx, 1, invTicket.ID, "内部归档直接关单", true, nil, TicketStatusClosed)
	require.NoError(t, err)
	svc.WaitNotifications()

	gotInv, err := svc.GetAdminTicket(ctx, invTicket.ID)
	require.NoError(t, err)
	require.Equal(t, TicketStatusClosed, gotInv.Status)
	require.False(t, gotInv.UserUnread)

	mailer.mu.Lock()
	require.Empty(t, mailer.calls)
	mailer.mu.Unlock()

	hasInv, _, _, err := svc.HasActiveOrIssuedInvoiceForOrder(ctx, 801)
	require.NoError(t, err)
	require.False(t, hasInv)

	subTicket, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "分站内部备注测试",
		Category: TicketCategoryBilling,
		Body:     "普通问题",
	})
	require.NoError(t, err)

	_, err = svc.ReplyAsSubsiteOwner(ctx, 10, 1, subTicket.ID, "只记备注不改状态", true, nil, "")
	require.NoError(t, err)
	gotSub1, err := svc.GetSubsiteTicket(ctx, 10, subTicket.ID)
	require.NoError(t, err)
	require.Equal(t, TicketStatusOpen, gotSub1.Status)

	_, err = svc.ReplyAsSubsiteOwner(ctx, 10, 1, subTicket.ID, "分站内部备注顺便关单", true, nil, TicketStatusClosed)
	require.NoError(t, err)
	gotSub2, err := svc.GetSubsiteTicket(ctx, 10, subTicket.ID)
	require.NoError(t, err)
	require.Equal(t, TicketStatusClosed, gotSub2.Status)
	require.False(t, gotSub2.UserUnread)
}

func TestTicketService_ListScopeSeparatesClosedIntoHistory(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	settingSvc := NewSettingService(&stubSubsiteSettingRepo{values: map[string]string{
		SettingKeyTicketEnabled:            "true",
		SettingKeyTicketEmailNotifyEnabled: "false",
	}}, nil)
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[200] = 10
	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	repo := newStubTicketRepo()
	svc := NewTicketService(repo, settingSvc, nil, subSvc, &config.Config{})

	openAdmin, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   100,
		Subject:  "主站活跃工单",
		Category: TicketCategoryBilling,
		Body:     "进行中",
	})
	require.NoError(t, err)

	closedAdmin, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   100,
		Subject:  "主站已关闭工单",
		Category: TicketCategoryOther,
		Body:     "已完结",
	})
	require.NoError(t, err)
	closed := TicketStatusClosed
	_, err = svc.UpdateAdminTicket(ctx, closedAdmin.ID, &closed, nil)
	require.NoError(t, err)

	openSubsite, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "分站活跃工单",
		Category: TicketCategoryAPIError,
		Body:     "排查中",
	})
	require.NoError(t, err)

	closedSubsite, err := svc.CreateUserTicket(ctx, CreateTicketInput{
		UserID:   200,
		Subject:  "分站已关闭工单",
		Category: TicketCategoryOther,
		Body:     "已关闭",
	})
	require.NoError(t, err)
	_, err = svc.UpdateSubsiteTicketStatus(ctx, 10, closedSubsite.ID, TicketStatusClosed)
	require.NoError(t, err)

	adminQueue, _, _, err := svc.ListAdminTickets(ctx, TicketListFilter{Scope: TicketHandlerScopeAdmin})
	require.NoError(t, err)
	require.Len(t, adminQueue, 1)
	require.Equal(t, openAdmin.ID, adminQueue[0].ID)

	subsiteQueue, _, _, err := svc.ListAdminTickets(ctx, TicketListFilter{Scope: TicketHandlerScopeSubsiteOwner})
	require.NoError(t, err)
	require.Len(t, subsiteQueue, 1)
	require.Equal(t, openSubsite.ID, subsiteQueue[0].ID)

	activeAll, _, _, err := svc.ListAdminTickets(ctx, TicketListFilter{Scope: TicketListScopeActive})
	require.NoError(t, err)
	require.Len(t, activeAll, 2)

	historyAll, _, _, err := svc.ListAdminTickets(ctx, TicketListFilter{Scope: TicketListScopeHistory})
	require.NoError(t, err)
	require.Len(t, historyAll, 2)
	for _, item := range historyAll {
		require.Equal(t, TicketStatusClosed, item.Status)
	}

	// Subsite owner active vs history tabs
	subActive, _, _, err := svc.ListSubsiteTickets(ctx, 10, TicketListFilter{Scope: TicketListScopeActive})
	require.NoError(t, err)
	require.Len(t, subActive, 1)
	require.Equal(t, openSubsite.ID, subActive[0].ID)

	subHistory, _, _, err := svc.ListSubsiteTickets(ctx, 10, TicketListFilter{Scope: TicketListScopeHistory})
	require.NoError(t, err)
	require.Len(t, subHistory, 1)
	require.Equal(t, closedSubsite.ID, subHistory[0].ID)
}
