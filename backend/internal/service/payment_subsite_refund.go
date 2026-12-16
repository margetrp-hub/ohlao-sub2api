package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/lib/pq"
)

// PaymentOrderRefundMeta holds migration-279 subsite refund workflow & hold columns for a payment order.
type PaymentOrderRefundMeta struct {
	OrderID                 int64      `json:"order_id"`
	SubsiteID               *int64     `json:"subsite_id,omitempty"`
	SubsiteName             string     `json:"subsite_name,omitempty"`
	SubsiteReviewStatus     string     `json:"subsite_review_status"`
	SubsiteReviewedBy       *int64     `json:"subsite_reviewed_by,omitempty"`
	SubsiteReviewedAt       *time.Time `json:"subsite_reviewed_at,omitempty"`
	SubsiteReviewNote       string     `json:"subsite_review_note,omitempty"`
	SubsiteReviewDeadlineAt *time.Time `json:"subsite_review_deadline_at,omitempty"`
	UserAppealedAt          *time.Time `json:"user_appealed_at,omitempty"`
	UserAppealReason        string     `json:"user_appeal_reason,omitempty"`
	RefundRequestedAmount   float64    `json:"refund_requested_amount"`
	RefundHoldAmount        float64    `json:"refund_hold_amount"`
	RefundFeeRate           float64    `json:"refund_fee_rate"`
	RefundFeeAmount         float64    `json:"refund_fee_amount"`
	RefundSeq               int        `json:"refund_seq"`
}

// UserRefundableSummary provides frontend refund guidance for a user's online orders.
type UserRefundableSummary struct {
	UserBalance             float64 `json:"user_balance"`
	SubsiteIssuedNet        float64 `json:"subsite_issued_net"`
	OnlineRefundableBalance float64 `json:"online_refundable_balance"`
	RefundFeeRate           float64 `json:"refund_fee_rate"`
	RefundReviewHours       int     `json:"refund_review_hours"`
	IsSubsiteUser           bool    `json:"is_subsite_user"`
}

func isMissingRefundMetaSchemaErr(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "no such column") ||
		strings.Contains(msg, "no such table") ||
		strings.Contains(msg, "does not exist") ||
		strings.Contains(msg, "42703") ||
		strings.Contains(msg, "42p01")
}

func roundRefund2(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*100) / 100
}

func defaultOrderRefundMeta(orderID int64) *PaymentOrderRefundMeta {
	return &PaymentOrderRefundMeta{
		OrderID:             orderID,
		SubsiteReviewStatus: SubsiteReviewStatusNone,
	}
}

// GetOrderRefundMetaMap batch-loads subsite & refund workflow metadata for a list of order IDs.
// Gracefully returns defaults when migration 279 columns are absent (e.g. legacy SQLite tests).
func (s *PaymentService) GetOrderRefundMetaMap(ctx context.Context, orderIDs []int64) map[int64]*PaymentOrderRefundMeta {
	out := make(map[int64]*PaymentOrderRefundMeta, len(orderIDs))
	if s == nil || s.entClient == nil || len(orderIDs) == 0 {
		return out
	}
	rows, err := s.entClient.QueryContext(ctx, `
		SELECT po.id,
		       po.subsite_id,
		       COALESCE(sub.site_name, ''),
		       COALESCE(po.subsite_review_status, 'none'),
		       po.subsite_reviewed_by,
		       po.subsite_reviewed_at,
		       COALESCE(po.subsite_review_note, ''),
		       po.subsite_review_deadline_at,
		       po.user_appealed_at,
		       COALESCE(po.user_appeal_reason, ''),
		       COALESCE(po.refund_requested_amount, 0)::float8,
		       COALESCE(po.refund_hold_amount, 0)::float8,
		       COALESCE(po.refund_fee_rate, 0)::float8,
		       COALESCE(po.refund_fee_amount, 0)::float8,
		       COALESCE(po.refund_seq, 0)
		FROM payment_orders po
		LEFT JOIN subsites sub ON sub.id = po.subsite_id
		WHERE po.id = ANY($1)
	`, pq.Array(orderIDs))
	if err != nil {
		if !isMissingRefundMetaSchemaErr(err) {
			slog.Warn("GetOrderRefundMetaMap query failed", "error", err)
		}
		return out
	}
	defer func() { _ = rows.Close() }()

	for rows.Next() {
		m := &PaymentOrderRefundMeta{}
		var subID, reviewedBy sql.NullInt64
		var reviewedAt, deadlineAt, appealedAt sql.NullTime
		if err := rows.Scan(
			&m.OrderID,
			&subID,
			&m.SubsiteName,
			&m.SubsiteReviewStatus,
			&reviewedBy,
			&reviewedAt,
			&m.SubsiteReviewNote,
			&deadlineAt,
			&appealedAt,
			&m.UserAppealReason,
			&m.RefundRequestedAmount,
			&m.RefundHoldAmount,
			&m.RefundFeeRate,
			&m.RefundFeeAmount,
			&m.RefundSeq,
		); err != nil {
			continue
		}
		if subID.Valid && subID.Int64 > 0 {
			v := subID.Int64
			m.SubsiteID = &v
		}
		if reviewedBy.Valid && reviewedBy.Int64 > 0 {
			v := reviewedBy.Int64
			m.SubsiteReviewedBy = &v
		}
		if reviewedAt.Valid {
			t := reviewedAt.Time
			m.SubsiteReviewedAt = &t
		}
		if deadlineAt.Valid {
			t := deadlineAt.Time
			m.SubsiteReviewDeadlineAt = &t
		}
		if appealedAt.Valid {
			t := appealedAt.Time
			m.UserAppealedAt = &t
		}
		if m.SubsiteReviewStatus == "" {
			m.SubsiteReviewStatus = SubsiteReviewStatusNone
		}
		out[m.OrderID] = m
	}
	return out
}

func (s *PaymentService) getOrderRefundMetaWithClient(ctx context.Context, client *dbent.Client, orderID int64) (*PaymentOrderRefundMeta, bool) {
	if client == nil || orderID <= 0 {
		return defaultOrderRefundMeta(orderID), false
	}
	rows, err := client.QueryContext(ctx, `
		SELECT po.subsite_id,
		       COALESCE(po.subsite_review_status, 'none'),
		       po.subsite_reviewed_by,
		       po.subsite_reviewed_at,
		       COALESCE(po.subsite_review_note, ''),
		       po.subsite_review_deadline_at,
		       po.user_appealed_at,
		       COALESCE(po.user_appeal_reason, ''),
		       COALESCE(po.refund_requested_amount, 0)::float8,
		       COALESCE(po.refund_hold_amount, 0)::float8,
		       COALESCE(po.refund_fee_rate, 0)::float8,
		       COALESCE(po.refund_fee_amount, 0)::float8,
		       COALESCE(po.refund_seq, 0)
		FROM payment_orders po
		WHERE po.id = $1
	`, orderID)
	if err != nil {
		if !isMissingRefundMetaSchemaErr(err) {
			slog.Warn("getOrderRefundMetaWithClient failed", "orderID", orderID, "error", err)
		}
		return defaultOrderRefundMeta(orderID), false
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		return defaultOrderRefundMeta(orderID), false
	}
	m := &PaymentOrderRefundMeta{OrderID: orderID}
	var subID, reviewedBy sql.NullInt64
	var reviewedAt, deadlineAt, appealedAt sql.NullTime
	if err := rows.Scan(
		&subID,
		&m.SubsiteReviewStatus,
		&reviewedBy,
		&reviewedAt,
		&m.SubsiteReviewNote,
		&deadlineAt,
		&appealedAt,
		&m.UserAppealReason,
		&m.RefundRequestedAmount,
		&m.RefundHoldAmount,
		&m.RefundFeeRate,
		&m.RefundFeeAmount,
		&m.RefundSeq,
	); err != nil {
		return defaultOrderRefundMeta(orderID), false
	}
	if subID.Valid && subID.Int64 > 0 {
		v := subID.Int64
		m.SubsiteID = &v
	}
	if reviewedBy.Valid && reviewedBy.Int64 > 0 {
		v := reviewedBy.Int64
		m.SubsiteReviewedBy = &v
	}
	if reviewedAt.Valid {
		t := reviewedAt.Time
		m.SubsiteReviewedAt = &t
	}
	if deadlineAt.Valid {
		t := deadlineAt.Time
		m.SubsiteReviewDeadlineAt = &t
	}
	if appealedAt.Valid {
		t := appealedAt.Time
		m.UserAppealedAt = &t
	}
	if m.SubsiteReviewStatus == "" {
		m.SubsiteReviewStatus = SubsiteReviewStatusNone
	}
	return m, true
}

func (s *PaymentService) getOrderRefundMeta(ctx context.Context, orderID int64) (*PaymentOrderRefundMeta, bool) {
	if s == nil {
		return defaultOrderRefundMeta(orderID), false
	}
	return s.getOrderRefundMetaWithClient(ctx, s.entClient, orderID)
}

// lockPaymentOrderRowForUpdate acquires a PostgreSQL FOR UPDATE row lock inside an active tx.
// On SQLite test databases where FOR UPDATE is unsupported syntax, it gracefully falls back
// to conditional UPDATE + RowsAffected guards.
func (s *PaymentService) lockPaymentOrderRowForUpdate(ctx context.Context, client *dbent.Client, orderID int64) error {
	if client == nil || orderID <= 0 {
		return nil
	}
	rows, err := client.QueryContext(ctx, `SELECT id FROM payment_orders WHERE id = $1 FOR UPDATE`, orderID)
	if err != nil {
		msg := strings.ToLower(err.Error())
		if strings.Contains(msg, "syntax error") || strings.Contains(msg, "near \"for\"") || isMissingRefundMetaSchemaErr(err) {
			return nil
		}
		return err
	}
	defer func() { _ = rows.Close() }()
	return nil
}

// isSubsiteActiveForRefund returns true if the given subsite currently has status = 'active'.
// Gracefully defaults to true if the subsites table is unavailable in legacy unit tests.
func (s *PaymentService) isSubsiteActiveForRefund(ctx context.Context, client *dbent.Client, subsiteID int64) bool {
	if client == nil || subsiteID <= 0 {
		return true
	}
	rows, err := client.QueryContext(ctx, `SELECT status FROM subsites WHERE id = $1`, subsiteID)
	if err != nil {
		return true
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		return false
	}
	var st string
	if err := rows.Scan(&st); err != nil {
		return true
	}
	return st == SubsiteStatusActive
}

// calcSubsiteIssuedNetBalanceWithClient returns the timeline-replayed unconsumed portion of
// owner-issued balance (SW-/SB- codes + sub_user_transfer - reclaims - prioritized consumption)
// so online recharge refunds never allow cashing out unconsumed owner-issued funds AND never
// unfairly block users who spent owner funds before making their own online recharge.
func (s *PaymentService) calcSubsiteIssuedNetBalanceWithClient(ctx context.Context, client *dbent.Client, subsiteID, userID int64) (float64, error) {
	if client == nil || subsiteID <= 0 || userID <= 0 {
		return 0, nil
	}
	rows, err := client.QueryContext(ctx, `
		SELECT kind, amount
		FROM (
			SELECT COALESCE(used_at, created_at) AS ts, 1 AS prio, 'issue' AS kind, value::float8 AS amount
			FROM redeem_codes
			WHERE subsite_id = $1 AND used_by = $2 AND status = 'used' AND type = 'balance' AND value > 0
			UNION ALL
			SELECT created_at AS ts, 1 AS prio, 'issue' AS kind, billed_amount::float8 AS amount
			FROM subsite_commission_ledger
			WHERE subsite_id = $1 AND user_id = $2 AND source_type = 'sub_user_transfer' AND billed_amount > 0
			UNION ALL
			SELECT created_at AS ts, 2 AS prio, 'reclaim' AS kind, amount::float8 AS amount
			FROM subsite_balance_reclaims
			WHERE subsite_id = $1 AND target_user_id = $2
			UNION ALL
			SELECT ul.created_at AS ts, 3 AS prio, 'consume' AS kind, ul.actual_cost::float8 AS amount
			FROM usage_logs ul
			LEFT JOIN groups g ON g.id = ul.group_id
			WHERE ul.user_id = $2
			  AND ul.billing_type = 0
			  AND ul.actual_cost > 0
			  AND COALESCE(g.self_operated_funding_mode, '') <> 'bonus_only'
		) ev
		ORDER BY ts ASC, prio ASC
	`, subsiteID, userID)
	if err != nil {
		if isMissingRefundMetaSchemaErr(err) {
			return 0, nil
		}
		return 0, err
	}
	defer func() { _ = rows.Close() }()
	var issuedRem float64
	for rows.Next() {
		var kind string
		var amt float64
		if scanErr := rows.Scan(&kind, &amt); scanErr != nil {
			return 0, scanErr
		}
		if amt <= 0 {
			continue
		}
		switch kind {
		case "issue":
			issuedRem += amt
		case "reclaim", "consume":
			issuedRem = math.Max(0, issuedRem-amt)
		}
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}
	if issuedRem <= 0 {
		return 0, nil
	}
	return roundRefund2(issuedRem), nil
}

// GetUserRefundableSummary computes the online-refundable balance cap & refund policy for the current user.
func (s *PaymentService) GetUserRefundableSummary(ctx context.Context, userID int64) (*UserRefundableSummary, error) {
	if s == nil || userID <= 0 {
		return &UserRefundableSummary{}, nil
	}
	bal, err := s.readBalanceForRefundTx(ctx, s.entClient, userID)
	if err != nil {
		return nil, err
	}
	summary := &UserRefundableSummary{
		UserBalance:             roundRefund2(math.Max(0, bal)),
		OnlineRefundableBalance: roundRefund2(math.Max(0, bal)),
		RefundReviewHours:       SubsiteDefaultRefundReviewHours,
	}
	var subsiteID int64
	if s.subsiteService != nil {
		if sid, err := s.subsiteService.GetUserSubsiteID(ctx, userID); err == nil && sid > 0 {
			subsiteID = sid
		}
	}
	if subsiteID > 0 {
		summary.IsSubsiteUser = true
		issuedNet, err := s.calcSubsiteIssuedNetBalanceWithClient(ctx, s.entClient, subsiteID, userID)
		if err != nil {
			return nil, err
		}
		summary.SubsiteIssuedNet = issuedNet
		summary.OnlineRefundableBalance = roundRefund2(math.Max(0, summary.UserBalance-issuedNet))
		if s.subsiteService != nil {
			cfg := s.subsiteService.ResolveRefundGlobalConfig(ctx)
			summary.RefundFeeRate = cfg.RefundFeeRate
			summary.RefundReviewHours = cfg.RefundReviewHours
		}
	}
	return summary, nil
}

func (s *PaymentService) resolveOrderSubsiteIDForRefund(ctx context.Context, client *dbent.Client, o *dbent.PaymentOrder, meta *PaymentOrderRefundMeta) int64 {
	if meta != nil && meta.SubsiteID != nil && *meta.SubsiteID > 0 {
		return *meta.SubsiteID
	}
	if s != nil && s.subsiteService != nil && o != nil && o.UserID > 0 {
		if sid, err := s.subsiteService.GetUserSubsiteID(ctx, o.UserID); err == nil && sid > 0 {
			return sid
		}
	}
	return 0
}

func computeAlreadyRefunded(o *dbent.PaymentOrder, meta *PaymentOrderRefundMeta) float64 {
	if o == nil {
		return 0
	}
	if o.Status == OrderStatusPartiallyRefunded || o.Status == OrderStatusRefunded {
		return math.Max(0, o.RefundAmount)
	}
	if meta != nil && (meta.RefundSeq > 0 || meta.RefundRequestedAmount > 0) {
		return math.Max(0, o.RefundAmount)
	}
	return 0
}

// SubsiteReviewRefund lets a subsite owner approve or reject a downstream user's refund request
// within the 48-hour initial review window. Rejecting releases the held user balance atomically.
func (s *PaymentService) SubsiteReviewRefund(
	ctx context.Context,
	subsiteID, ownerUserID, orderID int64,
	action, note string,
) error {
	if s == nil || s.entClient == nil || subsiteID <= 0 || orderID <= 0 {
		return infraerrors.BadRequest("INVALID_INPUT", "invalid refund review input")
	}
	action = strings.ToLower(strings.TrimSpace(action))
	if action != "approve" && action != "reject" {
		return infraerrors.BadRequest("INVALID_ACTION", "action must be approve or reject")
	}
	cleanNote := SanitizeSubsitePlainText(note, 500)
	if action == "reject" && cleanNote == "" {
		return infraerrors.BadRequest("REASON_REQUIRED", "rejection reason is required")
	}

	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return fmt.Errorf("begin subsite refund review tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	txCtx := dbent.NewTxContext(ctx, tx)
	txClient := tx.Client()

	if err := s.lockPaymentOrderRowForUpdate(txCtx, txClient, orderID); err != nil {
		return fmt.Errorf("lock payment order on subsite review: %w", err)
	}
	o, err := txClient.PaymentOrder.Get(txCtx, orderID)
	if err != nil {
		return infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	meta, hasMeta := s.getOrderRefundMetaWithClient(txCtx, txClient, orderID)
	if !hasMeta || meta.SubsiteID == nil || *meta.SubsiteID != subsiteID {
		return infraerrors.Forbidden("FORBIDDEN", "order does not belong to this subsite")
	}
	if o.Status != OrderStatusRefundRequested {
		return infraerrors.BadRequest("INVALID_STATUS", "order is not awaiting refund review")
	}
	if meta.SubsiteReviewStatus != SubsiteReviewStatusPendingSubsite {
		return infraerrors.Conflict("ALREADY_REVIEWED", "refund request has already been reviewed or escalated")
	}

	var releasedHold float64
	if action == "approve" {
		res, err := txClient.ExecContext(txCtx, `
			UPDATE payment_orders
			SET subsite_review_status = $2,
			    subsite_reviewed_by = $3,
			    subsite_reviewed_at = NOW(),
			    subsite_review_note = $4,
			    updated_at = NOW()
			WHERE id = $1 AND status = $5 AND subsite_review_status = $6
		`, orderID, SubsiteReviewStatusSubsiteApproved, ownerUserID, cleanNote, OrderStatusRefundRequested, SubsiteReviewStatusPendingSubsite)
		if err != nil {
			return fmt.Errorf("approve subsite refund: %w", err)
		}
		if aff, _ := res.RowsAffected(); aff != 1 {
			return infraerrors.Conflict("ALREADY_REVIEWED", "refund request status changed concurrently")
		}
	} else {
		nextStatus := OrderStatusCompleted
		if o.RefundAmount > 0.005 {
			nextStatus = OrderStatusPartiallyRefunded
		}
		res, err := txClient.ExecContext(txCtx, `
			UPDATE payment_orders
			SET status = $2,
			    subsite_review_status = $3,
			    subsite_reviewed_by = $4,
			    subsite_reviewed_at = NOW(),
			    subsite_review_note = $5,
			    refund_hold_amount = 0,
			    updated_at = NOW()
			WHERE id = $1 AND status = $6 AND subsite_review_status = $7
		`, orderID, nextStatus, SubsiteReviewStatusSubsiteRejected, ownerUserID, cleanNote, OrderStatusRefundRequested, SubsiteReviewStatusPendingSubsite)
		if err != nil {
			return fmt.Errorf("reject subsite refund: %w", err)
		}
		if aff, _ := res.RowsAffected(); aff != 1 {
			return infraerrors.Conflict("ALREADY_REVIEWED", "refund request status changed concurrently")
		}
		if meta.RefundHoldAmount > 0 {
			if err := s.userRepo.UpdateBalance(txCtx, o.UserID, meta.RefundHoldAmount); err != nil {
				return fmt.Errorf("release held balance: %w", err)
			}
			releasedHold = meta.RefundHoldAmount
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit subsite refund review tx: %w", err)
	}

	if releasedHold > 0 {
		s.invalidateRefundBalanceCache(ctx, o.UserID)
	}
	auditAction := "SUBSITE_REFUND_APPROVED"
	if action == "reject" {
		auditAction = "SUBSITE_REFUND_REJECTED"
	}
	s.writeAuditLog(ctx, orderID, auditAction, fmt.Sprintf("subsite_owner:%d", ownerUserID), map[string]any{
		"subsite_id":    subsiteID,
		"action":        action,
		"note":          cleanNote,
		"released_hold": releasedHold,
	})
	if s.subsiteService != nil {
		s.subsiteService.recordAudit(ctx, subsiteID, ownerUserID, "owner.order.refund_review", "payment_order", fmt.Sprintf("%d", orderID), map[string]any{
			"action":        action,
			"note":          cleanNote,
			"released_hold": releasedHold,
		}, "")
	}
	return nil
}

// AppealSubsiteRefund allows a user whose refund was rejected by the subsite owner to escalate
// the request directly to the main-site super admin for arbitration, re-holding the requested balance.
func (s *PaymentService) AppealSubsiteRefund(ctx context.Context, orderID, userID int64, reason string) error {
	if s == nil || s.entClient == nil || orderID <= 0 || userID <= 0 {
		return infraerrors.BadRequest("INVALID_INPUT", "invalid appeal input")
	}
	cleanReason := SanitizeSubsitePlainText(reason, 500)
	if cleanReason == "" {
		return infraerrors.BadRequest("REASON_REQUIRED", "appeal reason is required")
	}
	if err := s.ensureOrderNotInvoiceLocked(ctx, orderID); err != nil {
		return err
	}

	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return fmt.Errorf("begin refund appeal tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	txCtx := dbent.NewTxContext(ctx, tx)
	txClient := tx.Client()

	if err := s.lockPaymentOrderRowForUpdate(txCtx, txClient, orderID); err != nil {
		return fmt.Errorf("lock payment order on appeal: %w", err)
	}
	o, err := txClient.PaymentOrder.Get(txCtx, orderID)
	if err != nil {
		return infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	if o.UserID != userID {
		return infraerrors.Forbidden("FORBIDDEN", "no permission")
	}
	if o.OrderType != payment.OrderTypeBalance {
		return infraerrors.BadRequest("INVALID_ORDER_TYPE", "only balance orders can appeal refund")
	}
	if o.Status != OrderStatusCompleted && o.Status != OrderStatusPartiallyRefunded {
		return infraerrors.BadRequest("INVALID_STATUS", "order cannot be appealed in current status")
	}
	meta, hasMeta := s.getOrderRefundMetaWithClient(txCtx, txClient, orderID)
	if !hasMeta || meta.SubsiteReviewStatus != SubsiteReviewStatusSubsiteRejected {
		return infraerrors.BadRequest("INVALID_STATUS", "only subsite-rejected refunds can be appealed")
	}

	alreadyRefunded := computeAlreadyRefunded(o, meta)
	orderRemaining := roundRefund2(math.Max(0, o.Amount-alreadyRefunded))
	if orderRemaining <= 0.005 {
		return infraerrors.BadRequest("REFUND_AMOUNT_EXCEEDED", "order has already been fully refunded")
	}
	requestedAmt := meta.RefundRequestedAmount
	if requestedAmt <= 0 || requestedAmt > orderRemaining {
		requestedAmt = orderRemaining
	}
	requestedAmt = roundRefund2(requestedAmt)

	balance, err := s.readBalanceForRefundTx(txCtx, txClient, o.UserID)
	if err != nil {
		return fmt.Errorf("get user balance: %w", err)
	}
	subsiteID := s.resolveOrderSubsiteIDForRefund(txCtx, txClient, o, meta)
	onlineRefundable := balance
	if subsiteID > 0 {
		issuedNet, err := s.calcSubsiteIssuedNetBalanceWithClient(txCtx, txClient, subsiteID, o.UserID)
		if err != nil {
			return err
		}
		onlineRefundable = math.Max(0, balance-issuedNet)
	}
	pendingUnheld, err := s.sumPendingBalanceRefundDeductions(txCtx, txClient, o.UserID, orderID)
	if err != nil {
		return err
	}
	if onlineRefundable+0.005 < pendingUnheld+requestedAmt {
		return infraerrors.BadRequest("BALANCE_NOT_ENOUGH", "refundable online recharge balance is insufficient for appeal")
	}

	holdAmt := 0.0
	if _, ok := s.userRepo.(exactBalanceDeductor); ok {
		if err := s.deductBalanceExact(txCtx, o.UserID, requestedAmt); err != nil {
			if errors.Is(err, ErrBalanceNegative) {
				return infraerrors.BadRequest("BALANCE_NOT_ENOUGH", "user balance is insufficient for refund hold")
			}
			return fmt.Errorf("hold appeal refund balance: %w", err)
		}
		holdAmt = requestedAmt
	}

	now := time.Now()
	by := fmt.Sprintf("%d", userID)
	res, err := txClient.ExecContext(txCtx, `
		UPDATE payment_orders
		SET status = $2,
		    refund_requested_at = $3,
		    refund_requested_by = $4,
		    subsite_review_status = $5,
		    user_appealed_at = NOW(),
		    user_appeal_reason = $6,
		    refund_requested_amount = $7,
		    refund_hold_amount = $8,
		    updated_at = NOW()
		WHERE id = $1
		  AND status IN ($9, $10)
		  AND subsite_review_status = $11
	`, orderID, OrderStatusRefundRequested, now, by, SubsiteReviewStatusEscalatedToAdmin, cleanReason, requestedAmt, holdAmt,
		OrderStatusCompleted, OrderStatusPartiallyRefunded, SubsiteReviewStatusSubsiteRejected)
	if err != nil {
		return fmt.Errorf("update appeal metadata: %w", err)
	}
	if aff, _ := res.RowsAffected(); aff != 1 {
		return infraerrors.Conflict("CONFLICT", "order appeal status changed concurrently")
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit refund appeal tx: %w", err)
	}
	if holdAmt > 0 {
		s.invalidateRefundBalanceCache(ctx, o.UserID)
	}
	s.writeAuditLog(ctx, orderID, "USER_REFUND_APPEALED", fmt.Sprintf("user:%d", userID), map[string]any{
		"amount": requestedAmt,
		"hold":   holdAmt,
		"reason": cleanReason,
	})
	return nil
}

// AdminRejectRefundRequest lets a main-site super admin reject a pending refund request
// and atomically release any held user balance back to the user.
func (s *PaymentService) AdminRejectRefundRequest(ctx context.Context, orderID, adminID int64, reason string) error {
	if s == nil || s.entClient == nil || orderID <= 0 {
		return infraerrors.BadRequest("INVALID_INPUT", "invalid order id")
	}
	cleanReason := SanitizeSubsitePlainText(reason, 500)
	if cleanReason == "" {
		return infraerrors.BadRequest("REASON_REQUIRED", "rejection reason is required")
	}

	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return fmt.Errorf("begin admin reject refund tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	txCtx := dbent.NewTxContext(ctx, tx)
	txClient := tx.Client()

	if err := s.lockPaymentOrderRowForUpdate(txCtx, txClient, orderID); err != nil {
		return fmt.Errorf("lock payment order on admin reject: %w", err)
	}
	o, err := txClient.PaymentOrder.Get(txCtx, orderID)
	if err != nil {
		return infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	if o.Status != OrderStatusRefundRequested {
		return infraerrors.BadRequest("INVALID_STATUS", "only REFUND_REQUESTED orders can be rejected")
	}
	meta, hasMeta := s.getOrderRefundMetaWithClient(txCtx, txClient, orderID)

	alreadyRefunded := computeAlreadyRefunded(o, meta)
	nextStatus := OrderStatusCompleted
	if alreadyRefunded > 0.005 {
		nextStatus = OrderStatusPartiallyRefunded
	}
	upd := txClient.PaymentOrder.Update().
		Where(paymentorder.IDEQ(orderID), paymentorder.StatusEQ(OrderStatusRefundRequested)).
		SetStatus(nextStatus).
		SetRefundReason(cleanReason)
	if !hasMeta || (meta.RefundRequestedAmount == 0 && meta.RefundSeq == 0) {
		upd = upd.SetRefundAmount(alreadyRefunded)
	}
	claimed, err := upd.Save(txCtx)
	if err != nil {
		return fmt.Errorf("restore status on admin reject: %w", err)
	}
	if claimed == 0 {
		return infraerrors.Conflict("CONFLICT", "order refund status changed concurrently")
	}

	var releasedHold float64
	if hasMeta {
		if _, err := txClient.ExecContext(txCtx, `
			UPDATE payment_orders
			SET refund_hold_amount = 0,
			    refund_requested_amount = 0,
			    subsite_review_status = 'none',
			    updated_at = NOW()
			WHERE id = $1
		`, orderID); err != nil && !isMissingRefundMetaSchemaErr(err) {
			return fmt.Errorf("clear refund hold on admin reject: %w", err)
		}
		if meta.RefundHoldAmount > 0 {
			if err := s.userRepo.UpdateBalance(txCtx, o.UserID, meta.RefundHoldAmount); err != nil {
				return fmt.Errorf("release held balance on admin reject: %w", err)
			}
			releasedHold = meta.RefundHoldAmount
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit admin reject refund tx: %w", err)
	}
	if releasedHold > 0 {
		s.invalidateRefundBalanceCache(ctx, o.UserID)
	}
	s.writeAuditLog(ctx, orderID, "ADMIN_REFUND_REJECTED", fmt.Sprintf("admin:%d", adminID), map[string]any{
		"reason":        cleanReason,
		"released_hold": releasedHold,
	})
	return nil
}

// EscalateOverdueSubsiteRefundReviews escalates subsite refund requests past their 48h review deadline to admin arbitration.
func (s *PaymentService) EscalateOverdueSubsiteRefundReviews(ctx context.Context) (int, error) {
	if s == nil || s.entClient == nil {
		return 0, nil
	}
	rows, err := s.entClient.QueryContext(ctx, `
		UPDATE payment_orders
		SET subsite_review_status = $1,
		    subsite_review_note = CASE
		        WHEN COALESCE(subsite_review_note, '') = '' THEN '站长超时未初审，系统已自动升级主站超管仲裁'
		        ELSE subsite_review_note
		    END,
		    updated_at = NOW()
		WHERE status = $2
		  AND subsite_review_status = $3
		  AND subsite_review_deadline_at IS NOT NULL
		  AND subsite_review_deadline_at <= NOW()
		RETURNING id
	`, SubsiteReviewStatusEscalatedToAdmin, OrderStatusRefundRequested, SubsiteReviewStatusPendingSubsite)
	if err != nil {
		if isMissingRefundMetaSchemaErr(err) {
			return 0, nil
		}
		return 0, err
	}
	defer func() { _ = rows.Close() }()
	var escalatedIDs []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err == nil && id > 0 {
			escalatedIDs = append(escalatedIDs, id)
		}
	}
	for _, oid := range escalatedIDs {
		s.writeAuditLog(ctx, oid, "SUBSITE_REFUND_ESCALATED_TIMEOUT", "system", map[string]any{
			"reason": "subsite owner review deadline expired",
		})
	}
	return len(escalatedIDs), nil
}

func (s *PaymentService) clearRefundHoldAmountBestEffort(ctx context.Context, client *dbent.Client, orderID int64) {
	if client == nil || orderID <= 0 {
		return
	}
	_, err := client.ExecContext(ctx, `
		UPDATE payment_orders
		SET refund_hold_amount = 0,
		    updated_at = NOW()
		WHERE id = $1
	`, orderID)
	if err != nil && !isMissingRefundMetaSchemaErr(err) {
		slog.Warn("clearRefundHoldAmountBestEffort failed", "orderID", orderID, "error", err)
	}
}

func (s *PaymentService) filterAdminOrdersBySubsite(q *dbent.PaymentOrderQuery, p OrderListParams) *dbent.PaymentOrderQuery {
	if p.SubsiteID != nil && *p.SubsiteID > 0 {
		sid := *p.SubsiteID
		q = q.Where(paymentorder.IDIn(s.queryOrderIDsBySubsiteFilter(context.Background(), sid, p.SubsiteReviewStatus)...))
	} else if strings.TrimSpace(p.SubsiteReviewStatus) != "" {
		q = q.Where(paymentorder.IDIn(s.queryOrderIDsBySubsiteFilter(context.Background(), 0, p.SubsiteReviewStatus)...))
	}
	return q
}

func (s *PaymentService) queryOrderIDsBySubsiteFilter(ctx context.Context, subsiteID int64, reviewStatus string) []int64 {
	if s == nil || s.entClient == nil {
		return nil
	}
	where := make([]string, 0, 2)
	args := make([]any, 0, 2)
	idx := 1
	if subsiteID > 0 {
		where = append(where, fmt.Sprintf("subsite_id = $%d", idx))
		args = append(args, subsiteID)
		idx++
	}
	if st := strings.TrimSpace(reviewStatus); st != "" {
		where = append(where, fmt.Sprintf("subsite_review_status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if len(where) == 0 {
		return nil
	}
	rows, err := s.entClient.QueryContext(ctx, "SELECT id FROM payment_orders WHERE "+strings.Join(where, " AND "), args...)
	if err != nil {
		return nil
	}
	defer func() { _ = rows.Close() }()
	ids := make([]int64, 0)
	for rows.Next() {
		var id int64
		if rows.Scan(&id) == nil {
			ids = append(ids, id)
		}
	}
	return ids
}
