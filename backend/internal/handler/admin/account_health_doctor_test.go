package admin

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestAccountHealthHandler_AntiBanDoctor(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	cols := []string{
		"id", "name", "platform", "type", "status", "schedulable",
		"proxy_id", "proxy_name", "proxy_host", "proxy_port",
		"temp_unschedulable_until", "extra",
	}
	rows := sqlmock.NewRows(cols).
		AddRow(1, "claude-1", "anthropic", "oauth", "active", true, int64(2), "us-1", "192.0.2.2", int64(8080), nil, `{"enable_tls_fingerprint":true}`)
	mock.ExpectQuery(`FROM accounts a`).WillReturnRows(rows)
	mock.ExpectQuery(`SELECT COUNT\(\*\) FROM groups`).WithArgs(service.StatusActive).WillReturnRows(sqlmock.NewRows([]string{"count"}).AddRow(1))

	svc := service.NewAccountHealthService(db, nil, nil)
	h := NewAccountHealthHandler(svc)

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/api/v1/admin/account-health/anti-ban-doctor", h.AntiBanDoctor)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/account-health/anti-ban-doctor", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	require.Equal(t, http.StatusOK, rec.Code)

	var body struct {
		Data service.AntiBanDoctorReport `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, 100, body.Data.Score)
	require.Equal(t, "excellent", body.Data.Grade)
	require.Len(t, body.Data.Checks, 5)
	require.NoError(t, mock.ExpectationsWereMet())
}
