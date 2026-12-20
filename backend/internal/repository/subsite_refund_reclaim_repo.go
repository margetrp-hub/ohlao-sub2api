package repository

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// consumeFrozenCommissionLedgerTx records absorbed_amount up to `amount` on currently frozen
// commission ledger rows (and transitions fully absorbed rows to 'settled' without mutating
// reversed_amount) during cross-user clawbacks or admin frozen debits. This guarantees three invariants:
//  1. Later ThawDueCommissionsAtomic / ForceThawCommissionsAtomic runs never resurrect clawed-back
//     or admin-debited frozen funds, AND partially absorbed rows thaw their exact remaining net amount
//     without stranding remaining frozen_commission or letting newer T+7 rows thaw prematurely.
//  2. The original user's un-reversed spread (`spread_amount > reversed_amount`) remains intact so
//     if that user later triggers their own force-refund, full clawback/debt recovery still applies.
func consumeFrozenCommissionLedgerTx(
	ctx context.Context,
	tx *sql.Tx,
	subsiteID int64,
	amount float64,
) (float64, error) {
	rem := service.QuantizeUsageBillingAmount(amount)
	if rem <= 1e-9 || subsiteID <= 0 {
		return 0, nil
	}
	type frozenRow struct {
		id          int64
		spread      float64
		reversedAmt float64
		absorbedAmt float64
	}
	rows, err := tx.QueryContext(ctx, `
		SELECT id, spread_amount::float8, reversed_amount::float8, COALESCE(absorbed_amount, 0)::float8
		FROM subsite_commission_ledger
		WHERE subsite_id = $1
		  AND status = 'frozen'
		  AND spread_amount > reversed_amount + COALESCE(absorbed_amount, 0)
		ORDER BY created_at ASC, id ASC
		FOR UPDATE
	`, subsiteID)
	if err != nil {
		return 0, err
	}
	var list []frozenRow
	for rows.Next() {
		var r frozenRow
		if scanErr := rows.Scan(&r.id, &r.spread, &r.reversedAmt, &r.absorbedAmt); scanErr != nil {
			_ = rows.Close()
			return 0, scanErr
		}
		list = append(list, r)
	}
	_ = rows.Close()
	if err := rows.Err(); err != nil {
		return 0, err
	}

	var consumed float64
	for _, r := range list {
		if rem <= 1e-9 {
			break
		}
		avail := service.QuantizeUsageBillingAmount(math.Max(0, r.spread-r.reversedAmt-r.absorbedAmt))
		if avail <= 1e-9 {
			continue
		}
		take := service.QuantizeUsageBillingAmount(math.Min(avail, rem))
		if take <= 0 {
			continue
		}
		newAbsorbed := service.QuantizeUsageBillingAmount(r.absorbedAmt + take)
		// Never increment reversed_amount on another user's ledger row.
		// Fully absorbed rows transition to 'settled'; partially absorbed rows persist absorbed_amount
		// so thawCommissionsAtomic thaws exactly GREATEST(0, spread - reversed - absorbed).
		if take+1e-9 >= avail {
			if _, err := tx.ExecContext(ctx, `
				UPDATE subsite_commission_ledger
				SET absorbed_amount = $2, status = 'settled', thawed_at = COALESCE(thawed_at, NOW())
				WHERE id = $1
			`, r.id, newAbsorbed); err != nil {
				return consumed, err
			}
		} else {
			if _, err := tx.ExecContext(ctx, `
				UPDATE subsite_commission_ledger
				SET absorbed_amount = $2
				WHERE id = $1
			`, r.id, newAbsorbed); err != nil {
				return consumed, err
			}
		}
		consumed = service.QuantizeUsageBillingAmount(consumed + take)
		rem = service.QuantizeUsageBillingAmount(math.Max(0, rem-take))
	}
	return consumed, nil
}

// deductSubsiteWalletCascadeTx applies the unified 4-level clawback cascade inside an active tx:
// 1. subsite_wallets.frozen_commission (syncing any excess beyond alreadyReversedFrozen into frozen ledger rows)
// 2. subsite_wallets.available_commission
// 3. owner's main-site users.balance (down to 0)
// 4. subsite_wallets.debt_balance (freezes subsequent withdrawals & self-operated usage)
func deductSubsiteWalletCascadeTx(
	ctx context.Context,
	tx *sql.Tx,
	subsiteID int64,
	amount float64,
	alreadyReversedFrozen float64,
) (ownerUserID int64, dFrozen, dAvail, dOwnerBal, dDebt float64, err error) {
	amount = service.QuantizeUsageBillingAmount(amount)
	if amount <= 0 {
		return 0, 0, 0, 0, 0, nil
	}
	if err = tx.QueryRowContext(ctx, `SELECT owner_user_id FROM subsites WHERE id = $1`, subsiteID).Scan(&ownerUserID); err != nil {
		return 0, 0, 0, 0, 0, err
	}
	if _, err = tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, subsiteID); err != nil {
		return 0, 0, 0, 0, 0, err
	}

	var frozen, available, debt float64
	if err = tx.QueryRowContext(ctx, `
		SELECT frozen_commission, available_commission, debt_balance
		FROM subsite_wallets WHERE subsite_id = $1 FOR UPDATE
	`, subsiteID).Scan(&frozen, &available, &debt); err != nil {
		return 0, 0, 0, 0, 0, err
	}

	rem := amount
	// Level 1: Frozen commission
	if rem > 0 && frozen > 0 {
		dFrozen = service.QuantizeUsageBillingAmount(math.Min(frozen, rem))
		frozen = service.QuantizeUsageBillingAmount(math.Max(0, frozen-dFrozen))
		rem = service.QuantizeUsageBillingAmount(math.Max(0, rem-dFrozen))
		// Any frozen wallet deduction not already reflected on reversed frozen ledger rows
		// must be propagated to other frozen ledger rows so scheduled thaw cannot resurrect funds.
		extraFrozenToConsume := service.QuantizeUsageBillingAmount(math.Max(0, dFrozen-math.Max(0, alreadyReversedFrozen)))
		if extraFrozenToConsume > 1e-9 {
			if _, err = consumeFrozenCommissionLedgerTx(ctx, tx, subsiteID, extraFrozenToConsume); err != nil {
				return 0, 0, 0, 0, 0, err
			}
		}
	}
	// Level 2: Available commission
	if rem > 0 && available > 0 {
		dAvail = service.QuantizeUsageBillingAmount(math.Min(available, rem))
		available = service.QuantizeUsageBillingAmount(math.Max(0, available-dAvail))
		rem = service.QuantizeUsageBillingAmount(math.Max(0, rem-dAvail))
	}
	// Level 3: Owner main-site balance
	if rem > 0 && ownerUserID > 0 {
		var ownerBal float64
		scanErr := tx.QueryRowContext(ctx, `
			SELECT balance::float8 FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE
		`, ownerUserID).Scan(&ownerBal)
		if scanErr != nil && !errors.Is(scanErr, sql.ErrNoRows) {
			return 0, 0, 0, 0, 0, scanErr
		}
		if scanErr == nil && ownerBal > 0 {
			dOwnerBal = service.QuantizeUsageBillingAmount(math.Min(ownerBal, rem))
			if dOwnerBal > 0 {
				if _, err = tx.ExecContext(ctx, `
					UPDATE users
					SET balance = GREATEST(0, balance - $2), updated_at = NOW()
					WHERE id = $1 AND deleted_at IS NULL
				`, ownerUserID, dOwnerBal); err != nil {
					return 0, 0, 0, 0, 0, err
				}
				rem = service.QuantizeUsageBillingAmount(math.Max(0, rem-dOwnerBal))
			}
		}
	}
	// Level 4: Debt balance
	if rem > 0 {
		dDebt = rem
		debt = service.QuantizeUsageBillingAmount(debt + dDebt)
	}

	if _, err = tx.ExecContext(ctx, `
		UPDATE subsite_wallets
		SET frozen_commission = $2,
		    available_commission = $3,
		    debt_balance = $4,
		    total_earned = GREATEST(0, total_earned - $5),
		    updated_at = NOW()
		WHERE subsite_id = $1
	`, subsiteID, frozen, available, debt, amount); err != nil {
		return 0, 0, 0, 0, 0, err
	}
	return ownerUserID, dFrozen, dAvail, dOwnerBal, dDebt, nil
}

// ReverseOrderRefundCascadeAtomic performs idempotent invite rebate reversal plus
// proportional clawback of usage spread & self-operated 96% payouts when a forced/dispute refund
// covers already-consumed balance.
func (r *subsiteRepository) ReverseOrderRefundCascadeAtomic(
	ctx context.Context,
	input service.SubsiteOrderRefundReversalInput,
) (*service.SubsiteOrderRefundReversalResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var subsiteID sql.NullInt64
	if err := tx.QueryRowContext(ctx, `SELECT subsite_id FROM payment_orders WHERE id = $1`, input.OrderID).Scan(&subsiteID); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if (!subsiteID.Valid || subsiteID.Int64 <= 0) && input.UserID > 0 {
		_ = tx.QueryRowContext(ctx, `SELECT subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL`, input.UserID).Scan(&subsiteID)
	}
	if !subsiteID.Valid || subsiteID.Int64 <= 0 {
		return &service.SubsiteOrderRefundReversalResult{}, nil
	}
	sid := subsiteID.Int64
	res := &service.SubsiteOrderRefundReversalResult{SubsiteID: sid}
	var alreadyReversedFrozen float64

	// Canonical lock order: lock subsite_wallets FIRST before locking any subsite_commission_ledger
	// rows to avoid AB-BA deadlocks with thawCommissionsAtomic and wallet adjustment transactions.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, sid); err != nil {
		return nil, err
	}
	var lockedWalletSubsiteID int64
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id FROM subsite_wallets WHERE subsite_id = $1 FOR UPDATE
	`, sid).Scan(&lockedWalletSubsiteID); err != nil {
		return nil, err
	}

	// Step 1: Reverse invite_rebate proportionally to cumulative refunded amount
	var rebateLedgerID int64
	var rebateUserID sql.NullInt64
	var origSpread, reversedAmt, rebateAbsorbedAmt float64
	var origStatus string
	err = tx.QueryRowContext(ctx, `
		SELECT id, user_id, spread_amount, reversed_amount, COALESCE(absorbed_amount, 0)::float8, status
		FROM subsite_commission_ledger
		WHERE source_type = 'invite_rebate' AND source_ref_id = $1
		ORDER BY id ASC
		FOR UPDATE
	`, fmt.Sprintf("order:%d", input.OrderID)).Scan(&rebateLedgerID, &rebateUserID, &origSpread, &reversedAmt, &rebateAbsorbedAmt, &origStatus)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if err == nil {
		remainingReversible := service.QuantizeUsageBillingAmount(math.Max(0, origSpread-reversedAmt))
		if remainingReversible > 0 {
			ratio := 1.0
			if input.OrderAmount > 0 && input.TotalRefundAmount < input.OrderAmount {
				ratio = input.TotalRefundAmount / input.OrderAmount
			}
			targetTotal := service.QuantizeUsageBillingAmount(math.Min(origSpread, origSpread*ratio))
			targetDelta := service.QuantizeUsageBillingAmount(math.Min(remainingReversible, math.Max(0, targetTotal-reversedAmt)))
			if targetDelta > 0 {
				newReversed := service.QuantizeUsageBillingAmount(reversedAmt + targetDelta)
				reversalRef := fmt.Sprintf("order_refund:%d:rev:%.4f", input.OrderID, newReversed)
				var insertedID int64
				insErr := tx.QueryRowContext(ctx, `
					INSERT INTO subsite_commission_ledger
						(subsite_id, source_type, source_ref_id, user_id, order_id, funding_scope,
						 billed_amount, platform_cost, spread_amount, status, note, created_at)
					VALUES ($1, 'invite_rebate_reversal', $2, $3, $4, 'order', $5, 0, $6, 'settled', $7, NOW())
					ON CONFLICT (source_type, source_ref_id) DO NOTHING
					RETURNING id
				`, sid, reversalRef, rebateUserID, input.OrderID, input.DeltaRefundAmount, -targetDelta, input.Reason).Scan(&insertedID)
				if insErr != nil && !errors.Is(insErr, sql.ErrNoRows) {
					return nil, insErr
				}
				if insErr == nil {
					newOrigStatus := origStatus
					if origStatus == "frozen" && newReversed+rebateAbsorbedAmt+1e-9 >= origSpread {
						newOrigStatus = "reversed"
					}
					if _, err := tx.ExecContext(ctx, `
						UPDATE subsite_commission_ledger
						SET reversed_amount = $2, status = $3
						WHERE id = $1
					`, rebateLedgerID, newReversed, newOrigStatus); err != nil {
						return nil, err
					}
					res.RebateReversed = targetDelta
					if origStatus == "frozen" {
						unabsorbed := service.QuantizeUsageBillingAmount(math.Max(0, origSpread-reversedAmt-rebateAbsorbedAmt))
						alreadyReversedFrozen = service.QuantizeUsageBillingAmount(alreadyReversedFrozen + math.Min(targetDelta, unabsorbed))
					}
				}
			}
		}
	}

	// Step 2: On forced/dispute refund where refund exceeds user balance deducted,
	// claw back usage spread & self-operated 96% payouts attributable to the consumed portion.
	uncollected := service.QuantizeUsageBillingAmount(math.Max(0, input.DeltaRefundAmount-math.Max(0, input.DeltaBalanceDeducted)))
	if uncollected > 0.0001 && input.UserID > 0 {
		seq := input.RefundSeq
		if seq <= 0 {
			seq = 1
		}
		usageRevRef := fmt.Sprintf("order_usage_rev:%d:seq:%d", input.OrderID, seq)
		var existingRev int64
		checkErr := tx.QueryRowContext(ctx, `
			SELECT id FROM subsite_commission_ledger
			WHERE source_type = 'refund_reversal' AND source_ref_id = $1
		`, usageRevRef).Scan(&existingRev)
		if errors.Is(checkErr, sql.ErrNoRows) {
			// Lock all un-reversed usage & self-operated commissions in deterministic id ASC order
			// (matching thaw/consume lock order), then process in reverse chronological order.
			type ledgerRow struct {
				id           int64
				sourceType   string
				billedAmount float64
				spreadAmount float64
				reversedAmt  float64
				absorbedAmt  float64
				status       string
				createdAt    time.Time
			}
			rows, qErr := tx.QueryContext(ctx, `
				SELECT id, source_type, billed_amount::float8, spread_amount::float8, reversed_amount::float8, COALESCE(absorbed_amount, 0)::float8, status, created_at
				FROM subsite_commission_ledger
				WHERE subsite_id = $1
				  AND user_id = $2
				  AND source_type IN ('usage', 'batch_image', 'ws', 'tool', 'self_operated_usage')
				  AND spread_amount > reversed_amount
				  AND billed_amount > 0
				ORDER BY id ASC
				FOR UPDATE
			`, sid, input.UserID)
			if qErr != nil {
				return nil, qErr
			}
			var candidates []ledgerRow
			for rows.Next() {
				var lr ledgerRow
				if err := rows.Scan(&lr.id, &lr.sourceType, &lr.billedAmount, &lr.spreadAmount, &lr.reversedAmt, &lr.absorbedAmt, &lr.status, &lr.createdAt); err != nil {
					_ = rows.Close()
					return nil, err
				}
				candidates = append(candidates, lr)
			}
			_ = rows.Close()
			if err := rows.Err(); err != nil {
				return nil, err
			}
			sort.Slice(candidates, func(i, j int) bool {
				if !candidates[i].createdAt.Equal(candidates[j].createdAt) {
					return candidates[i].createdAt.After(candidates[j].createdAt)
				}
				return candidates[i].id > candidates[j].id
			})

			remCover := uncollected
			var spreadRevTotal, selfOpRevTotal float64
			for _, c := range candidates {
				if remCover <= 1e-6 {
					break
				}
				remSpread := service.QuantizeUsageBillingAmount(math.Max(0, c.spreadAmount-c.reversedAmt))
				if remSpread <= 0 || c.spreadAmount <= 0 {
					continue
				}
				availBilled := c.billedAmount * (remSpread / c.spreadAmount)
				if availBilled <= 1e-8 {
					continue
				}
				var revThis float64
				if remCover+1e-6 >= availBilled {
					revThis = remSpread
					remCover = service.QuantizeUsageBillingAmount(math.Max(0, remCover-availBilled))
				} else {
					revThis = service.QuantizeUsageBillingAmount(remSpread * (remCover / availBilled))
					if revThis > remSpread {
						revThis = remSpread
					}
					remCover = 0
				}
				if revThis <= 0 {
					continue
				}
				newRev := service.QuantizeUsageBillingAmount(c.reversedAmt + revThis)
				newSt := c.status
				if c.status == "frozen" && newRev+c.absorbedAmt+1e-9 >= c.spreadAmount {
					newSt = "reversed"
				}
				if _, err := tx.ExecContext(ctx, `
					UPDATE subsite_commission_ledger
					SET reversed_amount = $2, status = $3
					WHERE id = $1
				`, c.id, newRev, newSt); err != nil {
					return nil, err
				}
				if c.sourceType == "self_operated_usage" {
					selfOpRevTotal = service.QuantizeUsageBillingAmount(selfOpRevTotal + revThis)
				} else {
					spreadRevTotal = service.QuantizeUsageBillingAmount(spreadRevTotal + revThis)
				}
				if c.status == "frozen" {
					unabsorbed := service.QuantizeUsageBillingAmount(math.Max(0, c.spreadAmount-c.reversedAmt-c.absorbedAmt))
					alreadyReversedFrozen = service.QuantizeUsageBillingAmount(alreadyReversedFrozen + math.Min(revThis, unabsorbed))
				}
			}

			usageTotal := service.QuantizeUsageBillingAmount(spreadRevTotal + selfOpRevTotal)
			if usageTotal > 0 {
				note := strings.TrimSpace(fmt.Sprintf("强退/拒付消费分润回冲（未收回余额 $%.2f，差价 $%.4f，自营分成 $%.4f）%s",
					uncollected, spreadRevTotal, selfOpRevTotal, input.Reason))
				var insertedID int64
				insErr := tx.QueryRowContext(ctx, `
					INSERT INTO subsite_commission_ledger
						(subsite_id, source_type, source_ref_id, user_id, order_id, funding_scope,
						 billed_amount, platform_cost, spread_amount, status, note, created_at)
					VALUES ($1, 'refund_reversal', $2, $3, $4, 'usage_clawback', $5, 0, $6, 'settled', $7, NOW())
					ON CONFLICT (source_type, source_ref_id) DO NOTHING
					RETURNING id
				`, sid, usageRevRef, input.UserID, input.OrderID, uncollected, -usageTotal, note).Scan(&insertedID)
				if insErr != nil && !errors.Is(insErr, sql.ErrNoRows) {
					return nil, insErr
				}
				if insErr == nil {
					res.UsageSpreadReversed = spreadRevTotal
					res.SelfOperatedReversed = selfOpRevTotal
				}
			}
		} else if checkErr != nil {
			return nil, checkErr
		}
	}

	totalToDeduct := service.QuantizeUsageBillingAmount(res.RebateReversed + res.UsageSpreadReversed + res.SelfOperatedReversed)
	res.TotalReversed = totalToDeduct
	if totalToDeduct > 0 {
		ownerID, dFrozen, dAvail, dOwnerBal, dDebt, dErr := deductSubsiteWalletCascadeTx(ctx, tx, sid, totalToDeduct, alreadyReversedFrozen)
		if dErr != nil {
			return nil, dErr
		}
		res.OwnerUserID = ownerID
		res.DeductedFrozen = dFrozen
		res.DeductedAvailable = dAvail
		res.DeductedOwnerBalance = dOwnerBal
		res.AddedDebt = dDebt
	}

	if input.DeltaRefundAmount > 0 || totalToDeduct > 0 {
		bucketDate := time.Now().UTC().Format("2006-01-02")
		if input.OrderPaidAt != nil && !input.OrderPaidAt.IsZero() {
			bucketDate = input.OrderPaidAt.UTC().Format("2006-01-02")
		}
		_, _ = tx.ExecContext(ctx, `
			UPDATE subsite_usage_daily
			SET recharge_amount = GREATEST(0, recharge_amount - $3),
			    spread_amount = GREATEST(0, spread_amount - $4),
			    updated_at = NOW()
			WHERE subsite_id = $1 AND bucket_date = $2::date
		`, sid, bucketDate, service.QuantizeUsageBillingAmount(math.Max(0, input.DeltaRefundAmount)), totalToDeduct)
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return res, nil
}

type subsiteReclaimBreakdown struct {
	userBal         float64
	codesWallet     float64
	codesBal        float64
	transfersWallet float64
	transfersBal    float64
	reclaimedTotal  float64
	reclaimedWallet float64
	reclaimedBal    float64
	remSubBal       float64
	remSubCommBal   float64
	bonusBal        float64
}

type subsiteSQLQuerier interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

// querySubsiteUserReclaimBreakdown computes both historical issuance totals AND the exact
// timeline-replayed remaining unconsumed owner-issued balance buckets (remSubBal, remSubCommBal).
// Consumption prioritizes depleting owner-issued buckets first so a subsite owner can never
// reclaim funds that the user self-recharged or received from main-site adjustments after spending
// previously issued owner funds, while still allowing immediate reclaim of mistaken transfers.
func querySubsiteUserReclaimBreakdown(
	ctx context.Context,
	q subsiteSQLQuerier,
	subsiteID, targetUserID int64,
) (*subsiteReclaimBreakdown, error) {
	b := &subsiteReclaimBreakdown{}
	var targetSub sql.NullInt64
	if err := q.QueryRowContext(ctx, `
		SELECT subsite_id, balance::float8
		FROM users
		WHERE id = $1 AND deleted_at IS NULL AND role = 'user'
	`, targetUserID).Scan(&targetSub, &b.userBal); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrSubsiteTargetUserNotFound
		}
		return nil, err
	}
	if !targetSub.Valid || targetSub.Int64 != subsiteID {
		return nil, service.ErrSubsiteTargetUserNotFound
	}

	if err := q.QueryRowContext(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN UPPER(code) LIKE 'SW-%' THEN value ELSE 0 END), 0)::float8,
			COALESCE(SUM(CASE WHEN UPPER(code) LIKE 'SB-%' THEN value ELSE 0 END), 0)::float8
		FROM redeem_codes
		WHERE subsite_id = $1 AND used_by = $2 AND status = 'used' AND type = 'balance' AND value > 0
	`, subsiteID, targetUserID).Scan(&b.codesWallet, &b.codesBal); err != nil {
		return nil, err
	}

	if err := q.QueryRowContext(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN funding_scope = 'balance' THEN 0 ELSE billed_amount END), 0)::float8,
			COALESCE(SUM(CASE WHEN funding_scope = 'balance' THEN billed_amount ELSE 0 END), 0)::float8
		FROM subsite_commission_ledger
		WHERE subsite_id = $1 AND user_id = $2 AND source_type = 'sub_user_transfer' AND billed_amount > 0
	`, subsiteID, targetUserID).Scan(&b.transfersWallet, &b.transfersBal); err != nil {
		return nil, err
	}

	if err := q.QueryRowContext(ctx, `
		SELECT
			COALESCE(SUM(amount), 0)::float8,
			COALESCE(SUM(returned_to_wallet), 0)::float8,
			COALESCE(SUM(returned_to_balance), 0)::float8
		FROM subsite_balance_reclaims
		WHERE subsite_id = $1 AND target_user_id = $2
	`, subsiteID, targetUserID).Scan(&b.reclaimedTotal, &b.reclaimedWallet, &b.reclaimedBal); err != nil {
		return nil, err
	}

	_ = q.QueryRowContext(ctx, `
		SELECT COALESCE(balance, 0)::float8
		FROM subsite_bonus_wallets
		WHERE subsite_id = $1 AND user_id = $2
	`, subsiteID, targetUserID).Scan(&b.bonusBal)

	// Replay chronological owner issues, reclaims, and user cash balance consumption.
	rows, err := q.QueryContext(ctx, `
		SELECT kind, amount_bal, amount_wallet
		FROM (
			SELECT COALESCE(used_at, created_at) AS ts, 1 AS prio, 'issue' AS kind,
			       CASE WHEN UPPER(code) LIKE 'SB-%' THEN value::float8 ELSE 0::float8 END AS amount_bal,
			       CASE WHEN UPPER(code) LIKE 'SW-%' THEN value::float8 ELSE 0::float8 END AS amount_wallet
			FROM redeem_codes
			WHERE subsite_id = $1 AND used_by = $2 AND status = 'used' AND type = 'balance' AND value > 0
			UNION ALL
			SELECT created_at AS ts, 1 AS prio, 'issue' AS kind,
			       CASE WHEN funding_scope = 'balance' THEN billed_amount::float8 ELSE 0::float8 END AS amount_bal,
			       CASE WHEN funding_scope = 'balance' THEN 0::float8 ELSE billed_amount::float8 END AS amount_wallet
			FROM subsite_commission_ledger
			WHERE subsite_id = $1 AND user_id = $2 AND source_type = 'sub_user_transfer' AND billed_amount > 0
			UNION ALL
			SELECT created_at AS ts, 2 AS prio, 'reclaim' AS kind,
			       returned_to_balance::float8 AS amount_bal,
			       returned_to_wallet::float8 AS amount_wallet
			FROM subsite_balance_reclaims
			WHERE subsite_id = $1 AND target_user_id = $2
			UNION ALL
			SELECT ul.created_at AS ts, 3 AS prio, 'consume' AS kind,
			       ul.actual_cost::float8 AS amount_bal,
			       0::float8 AS amount_wallet
			FROM usage_logs ul
			LEFT JOIN groups g ON g.id = ul.group_id
			WHERE ul.user_id = $2
			  AND ul.billing_type = 0
			  AND ul.actual_cost > 0
			  AND COALESCE(g.self_operated_funding_mode, '') <> 'bonus_only'
		) ev
		ORDER BY ts ASC, prio ASC
	`, subsiteID, targetUserID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var subBal, subCommBal float64
	for rows.Next() {
		var kind string
		var amtBal, amtWallet float64
		if scanErr := rows.Scan(&kind, &amtBal, &amtWallet); scanErr != nil {
			return nil, scanErr
		}
		switch kind {
		case "issue":
			if amtBal > 0 {
				subBal += amtBal
			}
			if amtWallet > 0 {
				subCommBal += amtWallet
			}
		case "reclaim":
			// Prefer decrementing each matching source bucket; spill over if legacy proportions differed.
			if amtBal > 0 {
				take := math.Min(subBal, amtBal)
				subBal -= take
				if rem := amtBal - take; rem > 0 {
					subCommBal = math.Max(0, subCommBal-rem)
				}
			}
			if amtWallet > 0 {
				take := math.Min(subCommBal, amtWallet)
				subCommBal -= take
				if rem := amtWallet - take; rem > 0 {
					subBal = math.Max(0, subBal-rem)
				}
			}
		case "consume":
			spent := amtBal
			totalIssued := subBal + subCommBal
			if spent <= 0 || totalIssued <= 0 {
				continue
			}
			if spent >= totalIssued {
				subBal = 0
				subCommBal = 0
			} else {
				ratioBal := subBal / totalIssued
				dBal := spent * ratioBal
				dComm := spent - dBal
				subBal = math.Max(0, subBal-dBal)
				subCommBal = math.Max(0, subCommBal-dComm)
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	b.remSubBal = service.QuantizeUsageBillingAmount(math.Max(0, subBal))
	b.remSubCommBal = service.QuantizeUsageBillingAmount(math.Max(0, subCommBal))
	return b, nil
}

func (r *subsiteRepository) GetSubsiteUserReclaimable(
	ctx context.Context,
	subsiteID, targetUserID int64,
) (*service.SubsiteUserReclaimableView, error) {
	b, err := querySubsiteUserReclaimBreakdown(ctx, r.db, subsiteID, targetUserID)
	if err != nil {
		return nil, err
	}
	transfers := b.transfersWallet + b.transfersBal
	reclaimNet := service.QuantizeUsageBillingAmount(math.Max(0, b.remSubBal+b.remSubCommBal))
	maxReclaim := service.QuantizeUsageBillingAmount(math.Max(0, math.Min(math.Max(0, b.userBal), reclaimNet)))
	return &service.SubsiteUserReclaimableView{
		UserID:                targetUserID,
		UserBalance:           service.QuantizeUsageBillingAmount(b.userBal),
		IssuedCodesWallet:     service.QuantizeUsageBillingAmount(b.codesWallet),
		IssuedCodesBalance:    service.QuantizeUsageBillingAmount(b.codesBal),
		IssuedTransfers:       service.QuantizeUsageBillingAmount(transfers),
		AlreadyReclaimed:      service.QuantizeUsageBillingAmount(b.reclaimedTotal),
		ReclaimableNet:        reclaimNet,
		MaxReclaimableBalance: maxReclaim,
		WalletFundedRemaining: b.remSubCommBal,
		BalanceFundedRemain:   b.remSubBal,
		BonusBalance:          service.QuantizeUsageBillingAmount(b.bonusBal),
	}, nil
}

func (r *subsiteRepository) ReclaimSubsiteUserBalanceAtomic(
	ctx context.Context,
	subsiteID, ownerUserID, targetUserID int64,
	amount float64,
	refID, reason string,
) (*service.SubsiteBalanceReclaimResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	// Canonical lock order: lock subsite_wallets FIRST, then lock users in deterministic ID order.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_wallets (subsite_id, updated_at) VALUES ($1, NOW())
		ON CONFLICT (subsite_id) DO NOTHING
	`, subsiteID); err != nil {
		return nil, err
	}
	var w service.SubsiteWallet
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		FROM subsite_wallets WHERE subsite_id = $1 FOR UPDATE
	`, subsiteID).Scan(
		&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
		&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
	); err != nil {
		return nil, err
	}

	firstID, secondID := targetUserID, ownerUserID
	if firstID > secondID {
		firstID, secondID = secondID, firstID
	}
	for _, uid := range []int64{firstID, secondID} {
		var tmpID int64
		if err := tx.QueryRowContext(ctx, `SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, uid).Scan(&tmpID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, service.ErrSubsiteTargetUserNotFound
			}
			return nil, err
		}
	}

	b, err := querySubsiteUserReclaimBreakdown(ctx, tx, subsiteID, targetUserID)
	if err != nil {
		return nil, err
	}
	reclaimNet := service.QuantizeUsageBillingAmount(math.Max(0, b.remSubBal+b.remSubCommBal))
	maxReclaim := service.QuantizeUsageBillingAmount(math.Max(0, math.Min(math.Max(0, b.userBal), reclaimNet)))
	if amount > maxReclaim+1e-6 {
		return nil, service.ErrSubsiteInsufficientBalance
	}

	// Split return back to original funding sources based on timeline-replayed unconsumed buckets.
	returnToBalanceOrig := service.QuantizeUsageBillingAmount(math.Min(amount, b.remSubBal))
	returnToWalletOrig := service.QuantizeUsageBillingAmount(math.Max(0, amount-returnToBalanceOrig))

	var newTargetBalance float64
	if err := tx.QueryRowContext(ctx, `
		UPDATE users
		SET balance = balance - $2, updated_at = NOW()
		WHERE id = $1 AND deleted_at IS NULL AND balance >= $2
		RETURNING balance::float8
	`, targetUserID, amount).Scan(&newTargetBalance); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrSubsiteInsufficientBalance
		}
		return nil, err
	}

	// All reclaimed funds repay debt_balance first (both wallet-funded and balance-funded portions)
	// before crediting commission wallet or owner main-site balance.
	var debtRepaid float64
	remWalletCredit := returnToWalletOrig
	if w.DebtBalance > 0 && remWalletCredit > 0 {
		d := service.QuantizeUsageBillingAmount(math.Min(w.DebtBalance, remWalletCredit))
		debtRepaid = service.QuantizeUsageBillingAmount(debtRepaid + d)
		w.DebtBalance = service.QuantizeUsageBillingAmount(math.Max(0, w.DebtBalance-d))
		remWalletCredit = service.QuantizeUsageBillingAmount(math.Max(0, remWalletCredit-d))
	}
	remBalanceCredit := returnToBalanceOrig
	if w.DebtBalance > 0 && remBalanceCredit > 0 {
		d := service.QuantizeUsageBillingAmount(math.Min(w.DebtBalance, remBalanceCredit))
		debtRepaid = service.QuantizeUsageBillingAmount(debtRepaid + d)
		w.DebtBalance = service.QuantizeUsageBillingAmount(math.Max(0, w.DebtBalance-d))
		remBalanceCredit = service.QuantizeUsageBillingAmount(math.Max(0, remBalanceCredit-d))
	}

	var newOwnerBalance float64
	if remBalanceCredit > 0 {
		if err := tx.QueryRowContext(ctx, `
			UPDATE users
			SET balance = balance + $2, updated_at = NOW()
			WHERE id = $1 AND deleted_at IS NULL
			RETURNING balance::float8
		`, ownerUserID, remBalanceCredit).Scan(&newOwnerBalance); err != nil {
			return nil, err
		}
	} else {
		_ = tx.QueryRowContext(ctx, `SELECT balance::float8 FROM users WHERE id = $1`, ownerUserID).Scan(&newOwnerBalance)
	}

	if remWalletCredit > 0 || debtRepaid > 0 || returnToWalletOrig > 0 {
		w.AvailableCommission = service.QuantizeUsageBillingAmount(w.AvailableCommission + remWalletCredit)
		w.TotalWithdrawn = service.QuantizeUsageBillingAmount(math.Max(0, w.TotalWithdrawn-returnToWalletOrig))
		if err := tx.QueryRowContext(ctx, `
			UPDATE subsite_wallets
			SET available_commission = $2,
			    total_withdrawn = $3,
			    debt_balance = $4,
			    updated_at = NOW()
			WHERE subsite_id = $1
			RETURNING subsite_id, frozen_commission, available_commission, total_earned, total_withdrawn, COALESCE(total_service_fees, 0)::float8, debt_balance, updated_at
		`, subsiteID, w.AvailableCommission, w.TotalWithdrawn, w.DebtBalance).Scan(
			&w.SubsiteID, &w.FrozenCommission, &w.AvailableCommission,
			&w.TotalEarned, &w.TotalWithdrawn, &w.TotalServiceFees, &w.DebtBalance, &w.UpdatedAt,
		); err != nil {
			return nil, err
		}
	}

	var reclaimID int64
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO subsite_balance_reclaims
			(subsite_id, owner_user_id, target_user_id, amount, returned_to_wallet, returned_to_balance, reason, ref_id, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
		ON CONFLICT (ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, ownerUserID, targetUserID, amount, returnToWalletOrig, returnToBalanceOrig, reason, refID).Scan(&reclaimID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrSubsiteInvalidInput
		}
		return nil, err
	}

	// Record commission ledger entry with clean column semantics (platform_cost=0, spread_amount=wallet net credit).
	ledgerNote := fmt.Sprintf("回收下级余额 $%.4f（退回佣金 $%.4f，退回主站余额 $%.4f，抵扣欠款 $%.4f）| %s",
		amount, remWalletCredit, remBalanceCredit, debtRepaid, reason)
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'sub_user_reclaim', $2, $3, 'sub_user', $4, 0, $5, 'settled', $6, NOW())
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
	`, subsiteID, refID, targetUserID, amount, remWalletCredit, ledgerNote); err != nil {
		return nil, err
	}

	// Write a visible negative balance adjustment ledger code scoped to the subsite for user history.
	var rnd [8]byte
	_, _ = rand.Read(rnd[:])
	adjCode := "SRCL-" + strings.ToUpper(hex.EncodeToString(rnd[:]))
	nowUTC := time.Now().UTC()
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO redeem_codes (subsite_id, code, type, value, status, used_by, used_at, notes, created_at)
		VALUES ($1, $2, $3, $4, 'used', $5, $6, $7, $6)
	`, subsiteID, adjCode, service.AdjustmentTypeAdminBalance, -amount, targetUserID, nowUTC, "分站回收余额: "+reason); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &service.SubsiteBalanceReclaimResult{
		TargetUserID:      targetUserID,
		ReclaimedAmount:   amount,
		ReturnedToWallet:  remWalletCredit,
		ReturnedToBalance: remBalanceCredit,
		DebtRepaid:        debtRepaid,
		NewTargetBalance:  service.QuantizeUsageBillingAmount(newTargetBalance),
		NewOwnerBalance:   service.QuantizeUsageBillingAmount(newOwnerBalance),
		Wallet:            &w,
	}, nil
}

func (r *subsiteRepository) ReclaimSubsiteUserBonusAtomic(
	ctx context.Context,
	subsiteID, targetUserID int64,
	amount float64,
	clearAll bool,
	reason string,
) (*service.SubsiteBonusReclaimResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var targetSub sql.NullInt64
	if err := tx.QueryRowContext(ctx, `
		SELECT subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL AND role = 'user' FOR UPDATE
	`, targetUserID).Scan(&targetSub); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrSubsiteTargetUserNotFound
		}
		return nil, err
	}
	if !targetSub.Valid || targetSub.Int64 != subsiteID {
		return nil, service.ErrSubsiteTargetUserNotFound
	}

	var before float64
	err = tx.QueryRowContext(ctx, `
		SELECT balance::float8 FROM subsite_bonus_wallets
		WHERE subsite_id = $1 AND user_id = $2
		FOR UPDATE
	`, subsiteID, targetUserID).Scan(&before)
	if errors.Is(err, sql.ErrNoRows) {
		return &service.SubsiteBonusReclaimResult{
			TargetUserID:    targetUserID,
			ReclaimedBonus:  0,
			NewBonusBalance: 0,
		}, nil
	}
	if err != nil {
		return nil, err
	}

	deduct := before
	if !clearAll {
		if amount > before+1e-6 {
			return nil, service.ErrSubsiteInsufficientBalance
		}
		deduct = math.Min(before, amount)
	}
	deduct = service.QuantizeUsageBillingAmount(deduct)
	if deduct <= 0 {
		return &service.SubsiteBonusReclaimResult{
			TargetUserID:    targetUserID,
			ReclaimedBonus:  0,
			NewBonusBalance: service.QuantizeUsageBillingAmount(before),
		}, nil
	}
	after := service.QuantizeUsageBillingAmount(math.Max(0, before-deduct))
	if _, err := tx.ExecContext(ctx, `
		UPDATE subsite_bonus_wallets
		SET balance = $3, updated_at = NOW()
		WHERE subsite_id = $1 AND user_id = $2
	`, subsiteID, targetUserID, after); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_bonus_ledger (
			subsite_id, user_id, action, amount, balance_before, balance_after,
			redeem_code_id, remark, created_at
		) VALUES ($1, $2, 'owner_reclaim', $3, $4, $5, NULL, $6, NOW())
	`, subsiteID, targetUserID, -deduct, before, after, reason); err != nil {
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &service.SubsiteBonusReclaimResult{
		TargetUserID:    targetUserID,
		ReclaimedBonus:  deduct,
		NewBonusBalance: after,
	}, nil
}

// EscalateOpenTicketsOnSubsiteClose moves all non-closed subsite_owner tickets to admin scope
// when a subsite is closed so downstream users are not orphaned.
func (r *subsiteRepository) EscalateOpenTicketsOnSubsiteClose(
	ctx context.Context,
	subsiteID, adminID int64,
	reason string,
) (int64, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback() }()

	rows, err := tx.QueryContext(ctx, `
		UPDATE support_tickets
		SET handler_scope = 'admin',
		    escalated_at = COALESCE(escalated_at, NOW()),
		    escalated_by_user_id = COALESCE(escalated_by_user_id, $2),
		    escalation_note = CASE
		        WHEN COALESCE(escalation_note, '') = '' THEN $3
		        ELSE escalation_note || ' | ' || $3
		    END,
		    staff_unread = TRUE,
		    updated_at = NOW()
		WHERE subsite_id = $1
		  AND handler_scope = 'subsite_owner'
		  AND status <> 'closed'
		RETURNING id
	`, subsiteID, adminID, "分站关站自动转交主站："+reason)
	if err != nil {
		return 0, err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			_ = rows.Close()
			return 0, err
		}
		ids = append(ids, id)
	}
	_ = rows.Close()

	for _, tid := range ids {
		_, _ = tx.ExecContext(ctx, `
			INSERT INTO support_ticket_messages (ticket_id, sender_user_id, sender_role, body, is_internal_note, created_at)
			VALUES ($1, $2, 'system', $3, FALSE, NOW())
		`, tid, adminID, "由于所属分站已关闭，本工单已自动转交平台客服继续跟进处理。")
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return int64(len(ids)), nil
}

// EscalatePendingRefundsOnSubsiteInactive immediately escalates all pending_subsite refund requests
// to main-site super admin arbitration when a subsite is suspended or closed so users are never stuck for 48h.
func (r *subsiteRepository) EscalatePendingRefundsOnSubsiteInactive(
	ctx context.Context,
	subsiteID, adminID int64,
	reason string,
) (int64, error) {
	res, err := r.db.ExecContext(ctx, `
		UPDATE payment_orders
		SET subsite_review_status = $2,
		    subsite_review_deadline_at = NULL,
		    subsite_review_note = CASE
		        WHEN COALESCE(subsite_review_note, '') = '' THEN $3
		        ELSE subsite_review_note || ' | ' || $3
		    END,
		    updated_at = NOW()
		WHERE subsite_id = $1
		  AND status = 'REFUND_REQUESTED'
		  AND subsite_review_status = 'pending_subsite'
	`, subsiteID, service.SubsiteReviewStatusEscalatedToAdmin, reason)
	if err != nil {
		return 0, err
	}
	aff, _ := res.RowsAffected()
	return aff, nil
}
