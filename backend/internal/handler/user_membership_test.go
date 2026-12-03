package handler

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestMembershipUsesAuthenticatedOwner(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	h := NewUsageHandler(service.NewUsageService(nil, nil, client, nil), nil, nil, nil, nil)
	for _, authenticated := range []bool{false, true} {
		r := gin.New()
		if authenticated {
			r.Use(func(c *gin.Context) { c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42}) })
			mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(42)).WillReturnRows(sqlmock.NewRows([]string{"amount", "complete", "since", "now", "tiers"}).AddRow(500, false, time.Now(), time.Now(), ""))
		}
		r.GET("/user/membership", h.Membership)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/user/membership?user_id=99", nil))
		if authenticated {
			require.Equal(t, 200, w.Code)
			require.Contains(t, w.Body.String(), `"total_consumption":500`)
		} else {
			require.Equal(t, 401, w.Code)
		}
	}
	require.NoError(t, mock.ExpectationsWereMet())
}
