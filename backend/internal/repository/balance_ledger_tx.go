package repository

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
)

// balanceLedgerAdjustmentType 复用余额历史里的「管理员调整」类型，用户侧可见 notes，
// 用于记录企业团队/分站开通费的扣款与退款，保证用户余额流水可对账。
const balanceLedgerAdjustmentType = "admin_balance"

// insertBalanceLedgerTx 在同一事务内写入一条已生效的余额流水（amount 为负表示扣款）。
func insertBalanceLedgerTx(ctx context.Context, tx *sql.Tx, userID int64, amount float64, notes string) error {
	if tx == nil || userID <= 0 || amount == 0 {
		return nil
	}
	buf := make([]byte, 14)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Errorf("generate ledger code: %w", err)
	}
	code := "FEE-" + strings.ToUpper(hex.EncodeToString(buf))
	now := time.Now().UTC()
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO redeem_codes (code, type, value, status, used_by, used_at, notes, created_at)
		VALUES ($1, $2, $3, 'used', $4, $5, $6, $5)
	`, code, balanceLedgerAdjustmentType, amount, userID, now, notes); err != nil {
		return fmt.Errorf("insert balance ledger: %w", err)
	}
	return nil
}
