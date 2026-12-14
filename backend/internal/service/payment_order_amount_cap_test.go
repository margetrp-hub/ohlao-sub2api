package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/payment"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

// A single recharge order must never accept absurd amounts, even when the
// admin leaves payment_max_amount at 0 (unlimited). See 2026-12-15 audit F-2.
func TestValidateOrderInputRejectsAbsurdBalanceAmount(t *testing.T) {
	t.Parallel()
	svc := &PaymentService{}
	ctx := context.Background()

	for _, amount := range []float64{hardMaxOrderAmount + 0.01, 1e15} {
		_, err := svc.validateOrderInput(ctx, CreateOrderRequest{
			OrderType: payment.OrderTypeBalance,
			Amount:    amount,
		}, &PaymentConfig{})
		if err == nil {
			t.Fatalf("amount %v: expected rejection, got nil", amount)
		}
		if appErr := infraerrors.FromError(err); appErr.Reason != "INVALID_AMOUNT" {
			t.Fatalf("amount %v: reason = %q, want INVALID_AMOUNT", amount, appErr.Reason)
		}
	}

	// A sane amount remains accepted when no explicit max is configured.
	if _, err := svc.validateOrderInput(ctx, CreateOrderRequest{
		OrderType: payment.OrderTypeBalance,
		Amount:    5000,
	}, &PaymentConfig{}); err != nil {
		t.Fatalf("amount 5000 should be accepted: %v", err)
	}

	// The configured max still applies within the hard ceiling.
	if _, err := svc.validateOrderInput(ctx, CreateOrderRequest{
		OrderType: payment.OrderTypeBalance,
		Amount:    6000,
	}, &PaymentConfig{MinAmount: 5, MaxAmount: 5000}); err == nil {
		t.Fatal("amount above configured max should be rejected")
	}
}
