package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	sqlmock "github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

var _ service.GroupRateHistoryReader = (*groupRepository)(nil)

const groupRateHistoryQueryPattern = `FROM group_rate_history\s+WHERE group_id = ANY\(\$1\) AND changed_at >= \$2\s+ORDER BY group_id, changed_at, id\s+LIMIT \$3`

func TestListGroupRateChangesSinceMapsRows(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	since := time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)
	changedAt := time.Date(2026, 12, 28, 9, 0, 0, 0, time.UTC)
	mock.ExpectQuery(groupRateHistoryQueryPattern).
		WithArgs(sqlmock.AnyArg(), since, groupRateHistoryRowCap).
		WillReturnRows(sqlmock.NewRows([]string{"id", "group_id", "old_rate", "new_rate", "changed_at"}).
			AddRow(int64(10), int64(3), 0.06, 0.08, changedAt).
			AddRow(int64(11), int64(5), 1.0, 0.9, changedAt.Add(time.Minute)))

	repo := &groupRepository{sql: db}
	got, err := repo.ListGroupRateChangesSince(context.Background(), []int64{3, 5}, since)
	require.NoError(t, err)
	require.Equal(t, []service.GroupRateChange{
		{ID: 10, GroupID: 3, OldRate: 0.06, NewRate: 0.08, ChangedAt: changedAt},
		{ID: 11, GroupID: 5, OldRate: 1.0, NewRate: 0.9, ChangedAt: changedAt.Add(time.Minute)},
	}, got)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestListGroupRateChangesSinceHandlesEmptyAndErrors(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	repo := &groupRepository{sql: db}
	got, err := repo.ListGroupRateChangesSince(context.Background(), nil, time.Now())
	require.NoError(t, err)
	require.Empty(t, got)

	mock.ExpectQuery(groupRateHistoryQueryPattern).WillReturnError(errors.New("boom"))
	_, err = repo.ListGroupRateChangesSince(context.Background(), []int64{1}, time.Now())
	require.EqualError(t, err, "boom")
	require.NoError(t, mock.ExpectationsWereMet())
}
