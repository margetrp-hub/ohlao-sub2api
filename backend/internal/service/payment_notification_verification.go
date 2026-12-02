package service

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/payment"
)

const easyPayNotificationVerificationTimeout = 10 * time.Second

// A signed EasyPay callback is only a notification to check the order. It is
// not proof that the merchant has received funds. Resolve credentials from the
// stored order instance, never from the callback or the current default route.
func (s *PaymentService) verifyEasyPayNotificationUpstream(ctx context.Context, order *dbent.PaymentOrder, tradeNo string, paid float64, metadata map[string]string) error {
	if order == nil || strings.TrimSpace(order.OutTradeNo) == "" || strings.TrimSpace(tradeNo) == "" || strings.TrimSpace(metadata["pid"]) == "" {
		return fmt.Errorf("easypay notification is missing payment identity")
	}
	verifyCtx, cancel := context.WithTimeout(ctx, easyPayNotificationVerificationTimeout)
	defer cancel()
	inst, err := s.getOrderProviderInstance(verifyCtx, order)
	if err != nil || inst == nil || inst.ProviderKey != payment.TypeEasyPay || s.loadBalancer == nil {
		return fmt.Errorf("easypay original provider instance is unavailable")
	}
	prov, err := s.createProviderFromInstance(verifyCtx, inst)
	if err != nil {
		return fmt.Errorf("easypay original provider configuration is unavailable")
	}
	merchantID := strings.TrimSpace(providerMerchantIdentityMetadata(prov)["pid"])
	if merchantID == "" || merchantID != strings.TrimSpace(metadata["pid"]) {
		return fmt.Errorf("easypay notification merchant does not match original provider")
	}
	if err := validateProviderSnapshotMetadata(order, payment.TypeEasyPay, providerMerchantIdentityMetadata(prov)); err != nil {
		return fmt.Errorf("easypay original provider merchant no longer matches order")
	}
	resp, err := prov.QueryOrder(verifyCtx, order.OutTradeNo)
	if err != nil {
		// Provider errors can contain upstream bodies or credentials. Persist only
		// a bounded reason; do not put the response or callback into audit logs.
		return fmt.Errorf("easypay upstream order verification failed")
	}
	return validateEasyPayVerifiedPayment(order, tradeNo, paid, merchantID, resp)
}

func validateEasyPayVerifiedPayment(order *dbent.PaymentOrder, tradeNo string, paid float64, merchantID string, resp *payment.QueryOrderResponse) error {
	if resp == nil || resp.Status != payment.ProviderStatusPaid {
		return fmt.Errorf("easypay upstream order is not paid")
	}
	if resp.Metadata["out_trade_no"] == "" || resp.Metadata["out_trade_no"] != order.OutTradeNo {
		return fmt.Errorf("easypay upstream order identity mismatch")
	}
	if strings.TrimSpace(resp.Metadata["pid"]) == "" || strings.TrimSpace(resp.Metadata["pid"]) != merchantID {
		return fmt.Errorf("easypay upstream merchant mismatch")
	}
	if strings.TrimSpace(resp.TradeNo) == "" || resp.TradeNo != tradeNo {
		return fmt.Errorf("easypay upstream transaction mismatch")
	}
	// Legacy orders may store our out_trade_no as a placeholder. Only an
	// actual stored upstream transaction constrains the verified trade number.
	if order.PaymentTradeNo != "" && order.PaymentTradeNo != order.OutTradeNo && order.PaymentTradeNo != resp.TradeNo {
		return fmt.Errorf("easypay upstream transaction differs from stored transaction")
	}
	currency := PaymentOrderCurrency(order)
	expected, err := payment.AmountToMinorUnit(strconv.FormatFloat(order.PayAmount, 'f', -1, 64), currency)
	if err != nil || expected <= 0 {
		return fmt.Errorf("easypay order amount is invalid")
	}
	for _, amount := range []float64{paid, resp.Amount} {
		if !isValidProviderAmount(amount) {
			return fmt.Errorf("easypay verified payment amount is invalid")
		}
		actual, err := payment.AmountToMinorUnit(strconv.FormatFloat(amount, 'f', -1, 64), currency)
		if err != nil || actual != expected {
			return fmt.Errorf("easypay verified payment amount mismatch")
		}
	}
	return nil
}
