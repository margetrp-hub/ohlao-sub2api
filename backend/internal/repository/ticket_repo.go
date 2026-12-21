package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

type ticketRepository struct {
	db *sql.DB
}

func NewTicketRepository(db *sql.DB) service.TicketRepository {
	return &ticketRepository{db: db}
}

func (r *ticketRepository) CreateTicketAtomic(ctx context.Context, ticket *service.SupportTicket, initialMsg *service.TicketMessage, attachmentIDs []int64) (*service.SupportTicket, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	type lockedOrder struct {
		ID        int64
		OrderNo   string
		OrderType string
		PayAmount float64
		PaidAt    sql.NullTime
	}
	var lockedOrders []lockedOrder
	var totalAmount float64
	relatedOrderNo := ticket.RelatedOrderNo

	if ticket.Invoice != nil {
		if len(ticket.Invoice.OrderIDs) == 0 {
			return nil, service.ErrTicketInvoiceOrderInvalid
		}
		oRows, err := tx.QueryContext(ctx, `
			SELECT
				po.id,
				CASE WHEN po.out_trade_no <> '' THEN po.out_trade_no ELSE 'ORD-' || po.id::text END AS order_no,
				COALESCE(po.order_type, 'balance'),
				po.pay_amount,
				po.refund_amount,
				po.paid_at
			FROM payment_orders po
			WHERE po.id = ANY($1)
			  AND po.user_id = $2
			  AND UPPER(po.status) IN ('COMPLETED', 'PAID')
			FOR SHARE
		`, pq.Array(ticket.Invoice.OrderIDs), ticket.UserID)
		if err != nil {
			return nil, err
		}
		orderMap := make(map[int64]lockedOrder, len(ticket.Invoice.OrderIDs))
		for oRows.Next() {
			var lo lockedOrder
			var payAmt, refundAmt float64
			if err := oRows.Scan(&lo.ID, &lo.OrderNo, &lo.OrderType, &payAmt, &refundAmt, &lo.PaidAt); err != nil {
				_ = oRows.Close()
				return nil, err
			}
			netCents := int64(math.Round((payAmt - refundAmt) * 100))
			if netCents <= 0 {
				_ = oRows.Close()
				return nil, service.ErrTicketInvoiceOrderInvalid
			}
			lo.PayAmount = float64(netCents) / 100
			orderMap[lo.ID] = lo
		}
		if err := oRows.Err(); err != nil {
			_ = oRows.Close()
			return nil, err
		}
		_ = oRows.Close()

		var totalCents int64
		orderNos := make([]string, 0, len(ticket.Invoice.OrderIDs))
		lockedOrders = make([]lockedOrder, 0, len(ticket.Invoice.OrderIDs))
		for _, oid := range ticket.Invoice.OrderIDs {
			lo, ok := orderMap[oid]
			if !ok {
				return nil, service.ErrTicketInvoiceOrderInvalid
			}
			totalCents += int64(math.Round(lo.PayAmount * 100))
			orderNos = append(orderNos, lo.OrderNo)
			lockedOrders = append(lockedOrders, lo)
		}
		feeCents := int64(math.Round(ticket.Invoice.FeeAmount * 100))
		if feeCents < 0 {
			return nil, service.ErrTicketInvalidInput
		}
		totalAmount = float64(totalCents+feeCents) / 100
		if relatedOrderNo == "" && len(orderNos) > 0 {
			if len(orderNos) <= 3 {
				relatedOrderNo = strings.Join(orderNos, ", ")
			} else {
				relatedOrderNo = fmt.Sprintf("%s 等%d笔", strings.Join(orderNos[:2], ", "), len(orderNos))
			}
			if len(relatedOrderNo) > 100 {
				relatedOrderNo = relatedOrderNo[:100]
			}
		}
	}

	var createdID int64
	var createdAt, updatedAt time.Time
	err = tx.QueryRowContext(ctx, `
		INSERT INTO support_tickets (
			ticket_no, user_id, subsite_id, handler_scope, category, priority, status,
			subject, related_order_no, related_request_id, last_reply_at, last_reply_role,
			user_unread, staff_unread
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),$11,$12,$13)
		RETURNING id, created_at, updated_at
	`, ticket.TicketNo, ticket.UserID, ticket.SubsiteID, ticket.HandlerScope, ticket.Category,
		ticket.Priority, ticket.Status, ticket.Subject, relatedOrderNo, ticket.RelatedRequestID,
		ticket.LastReplyRole, ticket.UserUnread, ticket.StaffUnread,
	).Scan(&createdID, &createdAt, &updatedAt)
	if err != nil {
		return nil, err
	}

	var msgID int64
	var msgCreatedAt time.Time
	err = tx.QueryRowContext(ctx, `
		INSERT INTO support_ticket_messages (ticket_id, sender_user_id, sender_role, body, is_internal_note)
		VALUES ($1,$2,$3,$4,FALSE)
		RETURNING id, created_at
	`, createdID, initialMsg.SenderUserID, initialMsg.SenderRole, initialMsg.Body).Scan(&msgID, &msgCreatedAt)
	if err != nil {
		return nil, err
	}

	if ticket.Invoice != nil {
		feeCents := int64(math.Round(ticket.Invoice.FeeAmount * 100))
		feeAmount := float64(feeCents) / 100
		_, err = tx.ExecContext(ctx, `
			INSERT INTO support_ticket_invoices (
				ticket_id, invoice_type, item_name, title, tax_id, receive_email,
				bank_name, bank_account, company_address, company_phone, remark,
				fee_amount, total_amount, order_count
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
		`, createdID, ticket.Invoice.InvoiceType, ticket.Invoice.ItemName, ticket.Invoice.Title,
			ticket.Invoice.TaxID, ticket.Invoice.ReceiveEmail, ticket.Invoice.BankName,
			ticket.Invoice.BankAccount, ticket.Invoice.CompanyAddress, ticket.Invoice.CompanyPhone,
			ticket.Invoice.Remark, feeAmount, totalAmount, len(lockedOrders))
		if err != nil {
			return nil, err
		}
		for _, lo := range lockedOrders {
			var issuedOrActive int
			if err := tx.QueryRowContext(ctx, `
				SELECT COUNT(*)
				FROM support_ticket_invoice_orders tio
				JOIN support_tickets st ON st.id = tio.ticket_id
				WHERE tio.payment_order_id = $1
				  AND (
				    tio.status = 'active'
				    OR (st.category = 'invoice' AND (st.status = 'resolved' OR st.resolved_at IS NOT NULL))
				  )
			`, lo.ID).Scan(&issuedOrActive); err != nil {
				return nil, err
			}
			if issuedOrActive > 0 {
				return nil, service.ErrTicketInvoiceAlreadyApplied
			}
			var paidAtPtr *time.Time
			if lo.PaidAt.Valid {
				v := lo.PaidAt.Time
				paidAtPtr = &v
			}
			_, err = tx.ExecContext(ctx, `
				INSERT INTO support_ticket_invoice_orders (
					ticket_id, payment_order_id, order_no, order_type, pay_amount, paid_at, status
				) VALUES ($1,$2,$3,$4,$5,$6,'active')
			`, createdID, lo.ID, lo.OrderNo, lo.OrderType, lo.PayAmount, paidAtPtr)
			if err != nil {
				var pqErr *pq.Error
				if errors.As(err, &pqErr) && pqErr.Code == "23505" {
					return nil, service.ErrTicketInvoiceAlreadyApplied
				}
				return nil, err
			}
		}
	}

	if len(attachmentIDs) > 0 {
		if err := bindTicketAttachmentsTx(ctx, tx, createdID, msgID, initialMsg.SenderUserID, attachmentIDs); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetTicketByID(ctx, createdID, true)
}

func bindTicketAttachmentsTx(ctx context.Context, tx *sql.Tx, ticketID, messageID, uploaderUserID int64, ids []int64) error {
	if len(ids) == 0 {
		return nil
	}
	res, err := tx.ExecContext(ctx, `
		UPDATE support_ticket_attachments
		SET ticket_id = $1, message_id = $2
		WHERE id = ANY($3)
		  AND uploader_user_id = $4
		  AND ticket_id IS NULL
		  AND message_id IS NULL
	`, ticketID, messageID, pq.Array(ids), uploaderUserID)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if int(affected) != len(ids) {
		return service.ErrTicketAttachmentInvalid
	}
	return nil
}

func (r *ticketRepository) GetTicketByID(ctx context.Context, id int64, includeInternalNotes bool) (*service.SupportTicket, error) {
	var t service.SupportTicket
	var subsiteID, escalatedBy sql.NullInt64
	var lastReplyAt, escalatedAt, resolvedAt, closedAt sql.NullTime
	err := r.db.QueryRowContext(ctx, `
		SELECT
			st.id, st.ticket_no, st.user_id, COALESCE(u.email, ''), COALESCE(u.username, ''),
			st.subsite_id, COALESCE(s.site_name, ''), st.handler_scope,
			st.escalated_at, st.escalated_by, st.escalation_note,
			st.category, st.priority, st.status, st.subject,
			st.related_order_no, st.related_request_id,
			st.last_reply_at, st.last_reply_role, st.user_unread, st.staff_unread,
			st.resolved_at, st.closed_at, st.created_at, st.updated_at
		FROM support_tickets st
		JOIN users u ON u.id = st.user_id
		LEFT JOIN subsites s ON s.id = st.subsite_id
		WHERE st.id = $1
	`, id).Scan(
		&t.ID, &t.TicketNo, &t.UserID, &t.UserEmail, &t.UserUsername,
		&subsiteID, &t.SubsiteName, &t.HandlerScope,
		&escalatedAt, &escalatedBy, &t.EscalationNote,
		&t.Category, &t.Priority, &t.Status, &t.Subject,
		&t.RelatedOrderNo, &t.RelatedRequestID,
		&lastReplyAt, &t.LastReplyRole, &t.UserUnread, &t.StaffUnread,
		&resolvedAt, &closedAt, &t.CreatedAt, &t.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTicketNotFound
		}
		return nil, err
	}
	if subsiteID.Valid {
		v := subsiteID.Int64
		t.SubsiteID = &v
	}
	if escalatedAt.Valid {
		v := escalatedAt.Time
		t.EscalatedAt = &v
	}
	if escalatedBy.Valid {
		v := escalatedBy.Int64
		t.EscalatedBy = &v
	}
	if lastReplyAt.Valid {
		v := lastReplyAt.Time
		t.LastReplyAt = &v
	}
	if resolvedAt.Valid {
		v := resolvedAt.Time
		t.ResolvedAt = &v
	}
	if closedAt.Valid {
		v := closedAt.Time
		t.ClosedAt = &v
	}

	msgQuery := `
		SELECT
			m.id, m.ticket_id, m.sender_user_id, m.sender_role,
			COALESCE(u.username, ''), COALESCE(u.email, ''),
			m.body, m.is_internal_note, m.created_at
		FROM support_ticket_messages m
		LEFT JOIN users u ON u.id = m.sender_user_id
		WHERE m.ticket_id = $1`
	if !includeInternalNotes {
		msgQuery += ` AND m.is_internal_note = FALSE`
	}
	msgQuery += ` ORDER BY m.created_at ASC, m.id ASC`

	rows, err := r.db.QueryContext(ctx, msgQuery, id)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	msgs := make([]service.TicketMessage, 0, 8)
	msgIdx := make(map[int64]int)
	for rows.Next() {
		var m service.TicketMessage
		if err := rows.Scan(
			&m.ID, &m.TicketID, &m.SenderUserID, &m.SenderRole,
			&m.SenderName, &m.SenderEmail, &m.Body, &m.IsInternalNote, &m.CreatedAt,
		); err != nil {
			return nil, err
		}
		msgIdx[m.ID] = len(msgs)
		msgs = append(msgs, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	attRows, err := r.db.QueryContext(ctx, `
		SELECT id, ticket_id, message_id, uploader_user_id, original_filename, storage_key, mime_type, size_bytes, created_at
		FROM support_ticket_attachments
		WHERE ticket_id = $1
		ORDER BY id ASC
	`, id)
	if err != nil {
		return nil, err
	}
	defer func() { _ = attRows.Close() }()

	for attRows.Next() {
		var att service.TicketAttachment
		var tid, mid sql.NullInt64
		if err := attRows.Scan(
			&att.ID, &tid, &mid, &att.UploaderUserID, &att.OriginalFilename,
			&att.StorageKey, &att.MimeType, &att.SizeBytes, &att.CreatedAt,
		); err != nil {
			return nil, err
		}
		if tid.Valid {
			v := tid.Int64
			att.TicketID = &v
		}
		if mid.Valid {
			v := mid.Int64
			att.MessageID = &v
			if idx, ok := msgIdx[v]; ok {
				msgs[idx].Attachments = append(msgs[idx].Attachments, att)
			}
		}
	}
	if err := attRows.Err(); err != nil {
		return nil, err
	}

	t.Messages = msgs
	if t.Category == service.TicketCategoryInvoice {
		inv, err := r.getTicketInvoice(ctx, id)
		if err != nil {
			return nil, err
		}
		t.Invoice = inv
	}
	return &t, nil
}

func (r *ticketRepository) getTicketInvoice(ctx context.Context, ticketID int64) (*service.TicketInvoiceInfo, error) {
	var inv service.TicketInvoiceInfo
	err := r.db.QueryRowContext(ctx, `
		SELECT
			invoice_type, item_name, title, tax_id, receive_email,
			bank_name, bank_account, company_address, company_phone, remark,
			fee_amount, total_amount, order_count, created_at
		FROM support_ticket_invoices
		WHERE ticket_id = $1
	`, ticketID).Scan(
		&inv.InvoiceType, &inv.ItemName, &inv.Title, &inv.TaxID, &inv.ReceiveEmail,
		&inv.BankName, &inv.BankAccount, &inv.CompanyAddress, &inv.CompanyPhone, &inv.Remark,
		&inv.FeeAmount, &inv.TotalAmount, &inv.OrderCount, &inv.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}

	oRows, err := r.db.QueryContext(ctx, `
		SELECT payment_order_id, order_no, order_type, pay_amount, paid_at, status
		FROM support_ticket_invoice_orders
		WHERE ticket_id = $1
		ORDER BY id ASC
	`, ticketID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = oRows.Close() }()

	inv.Orders = make([]service.TicketInvoiceOrderItem, 0, inv.OrderCount)
	inv.OrderIDs = make([]int64, 0, inv.OrderCount)
	var ordersCents int64
	for oRows.Next() {
		var item service.TicketInvoiceOrderItem
		var paidAt sql.NullTime
		if err := oRows.Scan(&item.PaymentOrderID, &item.OrderNo, &item.OrderType, &item.PayAmount, &paidAt, &item.Status); err != nil {
			return nil, err
		}
		if paidAt.Valid {
			v := paidAt.Time
			item.PaidAt = &v
		}
		ordersCents += int64(math.Round(item.PayAmount * 100))
		inv.OrderIDs = append(inv.OrderIDs, item.PaymentOrderID)
		inv.Orders = append(inv.Orders, item)
	}
	if err := oRows.Err(); err != nil {
		return nil, err
	}
	if len(inv.Orders) > 0 {
		inv.OrdersAmount = float64(ordersCents) / 100
	} else {
		inv.OrdersAmount = math.Max(0, math.Round((inv.TotalAmount-inv.FeeAmount)*100)/100)
	}
	return &inv, nil
}

func (r *ticketRepository) UpdateTicketInvoiceFee(ctx context.Context, ticketID int64, feeAmount float64) (*service.SupportTicket, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var invID int64
	err = tx.QueryRowContext(ctx, `
		SELECT id FROM support_ticket_invoices WHERE ticket_id = $1 FOR UPDATE
	`, ticketID).Scan(&invID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTicketInvalidInput
		}
		return nil, err
	}

	var ordersCents int64
	if err := tx.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(ROUND(pay_amount * 100)), 0)::BIGINT
		FROM support_ticket_invoice_orders
		WHERE ticket_id = $1
	`, ticketID).Scan(&ordersCents); err != nil {
		return nil, err
	}

	feeCents := int64(math.Round(feeAmount * 100))
	if feeCents < 0 || ordersCents+feeCents <= 0 {
		return nil, service.ErrTicketInvalidInput
	}
	normFee := float64(feeCents) / 100
	newTotal := float64(ordersCents+feeCents) / 100

	if _, err := tx.ExecContext(ctx, `
		UPDATE support_ticket_invoices
		SET fee_amount = $2, total_amount = $3
		WHERE ticket_id = $1
	`, ticketID, normFee, newTotal); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE support_tickets SET updated_at = NOW() WHERE id = $1
	`, ticketID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetTicketByID(ctx, ticketID, true)
}

func (r *ticketRepository) ListTickets(ctx context.Context, filter service.TicketListFilter) ([]service.SupportTicket, *service.TicketSummary, *pagination.PaginationResult, error) {
	where := make([]string, 0, 6)
	args := make([]any, 0, 6)
	argIdx := 1

	if filter.UserID > 0 {
		where = append(where, fmt.Sprintf("st.user_id = $%d", argIdx))
		args = append(args, filter.UserID)
		argIdx++
	}
	if filter.SubsiteID > 0 {
		where = append(where, fmt.Sprintf("st.subsite_id = $%d", argIdx))
		args = append(args, filter.SubsiteID)
		argIdx++
	}
	switch filter.Scope {
	case service.TicketListScopeHistory:
		where = append(where, fmt.Sprintf("st.status = $%d", argIdx))
		args = append(args, service.TicketStatusClosed)
		argIdx++
	case service.TicketListScopeActive:
		where = append(where, fmt.Sprintf("st.status <> $%d", argIdx))
		args = append(args, service.TicketStatusClosed)
		argIdx++
	case service.TicketHandlerScopeAdmin, service.TicketHandlerScopeSubsiteOwner:
		where = append(where, fmt.Sprintf("st.handler_scope = $%d", argIdx))
		args = append(args, filter.Scope)
		argIdx++
		if filter.Status != service.TicketStatusClosed {
			where = append(where, fmt.Sprintf("st.status <> $%d", argIdx))
			args = append(args, service.TicketStatusClosed)
			argIdx++
		}
	}
	if filter.Status != "" && filter.Scope != service.TicketListScopeHistory {
		where = append(where, fmt.Sprintf("st.status = $%d", argIdx))
		args = append(args, filter.Status)
		argIdx++
	}
	if filter.Category != "" {
		where = append(where, fmt.Sprintf("st.category = $%d", argIdx))
		args = append(args, filter.Category)
		argIdx++
	}
	if filter.ExcludeCategory != "" {
		where = append(where, fmt.Sprintf("st.category <> $%d", argIdx))
		args = append(args, filter.ExcludeCategory)
		argIdx++
	}
	if filter.Priority != "" {
		where = append(where, fmt.Sprintf("st.priority = $%d", argIdx))
		args = append(args, filter.Priority)
		argIdx++
	}
	if kw := strings.TrimSpace(filter.Search); kw != "" {
		where = append(where, fmt.Sprintf("(st.ticket_no ILIKE $%d OR st.subject ILIKE $%d OR u.email ILIKE $%d OR u.username ILIKE $%d)", argIdx, argIdx, argIdx, argIdx))
		args = append(args, "%"+kw+"%")
		argIdx++
	}
	if filter.UnreadOnly {
		if filter.SubsiteID > 0 {
			where = append(where, "st.staff_unread = TRUE AND st.handler_scope = 'subsite_owner'")
		} else {
			where = append(where, "st.staff_unread = TRUE")
		}
	}

	whereSQL := ""
	if len(where) > 0 {
		whereSQL = " WHERE " + strings.Join(where, " AND ")
	}

	var total int64
	if err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM support_tickets st
		JOIN users u ON u.id = st.user_id
	`+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, nil, err
	}

	var summary *service.TicketSummary
	if filter.IncludeStats {
		var sum service.TicketSummary
		statWhere := make([]string, 0, 4)
		statArgs := make([]any, 0, 4)
		sIdx := 1
		unreadExpr := "COALESCE(SUM(CASE WHEN st.staff_unread AND st.status <> 'closed' THEN 1 ELSE 0 END), 0)"
		if filter.SubsiteID > 0 {
			statWhere = append(statWhere, fmt.Sprintf("st.subsite_id = $%d", sIdx))
			statArgs = append(statArgs, filter.SubsiteID)
			sIdx++
			if filter.Scope == service.TicketHandlerScopeSubsiteOwner {
				statWhere = append(statWhere, fmt.Sprintf("st.handler_scope = $%d", sIdx))
				statArgs = append(statArgs, filter.Scope)
				sIdx++
			}
			if filter.ExcludeCategory != "" {
				statWhere = append(statWhere, fmt.Sprintf("st.category <> $%d", sIdx))
				statArgs = append(statArgs, filter.ExcludeCategory)
				sIdx++
			}
			unreadExpr = "COALESCE(SUM(CASE WHEN st.staff_unread AND st.handler_scope = 'subsite_owner' AND st.status <> 'closed' THEN 1 ELSE 0 END), 0)"
		} else if filter.Scope == service.TicketHandlerScopeAdmin || filter.Scope == service.TicketHandlerScopeSubsiteOwner {
			statWhere = append(statWhere, fmt.Sprintf("st.handler_scope = $%d", sIdx))
			statArgs = append(statArgs, filter.Scope)
			sIdx++
		}
		totalExpr := "COUNT(*)"
		switch filter.Scope {
		case service.TicketListScopeHistory:
			statWhere = append(statWhere, fmt.Sprintf("st.status = $%d", sIdx))
			statArgs = append(statArgs, service.TicketStatusClosed)
			sIdx++
		case service.TicketListScopeActive, service.TicketHandlerScopeAdmin, service.TicketHandlerScopeSubsiteOwner:
			totalExpr = "COALESCE(SUM(CASE WHEN st.status <> 'closed' THEN 1 ELSE 0 END), 0)"
		}
		statSQL := ""
		if len(statWhere) > 0 {
			statSQL = " WHERE " + strings.Join(statWhere, " AND ")
		}
		if err := r.db.QueryRowContext(ctx, fmt.Sprintf(`
			SELECT
				%s,
				COALESCE(SUM(CASE WHEN st.status = 'open' THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN st.status = 'in_progress' THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN st.status = 'waiting_user' THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN st.status = 'resolved' THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN st.status = 'closed' THEN 1 ELSE 0 END), 0),
				%s
			FROM support_tickets st
		`, totalExpr, unreadExpr)+statSQL, statArgs...).Scan(
			&sum.Total, &sum.Open, &sum.InProgress, &sum.WaitingUser, &sum.Resolved, &sum.Closed, &sum.Unread,
		); err != nil {
			return nil, nil, nil, err
		}
		summary = &sum
	}

	orderBySQL := "st.updated_at DESC, st.id DESC"
	if filter.Scope == service.TicketListScopeHistory {
		orderBySQL = "COALESCE(st.closed_at, st.updated_at) DESC, st.id DESC"
	} else if filter.IncludeStats {
		orderBySQL = "CASE WHEN st.staff_unread THEN 0 WHEN st.status IN ('open', 'in_progress') THEN 1 WHEN st.status = 'waiting_user' THEN 2 ELSE 3 END ASC, st.updated_at DESC, st.id DESC"
	}
	limit := filter.Params.Limit()
	offset := filter.Params.Offset()
	queryArgs := append(append([]any{}, args...), limit, offset)
	rows, err := r.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT
			st.id, st.ticket_no, st.user_id, COALESCE(u.email, ''), COALESCE(u.username, ''),
			st.subsite_id, COALESCE(s.site_name, ''), st.handler_scope,
			st.escalated_at, st.category, st.priority, st.status, st.subject,
			st.related_order_no, st.related_request_id,
			st.last_reply_at, st.last_reply_role, st.user_unread, st.staff_unread,
			(SELECT COUNT(*) FROM support_ticket_messages m WHERE m.ticket_id = st.id AND m.is_internal_note = FALSE) AS msg_cnt,
			(SELECT COUNT(*) FROM support_ticket_attachments a WHERE a.ticket_id = st.id) AS att_cnt,
			st.created_at, st.updated_at
		FROM support_tickets st
		JOIN users u ON u.id = st.user_id
		LEFT JOIN subsites s ON s.id = st.subsite_id
		%s
		ORDER BY %s
		LIMIT $%d OFFSET $%d
	`, whereSQL, orderBySQL, argIdx, argIdx+1), queryArgs...)
	if err != nil {
		return nil, nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SupportTicket, 0)
	for rows.Next() {
		var t service.SupportTicket
		var subsiteID sql.NullInt64
		var escalatedAt, lastReplyAt sql.NullTime
		if err := rows.Scan(
			&t.ID, &t.TicketNo, &t.UserID, &t.UserEmail, &t.UserUsername,
			&subsiteID, &t.SubsiteName, &t.HandlerScope,
			&escalatedAt, &t.Category, &t.Priority, &t.Status, &t.Subject,
			&t.RelatedOrderNo, &t.RelatedRequestID,
			&lastReplyAt, &t.LastReplyRole, &t.UserUnread, &t.StaffUnread,
			&t.MessageCount, &t.AttachmentCount,
			&t.CreatedAt, &t.UpdatedAt,
		); err != nil {
			return nil, nil, nil, err
		}
		if subsiteID.Valid {
			v := subsiteID.Int64
			t.SubsiteID = &v
		}
		if escalatedAt.Valid {
			v := escalatedAt.Time
			t.EscalatedAt = &v
		}
		if lastReplyAt.Valid {
			v := lastReplyAt.Time
			t.LastReplyAt = &v
		}
		items = append(items, t)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, nil, err
	}

	return items, summary, paginationResult(total, filter.Params), nil
}

func (r *ticketRepository) CountUserUnread(ctx context.Context, userID int64) (int64, error) {
	var cnt int64
	err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM support_tickets WHERE user_id = $1 AND user_unread = TRUE
	`, userID).Scan(&cnt)
	return cnt, err
}

func (r *ticketRepository) MarkTicketRead(ctx context.Context, id int64, markUserRead, markStaffRead bool) error {
	if markUserRead && markStaffRead {
		_, err := r.db.ExecContext(ctx, `UPDATE support_tickets SET user_unread = FALSE, staff_unread = FALSE WHERE id = $1`, id)
		return err
	}
	if markUserRead {
		_, err := r.db.ExecContext(ctx, `UPDATE support_tickets SET user_unread = FALSE WHERE id = $1`, id)
		return err
	}
	if markStaffRead {
		_, err := r.db.ExecContext(ctx, `UPDATE support_tickets SET staff_unread = FALSE WHERE id = $1`, id)
		return err
	}
	return nil
}

func (r *ticketRepository) AddReplyAtomic(ctx context.Context, input service.TicketReplyInput, setUserUnread, setStaffUnread *bool) (*service.TicketMessage, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var category, oldStatus string
	var resolvedAt sql.NullTime
	if err := tx.QueryRowContext(ctx, `
		SELECT category, status, resolved_at FROM support_tickets WHERE id = $1 FOR UPDATE
	`, input.TicketID).Scan(&category, &oldStatus, &resolvedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTicketNotFound
		}
		return nil, err
	}
	if oldStatus == service.TicketStatusClosed {
		return nil, service.ErrTicketClosed
	}

	var msgID int64
	var createdAt time.Time
	err = tx.QueryRowContext(ctx, `
		INSERT INTO support_ticket_messages (ticket_id, sender_user_id, sender_role, body, is_internal_note)
		VALUES ($1,$2,$3,$4,$5)
		RETURNING id, created_at
	`, input.TicketID, input.SenderUserID, input.SenderRole, input.Body, input.IsInternalNote).Scan(&msgID, &createdAt)
	if err != nil {
		return nil, err
	}

	if len(input.AttachmentIDs) > 0 {
		if err := bindTicketAttachmentsTx(ctx, tx, input.TicketID, msgID, input.SenderUserID, input.AttachmentIDs); err != nil {
			return nil, err
		}
	}

	sets := []string{"updated_at = NOW()"}
	args := make([]any, 0, 6)
	idx := 1
	if !input.IsInternalNote {
		sets = append(sets, fmt.Sprintf("last_reply_at = NOW(), last_reply_role = $%d", idx))
		args = append(args, input.SenderRole)
		idx++
	}
	if input.NextStatus != "" {
		sets = append(sets, fmt.Sprintf("status = $%d", idx))
		args = append(args, input.NextStatus)
		idx++
		switch input.NextStatus {
		case service.TicketStatusResolved:
			sets = append(sets, "resolved_at = COALESCE(resolved_at, NOW())")
		case service.TicketStatusClosed:
			sets = append(sets, "closed_at = COALESCE(closed_at, NOW())")
		}
	}
	if setUserUnread != nil {
		sets = append(sets, fmt.Sprintf("user_unread = $%d", idx))
		args = append(args, *setUserUnread)
		idx++
	}
	if setStaffUnread != nil {
		sets = append(sets, fmt.Sprintf("staff_unread = $%d", idx))
		args = append(args, *setStaffUnread)
		idx++
	}
	args = append(args, input.TicketID)
	if _, err := tx.ExecContext(ctx, fmt.Sprintf("UPDATE support_tickets SET %s WHERE id = $%d", strings.Join(sets, ", "), idx), args...); err != nil {
		return nil, err
	}

	if category == service.TicketCategoryInvoice &&
		oldStatus != service.TicketStatusResolved &&
		!resolvedAt.Valid &&
		input.NextStatus == service.TicketStatusClosed {
		if _, err := tx.ExecContext(ctx, `
			UPDATE support_ticket_invoice_orders
			SET status = 'released'
			WHERE ticket_id = $1 AND status = 'active'
		`, input.TicketID); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}

	// Re-read the newly inserted message including its attachments.
	ticket, err := r.GetTicketByID(ctx, input.TicketID, true)
	if err != nil {
		return nil, err
	}
	for i := len(ticket.Messages) - 1; i >= 0; i-- {
		if ticket.Messages[i].ID == msgID {
			cp := ticket.Messages[i]
			return &cp, nil
		}
	}
	return &service.TicketMessage{
		ID:             msgID,
		TicketID:       input.TicketID,
		SenderUserID:   input.SenderUserID,
		SenderRole:     input.SenderRole,
		Body:           input.Body,
		IsInternalNote: input.IsInternalNote,
		CreatedAt:      createdAt,
	}, nil
}

func (r *ticketRepository) UpdateTicketStatusOrPriority(ctx context.Context, id int64, status, priority *string) (*service.SupportTicket, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var category, oldStatus string
	var resolvedAt sql.NullTime
	if err := tx.QueryRowContext(ctx, `
		SELECT category, status, resolved_at FROM support_tickets WHERE id = $1 FOR UPDATE
	`, id).Scan(&category, &oldStatus, &resolvedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTicketNotFound
		}
		return nil, err
	}
	if category == service.TicketCategoryInvoice && oldStatus == service.TicketStatusClosed && status != nil && *status != service.TicketStatusClosed {
		return nil, service.ErrTicketClosed
	}

	sets := []string{"updated_at = NOW()"}
	args := make([]any, 0, 4)
	idx := 1
	if status != nil {
		sets = append(sets, fmt.Sprintf("status = $%d", idx))
		args = append(args, *status)
		idx++
		switch *status {
		case service.TicketStatusResolved:
			sets = append(sets, "resolved_at = COALESCE(resolved_at, NOW())")
		case service.TicketStatusClosed:
			sets = append(sets, "closed_at = COALESCE(closed_at, NOW())")
		}
	}
	if priority != nil {
		sets = append(sets, fmt.Sprintf("priority = $%d", idx))
		args = append(args, *priority)
		idx++
	}
	args = append(args, id)
	res, err := tx.ExecContext(ctx, fmt.Sprintf("UPDATE support_tickets SET %s WHERE id = $%d", strings.Join(sets, ", "), idx), args...)
	if err != nil {
		return nil, err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return nil, service.ErrTicketNotFound
	}

	if category == service.TicketCategoryInvoice &&
		oldStatus != service.TicketStatusResolved &&
		!resolvedAt.Valid &&
		status != nil && *status == service.TicketStatusClosed {
		if _, err := tx.ExecContext(ctx, `
			UPDATE support_ticket_invoice_orders
			SET status = 'released'
			WHERE ticket_id = $1 AND status = 'active'
		`, id); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetTicketByID(ctx, id, true)
}

func (r *ticketRepository) EscalateTicketAtomic(ctx context.Context, id int64, actorUserID int64, note string) (*service.SupportTicket, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.ExecContext(ctx, `
		UPDATE support_tickets
		SET handler_scope = 'admin',
			escalated_at = NOW(),
			escalated_by = $2,
			escalation_note = $3,
			staff_unread = TRUE,
			updated_at = NOW()
		WHERE id = $1 AND handler_scope = 'subsite_owner'
	`, id, actorUserID, note)
	if err != nil {
		return nil, err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return nil, service.ErrTicketAlreadyEscalated
	}

	msgBody := "分站站长已将工单转交主站管理员处理。"
	if note != "" {
		msgBody += "\n转交说明：" + note
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO support_ticket_messages (ticket_id, sender_user_id, sender_role, body, is_internal_note)
		VALUES ($1, $2, 'system', $3, TRUE)
	`, id, actorUserID, msgBody); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetTicketByID(ctx, id, true)
}

func (r *ticketRepository) CreateAttachment(ctx context.Context, att *service.TicketAttachment) (*service.TicketAttachment, error) {
	var out service.TicketAttachment
	err := r.db.QueryRowContext(ctx, `
		INSERT INTO support_ticket_attachments (uploader_user_id, original_filename, storage_key, mime_type, size_bytes)
		VALUES ($1,$2,$3,$4,$5)
		RETURNING id, uploader_user_id, original_filename, storage_key, mime_type, size_bytes, created_at
	`, att.UploaderUserID, att.OriginalFilename, att.StorageKey, att.MimeType, att.SizeBytes).Scan(
		&out.ID, &out.UploaderUserID, &out.OriginalFilename, &out.StorageKey, &out.MimeType, &out.SizeBytes, &out.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *ticketRepository) GetAttachmentByID(ctx context.Context, id int64) (*service.TicketAttachment, error) {
	var att service.TicketAttachment
	var tid, mid sql.NullInt64
	err := r.db.QueryRowContext(ctx, `
		SELECT a.id, a.ticket_id, a.message_id, a.uploader_user_id, a.original_filename, a.storage_key, a.mime_type, a.size_bytes,
		       COALESCE(m.is_internal_note, FALSE), COALESCE(m.sender_role, ''), a.created_at
		FROM support_ticket_attachments a
		LEFT JOIN support_ticket_messages m ON m.id = a.message_id
		WHERE a.id = $1
	`, id).Scan(
		&att.ID, &tid, &mid, &att.UploaderUserID, &att.OriginalFilename,
		&att.StorageKey, &att.MimeType, &att.SizeBytes, &att.IsInternalNote, &att.MessageSenderRole, &att.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTicketAttachmentMissing
		}
		return nil, err
	}
	if tid.Valid {
		v := tid.Int64
		att.TicketID = &v
	}
	if mid.Valid {
		v := mid.Int64
		att.MessageID = &v
	}
	return &att, nil
}

func (r *ticketRepository) CountOrphanAttachmentsByUser(ctx context.Context, userID int64) (int64, error) {
	var cnt int64
	err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM support_ticket_attachments
		WHERE uploader_user_id = $1 AND ticket_id IS NULL
	`, userID).Scan(&cnt)
	return cnt, err
}

func (r *ticketRepository) DeleteExpiredOrphanAttachments(ctx context.Context, cutoff time.Time, limit int) ([]string, error) {
	if limit <= 0 {
		limit = 200
	}
	rows, err := r.db.QueryContext(ctx, `
		WITH expired AS (
			SELECT id FROM support_ticket_attachments
			WHERE ticket_id IS NULL AND created_at < $1
			ORDER BY id ASC
			LIMIT $2
		)
		DELETE FROM support_ticket_attachments a
		USING expired e
		WHERE a.id = e.id
		RETURNING a.storage_key
	`, cutoff.UTC(), limit)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	keys := make([]string, 0, 16)
	for rows.Next() {
		var k string
		if scanErr := rows.Scan(&k); scanErr == nil && k != "" {
			keys = append(keys, k)
		}
	}
	return keys, rows.Err()
}

func (r *ticketRepository) HasActiveOrIssuedInvoiceForOrder(ctx context.Context, paymentOrderID int64) (bool, string, string, error) {
	var ticketNo, ticketStatus string
	err := r.db.QueryRowContext(ctx, `
		SELECT st.ticket_no, st.status
		FROM support_ticket_invoice_orders tio
		JOIN support_tickets st ON st.id = tio.ticket_id
		WHERE tio.payment_order_id = $1
		  AND (
		    tio.status = 'active'
		    OR (st.category = 'invoice' AND (st.status = 'resolved' OR st.resolved_at IS NOT NULL))
		  )
		ORDER BY tio.id DESC
		LIMIT 1
	`, paymentOrderID).Scan(&ticketNo, &ticketStatus)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return false, "", "", nil
		}
		return false, "", "", err
	}
	return true, ticketNo, ticketStatus, nil
}

func (r *ticketRepository) GetNotificationTargets(ctx context.Context, ticketID int64) (*service.TicketNotificationTarget, []string, error) {
	var tgt service.TicketNotificationTarget
	var sid sql.NullInt64
	var ownerEmail sql.NullString
	err := r.db.QueryRowContext(ctx, `
		SELECT
			COALESCE(u.email, ''), COALESCE(u.username, ''),
			st.subsite_id, COALESCE(s.site_name, ''),
			COALESCE(d.domain, ''),
			COALESCE(ou.email, ''),
			COALESCE(st.handler_scope, 'admin')
		FROM support_tickets st
		JOIN users u ON u.id = st.user_id
		LEFT JOIN subsites s ON s.id = st.subsite_id
		LEFT JOIN users ou ON ou.id = s.owner_user_id
		LEFT JOIN LATERAL (
			SELECT domain FROM subsite_domains
			WHERE subsite_id = st.subsite_id AND status = 'active'
			ORDER BY is_primary DESC, id ASC
			LIMIT 1
		) d ON TRUE
		WHERE st.id = $1
	`, ticketID).Scan(
		&tgt.UserEmail, &tgt.UserUsername, &sid, &tgt.SubsiteName, &tgt.SubsiteDomain, &ownerEmail, &tgt.HandlerScope,
	)
	if err != nil {
		return nil, nil, err
	}
	if sid.Valid {
		v := sid.Int64
		tgt.SubsiteID = &v
	}
	if ownerEmail.Valid {
		tgt.SubsiteOwnerMail = ownerEmail.String
	}

	adminRows, err := r.db.QueryContext(ctx, `
		SELECT DISTINCT email
		FROM users
		WHERE role = 'admin' AND status = 'active' AND deleted_at IS NULL AND email <> ''
		ORDER BY email ASC
		LIMIT 5
	`)
	if err != nil {
		return &tgt, nil, nil
	}
	defer func() { _ = adminRows.Close() }()
	admins := make([]string, 0, 5)
	for adminRows.Next() {
		var em string
		if scanErr := adminRows.Scan(&em); scanErr == nil && strings.TrimSpace(em) != "" {
			admins = append(admins, strings.TrimSpace(em))
		}
	}
	return &tgt, admins, nil
}

func (r *ticketRepository) ListInvoiceableOrders(ctx context.Context, userID int64) ([]service.InvoiceableOrder, *service.InvoiceProfile, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT
			po.id,
			CASE WHEN po.out_trade_no <> '' THEN po.out_trade_no ELSE 'ORD-' || po.id::text END AS order_no,
			COALESCE(po.order_type, 'balance'),
			COALESCE(po.payment_type, ''),
			po.pay_amount,
			ROUND((po.pay_amount - po.refund_amount)::numeric, 2) AS invoiceable_amount,
			po.paid_at,
			po.created_at,
			(inv.ticket_no IS NOT NULL) AS already_invoiced,
			COALESCE(inv.ticket_no, '')
		FROM payment_orders po
		LEFT JOIN LATERAL (
			SELECT st.ticket_no
			FROM support_ticket_invoice_orders tio
			JOIN support_tickets st ON st.id = tio.ticket_id
			WHERE tio.payment_order_id = po.id
			  AND (
			    tio.status = 'active'
			    OR (st.category = 'invoice' AND (st.status = 'resolved' OR st.resolved_at IS NOT NULL))
			  )
			ORDER BY tio.id DESC
			LIMIT 1
		) inv ON TRUE
		WHERE po.user_id = $1
		  AND UPPER(po.status) IN ('COMPLETED', 'PAID')
		  AND GREATEST(po.pay_amount - po.refund_amount, 0) > 0
		ORDER BY COALESCE(po.paid_at, po.created_at) DESC, po.id DESC
		LIMIT 200
	`, userID)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.InvoiceableOrder, 0, 16)
	for rows.Next() {
		var item service.InvoiceableOrder
		var paidAt sql.NullTime
		if err := rows.Scan(
			&item.OrderID, &item.OrderNo, &item.OrderType, &item.PaymentType,
			&item.PayAmount, &item.InvoiceableAmt, &paidAt, &item.CreatedAt,
			&item.AlreadyInvoiced, &item.InvoiceTicketNo,
		); err != nil {
			return nil, nil, err
		}
		if paidAt.Valid {
			v := paidAt.Time
			item.PaidAt = &v
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}

	var profile service.InvoiceProfile
	err = r.db.QueryRowContext(ctx, `
		SELECT
			sti.invoice_type, sti.title, sti.tax_id, sti.receive_email,
			sti.bank_name, sti.bank_account, sti.company_address, sti.company_phone
		FROM support_ticket_invoices sti
		JOIN support_tickets st ON st.id = sti.ticket_id
		WHERE st.user_id = $1
		ORDER BY sti.created_at DESC, sti.id DESC
		LIMIT 1
	`, userID).Scan(
		&profile.InvoiceType, &profile.Title, &profile.TaxID, &profile.ReceiveEmail,
		&profile.BankName, &profile.BankAccount, &profile.CompanyAddress, &profile.CompanyPhone,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return items, nil, nil
		}
		return nil, nil, err
	}
	return items, &profile, nil
}

func (r *ticketRepository) ListInvoiceProfiles(ctx context.Context, userID int64) ([]service.InvoiceProfile, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, invoice_type, title, tax_id, receive_email, bank_name, bank_account, company_address, company_phone, is_default
		FROM user_invoice_profiles
		WHERE user_id = $1
		ORDER BY is_default DESC, updated_at DESC, id DESC
		LIMIT 20
	`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.InvoiceProfile, 0, 8)
	for rows.Next() {
		var p service.InvoiceProfile
		if err := rows.Scan(
			&p.ID, &p.InvoiceType, &p.Title, &p.TaxID, &p.ReceiveEmail,
			&p.BankName, &p.BankAccount, &p.CompanyAddress, &p.CompanyPhone, &p.IsDefault,
		); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (r *ticketRepository) UpsertInvoiceProfile(ctx context.Context, userID int64, profile service.InvoiceProfile) (*service.InvoiceProfile, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var existingID int64
	if profile.ID > 0 {
		err = tx.QueryRowContext(ctx, `SELECT id FROM user_invoice_profiles WHERE id = $1 AND user_id = $2`, profile.ID, userID).Scan(&existingID)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
	}
	if existingID == 0 {
		err = tx.QueryRowContext(ctx, `
			SELECT id FROM user_invoice_profiles
			WHERE user_id = $1 AND invoice_type = $2 AND title = $3 AND tax_id = $4
			ORDER BY id DESC LIMIT 1
		`, userID, profile.InvoiceType, profile.Title, profile.TaxID).Scan(&existingID)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
	}

	if profile.IsDefault {
		if _, err := tx.ExecContext(ctx, `UPDATE user_invoice_profiles SET is_default = FALSE WHERE user_id = $1`, userID); err != nil {
			return nil, err
		}
	}

	var saved service.InvoiceProfile
	if existingID > 0 {
		err = tx.QueryRowContext(ctx, `
			UPDATE user_invoice_profiles
			SET invoice_type = $1, title = $2, tax_id = $3, receive_email = $4,
			    bank_name = $5, bank_account = $6, company_address = $7, company_phone = $8,
			    is_default = CASE WHEN $9 THEN TRUE ELSE is_default END,
			    updated_at = NOW()
			WHERE id = $10 AND user_id = $11
			RETURNING id, invoice_type, title, tax_id, receive_email, bank_name, bank_account, company_address, company_phone, is_default
		`, profile.InvoiceType, profile.Title, profile.TaxID, profile.ReceiveEmail,
			profile.BankName, profile.BankAccount, profile.CompanyAddress, profile.CompanyPhone,
			profile.IsDefault, existingID, userID,
		).Scan(
			&saved.ID, &saved.InvoiceType, &saved.Title, &saved.TaxID, &saved.ReceiveEmail,
			&saved.BankName, &saved.BankAccount, &saved.CompanyAddress, &saved.CompanyPhone, &saved.IsDefault,
		)
	} else {
		var count int
		_ = tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM user_invoice_profiles WHERE user_id = $1`, userID).Scan(&count)
		if count >= 20 {
			_, _ = tx.ExecContext(ctx, `
				DELETE FROM user_invoice_profiles
				WHERE id IN (
					SELECT id FROM user_invoice_profiles WHERE user_id = $1 ORDER BY is_default ASC, updated_at ASC, id ASC LIMIT $2
				)
			`, userID, count-19)
		}
		err = tx.QueryRowContext(ctx, `
			INSERT INTO user_invoice_profiles (
				user_id, invoice_type, title, tax_id, receive_email,
				bank_name, bank_account, company_address, company_phone, is_default
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
			RETURNING id, invoice_type, title, tax_id, receive_email, bank_name, bank_account, company_address, company_phone, is_default
		`, userID, profile.InvoiceType, profile.Title, profile.TaxID, profile.ReceiveEmail,
			profile.BankName, profile.BankAccount, profile.CompanyAddress, profile.CompanyPhone, profile.IsDefault,
		).Scan(
			&saved.ID, &saved.InvoiceType, &saved.Title, &saved.TaxID, &saved.ReceiveEmail,
			&saved.BankName, &saved.BankAccount, &saved.CompanyAddress, &saved.CompanyPhone, &saved.IsDefault,
		)
	}
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &saved, nil
}

func (r *ticketRepository) DeleteInvoiceProfile(ctx context.Context, userID, profileID int64) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM user_invoice_profiles WHERE id = $1 AND user_id = $2`, profileID, userID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		// 不存在或不属于当前用户：统一按 404 处理，避免误导性的 deleted:true 响应。
		return service.ErrInvoiceProfileNotFound
	}
	return nil
}

func (r *ticketRepository) GetUserBalance(ctx context.Context, userID int64) (float64, error) {
	var balance float64
	err := r.db.QueryRowContext(ctx, `SELECT balance FROM users WHERE id = $1 AND deleted_at IS NULL`, userID).Scan(&balance)
	if err != nil {
		return 0, err
	}
	return balance, nil
}

func (r *ticketRepository) HasUserPaymentOrderByNo(ctx context.Context, userID int64, orderNo string) (bool, error) {
	trimmed := strings.TrimSpace(orderNo)
	if userID <= 0 || trimmed == "" {
		return false, nil
	}
	var exists bool
	err := r.db.QueryRowContext(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM payment_orders
			WHERE user_id = $1
			  AND (
				out_trade_no = $2
				OR (out_trade_no = '' AND ('ORD-' || id::text) = $2)
				OR (payment_trade_no <> '' AND payment_trade_no = $2)
			  )
		)
	`, userID, trimmed).Scan(&exists)
	return exists, err
}
