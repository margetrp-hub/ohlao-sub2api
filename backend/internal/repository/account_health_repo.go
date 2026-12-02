package repository

import (
	"context"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// The exact cooldown CAS and outbox insert commit in one SQL statement. A
// concurrent limit/refresh writer wins without having its cooldown overwritten.
func (r *accountRepository) SetHealthIsolation(ctx context.Context, id int64, expected service.AccountHealthCooldown, until time.Time, reason string) (bool, error) {
	if !strings.HasPrefix(reason, "health:") {
		return false, service.ErrAccountHealthConflict
	}
	result, err := r.sql.ExecContext(ctx, `
WITH updated AS (
  UPDATE accounts
  SET temp_unschedulable_until = $1, temp_unschedulable_reason = $2, updated_at = NOW()
  WHERE id = $3 AND deleted_at IS NULL
    AND temp_unschedulable_until IS NOT DISTINCT FROM $4
    AND temp_unschedulable_reason IS NOT DISTINCT FROM $5
    AND (temp_unschedulable_until IS NULL OR temp_unschedulable_until <= NOW()
         OR temp_unschedulable_reason LIKE 'health:%')
  RETURNING id
)
INSERT INTO scheduler_outbox (event_type, account_id, group_id, payload)
SELECT $6, id, NULL, NULL FROM updated`, until, reason, id, expected.Until, expected.Reason, service.SchedulerOutboxEventAccountChanged)
	if err != nil {
		return false, err
	}
	count, err := result.RowsAffected()
	if err != nil || count == 0 {
		return false, err
	}
	r.syncSchedulerAccountSnapshotDetached(ctx, id)
	return true, nil
}

func (r *accountRepository) ClearHealthIsolation(ctx context.Context, id int64, expected service.AccountHealthCooldown) (bool, error) {
	if expected.Reason == nil || !strings.HasPrefix(*expected.Reason, "health:") {
		return false, service.ErrAccountHealthConflict
	}
	result, err := r.sql.ExecContext(ctx, `
WITH updated AS (
  UPDATE accounts
  SET temp_unschedulable_until = NULL, temp_unschedulable_reason = NULL, updated_at = NOW()
  WHERE id = $1 AND deleted_at IS NULL
    AND temp_unschedulable_until IS NOT DISTINCT FROM $2
    AND temp_unschedulable_reason IS NOT DISTINCT FROM $3
    AND temp_unschedulable_reason LIKE 'health:%'
  RETURNING id
)
INSERT INTO scheduler_outbox (event_type, account_id, group_id, payload)
SELECT $4, id, NULL, NULL FROM updated`, id, expected.Until, expected.Reason, service.SchedulerOutboxEventAccountChanged)
	if err != nil {
		return false, err
	}
	count, err := result.RowsAffected()
	if err != nil || count == 0 {
		return false, err
	}
	r.syncSchedulerAccountSnapshotDetached(ctx, id)
	return true, nil
}

var _ service.AccountHealthAccountStore = (*accountRepository)(nil)
