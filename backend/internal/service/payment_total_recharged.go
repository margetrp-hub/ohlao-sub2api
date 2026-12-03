package service

import (
	"context"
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
	auditSubsiteRebateReversalFailed    = "SUBSITE_REBATE_REVERSAL_FAILED"
	auditSubsiteRebateReversalRecovered = "SUBSITE_REBATE_REVERSAL_RECOVERED"
	subsiteRebateReversalRetryWindow    = 30 * 24 * time.Hour
	subsiteRebateReversalRetryBatch     = 50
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

// reverseSubsiteRebateOnRefund 冲回分站邀请返利。失败会重试，最终失败写审计并输出
// ERROR 日志，由 RetryFailedSubsiteRebateReversals 在后台周期补偿（冲回本身幂等）。
func (s *PaymentService) reverseSubsiteRebateOnRefund(ctx context.Context, p *RefundPlan) {
	if s == nil || s.subsiteService == nil || p == nil || p.Order == nil {
		return
	}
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
		lastErr = s.subsiteService.HandleOrderRefunded(ctx, p.OrderID, p.Order.UserID, p.Order.Amount, p.RefundAmount, p.Reason)
		if lastErr == nil {
			return
		}
	}
	slog.Error("subsite rebate reversal failed after retries; queued for background retry",
		"orderID", p.OrderID, "userID", p.Order.UserID, "refundAmount", p.RefundAmount, "error", lastErr)
	// 使用独立上下文落审计，请求上下文已取消时也不能丢失待补偿记录。
	auditCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	s.writeAuditLog(auditCtx, p.OrderID, auditSubsiteRebateReversalFailed, "system", map[string]any{
		"orderAmount":  p.Order.Amount,
		"refundAmount": p.RefundAmount,
		"error":        psErrMsg(lastErr),
	})
}

// RetryFailedSubsiteRebateReversals 重试最近冲回失败且尚未恢复的分站返利。
func (s *PaymentService) RetryFailedSubsiteRebateReversals(ctx context.Context) (int, error) {
	if s == nil || s.entClient == nil || s.subsiteService == nil {
		return 0, nil
	}
	logs, err := s.entClient.PaymentAuditLog.Query().
		Where(
			paymentauditlog.ActionEQ(auditSubsiteRebateReversalFailed),
			paymentauditlog.CreatedAtGTE(time.Now().Add(-subsiteRebateReversalRetryWindow)),
		).
		Order(dbent.Desc(paymentauditlog.FieldCreatedAt)).
		Limit(subsiteRebateReversalRetryBatch * 4).
		All(ctx)
	if err != nil {
		return 0, fmt.Errorf("list failed subsite rebate reversals: %w", err)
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
		if s.hasAuditLog(ctx, oid, auditSubsiteRebateReversalRecovered) {
			continue
		}
		o, getErr := s.entClient.PaymentOrder.Get(ctx, oid)
		if getErr != nil || o == nil {
			continue
		}
		if o.Status != OrderStatusRefunded && o.Status != OrderStatusPartiallyRefunded {
			continue
		}
		reason := psStringValue(o.RefundReason)
		if retryErr := s.subsiteService.HandleOrderRefunded(ctx, o.ID, o.UserID, o.Amount, o.RefundAmount, reason); retryErr != nil {
			slog.Warn("subsite rebate reversal retry failed", "orderID", o.ID, "error", retryErr)
			continue
		}
		s.writeAuditLog(ctx, o.ID, auditSubsiteRebateReversalRecovered, "system", map[string]any{
			"refundAmount": o.RefundAmount,
		})
		recovered++
	}
	return recovered, nil
}
