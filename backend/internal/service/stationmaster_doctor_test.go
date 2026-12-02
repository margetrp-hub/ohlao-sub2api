package service

import (
	"context"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/stretchr/testify/require"
)

func TestStationmasterDoctor_DetectsNoProxyHighDensityAndMissingTLS(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	svc := NewAccountHealthService(db, nil, nil)
	cols := []string{
		"id", "name", "platform", "type", "status", "schedulable",
		"proxy_id", "proxy_name", "proxy_host", "proxy_port",
		"temp_unschedulable_until", "extra",
	}

	rows := sqlmock.NewRows(cols).
		// 1. 直连未绑代理、未开 TLS 的 Claude OAuth
		AddRow(1, "claude-direct", "anthropic", "oauth", "active", true, nil, "", "", nil, nil, `{}`).
		// 2..7. 同一代理绑了 6 个 OpenAI OAuth（触发 critical >5）
		AddRow(2, "codex-1", "openai", "oauth", "active", true, int64(9), "us-res-1", "198.51.100.1", int64(8080), nil, `{}`).
		AddRow(3, "codex-2", "openai", "oauth", "active", true, int64(9), "us-res-1", "198.51.100.1", int64(8080), nil, `{}`).
		AddRow(4, "codex-3", "openai", "oauth", "active", true, int64(9), "us-res-1", "198.51.100.1", int64(8080), nil, `{}`).
		AddRow(5, "codex-4", "openai", "oauth", "active", true, int64(9), "us-res-1", "198.51.100.1", int64(8080), nil, `{}`).
		AddRow(6, "codex-5", "openai", "oauth", "active", true, int64(9), "us-res-1", "198.51.100.1", int64(8080), nil, `{}`).
		AddRow(7, "codex-6", "openai", "oauth", "active", true, int64(9), "us-res-1", "198.51.100.1", int64(8080), nil, `{}`).
		// 8. 异常状态账号
		AddRow(8, "claude-dead", "anthropic", "oauth", "error", false, int64(10), "us-res-2", "198.51.100.2", int64(8080), time.Now().Add(time.Hour), `{"enable_tls_fingerprint":true}`)

	mock.ExpectQuery(`FROM accounts a`).WillReturnRows(rows)
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM groups`).WithArgs(StatusActive).WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(2))

	report, err := svc.RunAntiBanDoctor(context.Background())
	require.NoError(t, err)
	require.NotNil(t, report)
	require.Equal(t, 7, report.Summary.TotalActiveAccounts)
	require.Equal(t, 1, report.Summary.OAuthWithoutProxyCount)
	require.Equal(t, 1, report.Summary.HighDensityProxyCount)
	require.Equal(t, 1, report.Summary.OAuthWithoutTLSCount)
	require.Equal(t, 1, report.Summary.ErrorAccountsCount)
	require.Equal(t, 2, report.Summary.ActiveGroupsCount)
	require.Equal(t, "critical", report.Grade)
	require.Less(t, report.Score, 50)
	require.Len(t, report.Checks, 5)
	require.NoError(t, mock.ExpectationsWereMet())
}

func TestStationmasterDoctor_HealthyPoolScores100(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	svc := NewAccountHealthService(db, nil, nil)
	cols := []string{
		"id", "name", "platform", "type", "status", "schedulable",
		"proxy_id", "proxy_name", "proxy_host", "proxy_port",
		"temp_unschedulable_until", "extra",
	}

	rows := sqlmock.NewRows(cols).
		AddRow(1, "claude-ok", "anthropic", "oauth", "active", true, int64(5), "isp-1", "192.0.2.5", int64(1080), nil, `{"enable_tls_fingerprint":true}`).
		AddRow(2, "codex-ok", "openai", "oauth", "active", true, int64(5), "isp-1", "192.0.2.5", int64(1080), nil, `{}`)

	mock.ExpectQuery(`FROM accounts a`).WillReturnRows(rows)
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM groups`).WithArgs(StatusActive).WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))

	report, err := svc.RunAntiBanDoctor(context.Background())
	require.NoError(t, err)
	require.Equal(t, 100, report.Score)
	require.Equal(t, "excellent", report.Grade)
	for _, c := range report.Checks {
		require.Equal(t, "pass", c.Severity, "check %s should pass", c.ID)
	}
	require.NoError(t, mock.ExpectationsWereMet())
}
