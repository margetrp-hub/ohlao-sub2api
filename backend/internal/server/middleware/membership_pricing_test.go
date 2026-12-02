//go:build unit

package middleware

import (
	"context"
	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"errors"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"testing"
	"time"
)

func TestMembershipBothProtocolsSnapshotAndFailure(t *testing.T) {
	for _, google := range []bool{false, true} {
		for _, method := range []string{"GET", "POST"} {
			for _, failure := range []bool{false, true} {
				t.Run(time.Now().String(), func(t *testing.T) {
					db, mock, err := sqlmock.New()
					require.NoError(t, err)
					defer db.Close()
					usage := service.NewUsageService(nil, nil, dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db))), nil)
					cached := &service.APIKey{ID: 2, UserID: 7, Status: service.StatusActive, Key: "sk-test", User: &service.User{ID: 7, Status: service.StatusActive, Balance: 100, Role: service.RoleUser}}
					cfg := &config.Config{RunMode: config.RunModeStandard}
					api := service.NewAPIKeyService(&stubApiKeyRepo{getByKey: func(context.Context, string) (*service.APIKey, error) { return cached, nil }}, nil, nil, nil, nil, nil, cfg)
					if method == "POST" {
						q := mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(7))
						if failure {
							q.WillReturnError(errors.New("pricing unavailable"))
						} else {
							q.WillReturnRows(sqlmock.NewRows([]string{"total", "complete", "since", "now", "settings"}).AddRow(500, true, time.Now(), time.Now(), `[{"level":0,"name":"A","threshold":0,"discount":1},{"level":1,"name":"B","threshold":100,"discount":1},{"level":2,"name":"C","threshold":500,"discount":0.9},{"level":3,"name":"D","threshold":2000,"discount":0.9},{"level":4,"name":"E","threshold":5000,"discount":0.9},{"level":5,"name":"F","threshold":10000,"discount":0.9}]`))
						}
					}
					r := gin.New()
					if google {
						r.Use(APIKeyAuthWithSubscriptionGoogle(api, nil, cfg, usage))
					} else {
						r.Use(gin.HandlerFunc(NewAPIKeyAuthMiddlewareWithMembership(api, nil, cfg, usage)))
					}
					called := false
					r.Handle(method, "/t", func(c *gin.Context) {
						called = true
						k, ok := GetAPIKeyFromContext(c)
						require.True(t, ok)
						if method == "POST" {
							require.NotSame(t, cached, k)
							require.Equal(t, .9, k.Membership.Discount)
						} else {
							require.Nil(t, k.Membership)
						}
						c.Status(200)
					})
					req := httptest.NewRequest(method, "/t", nil)
					req.Header.Set("x-api-key", "sk-test")
					w := httptest.NewRecorder()
					r.ServeHTTP(w, req)
					if method == "POST" && failure {
						require.Equal(t, 503, w.Code)
						require.False(t, called)
					} else {
						require.Equal(t, 200, w.Code)
						require.True(t, called)
					}
					require.Nil(t, cached.Membership)
					require.NoError(t, mock.ExpectationsWereMet())
				})
			}
		}
	}
}
