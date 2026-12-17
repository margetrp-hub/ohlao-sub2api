package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"strconv"
	"strings"
	"time"

	"entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentauditlog"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/ent/paymentproviderinstance"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/payment/provider"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/servertiming"
)

// --- Refund Flow ---

var createPaymentProviderFromInstance = provider.CreateProvider

// getOrderProviderInstance looks up the provider instance that processed this order.
// For legacy orders without provider_instance_id, it resolves only when the
// historical instance is uniquely identifiable from the stored order fields.
func (s *PaymentService) getOrderProviderInstance(ctx context.Context, o *dbent.PaymentOrder) (*dbent.PaymentProviderInstance, error) {
	if s == nil || s.entClient == nil || o == nil {
		return nil, nil
	}

	if snapshot := psOrderProviderSnapshot(o); snapshot != nil {
		return s.resolveSnapshotOrderProviderInstance(ctx, o, snapshot)
	}

	instIDStr := strings.TrimSpace(psStringValue(o.ProviderInstanceID))
	if instIDStr == "" {
		return s.resolveUniqueLegacyOrderProviderInstance(ctx, o)
	}

	instID, err := strconv.ParseInt(instIDStr, 10, 64)
	if err != nil {
		return nil, nil
	}
	return s.entClient.PaymentProviderInstance.Get(ctx, instID)
}

// getRefundOrderProviderInstance resolves the provider instance for refund paths.
// Refunds must be pinned to an explicit historical binding, so legacy
// "best-effort" provider guessing is intentionally not allowed here.
func (s *PaymentService) getRefundOrderProviderInstance(ctx context.Context, o *dbent.PaymentOrder) (*dbent.PaymentProviderInstance, error) {
	if s == nil || s.entClient == nil || o == nil {
		return nil, nil
	}

	if snapshot := psOrderProviderSnapshot(o); snapshot != nil {
		return s.resolveSnapshotOrderProviderInstance(ctx, o, snapshot)
	}

	instIDStr := strings.TrimSpace(psStringValue(o.ProviderInstanceID))
	if instIDStr == "" {
		return nil, nil
	}

	instID, err := strconv.ParseInt(instIDStr, 10, 64)
	if err != nil {
		return nil, fmt.Errorf("order %d refund provider instance id is invalid: %s", o.ID, instIDStr)
	}
	inst, err := s.entClient.PaymentProviderInstance.Get(ctx, instID)
	if err != nil {
		if dbent.IsNotFound(err) {
			return nil, fmt.Errorf("order %d refund provider instance %s is missing", o.ID, instIDStr)
		}
		return nil, err
	}
	return inst, nil
}

func (s *PaymentService) resolveUniqueLegacyOrderProviderInstance(ctx context.Context, o *dbent.PaymentOrder) (*dbent.PaymentProviderInstance, error) {
	paymentType := payment.GetBasePaymentType(strings.TrimSpace(o.PaymentType))
	providerKey := strings.TrimSpace(psStringValue(o.ProviderKey))
	if providerKey != "" {
		instances, err := s.entClient.PaymentProviderInstance.Query().
			Where(paymentproviderinstance.ProviderKeyEQ(providerKey)).
			All(ctx)
		if err != nil {
			return nil, err
		}
		matched := psFilterLegacyOrderProviderInstances(paymentType, instances)
		if len(matched) == 1 {
			return matched[0], nil
		}
		return nil, nil
	}

	if paymentType == "" {
		return nil, nil
	}

	instances, err := s.entClient.PaymentProviderInstance.Query().
		All(ctx)
	if err != nil {
		return nil, err
	}

	matched := psFilterLegacyOrderProviderInstances(paymentType, instances)
	if len(matched) == 1 {
		return matched[0], nil
	}
	return nil, nil
}

func psFilterLegacyOrderProviderInstances(orderPaymentType string, instances []*dbent.PaymentProviderInstance) []*dbent.PaymentProviderInstance {
	if len(instances) == 0 {
		return nil
	}
	if strings.TrimSpace(orderPaymentType) == "" {
		return instances
	}
	var matched []*dbent.PaymentProviderInstance
	for _, inst := range instances {
		if psLegacyOrderMatchesInstance(orderPaymentType, inst) {
			matched = append(matched, inst)
		}
	}
	return matched
}

func psLegacyOrderMatchesInstance(orderPaymentType string, inst *dbent.PaymentProviderInstance) bool {
	if inst == nil {
		return false
	}

	baseType := payment.GetBasePaymentType(strings.TrimSpace(orderPaymentType))
	instanceProviderKey := strings.TrimSpace(inst.ProviderKey)
	if baseType == "" {
		return false
	}

	if baseType == payment.TypeStripe {
		return instanceProviderKey == payment.TypeStripe
	}
	if instanceProviderKey == payment.TypeStripe {
		return false
	}
	if instanceProviderKey == baseType {
		return true
	}
	return payment.InstanceSupportsType(inst.SupportedTypes, baseType)
}

func (s *PaymentService) ensureOrderNotInvoiceLocked(ctx context.Context, orderID int64) error {
	if s == nil || orderID <= 0 {
		return nil
	}
	if s.invoiceFreezeChecker != nil {
		locked, err := s.invoiceFreezeChecker.IsOrderInvoiceLocked(ctx, orderID)
		if err != nil {
			return fmt.Errorf("check invoice lock: %w", err)
		}
		if locked {
			return infraerrors.Conflict("ORDER_INVOICED", "order is locked by an active invoice request")
		}
		return nil
	}
	if s.entClient == nil {
		return nil
	}
	rows, err := s.entClient.QueryContext(ctx, `
		SELECT 1
		FROM support_ticket_invoice_orders
		WHERE payment_order_id = $1 AND status = 'active'
		LIMIT 1
	`, orderID)
	if err != nil {
		if isMissingTableSQLError(err) {
			return nil
		}
		return fmt.Errorf("check invoice lock: %w", err)
	}
	defer func() { _ = rows.Close() }()
	if rows.Next() {
		return infraerrors.Conflict("ORDER_INVOICED", "order is locked by an active invoice request")
	}
	return rows.Err()
}

func isMissingTableSQLError(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "no such table") ||
		strings.Contains(msg, "does not exist") ||
		strings.Contains(msg, "42p01")
}

type userBalanceForUpdateGetter interface {
	GetBalanceForUpdate(ctx context.Context, id int64) (float64, error)
}

func (s *PaymentService) readBalanceForRefundTx(ctx context.Context, client *dbent.Client, userID int64) (float64, error) {
	if locker, ok := s.userRepo.(userBalanceForUpdateGetter); ok {
		return locker.GetBalanceForUpdate(ctx, userID)
	}
	if s.userRepo != nil {
		u, err := s.userRepo.GetByID(ctx, userID)
		if err == nil && u != nil {
			return u.Balance, nil
		}
		if err != nil && !errors.Is(err, ErrUserNotFound) {
			return 0, err
		}
	}
	if client != nil {
		u, err := client.User.Get(ctx, userID)
		if err != nil {
			if dbent.IsNotFound(err) {
				return 0, ErrUserNotFound
			}
			return 0, err
		}
		return u.Balance, nil
	}
	return 0, ErrUserNotFound
}

// sumPendingBalanceRefundDeductions sums expected balance deductions from
// other in-flight balance refund orders for the user (excluding excludeOrderID).
// REFUND_PENDING orders that already hold a deducted balance (deductionHeld=true)
// are excluded because their deduction has already been subtracted from users.balance.
func (s *PaymentService) sumPendingBalanceRefundDeductions(ctx context.Context, client *dbent.Client, userID, excludeOrderID int64) (float64, error) {
	if client == nil || userID <= 0 {
		return 0, nil
	}
	orders, err := client.PaymentOrder.Query().
		Where(
			paymentorder.UserIDEQ(userID),
			paymentorder.OrderTypeEQ(payment.OrderTypeBalance),
			paymentorder.StatusIn(OrderStatusRefundRequested, OrderStatusRefunding, OrderStatusRefundPending),
			paymentorder.IDNEQ(excludeOrderID),
		).
		All(ctx)
	if err != nil {
		return 0, fmt.Errorf("query pending refund orders: %w", err)
	}
	var total float64
	for _, ord := range orders {
		meta, hasMeta := s.getOrderRefundMetaWithClient(ctx, client, ord.ID)
		amt := ord.RefundAmount
		if hasMeta && meta.RefundRequestedAmount > 0 {
			amt = meta.RefundRequestedAmount
		} else if amt <= 0 {
			amt = ord.Amount
		}
		if amt <= 0 {
			continue
		}
		if ord.Status == OrderStatusRefundPending {
			detail, err := s.latestRefundPendingDetailWithClient(ctx, client, ord.ID)
			if err != nil {
				return 0, err
			}
			if detail.DeductionHeld {
				// Held deductions were already subtracted from users.balance.
				continue
			}
		}
		if hasMeta && meta.RefundHoldAmount > 0 {
			unheld := amt - meta.RefundHoldAmount
			if unheld <= 0 {
				continue
			}
			amt = unheld
		}
		total += amt
	}
	return total, nil
}

func (s *PaymentService) RequestRefund(ctx context.Context, oid, uid int64, reason string) error {
	return s.RequestRefundWithAmount(ctx, oid, uid, 0, reason)
}

func (s *PaymentService) RequestRefundWithAmount(ctx context.Context, oid, uid int64, requestedAmt float64, reason string) error {
	if math.IsNaN(requestedAmt) || math.IsInf(requestedAmt, 0) || requestedAmt < 0 {
		return infraerrors.BadRequest("INVALID_AMOUNT", "invalid refund amount")
	}
	if _, err := s.validateRefundRequest(ctx, oid, uid); err != nil {
		return err
	}
	if err := s.ensureOrderNotInvoiceLocked(ctx, oid); err != nil {
		return err
	}
	nr := strings.TrimSpace(reason)
	now := time.Now()
	by := fmt.Sprintf("%d", uid)

	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return fmt.Errorf("begin refund request tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	txCtx := dbent.NewTxContext(ctx, tx)
	txClient := tx.Client()

	// Lock payment_orders row inside tx and reload fresh order snapshot to prevent
	// stale refund_amount reads racing with concurrent admin partial refunds.
	if err := s.lockPaymentOrderRowForUpdate(txCtx, txClient, oid); err != nil {
		return fmt.Errorf("lock payment order for refund request: %w", err)
	}
	o, err := txClient.PaymentOrder.Get(txCtx, oid)
	if err != nil {
		return infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	if o.UserID != uid {
		return infraerrors.Forbidden("FORBIDDEN", "no permission")
	}
	if o.Status != OrderStatusCompleted && o.Status != OrderStatusPartiallyRefunded {
		return infraerrors.Conflict("CONFLICT", "order status changed")
	}

	meta, hasMeta := s.getOrderRefundMetaWithClient(txCtx, txClient, oid)
	alreadyRefunded := computeAlreadyRefunded(o, meta)
	orderRemaining := roundRefund2(math.Max(0, o.Amount-alreadyRefunded))
	if orderRemaining <= 0.005 {
		return infraerrors.BadRequest("REFUND_AMOUNT_EXCEEDED", "order has already been fully refunded")
	}
	if requestedAmt <= 0 {
		requestedAmt = orderRemaining
	} else {
		requestedAmt = roundRefund2(requestedAmt)
		if requestedAmt < 0.01 {
			return infraerrors.BadRequest("INVALID_AMOUNT", "refund amount must be at least 0.01")
		}
		if requestedAmt-orderRemaining > paymentAmountToleranceForCurrency(PaymentOrderCurrency(o)) {
			return infraerrors.BadRequest("REFUND_AMOUNT_EXCEEDED", "refund amount exceeds remaining refundable order amount")
		}
	}

	balance, err := s.readBalanceForRefundTx(txCtx, txClient, o.UserID)
	if err != nil {
		return fmt.Errorf("get user: %w", err)
	}
	subsiteID := s.resolveOrderSubsiteIDForRefund(txCtx, txClient, o, meta)
	onlineRefundable := balance
	if subsiteID > 0 {
		issuedNet, issuedErr := s.calcSubsiteIssuedNetBalanceWithClient(txCtx, txClient, subsiteID, o.UserID)
		if issuedErr != nil {
			return issuedErr
		}
		onlineRefundable = math.Max(0, balance-issuedNet)
	}
	pendingDeduction, err := s.sumPendingBalanceRefundDeductions(txCtx, txClient, o.UserID, oid)
	if err != nil {
		return err
	}
	if onlineRefundable+0.005 < pendingDeduction+requestedAmt {
		return infraerrors.BadRequest("BALANCE_NOT_ENOUGH", "refund amount exceeds refundable online recharge balance")
	}

	holdAmt := 0.0
	if hasMeta {
		if _, canHold := s.userRepo.(exactBalanceDeductor); canHold {
			if err := s.deductBalanceExact(txCtx, o.UserID, requestedAmt); err != nil {
				if errors.Is(err, ErrBalanceNegative) {
					return infraerrors.BadRequest("BALANCE_NOT_ENOUGH", "refund amount exceeds balance")
				}
				return fmt.Errorf("hold refund balance: %w", err)
			}
			holdAmt = requestedAmt
		}
	}

	upd := txClient.PaymentOrder.Update().
		Where(
			paymentorder.IDEQ(oid),
			paymentorder.UserIDEQ(uid),
			paymentorder.StatusIn(OrderStatusCompleted, OrderStatusPartiallyRefunded),
			paymentorder.OrderTypeEQ(payment.OrderTypeBalance),
		).
		SetStatus(OrderStatusRefundRequested).
		SetRefundRequestedAt(now).
		SetRefundRequestReason(nr).
		SetRefundRequestedBy(by)
	if !hasMeta {
		upd = upd.SetRefundAmount(requestedAmt)
	}
	c, err := upd.Save(txCtx)
	if err != nil {
		return fmt.Errorf("update: %w", err)
	}
	if c == 0 {
		return infraerrors.Conflict("CONFLICT", "order status changed")
	}

	var feeRate, feeAmount float64
	reviewStatus := SubsiteReviewStatusNone
	var deadlineArg any
	if subsiteID > 0 {
		reviewHours := SubsiteDefaultRefundReviewHours
		if s.subsiteService != nil {
			rfCfg := s.subsiteService.ResolveRefundGlobalConfig(txCtx)
			feeRate = rfCfg.RefundFeeRate
			reviewHours = rfCfg.RefundReviewHours
		}
		feeAmount = roundRefund2(requestedAmt * feeRate)
		if s.isSubsiteActiveForRefund(txCtx, txClient, subsiteID) {
			reviewStatus = SubsiteReviewStatusPendingSubsite
			dl := now.Add(time.Duration(reviewHours) * time.Hour)
			deadlineArg = dl
		} else {
			// Suspended/closed subsite: skip 48h owner review and escalate immediately to main-site admin.
			reviewStatus = SubsiteReviewStatusEscalatedToAdmin
			deadlineArg = nil
		}
	}
	if hasMeta {
		if _, err := txClient.ExecContext(txCtx, `
			UPDATE payment_orders
			SET refund_requested_amount = $2,
			    refund_hold_amount = $3,
			    refund_fee_rate = $4,
			    refund_fee_amount = $5,
			    subsite_review_status = $6,
			    subsite_review_deadline_at = $7,
			    subsite_reviewed_by = NULL,
			    subsite_reviewed_at = NULL,
			    subsite_review_note = '',
			    user_appealed_at = NULL,
			    user_appeal_reason = '',
			    updated_at = NOW()
			WHERE id = $1
		`, oid, requestedAmt, holdAmt, feeRate, feeAmount, reviewStatus, deadlineArg); err != nil && !isMissingRefundMetaSchemaErr(err) {
			return fmt.Errorf("update refund request meta: %w", err)
		}
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit refund request tx: %w", err)
	}
	if holdAmt > 0 {
		s.invalidateRefundBalanceCache(ctx, o.UserID)
	}
	s.writeAuditLog(ctx, oid, "REFUND_REQUESTED", fmt.Sprintf("user:%d", uid), map[string]any{
		"amount":        requestedAmt,
		"hold_amount":   holdAmt,
		"fee_rate":      feeRate,
		"fee_amount":    feeAmount,
		"review_status": reviewStatus,
		"reason":        nr,
	})
	return nil
}

func (s *PaymentService) validateRefundRequest(ctx context.Context, oid, uid int64) (*dbent.PaymentOrder, error) {
	o, err := s.entClient.PaymentOrder.Get(ctx, oid)
	if err != nil {
		return nil, infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	if o.UserID != uid {
		return nil, infraerrors.Forbidden("FORBIDDEN", "no permission")
	}
	if o.OrderType != payment.OrderTypeBalance {
		return nil, infraerrors.BadRequest("INVALID_ORDER_TYPE", "only balance orders can request refund")
	}
	if o.Status != OrderStatusCompleted && o.Status != OrderStatusPartiallyRefunded {
		return nil, infraerrors.BadRequest("INVALID_STATUS", "only completed or partially refunded orders can request refund")
	}
	// Check provider instance allows user refund
	inst, err := s.getRefundOrderProviderInstance(ctx, o)
	if err != nil || inst == nil {
		return nil, infraerrors.Forbidden("USER_REFUND_DISABLED", "refund is not available for this order")
	}
	if !inst.AllowUserRefund {
		return nil, infraerrors.Forbidden("USER_REFUND_DISABLED", "user refund is not enabled for this provider")
	}
	return o, nil
}

func (s *PaymentService) PrepareRefund(ctx context.Context, oid int64, amt float64, reason string, force, deduct bool) (*RefundPlan, *RefundResult, error) {
	o, err := s.entClient.PaymentOrder.Get(ctx, oid)
	if err != nil {
		return nil, nil, infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	// REFUND_PENDING 只能通过 QueryAndFinalizeRefund 收敛：重新发起会重复扣减并向网关重复退款。
	ok := []string{OrderStatusCompleted, OrderStatusPartiallyRefunded, OrderStatusRefundRequested, OrderStatusRefundFailed}
	if !psSliceContains(ok, o.Status) {
		return nil, nil, infraerrors.BadRequest("INVALID_STATUS", "order status does not allow refund")
	}
	// Check provider instance allows admin refund
	inst, instErr := s.getRefundOrderProviderInstance(ctx, o)
	if instErr != nil {
		slog.Warn("refund: provider instance lookup failed", "orderID", oid, "error", instErr)
		return nil, nil, infraerrors.InternalServer("PROVIDER_LOOKUP_FAILED", "failed to look up payment provider for this order")
	}
	if inst == nil {
		// Legacy order without provider_instance_id — block refund
		return nil, nil, infraerrors.Forbidden("REFUND_DISABLED", "refund is not available for this order")
	}
	if !inst.RefundEnabled {
		return nil, nil, infraerrors.Forbidden("REFUND_DISABLED", "refund is not enabled for this provider")
	}
	if err := s.ensureOrderNotInvoiceLocked(ctx, oid); err != nil {
		return nil, nil, err
	}
	if math.IsNaN(amt) || math.IsInf(amt, 0) {
		return nil, nil, infraerrors.BadRequest("INVALID_AMOUNT", "invalid refund amount")
	}
	meta, _ := s.getOrderRefundMeta(ctx, oid)
	alreadyRefunded := computeAlreadyRefunded(o, meta)
	orderCurrency := PaymentOrderCurrency(o)
	remaining := roundRefund2(math.Max(0, o.Amount-alreadyRefunded))
	if remaining <= paymentAmountToleranceForCurrency(orderCurrency) {
		return nil, nil, infraerrors.BadRequest("REFUND_AMOUNT_EXCEEDED", "order has already been fully refunded")
	}
	if amt <= 0 {
		if meta != nil && meta.RefundRequestedAmount > 0 {
			amt = math.Min(meta.RefundRequestedAmount, remaining)
		} else {
			amt = remaining
		}
	}
	if amt-remaining > paymentAmountToleranceForCurrency(orderCurrency) {
		return nil, nil, infraerrors.BadRequest("REFUND_AMOUNT_EXCEEDED", "refund amount exceeds remaining refundable balance")
	}

	var feeRate, feeAmount float64
	subsiteID := s.resolveOrderSubsiteIDForRefund(ctx, s.entClient, o, meta)
	if subsiteID > 0 {
		// Reuse request-time fee rate snapshot (including 0%) ONLY when approving an active REFUND_REQUESTED order;
		// admin-initiated subsequent refunds always apply the latest global policy.
		if o.Status == OrderStatusRefundRequested && meta != nil && meta.RefundRequestedAmount > 0 {
			feeRate = meta.RefundFeeRate
		} else if s.subsiteService != nil {
			feeRate = s.subsiteService.ResolveRefundGlobalConfig(ctx).RefundFeeRate
		}
		feeAmount = roundRefund2(amt * feeRate)
	}
	netRefundForGateway := math.Max(0, amt-feeAmount)
	ga := calculateGatewayRefundAmount(o.Amount, o.PayAmount, netRefundForGateway, orderCurrency)
	rr := strings.TrimSpace(reason)
	if rr == "" && o.RefundRequestReason != nil {
		rr = *o.RefundRequestReason
	}
	if rr == "" {
		rr = fmt.Sprintf("refund order:%d", o.ID)
	}
	refundSeq := 1
	if meta != nil && meta.RefundSeq > 0 {
		refundSeq = meta.RefundSeq + 1
	}
	var holdConsumed, excessHold float64
	if meta != nil && meta.RefundHoldAmount > 0 {
		holdConsumed = roundRefund2(math.Min(meta.RefundHoldAmount, amt))
		excessHold = roundRefund2(math.Max(0, meta.RefundHoldAmount-amt))
	}
	p := &RefundPlan{
		OrderID:             oid,
		Order:               o,
		RefundAmount:        amt,
		AlreadyRefunded:     alreadyRefunded,
		RefundFeeRate:       feeRate,
		RefundFeeAmount:     feeAmount,
		RefundSeq:           refundSeq,
		GatewayAmount:       ga,
		Reason:              rr,
		Force:               force,
		DeductBalance:       deduct,
		DeductionType:       payment.DeductionTypeNone,
		HoldBalanceConsumed: holdConsumed,
		ExcessHoldToRelease: excessHold,
	}
	if deduct {
		if er := s.prepDeduct(ctx, o, p, force); er != nil {
			return nil, er, nil
		}
	} else if holdConsumed > 0 {
		// Admin chose not to deduct balance; release full held amount on completion.
		p.ExcessHoldToRelease = roundRefund2(holdConsumed + excessHold)
		p.HoldBalanceConsumed = 0
	}
	return p, nil, nil
}

func (s *PaymentService) prepDeduct(ctx context.Context, o *dbent.PaymentOrder, p *RefundPlan, force bool) *RefundResult {
	if o.OrderType == payment.OrderTypeSubscription {
		p.DeductionType = payment.DeductionTypeSubscription
		if o.SubscriptionGroupID != nil && o.SubscriptionDays != nil {
			p.SubDaysToDeduct = *o.SubscriptionDays
			sub, err := s.subscriptionSvc.GetActiveSubscription(ctx, o.UserID, *o.SubscriptionGroupID)
			if err == nil && sub != nil {
				p.SubscriptionID = sub.ID
			} else if !force {
				return &RefundResult{Success: false, Warning: "cannot find active subscription for deduction, use force", RequireForce: true}
			}
		}
		return nil
	}
	p.DeductionType = payment.DeductionTypeBalance
	extraNeeded := roundRefund2(math.Max(0, p.RefundAmount-p.HoldBalanceConsumed))
	if extraNeeded <= 0 {
		p.ExtraBalanceDeducted = 0
		p.BalanceToDeduct = p.HoldBalanceConsumed
		return nil
	}
	u, err := s.userRepo.GetByID(ctx, o.UserID)
	if err != nil {
		if !force {
			return &RefundResult{Success: false, Warning: "cannot fetch user balance, use force", RequireForce: true}
		}
		p.ExtraBalanceDeducted = 0
		p.BalanceToDeduct = p.HoldBalanceConsumed
		return nil
	}
	var otherPendingDeduction float64
	if s.entClient != nil {
		var pendingErr error
		otherPendingDeduction, pendingErr = s.sumPendingBalanceRefundDeductions(ctx, s.entClient, o.UserID, o.ID)
		if pendingErr != nil && !force {
			return &RefundResult{Success: false, Warning: "cannot verify pending refunds, use force", RequireForce: true}
		}
	}
	availableAfterPending := u.Balance - otherPendingDeduction
	if availableAfterPending+0.005 < extraNeeded && !force {
		return &RefundResult{Success: false, Warning: "user balance is insufficient for deduction, use force", RequireForce: true}
	}
	if !force {
		p.ExtraBalanceDeducted = extraNeeded
	} else {
		p.ExtraBalanceDeducted = roundRefund2(math.Max(0, math.Min(extraNeeded, u.Balance)))
	}
	p.BalanceToDeduct = roundRefund2(p.HoldBalanceConsumed + p.ExtraBalanceDeducted)
	return nil
}

type availableBalanceDeductor interface {
	DeductAvailableBalance(ctx context.Context, id int64, amount float64) (float64, error)
}

type exactBalanceDeductor interface {
	DeductBalanceExact(ctx context.Context, id int64, amount float64) error
}

func (s *PaymentService) deductAvailableBalance(ctx context.Context, userID int64, amount float64) (float64, error) {
	repo, ok := s.userRepo.(availableBalanceDeductor)
	if !ok {
		return 0, errors.New("user repository does not support available balance deduction")
	}
	return repo.DeductAvailableBalance(ctx, userID, amount)
}

func (s *PaymentService) deductBalanceExact(ctx context.Context, userID int64, amount float64) error {
	repo, ok := s.userRepo.(exactBalanceDeductor)
	if !ok {
		return errors.New("user repository does not support exact balance deduction")
	}
	return repo.DeductBalanceExact(ctx, userID, amount)
}

// invalidateRefundBalanceCache 退款扣减或归还余额后失效计费与鉴权缓存，否则网关在缓存 TTL 内仍按旧余额放行。
func (s *PaymentService) invalidateRefundBalanceCache(ctx context.Context, userID int64) {
	if s.redeemService != nil {
		s.redeemService.invalidateRedeemCaches(ctx, userID, &RedeemCode{Type: RedeemTypeBalance})
	}
	if s.subsiteService != nil {
		s.subsiteService.invalidateUserBalanceAndAuthCache(ctx, userID)
	}
}

func (s *PaymentService) ExecuteRefund(ctx context.Context, p *RefundPlan) (*RefundResult, error) {
	if err := s.ensureOrderNotInvoiceLocked(ctx, p.OrderID); err != nil {
		return nil, err
	}
	expectedHold := roundRefund2(p.HoldBalanceConsumed + p.ExcessHoldToRelease)
	if expectedHold > 0 {
		// When consuming a pre-request balance hold, acquire FOR UPDATE lock inside a tx and verify
		// the order is still REFUND_REQUESTED with intact hold amount, preventing race with concurrent rejection.
		claimTx, txErr := s.entClient.Tx(ctx)
		if txErr != nil {
			return nil, fmt.Errorf("begin refund lock tx: %w", txErr)
		}
		txCtx := dbent.NewTxContext(ctx, claimTx)
		txClient := claimTx.Client()
		if lockErr := s.lockPaymentOrderRowForUpdate(txCtx, txClient, p.OrderID); lockErr != nil {
			_ = claimTx.Rollback()
			return nil, fmt.Errorf("lock order for refund: %w", lockErr)
		}
		meta, hasMeta := s.getOrderRefundMetaWithClient(txCtx, txClient, p.OrderID)
		if hasMeta && meta.RefundHoldAmount+0.005 < expectedHold {
			_ = claimTx.Rollback()
			return nil, infraerrors.Conflict("CONFLICT", "refund hold amount changed concurrently")
		}
		c, lockErr := txClient.PaymentOrder.Update().
			Where(paymentorder.IDEQ(p.OrderID), paymentorder.StatusEQ(OrderStatusRefundRequested)).
			SetStatus(OrderStatusRefunding).
			Save(txCtx)
		if lockErr != nil {
			_ = claimTx.Rollback()
			return nil, fmt.Errorf("lock: %w", lockErr)
		}
		if c == 0 {
			_ = claimTx.Rollback()
			return nil, infraerrors.Conflict("CONFLICT", "order status changed")
		}
		if commitErr := claimTx.Commit(); commitErr != nil {
			return nil, fmt.Errorf("commit refund lock: %w", commitErr)
		}
	} else {
		c, err := s.entClient.PaymentOrder.Update().Where(paymentorder.IDEQ(p.OrderID), paymentorder.StatusIn(OrderStatusCompleted, OrderStatusPartiallyRefunded, OrderStatusRefundRequested, OrderStatusRefundFailed)).SetStatus(OrderStatusRefunding).Save(ctx)
		if err != nil {
			return nil, fmt.Errorf("lock: %w", err)
		}
		if c == 0 {
			return nil, infraerrors.Conflict("CONFLICT", "order status changed")
		}
	}
	if p.DeductionType == payment.DeductionTypeBalance && p.BalanceToDeduct > 0 {
		// Determine additional balance to deduct beyond any amount already held on refund request.
		extraToDeduct := p.ExtraBalanceDeducted
		if extraToDeduct == 0 && p.HoldBalanceConsumed == 0 {
			extraToDeduct = p.BalanceToDeduct
		}
		// Skip balance deduction on retry if previous attempt already deducted
		// but failed to roll back (REFUND_ROLLBACK_FAILED in audit log).
		if !s.hasAuditLog(ctx, p.OrderID, "REFUND_ROLLBACK_FAILED") {
			if extraToDeduct > 0 {
				if p.Force {
					deducted, err := s.deductAvailableBalance(ctx, p.Order.UserID, extraToDeduct)
					if err != nil {
						s.restoreStatus(ctx, p)
						return nil, fmt.Errorf("deduction: %w", err)
					}
					p.ExtraBalanceDeducted = deducted
				} else {
					if err := s.deductBalanceExact(ctx, p.Order.UserID, extraToDeduct); err != nil {
						s.restoreStatus(ctx, p)
						if errors.Is(err, ErrBalanceNegative) {
							return nil, infraerrors.BadRequest("BALANCE_NOT_ENOUGH", "user balance is insufficient for deduction")
						}
						return nil, fmt.Errorf("deduction: %w", err)
					}
					p.ExtraBalanceDeducted = extraToDeduct
				}
				s.invalidateRefundBalanceCache(ctx, p.Order.UserID)
			}
			p.BalanceToDeduct = roundRefund2(p.HoldBalanceConsumed + p.ExtraBalanceDeducted)
		} else {
			slog.Warn("skipping balance deduction on retry (previous rollback failed)", "orderID", p.OrderID)
			p.PriorBalanceDeducted = roundRefund2(extraToDeduct)
			p.ExtraBalanceDeducted = 0
			p.BalanceToDeduct = p.HoldBalanceConsumed
		}
	}
	if p.DeductionType == payment.DeductionTypeSubscription && p.SubDaysToDeduct > 0 && p.SubscriptionID > 0 {
		if !s.hasAuditLog(ctx, p.OrderID, "REFUND_ROLLBACK_FAILED") {
			_, err := s.subscriptionSvc.ExtendSubscription(ctx, p.SubscriptionID, -p.SubDaysToDeduct)
			if err != nil {
				if errors.Is(err, ErrAdjustWouldExpire) {
					// Deduction would expire the subscription — revoke it entirely
					slog.Info("subscription deduction would expire, revoking", "orderID", p.OrderID, "subID", p.SubscriptionID, "days", p.SubDaysToDeduct)
					if revokeErr := s.subscriptionSvc.RevokeSubscription(ctx, p.SubscriptionID); revokeErr != nil {
						s.restoreStatus(ctx, p)
						return nil, fmt.Errorf("revoke subscription: %w", revokeErr)
					}
					p.SubscriptionRevoked = true
				} else {
					// Other errors (DB failure, not found) — abort refund
					s.restoreStatus(ctx, p)
					return nil, fmt.Errorf("deduct subscription days: %w", err)
				}
			}
		} else {
			slog.Warn("skipping subscription deduction on retry (previous rollback failed)", "orderID", p.OrderID)
			p.SubDaysToDeduct = 0
		}
	}
	resp, err := s.gwRefund(ctx, p)
	if err != nil {
		return s.handleGwFail(ctx, p, err)
	}
	return s.finishRefund(ctx, p, resp)
}

func (s *PaymentService) gwRefund(ctx context.Context, p *RefundPlan) (*payment.RefundResponse, error) {
	if p.Order.PaymentTradeNo == "" {
		s.writeAuditLog(ctx, p.Order.ID, "REFUND_NO_TRADE_NO", "admin", map[string]any{"detail": "skipped"})
		return &payment.RefundResponse{Status: payment.ProviderStatusSuccess}, nil
	}

	// Use the exact provider instance that created this order, not a random one
	// from the registry. Each instance has its own merchant credentials.
	prov, err := s.getRefundProvider(ctx, p.Order)
	if err != nil {
		return nil, fmt.Errorf("get refund provider: %w", err)
	}
	if err := validateProviderSnapshotMetadata(p.Order, prov.ProviderKey(), providerMerchantIdentityMetadata(prov)); err != nil {
		s.writeAuditLog(ctx, p.Order.ID, "REFUND_PROVIDER_METADATA_MISMATCH", "admin", map[string]any{
			"detail": err.Error(),
		})
		return nil, err
	}
	finishProviderCall := servertiming.ObserveDependency(ctx, "payment")
	resp, err := prov.Refund(ctx, payment.RefundRequest{
		TradeNo:   p.Order.PaymentTradeNo,
		OrderID:   p.Order.OutTradeNo,
		Amount:    formatGatewayRefundAmount(p.GatewayAmount, p.Order),
		Reason:    p.Reason,
		RefundSeq: p.RefundSeq,
	})
	finishProviderCall()
	if err != nil {
		if resp != nil && strings.TrimSpace(resp.Status) == payment.ProviderStatusPending {
			return resp, nil
		}
		return nil, err
	}
	if err := validateRefundProviderResponse(resp); err != nil {
		return nil, err
	}
	return resp, nil
}

func formatGatewayRefundAmount(amount float64, order *dbent.PaymentOrder) string {
	return payment.FormatAmountForCurrency(amount, PaymentOrderCurrency(order))
}

func validateRefundProviderResponse(resp *payment.RefundResponse) error {
	if resp == nil {
		return fmt.Errorf("payment refund response missing")
	}
	status := strings.TrimSpace(resp.Status)
	switch status {
	case payment.ProviderStatusSuccess, payment.ProviderStatusRefunded, payment.ProviderStatusPending:
		return nil
	case payment.ProviderStatusFailed:
		return fmt.Errorf("payment refund failed: status %s", status)
	default:
		return fmt.Errorf("payment refund returned unknown status: %s", status)
	}
}

func (s *PaymentService) finishRefund(ctx context.Context, p *RefundPlan, resp *payment.RefundResponse) (*RefundResult, error) {
	if err := validateRefundProviderResponse(resp); err != nil {
		return s.handleGwFail(ctx, p, err)
	}
	switch strings.TrimSpace(resp.Status) {
	case payment.ProviderStatusSuccess, payment.ProviderStatusRefunded:
		return s.markRefundOk(ctx, p)
	case payment.ProviderStatusPending:
		return s.markRefundPending(ctx, p, resp)
	default:
		return s.handleGwFail(ctx, p, fmt.Errorf("payment refund returned unknown status: %s", strings.TrimSpace(resp.Status)))
	}
}

func (s *PaymentService) QueryAndFinalizeRefund(ctx context.Context, oid int64) (*RefundResult, error) {
	o, err := s.entClient.PaymentOrder.Get(ctx, oid)
	if err != nil {
		return nil, infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	if o.Status != OrderStatusRefundPending {
		return nil, infraerrors.BadRequest("INVALID_STATUS", "only refund pending orders can be finalized")
	}

	prov, err := s.getRefundProvider(ctx, o)
	if err != nil {
		return nil, fmt.Errorf("get refund provider: %w", err)
	}
	queryProvider, ok := prov.(payment.RefundQueryProvider)
	if !ok {
		return nil, infraerrors.BadRequest("REFUND_QUERY_UNSUPPORTED", "this payment provider does not support refund status query; please verify manually")
	}

	pendingDetail, err := s.latestRefundPendingDetail(ctx, oid)
	if err != nil {
		return nil, err
	}
	queryAmt := o.RefundAmount
	if pendingDetail.RefundAmount > 0 {
		queryAmt = pendingDetail.RefundAmount
	}
	finishProviderCall := servertiming.ObserveDependency(ctx, "payment")
	resp, err := queryProvider.QueryRefund(ctx, payment.RefundQueryRequest{
		TradeNo:     o.PaymentTradeNo,
		OrderID:     o.OutTradeNo,
		RefundID:    pendingDetail.RefundID,
		Amount:      formatGatewayRefundAmount(queryAmt, o),
		RequestedAt: pendingDetail.requestedAt,
	})
	finishProviderCall()
	if err != nil {
		return nil, fmt.Errorf("query refund: %w", err)
	}
	plan := s.refundFinalizePlan(o, pendingDetail)
	switch {
	case pendingDetail.DeductionHeld:
		pendingDetail.applyTo(plan)
	case !pendingDetail.DeductionRollbackOK:
		plan.PriorBalanceDeducted = roundRefund2(plan.BalanceToDeduct)
		plan.BalanceToDeduct = 0
		plan.SubDaysToDeduct = 0
	case o.OrderType == payment.OrderTypeSubscription:
		if early := s.prepDeduct(ctx, o, plan, true); early != nil {
			return early, nil
		}
	}
	if err := validateRefundProviderResponse(resp); err != nil {
		return s.finalizeRefundFailed(ctx, plan, err)
	}
	switch strings.TrimSpace(resp.Status) {
	case payment.ProviderStatusSuccess, payment.ProviderStatusRefunded:
		return s.finalizePendingRefundSuccess(ctx, plan)
	case payment.ProviderStatusPending:
		s.writeAuditLog(ctx, oid, "REFUND_QUERY_PENDING", "admin", map[string]any{"refundID": resp.RefundID})
		return &RefundResult{Success: false, Warning: "gateway refund is still pending confirmation"}, nil
	default:
		return s.finalizeRefundFailed(ctx, plan, fmt.Errorf("payment refund returned unknown status: %s", strings.TrimSpace(resp.Status)))
	}
}

func (s *PaymentService) finalizePendingRefundSuccess(ctx context.Context, p *RefundPlan) (_ *RefundResult, err error) {
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin refund finalization: %w", err)
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()
	txCtx := dbent.NewTxContext(ctx, tx)

	claimed, err := tx.PaymentOrder.Update().
		Where(paymentorder.IDEQ(p.OrderID), paymentorder.StatusEQ(OrderStatusRefundPending)).
		SetStatus(OrderStatusRefunding).
		Save(txCtx)
	if err != nil {
		return nil, fmt.Errorf("claim pending refund: %w", err)
	}
	if claimed == 0 {
		return nil, infraerrors.Conflict("CONFLICT", "order status changed")
	}

	if err := s.applyRefundFinalDeduction(txCtx, p); err != nil {
		return nil, err
	}
	result, err := s.markRefundOkTx(txCtx, tx.Client(), p)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit refund finalization: %w", err)
	}
	if (!p.deductionHeld && p.DeductionType == payment.DeductionTypeBalance && p.BalanceToDeduct > 0) || p.ExcessHoldToRelease > 0 {
		s.invalidateRefundBalanceCache(ctx, p.Order.UserID)
	}
	if s.subsiteService != nil {
		s.reverseSubsiteRebateOnRefund(ctx, p)
	}
	if s.affiliateService != nil {
		s.reverseAffiliateRebateOnRefund(ctx, p)
	}
	return result, nil
}

func (s *PaymentService) refundFinalizePlan(o *dbent.PaymentOrder, detail refundPendingAuditDetail) *RefundPlan {
	refundAmount := o.RefundAmount
	if detail.RefundAmount > 0 {
		refundAmount = detail.RefundAmount
	}
	reason := strings.TrimSpace(detail.Reason)
	if reason == "" {
		reason = strings.TrimSpace(psStringValue(o.RefundReason))
	}
	if reason == "" {
		reason = fmt.Sprintf("refund order:%d", o.ID)
	}
	refundSeq := detail.RefundSeq
	if refundSeq <= 0 {
		refundSeq = 1
	}
	netForGw := math.Max(0, refundAmount-detail.RefundFeeAmount)
	return &RefundPlan{
		OrderID:              o.ID,
		Order:                o,
		RefundAmount:         refundAmount,
		AlreadyRefunded:      detail.AlreadyRefunded,
		RefundFeeRate:        detail.RefundFeeRate,
		RefundFeeAmount:      detail.RefundFeeAmount,
		RefundSeq:            refundSeq,
		GatewayAmount:        calculateGatewayRefundAmount(o.Amount, o.PayAmount, netForGw, PaymentOrderCurrency(o)),
		Reason:               reason,
		Force:                o.ForceRefund || detail.Force,
		DeductBalance:        true,
		DeductionType:        payment.DeductionTypeBalance,
		HoldBalanceConsumed:  detail.HoldBalanceConsumed,
		ExtraBalanceDeducted: detail.ExtraBalanceDeducted,
		ExcessHoldToRelease:  detail.ExcessHoldToRelease,
		BalanceToDeduct: func() float64 {
			if o.OrderType == payment.OrderTypeBalance {
				return refundAmount
			}
			return 0
		}(),
	}
}

func (s *PaymentService) applyRefundFinalDeduction(ctx context.Context, p *RefundPlan) error {
	if p.deductionHeld {
		// 进入 pending 时扣减已保留，终态成功无需再扣。
		return nil
	}
	if p.DeductionType == payment.DeductionTypeBalance && p.BalanceToDeduct > 0 {
		if p.Force {
			deducted, err := s.deductAvailableBalance(ctx, p.Order.UserID, p.BalanceToDeduct)
			if err != nil {
				return fmt.Errorf("deduction: %w", err)
			}
			p.BalanceToDeduct = deducted
		} else {
			if err := s.deductBalanceExact(ctx, p.Order.UserID, p.BalanceToDeduct); err != nil {
				if errors.Is(err, ErrBalanceNegative) {
					return infraerrors.BadRequest("BALANCE_NOT_ENOUGH", "user balance is insufficient for deduction")
				}
				return fmt.Errorf("deduction: %w", err)
			}
		}
	}
	if p.DeductionType == payment.DeductionTypeSubscription && p.SubDaysToDeduct > 0 && p.SubscriptionID > 0 {
		if _, err := s.subscriptionSvc.ExtendSubscription(ctx, p.SubscriptionID, -p.SubDaysToDeduct); err != nil {
			if errors.Is(err, ErrAdjustWouldExpire) {
				if revokeErr := s.subscriptionSvc.RevokeSubscription(ctx, p.SubscriptionID); revokeErr != nil {
					return fmt.Errorf("revoke subscription: %w", revokeErr)
				}
				p.SubscriptionRevoked = true
			} else {
				return fmt.Errorf("deduct subscription days: %w", err)
			}
		}
	}
	return nil
}

// finalizeRefundFailed 将 REFUND_PENDING 收敛为 REFUND_FAILED，并归还进入 pending 时保留的扣减。
// 认领状态、归还扣减与审计在同一事务内完成：两者分开提交时，进程在中间退出会留下
// 已失败但扣减未归还、且没有 REFUND_ROLLBACK_FAILED 标记的订单，重试退款会再扣一次。
func (s *PaymentService) finalizeRefundFailed(ctx context.Context, p *RefundPlan, gErr error) (*RefundResult, error) {
	warning := "gateway refund failed: " + psErrMsg(gErr)
	returnErr, err := s.finalizeRefundFailedTx(ctx, p, gErr, nil)
	if err != nil {
		return nil, err
	}
	if returnErr == nil {
		if p.deductionHeld && (p.ExcessHoldToRelease > 0 || (p.DeductionType == payment.DeductionTypeBalance && p.BalanceToDeduct > 0)) {
			s.invalidateRefundBalanceCache(ctx, p.Order.UserID)
		}
		return &RefundResult{Success: false, Warning: warning}, nil
	}

	// 归还失败（整个事务已回滚，订单仍为 REFUND_PENDING）：仍收敛为 REFUND_FAILED，
	// 并同事务写入 REFUND_ROLLBACK_FAILED，使重试退款跳过扣减，避免二次扣减。
	slog.Error("[CRITICAL] refund failed but held deduction could not be returned", "orderID", p.OrderID, "error", returnErr)
	if _, err := s.finalizeRefundFailedTx(ctx, p, gErr, returnErr); err != nil {
		return nil, err
	}
	return &RefundResult{Success: false, Warning: warning + "; refund deduction rollback failed"}, nil
}

// finalizeRefundFailedTx 在单个事务内认领 REFUND_PENDING → REFUND_FAILED。rollbackErr 为 nil 时同事务
// 归还保留的扣减，归还失败则回滚整个事务并通过 returnErr 返回；rollbackErr 非 nil 时不再归还，
// 改为同事务记录 REFUND_ROLLBACK_FAILED。
func (s *PaymentService) finalizeRefundFailedTx(ctx context.Context, p *RefundPlan, gErr, rollbackErr error) (returnErr error, err error) {
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin refund failure finalization: %w", err)
	}
	committed := false
	defer func() {
		if !committed {
			_ = tx.Rollback()
		}
	}()
	txCtx := dbent.NewTxContext(ctx, tx)

	claimed, err := tx.PaymentOrder.Update().
		Where(paymentorder.IDEQ(p.OrderID), paymentorder.StatusEQ(OrderStatusRefundPending)).
		SetStatus(OrderStatusRefundFailed).
		SetFailedAt(time.Now()).
		SetFailedReason(psErrMsg(gErr)).
		Save(txCtx)
	if err != nil {
		return nil, fmt.Errorf("mark refund failed: %w", err)
	}
	if claimed == 0 {
		return nil, infraerrors.Conflict("CONFLICT", "order status changed")
	}

	if p.deductionHeld && rollbackErr == nil {
		if err := s.returnHeldRefundDeduction(txCtx, p); err != nil {
			return err, nil
		}
		s.clearRefundHoldAmountBestEffort(txCtx, tx.Client(), p.OrderID)
	}
	if rollbackErr != nil {
		if err := createPaymentAuditLogTx(txCtx, tx.Client(), p.OrderID, "REFUND_ROLLBACK_FAILED", map[string]any{
			"gatewayError":    psErrMsg(gErr),
			"rollbackError":   psErrMsg(rollbackErr),
			"balanceDeducted": p.BalanceToDeduct,
			"subDaysDeducted": p.SubDaysToDeduct,
		}); err != nil {
			return nil, err
		}
	}
	if err := createPaymentAuditLogTx(txCtx, tx.Client(), p.OrderID, "REFUND_FAILED", map[string]any{"detail": psErrMsg(gErr)}); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit refund failure finalization: %w", err)
	}
	committed = true
	return nil, nil
}

// returnHeldRefundDeduction 归还进入 REFUND_PENDING 时保留的扣减（含超出退款额的预冻结差额）；ctx 携带事务时随事务提交或回滚。
func (s *PaymentService) returnHeldRefundDeduction(ctx context.Context, p *RefundPlan) error {
	balReturn := 0.0
	if p.DeductionType == payment.DeductionTypeBalance && p.BalanceToDeduct > 0 {
		balReturn += p.BalanceToDeduct
	}
	if p.ExcessHoldToRelease > 0 {
		balReturn += p.ExcessHoldToRelease
	}
	balReturn = roundRefund2(balReturn)
	if balReturn > 0 {
		if err := s.userRepo.UpdateBalance(ctx, p.Order.UserID, balReturn); err != nil {
			return fmt.Errorf("return held balance deduction: %w", err)
		}
	}
	if p.DeductionType == payment.DeductionTypeSubscription && p.SubDaysToDeduct > 0 && p.SubscriptionID > 0 {
		if err := s.rollbackSubscriptionDeduction(ctx, p); err != nil {
			return fmt.Errorf("return held subscription deduction: %w", err)
		}
	}
	return nil
}

func (s *PaymentService) rollbackSubscriptionDeduction(ctx context.Context, p *RefundPlan) error {
	if s.subscriptionSvc == nil {
		return errors.New("subscription service is unavailable")
	}
	extendDays := p.SubDaysToDeduct
	if p.SubscriptionRevoked {
		// RevokeSubscription only soft-deleted the row without modifying expires_at,
		// so restoration must clear deleted_at without adding extra days.
		extendDays = 0
	} else if s.subscriptionSvc.userSubRepo != nil {
		// Guard legacy pending orders created before SubscriptionRevoked was audited.
		if sub, err := s.subscriptionSvc.userSubRepo.GetByIDIncludeDeleted(ctx, p.SubscriptionID); err == nil && sub != nil && sub.DeletedAt != nil {
			extendDays = 0
		}
	}
	_, err := s.subscriptionSvc.RestoreAndExtendSubscription(ctx, p.SubscriptionID, extendDays)
	return err
}

func createPaymentAuditLogTx(ctx context.Context, client *dbent.Client, oid int64, action string, detail map[string]any) error {
	raw, err := json.Marshal(detail)
	if err != nil {
		return fmt.Errorf("marshal %s audit: %w", action, err)
	}
	if _, err := client.PaymentAuditLog.Create().
		SetOrderID(strconv.FormatInt(oid, 10)).
		SetAction(action).
		SetDetail(string(raw)).
		SetOperator("admin").
		Save(ctx); err != nil {
		return fmt.Errorf("write %s audit: %w", action, err)
	}
	return nil
}

// refundPendingAuditDetail 记录在 REFUND_PENDING 审计日志中。DeductionHeld 为 true 表示
// 进入 pending 时扣减被保留；旧记录没有该字段，扣减已在 pending 时归还（DeductionRollbackOK）。
type refundPendingAuditDetail struct {
	RefundID             string  `json:"refundID"`
	RefundAmount         float64 `json:"refundAmount"`
	AlreadyRefunded      float64 `json:"alreadyRefunded,omitempty"`
	RefundFeeRate        float64 `json:"refundFeeRate,omitempty"`
	RefundFeeAmount      float64 `json:"refundFeeAmount,omitempty"`
	RefundSeq            int     `json:"refundSeq,omitempty"`
	Reason               string  `json:"reason"`
	Force                bool    `json:"force"`
	DeductionRollbackOK  bool    `json:"deductionRollbackOK,omitempty"`
	DeductionHeld        bool    `json:"deductionHeld,omitempty"`
	DeductionType        string  `json:"deductionType,omitempty"`
	BalanceDeducted      float64 `json:"balanceDeducted"`
	HoldBalanceConsumed  float64 `json:"holdBalanceConsumed,omitempty"`
	ExtraBalanceDeducted float64 `json:"extraBalanceDeducted,omitempty"`
	ExcessHoldToRelease  float64 `json:"excessHoldToRelease,omitempty"`
	SubDaysDeducted      int     `json:"subDaysDeducted"`
	SubscriptionID       int64   `json:"subscriptionID,omitempty"`
	SubscriptionRevoked  bool    `json:"subscriptionRevoked,omitempty"`
	// requestedAt 取自审计记录的创建时间，不参与序列化。
	requestedAt time.Time
}

func (d refundPendingAuditDetail) applyTo(p *RefundPlan) {
	p.deductionHeld = true
	p.DeductionType = d.DeductionType
	if p.DeductionType == "" {
		p.DeductionType = payment.DeductionTypeNone
	}
	p.BalanceToDeduct = d.BalanceDeducted
	p.HoldBalanceConsumed = d.HoldBalanceConsumed
	p.ExtraBalanceDeducted = d.ExtraBalanceDeducted
	p.ExcessHoldToRelease = d.ExcessHoldToRelease
	p.AlreadyRefunded = d.AlreadyRefunded
	p.RefundFeeRate = d.RefundFeeRate
	p.RefundFeeAmount = d.RefundFeeAmount
	if d.RefundSeq > 0 {
		p.RefundSeq = d.RefundSeq
	}
	p.SubDaysToDeduct = d.SubDaysDeducted
	p.SubscriptionID = d.SubscriptionID
	p.SubscriptionRevoked = d.SubscriptionRevoked
}

// latestRefundPendingDetail 读取最近一次 REFUND_PENDING 审计。没有记录视为旧订单（扣减已在
// pending 时归还）；读取或解析失败必须返回错误：误判为旧记录会让保留的扣减被重复扣减或不再归还。
func (s *PaymentService) latestRefundPendingDetail(ctx context.Context, oid int64) (refundPendingAuditDetail, error) {
	return s.latestRefundPendingDetailWithClient(ctx, s.entClient, oid)
}

func (s *PaymentService) latestRefundPendingDetailWithClient(ctx context.Context, client *dbent.Client, oid int64) (refundPendingAuditDetail, error) {
	detail := refundPendingAuditDetail{DeductionRollbackOK: true}
	if client == nil {
		return detail, nil
	}
	logEntry, err := client.PaymentAuditLog.Query().
		Where(paymentauditlog.OrderIDEQ(strconv.FormatInt(oid, 10)), paymentauditlog.ActionEQ("REFUND_PENDING")).
		Order(paymentauditlog.ByCreatedAt(sql.OrderDesc()), paymentauditlog.ByID(sql.OrderDesc())).
		First(ctx)
	if err != nil {
		if dbent.IsNotFound(err) {
			return detail, nil
		}
		return refundPendingAuditDetail{}, fmt.Errorf("load refund pending audit: %w", err)
	}
	if err := json.Unmarshal([]byte(logEntry.Detail), &detail); err != nil {
		return refundPendingAuditDetail{}, fmt.Errorf("parse refund pending audit: %w", err)
	}
	detail.RefundID = strings.TrimSpace(detail.RefundID)
	detail.requestedAt = logEntry.CreatedAt
	return detail, nil
}

// getRefundProvider creates a provider using the order's original instance config.
// Delegates to getOrderProvider which handles instance lookup and fallback.
func (s *PaymentService) getRefundProvider(ctx context.Context, o *dbent.PaymentOrder) (payment.Provider, error) {
	inst, err := s.getRefundOrderProviderInstance(ctx, o)
	if err != nil {
		return nil, err
	}
	if inst == nil {
		return nil, fmt.Errorf("refund provider instance is unavailable for order %d", o.ID)
	}
	return s.createProviderFromInstance(ctx, inst)
}

func (s *PaymentService) handleGwFail(ctx context.Context, p *RefundPlan, gErr error) (*RefundResult, error) {
	if s.RollbackRefund(ctx, p, gErr) {
		s.restoreStatus(ctx, p)
		s.writeAuditLog(ctx, p.OrderID, "REFUND_GATEWAY_FAILED", "admin", map[string]any{"detail": psErrMsg(gErr)})
		return &RefundResult{Success: false, Warning: "gateway failed: " + psErrMsg(gErr) + ", rolled back"}, nil
	}
	now := time.Now()
	_, _ = s.entClient.PaymentOrder.UpdateOneID(p.OrderID).SetStatus(OrderStatusRefundFailed).SetFailedAt(now).SetFailedReason(psErrMsg(gErr)).Save(ctx)
	s.writeAuditLog(ctx, p.OrderID, "REFUND_FAILED", "admin", map[string]any{"detail": psErrMsg(gErr)})
	return nil, infraerrors.InternalServer("REFUND_FAILED", psErrMsg(gErr))
}

func (s *PaymentService) markRefundOk(ctx context.Context, p *RefundPlan) (_ *RefundResult, err error) {
	// 订单状态、退款审计与累计充值冲减同事务提交。
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin mark refund: %w", err)
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()
	result, err := s.markRefundOkTx(dbent.NewTxContext(ctx, tx), tx.Client(), p)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit mark refund: %w", err)
	}
	if p.ExcessHoldToRelease > 0 {
		s.invalidateRefundBalanceCache(ctx, p.Order.UserID)
	}
	if s.subsiteService != nil {
		s.reverseSubsiteRebateOnRefund(ctx, p)
	}
	if s.affiliateService != nil {
		s.reverseAffiliateRebateOnRefund(ctx, p)
	}
	return result, nil
}

func (s *PaymentService) markRefundOkTx(ctx context.Context, client *dbent.Client, p *RefundPlan) (*RefundResult, error) {
	if p.ExcessHoldToRelease > 0 {
		if err := s.userRepo.UpdateBalance(ctx, p.Order.UserID, p.ExcessHoldToRelease); err != nil {
			return nil, fmt.Errorf("release excess refund hold: %w", err)
		}
	}
	newTotalRefund := roundRefund2(p.AlreadyRefunded + p.RefundAmount)
	tol := paymentAmountToleranceForCurrency(PaymentOrderCurrency(p.Order))
	fs := OrderStatusRefunded
	if newTotalRefund+tol < p.Order.Amount {
		fs = OrderStatusPartiallyRefunded
	}
	now := time.Now()
	_, err := client.PaymentOrder.UpdateOneID(p.OrderID).SetStatus(fs).SetRefundAmount(newTotalRefund).SetRefundReason(p.Reason).SetRefundAt(now).SetForceRefund(p.Force).Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("mark refund: %w", err)
	}
	nextSeq := p.RefundSeq
	if nextSeq <= 0 {
		nextSeq = 1
	}
	if _, metaErr := client.ExecContext(ctx, `
		UPDATE payment_orders
		SET refund_seq = GREATEST(COALESCE(refund_seq, 0), $2),
		    refund_hold_amount = 0,
		    refund_requested_amount = 0,
		    refund_fee_rate = $3,
		    refund_fee_amount = COALESCE(refund_fee_amount, 0) + $4,
		    subsite_review_status = 'none',
		    updated_at = NOW()
		WHERE id = $1
	`, p.OrderID, nextSeq, p.RefundFeeRate, p.RefundFeeAmount); metaErr != nil && !isMissingRefundMetaSchemaErr(metaErr) {
		return nil, fmt.Errorf("update refund meta on success: %w", metaErr)
	}
	detail, err := json.Marshal(map[string]any{
		"refundAmount":      p.RefundAmount,
		"totalRefundAmount": newTotalRefund,
		"refundSeq":         nextSeq,
		"refundFeeRate":     p.RefundFeeRate,
		"refundFeeAmount":   p.RefundFeeAmount,
		"gatewayAmount":     p.GatewayAmount,
		"reason":            p.Reason,
		"balanceDeducted":   p.BalanceToDeduct,
		"excessHoldReturn":  p.ExcessHoldToRelease,
		"force":             p.Force,
	})
	if err != nil {
		return nil, fmt.Errorf("marshal refund audit: %w", err)
	}
	if _, err := client.PaymentAuditLog.Create().
		SetOrderID(strconv.FormatInt(p.OrderID, 10)).
		SetAction("REFUND_SUCCESS").
		SetDetail(string(detail)).
		SetOperator("admin").
		Save(ctx); err != nil {
		return nil, fmt.Errorf("write refund audit: %w", err)
	}
	if debit := paymentOrderTotalRechargedRefundDebit(p.Order, p.RefundAmount); debit > 0 {
		if err := subtractUserTotalRechargedTx(ctx, client, p.Order.UserID, debit); err != nil {
			return nil, fmt.Errorf("mark refund: %w", err)
		}
	}
	return &RefundResult{Success: true, BalanceDeducted: p.BalanceToDeduct, SubDaysDeducted: p.SubDaysToDeduct}, nil
}

// markRefundPending 在网关未给出终态时保留已执行的扣减：若此时归还，用户可在 pending 期间
// 消费这部分余额，终态成功时只能扣到剩余余额。网关确认失败后由 finalizeRefundFailed 归还。
// 订单状态与审计记录同事务写入，确保终态收敛时能读到保留的扣减。
func (s *PaymentService) markRefundPending(ctx context.Context, p *RefundPlan, resp *payment.RefundResponse) (_ *RefundResult, err error) {
	detail, err := json.Marshal(refundPendingAuditDetail{
		RefundID:             refundResponseID(resp),
		RefundAmount:         p.RefundAmount,
		AlreadyRefunded:      p.AlreadyRefunded,
		RefundFeeRate:        p.RefundFeeRate,
		RefundFeeAmount:      p.RefundFeeAmount,
		RefundSeq:            p.RefundSeq,
		Reason:               p.Reason,
		Force:                p.Force,
		DeductionHeld:        true,
		DeductionType:        p.DeductionType,
		BalanceDeducted:      p.BalanceToDeduct,
		HoldBalanceConsumed:  p.HoldBalanceConsumed,
		ExtraBalanceDeducted: p.ExtraBalanceDeducted,
		ExcessHoldToRelease:  p.ExcessHoldToRelease,
		SubDaysDeducted:      p.SubDaysToDeduct,
		SubscriptionID:       p.SubscriptionID,
		SubscriptionRevoked:  p.SubscriptionRevoked,
	})
	if err != nil {
		return nil, fmt.Errorf("marshal refund pending audit: %w", err)
	}

	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin mark refund pending: %w", err)
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
			slog.Error("[CRITICAL] gateway refund pending but order not marked", "orderID", p.OrderID, "error", err)
		}
	}()
	upd := tx.PaymentOrder.UpdateOneID(p.OrderID).
		SetStatus(OrderStatusRefundPending).
		SetRefundReason(p.Reason).
		ClearRefundAt().
		SetForceRefund(p.Force).
		ClearFailedAt().
		ClearFailedReason()
	if p.AlreadyRefunded <= 0 {
		upd = upd.SetRefundAmount(p.RefundAmount)
	}
	_, err = upd.Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("mark refund pending: %w", err)
	}
	if _, err = tx.PaymentAuditLog.Create().
		SetOrderID(strconv.FormatInt(p.OrderID, 10)).
		SetAction("REFUND_PENDING").
		SetDetail(string(detail)).
		SetOperator("admin").
		Save(ctx); err != nil {
		return nil, fmt.Errorf("write refund pending audit: %w", err)
	}
	if err = tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit mark refund pending: %w", err)
	}
	return &RefundResult{Success: false, Warning: "gateway refund is pending confirmation"}, nil
}

func refundResponseID(resp *payment.RefundResponse) string {
	if resp == nil {
		return ""
	}
	return strings.TrimSpace(resp.RefundID)
}

func (s *PaymentService) RollbackRefund(ctx context.Context, p *RefundPlan, gErr error) bool {
	if p.DeductionType == payment.DeductionTypeBalance && p.BalanceToDeduct > 0 {
		// If restoring back to REFUND_REQUESTED with an active pre-request hold, only return the extra deducted during ExecuteRefund.
		returnAmt := p.BalanceToDeduct
		clearHold := true
		if p.Order.Status == OrderStatusRefundRequested && p.HoldBalanceConsumed > 0 {
			returnAmt = p.ExtraBalanceDeducted
			clearHold = false
		}
		if returnAmt > 0 {
			if err := s.userRepo.UpdateBalance(ctx, p.Order.UserID, returnAmt); err != nil {
				slog.Error("[CRITICAL] rollback failed", "orderID", p.OrderID, "amount", returnAmt, "error", err)
				s.writeAuditLog(ctx, p.OrderID, "REFUND_ROLLBACK_FAILED", "admin", map[string]any{"gatewayError": psErrMsg(gErr), "rollbackError": psErrMsg(err), "balanceDeducted": returnAmt})
				return false
			}
			s.invalidateRefundBalanceCache(ctx, p.Order.UserID)
		}
		if clearHold {
			s.clearRefundHoldAmountBestEffort(ctx, s.entClient, p.OrderID)
		}
	}
	if p.DeductionType == payment.DeductionTypeSubscription && p.SubDaysToDeduct > 0 && p.SubscriptionID > 0 {
		if err := s.rollbackSubscriptionDeduction(ctx, p); err != nil {
			slog.Error("[CRITICAL] subscription rollback failed", "orderID", p.OrderID, "subID", p.SubscriptionID, "days", p.SubDaysToDeduct, "revoked", p.SubscriptionRevoked, "error", err)
			s.writeAuditLog(ctx, p.OrderID, "REFUND_ROLLBACK_FAILED", "admin", map[string]any{"gatewayError": psErrMsg(gErr), "rollbackError": psErrMsg(err), "subDaysDeducted": p.SubDaysToDeduct, "subscriptionRevoked": p.SubscriptionRevoked})
			return false
		}
	}
	return true
}

func (s *PaymentService) restoreStatus(ctx context.Context, p *RefundPlan) {
	rs := OrderStatusCompleted
	switch p.Order.Status {
	case OrderStatusRefundRequested:
		rs = OrderStatusRefundRequested
	case OrderStatusPartiallyRefunded:
		rs = OrderStatusPartiallyRefunded
	}
	_, _ = s.entClient.PaymentOrder.UpdateOneID(p.OrderID).SetStatus(rs).Save(ctx)
}
