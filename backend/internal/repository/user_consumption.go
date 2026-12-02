package repository

import (
	"context"
	"database/sql"
)

// The caller owns the billing transaction. A failure here rolls the charge and
// its dedup claim back together, allowing the existing billing retry to recover.
func recordUserConsumption(ctx context.Context, tx *sql.Tx, userID, keyID int64, requestID string, amount float64) error {
	_, err := tx.ExecContext(ctx, `SELECT ohlao_record_consumption($1, $2, $3, $4, NOW(), 'billing')`, userID, keyID, requestID, amount)
	return err
}
