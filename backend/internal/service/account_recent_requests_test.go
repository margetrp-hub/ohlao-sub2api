package service

import (
	"context"
	"encoding/json"
	"errors"
	sqlmock "github.com/DATA-DOG/go-sqlmock"
	"github.com/stretchr/testify/require"
	"regexp"
	"testing"
	"time"
)

func TestAccountRecentRequestsCoverageFailureAndRecovery(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	svc := NewAccountHealthService(db, nil, nil)
	svc.telemetrySince = time.Now().Add(-time.Hour)
	now := time.Now()
	raw, _ := json.Marshal([]AccountRecentRequest{{ID: "one", Outcome: "success", CreatedAt: now}, {ID: "two", Outcome: "unknown", Reason: "ws_outcome_unlinked", CreatedAt: now}})
	resultRows := func() *sqlmock.Rows { return sqlmock.NewRows([]string{"id", "items"}).AddRow(7, raw) }
	mock.ExpectQuery(regexp.QuoteMeta(accountRecentRequestsSQL)).WillReturnRows(resultRows())
	result, err := svc.RecentRequests(context.Background(), []int64{7})
	require.NoError(t, err)
	require.Equal(t, "success", result.Items[7][0].Outcome)
	require.Equal(t, "unknown", result.Items[7][1].Outcome)
	svc.opsEnabled = false
	mock.ExpectQuery(regexp.QuoteMeta(accountRecentRequestsSQL)).WillReturnRows(resultRows())
	result, err = svc.RecentRequests(context.Background(), []int64{7})
	require.NoError(t, err)
	require.Equal(t, "unknown", result.Items[7][0].Outcome)
	require.Equal(t, "telemetry_incomplete", result.Items[7][0].Reason)
	mock.ExpectQuery(regexp.QuoteMeta(accountRecentRequestsSQL)).WillReturnError(errors.New("offline"))
	_, err = svc.RecentRequests(context.Background(), []int64{7})
	require.Error(t, err)
	mock.ExpectQuery(regexp.QuoteMeta(accountRecentRequestsSQL)).WillReturnRows(sqlmock.NewRows([]string{"id", "items"}).AddRow(7, []byte("[]")))
	result, err = svc.RecentRequests(context.Background(), []int64{7})
	require.NoError(t, err)
	require.Empty(t, result.Items[7])
	_, err = svc.RecentRequests(context.Background(), nil)
	require.Error(t, err)
	_, err = svc.RecentRequests(context.Background(), []int64{-1})
	require.Error(t, err)
	require.NoError(t, mock.ExpectationsWereMet())
}
