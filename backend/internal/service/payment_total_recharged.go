package service

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"strconv"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentauditlog"
	dbuser "github.com/Wei-Shaw/sub2api/ent/user"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/shopspring/decimal"
)

// 累计充值（users.total_recharged）口径：只统计余额订单的真实在线支付部分，
// 剔除满赠赠送额度；退款成功时按退款比例冲减。兑换码、优惠码、推广返利转入、
// 管理员调账、退款回滚等余额变动均不计入。

const (
	auditSubsiteRebateReversalFailed      = "SUBSITE_REBATE_REVERSAL_FAILED"
	auditSubsiteRebateReversalRecovered   = "SUBSITE_REBATE_REVERSAL_RECOVERED"
	auditAffiliateRebateReversalFailed    = "AFFILIATE_REBATE_REVERSAL_FAILED"
	auditAffiliateRebateReversalRecovered = "AFFILIATE_REBATE_REVERSAL_RECOVERED"
	auditAffiliateRebateReversed          = "AFFILIATE_REBATE_REVERSED"
	auditAffiliateRebateShortfall         = "AFFILIATE_REBATE_REVERSAL_SHORTFALL"
	subsiteRebateReversalRetryWindow      = 30 * 24 * time.Hour
	subsiteRebateReversalRetryBatch       = 50
)

var subsiteRebateReversalRetryDelays = []time.Duration{0, 300 * time.Millisecond, 1200 * time.Millisecond}

func paymentOrderTotalRechargedCredit(o *dbent.PaymentOrder) float64 {
	if o == nil || o.OrderType != payment.OrderTypeBalance {
		return 0
	}
	base := paymentOrderAmountWithoutBonus(o)
	if math.IsNaN(base) || math.IsInf(base, 0) || base <= 0 {
		return 0
	}
	return base
}

func paymentOrderTotalRechargedRefundDebit(o *dbent.PaymentOrder, refundAmount float64) float64 {
	base := paymentOrderTotalRechargedCredit(o)
	if base <= 0 || o.Amount <= 0 || math.IsNaN(refundAmount) || math.IsInf(refundAmount, 0) || refundAmount <= 0 {
		return 0
	}
	ratio := math.Min(1, refundAmount/o.Amount)
	return decimal.NewFromFloat(base).Mul(decimal.NewFromFloat(ratio)).Round(2).InexactFloat64()
}

func addUserTotalRechargedTx(ctx context.Context, client *dbent.Client, userID int64, amount float64) error {
	if client == nil || userID <= 0 || amount <= 0 {
		return nil
	}
	if _, err := client.User.Update().Where(dbuser.IDEQ(userID)).AddTotalRecharged(amount).Save(ctx); err != nil {
		return fmt.Errorf("add total recharged: %w", err)
	}
	return nil
}

// subtractUserTotalRechargedTx 冲减累计充值并在 0 处截断，只用条件更新避免读改写竞态。
func subtractUserTotalRechargedTx(ctx context.Context, client *dbent.Client, userID int64, amount float64) error {
	if client == nil || userID <= 0 || amount <= 0 {
		return nil
	}
	n, err := client.User.Update().
		Where(dbuser.IDEQ(userID), dbuser.TotalRechargedGTE(amount)).
		AddTotalRecharged(-amount).
		Save(ctx)
	if err != nil {
		return fmt.Errorf("subtract total recharged: %w", err)
	}
	if n > 0 {
		return nil
	}
	if _, err := client.User.Update().
		Where(dbuser.IDEQ(userID), dbuser.TotalRechargedLT(amount)).
		SetTotalRecharged(0).
		Save(ctx); err != nil {
		return fmt.Errorf("clamp total recharged: %w", err)
	}
	return nil
}

// reverseSubsiteRebateOnRefund 冲回分站邀请返利及争议强退消费分润。失败会重试，最终失败写审计并输出
// ERROR 日志，由 RetryFailedSubsiteRebateReversals 在后台周期补偿（冲回本身幂等）。
func (s *PaymentService) reverseSubsiteRebateOnRefund(ctx context.Context, p *RefundPlan) {
	if s == nil || s.subsiteService == nil || p == nil || p.Order == nil {
		return
	}
	totalRefund := roundRefund2(p.AlreadyRefunded + p.RefundAmount)
	if totalRefund <= 0 {
		totalRefund = p.RefundAmount
	}
	effectiveBalanceDeducted := roundRefund2(p.BalanceToDeduct + p.PriorBalanceDeducted)
	err := runRebateReversalWithRetries(ctx, func() error {
		_, rErr := s.subsiteService.HandleOrderRefundedCascade(ctx, SubsiteOrderRefundReversalInput{
			OrderID:              p.OrderID,
			UserID:               p.Order.UserID,
			OrderAmount:          p.Order.Amount,
			TotalRefundAmount:    totalRefund,
			DeltaRefundAmount:    p.RefundAmount,
			DeltaBalanceDeducted: effectiveBalanceDeducted,
			OrderPaidAt:          p.Order.PaidAt,
			RefundSeq:            p.RefundSeq,
			Reason:               p.Reason,
		})
		return rErr
	})
	if err == nil {
		return
	}
	slog.Error("subsite rebate reversal failed after retries; queued for background retry",
		"orderID", p.OrderID, "userID", p.Order.UserID, "refundAmount", p.RefundAmount, "error", err)
	s.upsertAuditLogDetached(ctx, p.OrderID, auditSubsiteRebateReversalFailed, "system", map[string]any{
		"orderAmount":     p.Order.Amount,
		"refundAmount":    p.RefundAmount,
		"totalRefund":     totalRefund,
		"balanceDeducted": effectiveBalanceDeducted,
		"refundSeq":       p.RefundSeq,
		"error":           psErrMsg(err),
	})
}

// reverseAffiliateRebateOnRefund 冲回主站 C2C 邀请返利。失败会重试，最终失败写审计并由
// RetryFailedAffiliateRebateReversals 在后台周期补偿（冲回本身按累计退款比例幂等计算增量）。
func (s *PaymentService) reverseAffiliateRebateOnRefund(ctx context.Context, p *RefundPlan) {
	if s == nil || s.affiliateService == nil || p == nil || p.Order == nil {
		return
	}
	totalRefund := roundRefund2(p.AlreadyRefunded + p.RefundAmount)
	if totalRefund <= 0 {
		totalRefund = p.RefundAmount
	}
	var res *AffiliateRebateReversalResult
	err := runRebateReversalWithRetries(ctx, func() error {
		var rErr error
		res, rErr = s.affiliateService.ReverseOrderRebateOnRefund(ctx, p.OrderID, p.Order.Amount, totalRefund)
		return rErr
	})
	if err == nil {
		s.recordAffiliateRebateReversalAudit(ctx, p.OrderID, totalRefund, res)
		return
	}
	slog.Error("affiliate rebate reversal failed after retries; queued for background retry",
		"orderID", p.OrderID, "userID", p.Order.UserID, "totalRefund", totalRefund, "error", err)
	s.upsertAuditLogDetached(ctx, p.OrderID, auditAffiliateRebateReversalFailed, "system", map[string]any{
		"orderAmount":  p.Order.Amount,
		"refundAmount": p.RefundAmount,
		"totalRefund":  totalRefund,
		"error":        psErrMsg(err),
	})
}

func (s *PaymentService) recordAffiliateRebateReversalAudit(ctx context.Context, orderID int64, refundAmount float64, res *AffiliateRebateReversalResult) {
	if s == nil || s.entClient == nil || res == nil || (res.DeltaReversed <= 0 && res.Shortfall <= 0) {
		return
	}
	detail := map[string]any{
		"inviterID":              res.InviterID,
		"originalRebate":         res.OriginalRebate,
		"alreadyReversed":        res.AlreadyReversed,
		"targetTotalReverse":     res.TargetTotalReverse,
		"deltaReversed":          res.DeltaReversed,
		"deductedFrozenQuota":    res.DeductedFrozenQuota,
		"deductedAvailableQuota": res.DeductedAvailableQuota,
		"deductedUserBalance":    res.DeductedUserBalance,
		"shortfall":              res.Shortfall,
		"refundAmount":           refundAmount,
	}
	s.upsertAuditLogDetached(ctx, orderID, auditAffiliateRebateReversed, "system", detail)
	if res.Shortfall > 0 {
		slog.Warn("affiliate rebate reversal shortfall (balance clamped at 0)",
			"orderID", orderID, "inviterID", res.InviterID, "shortfall", res.Shortfall)
		s.upsertAuditLogDetached(ctx, orderID, auditAffiliateRebateShortfall, "system", detail)
	}
}

func runRebateReversalWithRetries(ctx context.Context, fn func() error) error {
	var lastErr error
	for _, delay := range subsiteRebateReversalRetryDelays {
		if delay > 0 {
			select {
			case <-ctx.Done():
				lastErr = ctx.Err()
			case <-time.After(delay):
			}
			if ctx.Err() != nil {
				break
			}
		}
		lastErr = fn()
		if lastErr == nil {
			return nil
		}
	}
	return lastErr
}

func (s *PaymentService) upsertAuditLogDetached(ctx context.Context, oid int64, action, op string, detail map[string]any) {
	if s == nil || s.entClient == nil {
		return
	}
	// 使用独立上下文落审计，请求上下文已取消时也不能丢失待补偿记录。
	auditCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	dj, _ := json.Marshal(detail)
	oidStr := strconv.FormatInt(oid, 10)
	updated, err := s.entClient.PaymentAuditLog.Update().
		Where(paymentauditlog.OrderIDEQ(oidStr), paymentauditlog.ActionEQ(action)).
		SetDetail(string(dj)).
		SetOperator(op).
		Save(auditCtx)
	if err == nil && updated > 0 {
		return
	}
	if _, createErr := s.entClient.PaymentAuditLog.Create().
		SetOrderID(oidStr).
		SetAction(action).
		SetDetail(string(dj)).
		SetOperator(op).
		Save(auditCtx); createErr != nil {
		slog.Error("upsert audit log failed", "orderID", oid, "action", action, "error", createErr)
	}
}

type subsiteRebateFailureAuditDetail struct {
	OrderAmount     float64  `json:"orderAmount"`
	RefundAmount    float64  `json:"refundAmount"`
	TotalRefund     float64  `json:"totalRefund"`
	BalanceDeducted *float64 `json:"balanceDeducted"`
	RefundSeq       int      `json:"refundSeq"`
}

// RetryFailedSubsiteRebateReversals 重试最近冲回失败且尚未恢复的分站返利。
// 从失败审计记录中精确恢复 deltaRefund / balanceDeducted / refundSeq，防止强退漏追消费分润及多轮部分退被跳过。
func (s *PaymentService) RetryFailedSubsiteRebateReversals(ctx context.Context) (int, error) {
	if s == nil || s.entClient == nil || s.subsiteService == nil {
		return 0, nil
	}
	return s.retryFailedRebateReversalsWithDetail(ctx, auditSubsiteRebateReversalFailed, auditSubsiteRebateReversalRecovered, func(o *dbent.PaymentOrder, rawDetail string) (map[string]any, error) {
		var d subsiteRebateFailureAuditDetail
		_ = json.Unmarshal([]byte(rawDetail), &d)
		totalRefund := d.TotalRefund
		if totalRefund <= 0 || o.RefundAmount > totalRefund {
			totalRefund = o.RefundAmount
		}
		deltaRefund := d.RefundAmount
		if deltaRefund <= 0 {
			deltaRefund = totalRefund
		}
		balanceDeducted := 0.0
		if d.BalanceDeducted != nil {
			balanceDeducted = math.Max(0, *d.BalanceDeducted)
		}
		refundSeq := d.RefundSeq
		if refundSeq <= 0 {
			refundSeq = 1
		}
		_, err := s.subsiteService.HandleOrderRefundedCascade(ctx, SubsiteOrderRefundReversalInput{
			OrderID:              o.ID,
			UserID:               o.UserID,
			OrderAmount:          o.Amount,
			TotalRefundAmount:    totalRefund,
			DeltaRefundAmount:    deltaRefund,
			DeltaBalanceDeducted: balanceDeducted,
			OrderPaidAt:          o.PaidAt,
			RefundSeq:            refundSeq,
			Reason:               psStringValue(o.RefundReason),
		})
		if err != nil {
			return nil, err
		}
		return map[string]any{
			"refundAmount":    deltaRefund,
			"totalRefund":     totalRefund,
			"balanceDeducted": balanceDeducted,
			"refundSeq":       refundSeq,
		}, nil
	})
}

// RetryFailedAffiliateRebateReversals 重试最近冲回失败且尚未恢复的主站 C2C 返利。
func (s *PaymentService) RetryFailedAffiliateRebateReversals(ctx context.Context) (int, error) {
	if s == nil || s.entClient == nil || s.affiliateService == nil {
		return 0, nil
	}
	return s.retryFailedRebateReversalsWithDetail(ctx, auditAffiliateRebateReversalFailed, auditAffiliateRebateReversalRecovered, func(o *dbent.PaymentOrder, _ string) (map[string]any, error) {
		res, err := s.affiliateService.ReverseOrderRebateOnRefund(ctx, o.ID, o.Amount, o.RefundAmount)
		if err != nil {
			return nil, err
		}
		s.recordAffiliateRebateReversalAudit(ctx, o.ID, o.RefundAmount, res)
		return map[string]any{
			"refundAmount": o.RefundAmount,
			"totalRefund":  o.RefundAmount,
		}, nil
	})
}

func (s *PaymentService) isRebateReversalAlreadyRecovered(ctx context.Context, orderID int64, recoveredAction string, failedTotal float64, failedSeq int) bool {
	if s == nil || s.entClient == nil {
		return false
	}
	rec, err := s.entClient.PaymentAuditLog.Query().
		Where(
			paymentauditlog.OrderIDEQ(strconv.FormatInt(orderID, 10)),
			paymentauditlog.ActionEQ(recoveredAction),
		).
		Order(dbent.Desc(paymentauditlog.FieldID)).
		First(ctx)
	if err != nil || rec == nil {
		return false
	}
	var rd struct {
		RefundAmount float64 `json:"refundAmount"`
		TotalRefund  float64 `json:"totalRefund"`
		RefundSeq    int     `json:"refundSeq"`
	}
	if unmarshalErr := json.Unmarshal([]byte(rec.Detail), &rd); unmarshalErr != nil {
		return true
	}
	recTotal := rd.TotalRefund
	if recTotal <= 0 {
		recTotal = rd.RefundAmount
	}
	if failedSeq > 0 && rd.RefundSeq > 0 && rd.RefundSeq < failedSeq {
		return false
	}
	if failedTotal > 0 && recTotal+0.005 < failedTotal {
		return false
	}
	return true
}

func (s *PaymentService) retryFailedRebateReversalsWithDetail(ctx context.Context, failedAction, recoveredAction string, retryFn func(*dbent.PaymentOrder, string) (map[string]any, error)) (int, error) {
	logs, err := s.entClient.PaymentAuditLog.Query().
		Where(
			paymentauditlog.ActionEQ(failedAction),
			paymentauditlog.CreatedAtGTE(time.Now().Add(-subsiteRebateReversalRetryWindow)),
		).
		Order(dbent.Desc(paymentauditlog.FieldCreatedAt)).
		Limit(subsiteRebateReversalRetryBatch * 4).
		All(ctx)
	if err != nil {
		return 0, fmt.Errorf("list failed rebate reversals (%s): %w", failedAction, err)
	}
	seen := make(map[int64]struct{}, len(logs))
	recovered := 0
	for _, entry := range logs {
		if len(seen) >= subsiteRebateReversalRetryBatch || ctx.Err() != nil {
			break
		}
		oid, convErr := strconv.ParseInt(entry.OrderID, 10, 64)
		if convErr != nil || oid <= 0 {
			continue
		}
		if _, dup := seen[oid]; dup {
			continue
		}
		seen[oid] = struct{}{}
		var fd subsiteRebateFailureAuditDetail
		_ = json.Unmarshal([]byte(entry.Detail), &fd)
		o, getErr := s.entClient.PaymentOrder.Get(ctx, oid)
		if getErr != nil || o == nil {
			continue
		}
		if o.Status != OrderStatusRefunded && o.Status != OrderStatusPartiallyRefunded {
			continue
		}
		expectedTotal := fd.TotalRefund
		if expectedTotal <= 0 || o.RefundAmount > expectedTotal {
			expectedTotal = o.RefundAmount
		}
		if s.isRebateReversalAlreadyRecovered(ctx, oid, recoveredAction, expectedTotal, fd.RefundSeq) {
			continue
		}
		recDetail, retryErr := retryFn(o, entry.Detail)
		if retryErr != nil {
			slog.Warn("rebate reversal retry failed", "action", failedAction, "orderID", o.ID, "error", retryErr)
			continue
		}
		if recDetail == nil {
			recDetail = map[string]any{"refundAmount": o.RefundAmount, "totalRefund": expectedTotal}
		}
		s.upsertAuditLogDetached(ctx, o.ID, recoveredAction, "system", recDetail)
		recovered++
	}
	return recovered, nil
}
