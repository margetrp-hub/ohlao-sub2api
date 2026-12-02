package repository

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"testing"
	"time"
)

func TestAccountHealthCooldownMutationOwnsCASAndSchedulerOutbox(t *testing.T) {
	until, reason := time.Now().Add(time.Hour), "health:manual"
	expected := service.AccountHealthCooldown{Until: &until, Reason: &reason}
	for _, clear := range []bool{false, true} {
		exec := &recordingSQLExecutor{result: rowsAffectedResult(0)}
		repo := newAccountRepositoryWithSQL(nil, exec, nil)
		var changed bool
		var err error
		if clear {
			changed, err = repo.ClearHealthIsolation(context.Background(), 42, expected)
		} else {
			changed, err = repo.SetHealthIsolation(context.Background(), 42, expected, until, reason)
		}
		require.NoError(t, err)
		require.False(t, changed)
		require.Len(t, exec.execQueries, 1)
		query := normalizeSQLWhitespace(exec.execQueries[0])
		require.Contains(t, query, "WITH updated AS ( UPDATE accounts")
		require.Contains(t, query, "temp_unschedulable_until IS NOT DISTINCT FROM")
		require.Contains(t, query, "temp_unschedulable_reason IS NOT DISTINCT FROM")
		require.Contains(t, query, "temp_unschedulable_reason LIKE 'health:%'")
		require.Contains(t, query, "INSERT INTO scheduler_outbox")
		require.Contains(t, query, "FROM updated")
	}
}

func TestAccountHealthCannotClearAnotherControllersCooldown(t *testing.T) {
	exec := &recordingSQLExecutor{result: rowsAffectedResult(1)}
	repo := newAccountRepositoryWithSQL(nil, exec, nil)
	reason := "refresh:failed"
	changed, err := repo.ClearHealthIsolation(context.Background(), 1, service.AccountHealthCooldown{Reason: &reason})
	require.ErrorIs(t, err, service.ErrAccountHealthConflict)
	require.False(t, changed)
	require.Empty(t, exec.execQueries)
	changed, err = repo.SetHealthIsolation(context.Background(), 1, service.AccountHealthCooldown{}, time.Now(), "foreign:reason")
	require.ErrorIs(t, err, service.ErrAccountHealthConflict)
	require.False(t, changed)
	require.Empty(t, exec.execQueries)
}
