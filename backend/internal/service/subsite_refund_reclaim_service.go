package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
)

// SubsiteOrderRefundReversalInput describes a payment order refund event for cascading subsite clawback.
type SubsiteOrderRefundReversalInput struct {
	OrderID              int64
	UserID               int64
	OrderAmount          float64
	TotalRefundAmount    float64
	DeltaRefundAmount    float64
	DeltaBalanceDeducted float64
	OrderPaidAt          *time.Time
	RefundSeq            int
	Reason               string
}

// SubsiteOrderRefundReversalResult captures the 4-level cascade deduction breakdown.
type SubsiteOrderRefundReversalResult struct {
	SubsiteID             int64   `json:"subsite_id"`
	OwnerUserID           int64   `json:"owner_user_id"`
	RebateReversed        float64 `json:"rebate_reversed"`
	UsageSpreadReversed   float64 `json:"usage_spread_reversed"`
	SelfOperatedReversed  float64 `json:"self_operated_reversed"`
	TotalReversed         float64 `json:"total_reversed"`
	DeductedFrozen        float64 `json:"deducted_frozen"`
	DeductedAvailable     float64 `json:"deducted_available"`
	DeductedOwnerBalance  float64 `json:"deducted_owner_balance"`
	AddedDebt             float64 `json:"added_debt"`
}

// SubsiteUserReclaimableView summarizes how much balance and bonus the subsite owner may reclaim from a downstream user.
type SubsiteUserReclaimableView struct {
	UserID                int64   `json:"user_id"`
	UserBalance           float64 `json:"user_balance"`
	IssuedCodesWallet     float64 `json:"issued_codes_wallet"`
	IssuedCodesBalance    float64 `json:"issued_codes_balance"`
	IssuedTransfers       float64 `json:"issued_transfers"`
	AlreadyReclaimed      float64 `json:"already_reclaimed"`
	ReclaimableNet        float64 `json:"reclaimable_net"`
	MaxReclaimableBalance float64 `json:"max_reclaimable_balance"`
	WalletFundedRemaining float64 `json:"wallet_funded_remaining"`
	BalanceFundedRemain   float64 `json:"balance_funded_remaining"`
	BonusBalance          float64 `json:"bonus_balance"`
}

// SubsiteBalanceReclaimResult reports the atomic outcome of reclaiming owner-issued balance.
type SubsiteBalanceReclaimResult struct {
	TargetUserID       int64          `json:"target_user_id"`
	ReclaimedAmount    float64        `json:"reclaimed_amount"`
	ReturnedToWallet   float64        `json:"returned_to_wallet"`
	ReturnedToBalance  float64        `json:"returned_to_balance"`
	DebtRepaid         float64        `json:"debt_repaid"`
	NewTargetBalance   float64        `json:"new_target_balance"`
	NewOwnerBalance    float64        `json:"new_owner_balance"`
	Wallet             *SubsiteWallet `json:"wallet,omitempty"`
}

// SubsiteBonusReclaimResult reports the atomic outcome of reclaiming zero-cost bonus balance (no real money returned).
type SubsiteBonusReclaimResult struct {
	TargetUserID    int64   `json:"target_user_id"`
	ReclaimedBonus  float64 `json:"reclaimed_bonus"`
	NewBonusBalance float64 `json:"new_bonus_balance"`
}

type subsiteCloseTicketEscalator interface {
	EscalateOpenTicketsOnSubsiteClose(ctx context.Context, subsiteID, adminID int64, reason string) (int64, error)
}

type subsiteInactiveRefundEscalator interface {
	EscalatePendingRefundsOnSubsiteInactive(ctx context.Context, subsiteID, adminID int64, reason string) (int64, error)
}

type subsiteCascadeReversalRepo interface {
	ReverseOrderRefundCascadeAtomic(ctx context.Context, input SubsiteOrderRefundReversalInput) (*SubsiteOrderRefundReversalResult, error)
}

type subsiteReclaimRepo interface {
	GetSubsiteUserReclaimable(ctx context.Context, subsiteID, targetUserID int64) (*SubsiteUserReclaimableView, error)
	ReclaimSubsiteUserBalanceAtomic(ctx context.Context, subsiteID, ownerUserID, targetUserID int64, amount float64, refID, reason string) (*SubsiteBalanceReclaimResult, error)
	ReclaimSubsiteUserBonusAtomic(ctx context.Context, subsiteID, targetUserID int64, amount float64, clearAll bool, reason string) (*SubsiteBonusReclaimResult, error)
}

func (s *SubsiteService) invalidateUserBalanceAndAuthCache(ctx context.Context, userID int64) {
	if s == nil || userID <= 0 {
		return
	}
	if s.billingCache != nil {
		_ = s.billingCache.InvalidateUserBalance(ctx, userID)
	}
	if s.authCacheInvalidator != nil {
		s.authCacheInvalidator.InvalidateAuthCacheByUserID(ctx, userID)
	}
}

// HandleOrderRefundedCascade reverses invite rebates AND (on force/consumed refunds)
// proportionally claws back usage spread and self-operated 96% payouts using the 4-level cascade:
// frozen commission -> available commission -> owner main-site balance -> debt_balance.
func (s *SubsiteService) HandleOrderRefundedCascade(ctx context.Context, input SubsiteOrderRefundReversalInput) (*SubsiteOrderRefundReversalResult, error) {
	if s == nil || s.repo == nil || input.OrderID <= 0 || input.OrderAmount <= 0 || (input.TotalRefundAmount <= 0 && input.DeltaRefundAmount <= 0) {
		return nil, nil
	}
	input.Reason = SanitizeSubsitePlainText(input.Reason, 240)
	if input.TotalRefundAmount <= 0 {
		input.TotalRefundAmount = input.DeltaRefundAmount
	}
	if input.DeltaRefundAmount <= 0 {
		input.DeltaRefundAmount = input.TotalRefundAmount
	}

	if cascadeRepo, ok := s.repo.(subsiteCascadeReversalRepo); ok {
		res, err := cascadeRepo.ReverseOrderRefundCascadeAtomic(ctx, input)
		if err != nil {
			logger.LegacyPrintf("service.subsite", "HandleOrderRefundedCascade failed: order=%d err=%v", input.OrderID, err)
			return nil, err
		}
		if res != nil && res.OwnerUserID > 0 && res.DeductedOwnerBalance > 0 {
			s.invalidateUserBalanceAndAuthCache(ctx, res.OwnerUserID)
		}
		if res != nil && res.SubsiteID > 0 && res.TotalReversed > 0 {
			s.recordAudit(ctx, res.SubsiteID, input.UserID, "system.order.refund_cascade_reversal", "payment_order", fmt.Sprintf("%d", input.OrderID), map[string]any{
				"order_amount":           input.OrderAmount,
				"total_refund_amount":    input.TotalRefundAmount,
				"delta_refund_amount":    input.DeltaRefundAmount,
				"delta_balance_deducted": input.DeltaBalanceDeducted,
				"rebate_reversed":        res.RebateReversed,
				"usage_spread_reversed":  res.UsageSpreadReversed,
				"self_operated_reversed": res.SelfOperatedReversed,
				"total_reversed":         res.TotalReversed,
				"deducted_frozen":        res.DeductedFrozen,
				"deducted_available":     res.DeductedAvailable,
				"deducted_owner_balance": res.DeductedOwnerBalance,
				"added_debt":             res.AddedDebt,
			}, "")
		}
		return res, nil
	}

	// Fallback for legacy mock repos in unit tests
	if err := s.HandleOrderRefunded(ctx, input.OrderID, input.UserID, input.OrderAmount, input.TotalRefundAmount, input.Reason); err != nil {
		return nil, err
	}
	return nil, nil
}

// GetSubsiteUserReclaimable returns the owner-issued balance & bonus reclaimable ceiling for a downstream user.
func (s *SubsiteService) GetSubsiteUserReclaimable(ctx context.Context, subsite *Subsite, targetUserID int64) (*SubsiteUserReclaimableView, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if targetUserID <= 0 || targetUserID == subsite.OwnerUserID {
		return nil, ErrSubsiteTargetUserNotFound
	}
	reclaimRepo, ok := s.repo.(subsiteReclaimRepo)
	if !ok {
		return nil, ErrSubsiteInvalidInput
	}
	return reclaimRepo.GetSubsiteUserReclaimable(ctx, subsite.ID, targetUserID)
}

// ReclaimSubsiteUserBalance lets a subsite owner reclaim unconsumed balance that the owner issued
// via SW-/SB- redeem codes or sub_user_transfer, strictly capped at min(user.balance, owner_issued_net).
// Funds return to the original funding source (owner balance / owner commission wallet).
func (s *SubsiteService) ReclaimSubsiteUserBalance(
	ctx context.Context,
	subsite *Subsite,
	actorID, targetUserID int64,
	amount float64,
	reason, ip string,
) (*SubsiteBalanceReclaimResult, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, ErrSubsiteInactive
	}
	if targetUserID <= 0 || targetUserID == subsite.OwnerUserID {
		return nil, ErrSubsiteTargetUserNotFound
	}
	if math.IsNaN(amount) || math.IsInf(amount, 0) {
		return nil, ErrSubsiteInvalidInput
	}
	cleanAmt := QuantizeUsageBillingAmount(amount)
	if cleanAmt < 0.01 || cleanAmt > SubsiteMaxMonetaryAmount {
		return nil, ErrSubsiteInvalidInput
	}
	cleanReason := SanitizeSubsitePlainText(reason, 300)
	if cleanReason == "" {
		cleanReason = "站长线下退款回收已发放余额"
	}
	reclaimRepo, ok := s.repo.(subsiteReclaimRepo)
	if !ok {
		return nil, ErrSubsiteInvalidInput
	}

	refID := resolveSubsiteIdempotencyRef(ctx, fmt.Sprintf("sub_reclaim:%d:%d", subsite.ID, targetUserID))
	res, err := reclaimRepo.ReclaimSubsiteUserBalanceAtomic(ctx, subsite.ID, subsite.OwnerUserID, targetUserID, cleanAmt, refID, cleanReason)
	if err != nil {
		return nil, err
	}
	s.invalidateUserBalanceAndAuthCache(ctx, targetUserID)
	if res.ReturnedToBalance > 0 {
		s.invalidateUserBalanceAndAuthCache(ctx, subsite.OwnerUserID)
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.user.reclaim_balance", "user", fmt.Sprintf("%d", targetUserID), map[string]any{
		"reclaimed_amount":    res.ReclaimedAmount,
		"returned_to_wallet":  res.ReturnedToWallet,
		"returned_to_balance": res.ReturnedToBalance,
		"debt_repaid":         res.DebtRepaid,
		"new_target_balance":  res.NewTargetBalance,
		"reason":              cleanReason,
	}, ip)
	return res, nil
}

// ReclaimSubsiteUserBonus lets a subsite owner deduct or zero out a downstream user's zero-cost bonus wallet.
// Strictly never credits any real money or commission to the owner.
func (s *SubsiteService) ReclaimSubsiteUserBonus(
	ctx context.Context,
	subsite *Subsite,
	actorID, targetUserID int64,
	amount float64,
	clearAll bool,
	reason, ip string,
) (*SubsiteBonusReclaimResult, error) {
	if s == nil || s.repo == nil || subsite == nil {
		return nil, ErrSubsiteNotFound
	}
	if subsite.Status != SubsiteStatusActive {
		return nil, ErrSubsiteInactive
	}
	if targetUserID <= 0 || targetUserID == subsite.OwnerUserID {
		return nil, ErrSubsiteTargetUserNotFound
	}
	if !clearAll {
		if math.IsNaN(amount) || math.IsInf(amount, 0) {
			return nil, ErrSubsiteInvalidInput
		}
		amount = QuantizeUsageBillingAmount(amount)
		if amount < 0.01 || amount > SubsiteMaxMonetaryAmount {
			return nil, ErrSubsiteInvalidInput
		}
	}
	cleanReason := SanitizeSubsitePlainText(strings.TrimSpace(reason), 300)
	if cleanReason == "" {
		cleanReason = "站长回收自营赠金"
	}
	reclaimRepo, ok := s.repo.(subsiteReclaimRepo)
	if !ok {
		return nil, ErrSubsiteInvalidInput
	}

	res, err := reclaimRepo.ReclaimSubsiteUserBonusAtomic(ctx, subsite.ID, targetUserID, amount, clearAll, cleanReason)
	if err != nil {
		return nil, err
	}
	s.recordAudit(ctx, subsite.ID, actorID, "owner.user.reclaim_bonus", "user", fmt.Sprintf("%d", targetUserID), map[string]any{
		"reclaimed_bonus":   res.ReclaimedBonus,
		"new_bonus_balance": res.NewBonusBalance,
		"clear_all":         clearAll,
		"reason":            cleanReason,
	}, ip)
	return res, nil
}
