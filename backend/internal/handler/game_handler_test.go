package handler

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type gameSnapshotStub struct {
	userID int64
	fail   bool
}

func (s *gameSnapshotStub) Snapshot(_ context.Context, id int64, _ string, _ int) (service.GameSnapshot, error) {
	s.userID = id
	if s.fail {
		return service.GameSnapshot{}, fmt.Errorf("database unavailable")
	}
	return service.GameSnapshot{Source: "sub2api", Users: []service.GameRow{}, CurrentUser: service.GameRow{UserID: id}}, nil
}
func gameTestRouter(h *GameHandler, authenticated bool) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		if authenticated {
			c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 7})
		}
	})
	r.GET("/ranking", h.Ranking)
	r.GET("/points/:action", h.Points)
	r.POST("/points/:action", h.Points)
	return r
}
func gameCall(r http.Handler, method, path, body, origin string) *httptest.ResponseRecorder {
	q := httptest.NewRequest(method, path, strings.NewReader(body))
	q.Header.Set("Content-Type", "application/json")
	q.Header.Set("Origin", origin)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, q)
	return w
}
func TestGameRankingIdentityAndRecovery(t *testing.T) {
	s := &gameSnapshotStub{}
	h := &GameHandler{ranking: s}
	require.Equal(t, 401, gameCall(gameTestRouter(h, false), "GET", "/ranking", "", "").Code)
	r := gameTestRouter(h, true)
	require.Equal(t, 400, gameCall(r, "GET", "/ranking?limit=999", "", "").Code)
	s.fail = true
	require.Equal(t, 503, gameCall(r, "GET", "/ranking", "", "").Code)
	s.fail = false
	w := gameCall(r, "GET", "/ranking?user_id=999", "", "")
	require.Equal(t, 200, w.Code)
	require.Equal(t, int64(7), s.userID)
	require.Contains(t, w.Body.String(), `"users":[]`)
}

type gamePointsStub struct {
	calls     int
	userID    int64
	checked   bool
	loseReply bool
}

func (s *gamePointsStub) UserPoints(_ context.Context, id int64, action string, limit, offset int) (*service.PointsAccount, bool, error) {
	s.calls++
	s.userID = id
	awarded := false
	if action == "checkin" && !s.checked {
		s.checked = true
		awarded = true
	}
	if action == "checkin" && s.loseReply {
		s.loseReply = false
		return nil, false, fmt.Errorf("lost commit response")
	}
	a := &service.PointsAccount{AccountID: "acct-7", CheckedIn: s.checked, Entries: []service.PointsEntry{}, Limit: limit, Offset: offset}
	if s.checked {
		a.Balance = 10
	}
	return a, awarded, nil
}
func TestGamePointsIdentityAndUnknownRecovery(t *testing.T) {
	s := &gamePointsStub{loseReply: true}
	h := &GameHandler{points: s}
	r := gameTestRouter(h, true)
	require.Equal(t, 401, gameCall(gameTestRouter(h, false), "POST", "/points/checkin", "{}", "http://example.com").Code)
	require.Equal(t, 403, gameCall(r, "POST", "/points/account", "{}", "https://evil.invalid").Code)
	require.Equal(t, 400, gameCall(r, "POST", "/points/account", `{"senderRef":"999"}`, "http://example.com").Code)
	require.Equal(t, 400, gameCall(r, "GET", "/points/account?offset=-1", "", "").Code)
	require.Equal(t, 404, gameCall(r, "POST", "/points/arbitrary", "{}", "http://example.com").Code)
	require.Zero(t, s.calls)
	require.Equal(t, 200, gameCall(r, "POST", "/points/account", "{}", "http://example.com").Code)
	w := gameCall(r, "POST", "/points/checkin", "{}", "http://example.com")
	require.Equal(t, 503, w.Code)
	require.Contains(t, w.Body.String(), "points_unconfirmed")
	w = gameCall(r, "GET", "/points/account?user_id=999", "", "")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"balance":10`)
	require.Equal(t, int64(7), s.userID)
	w = gameCall(r, "POST", "/points/checkin", "{}", "http://example.com")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"awarded":false`)
}
