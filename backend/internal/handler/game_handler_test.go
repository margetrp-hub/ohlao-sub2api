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
	r.GET("/lottery/state", h.LotteryState)
	r.POST("/lottery/draw", h.LotteryDraw)
	r.GET("/lottery/history", h.LotteryHistory)
	r.GET("/lottery/winners", h.LotteryWinners)
	r.GET("/engagement", h.Engagement)
	r.POST("/engagement/practice", h.SubmitPracticeScore)
	r.POST("/engagement/boss-egg", h.ClaimBossEgg)
	r.POST("/engagement/kudos", h.SendKudos)
	r.POST("/points/redeem", h.RedeemPoints)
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

type gameLotteryStub struct {
	drawCount int
	subsiteID *int64
}

func (s *gameLotteryStub) GetLotteryState(_ context.Context, userID int64, subsiteID *int64) (*service.LotteryStateView, error) {
	s.subsiteID = subsiteID
	return &service.LotteryStateView{Enabled: true, Available: true, Points: 500, CostPoints: 100, FiveDrawCostPoints: 480}, nil
}

func (s *gameLotteryStub) DrawLottery(_ context.Context, userID int64, subsiteID *int64, count int) (*service.LotteryDrawResponse, error) {
	s.drawCount = count
	s.subsiteID = subsiteID
	return &service.LotteryDrawResponse{DrawID: "draw-1", DrawCount: count, CostPoints: 100, GrantStatus: "committed"}, nil
}

func (s *gameLotteryStub) ListLotteryDraws(_ context.Context, userIDFilter *int64, limit, offset int) (*service.LotteryDrawsAdminView, error) {
	return &service.LotteryDrawsAdminView{Items: []service.LotteryDrawRecord{}}, nil
}

type gameSettingRepoStub struct {
	service.SettingRepository
	values map[string]string
}

func (r *gameSettingRepoStub) GetValue(_ context.Context, key string) (string, error) {
	return r.values[key], nil
}

func TestGameLotteryAndFeatureGate(t *testing.T) {
	lot := &gameLotteryStub{}
	h := &GameHandler{ranking: &gameSnapshotStub{}, points: &gamePointsStub{}, lottery: lot}
	h.SetSettingService(service.NewSettingService(&gameSettingRepoStub{values: map[string]string{
		service.SettingKeyGameEnabled: "false",
	}}, nil))
	r := gameTestRouter(h, true)
	require.Equal(t, 403, gameCall(r, "GET", "/ranking", "", "").Code)
	require.Equal(t, 403, gameCall(r, "GET", "/lottery/state", "", "").Code)

	h.SetSettingService(service.NewSettingService(&gameSettingRepoStub{values: map[string]string{
		service.SettingKeyGameEnabled: "true",
	}}, nil))
	require.Equal(t, 200, gameCall(r, "GET", "/lottery/state", "", "").Code)
	require.Equal(t, 403, gameCall(r, "POST", "/lottery/draw", `{"count":1}`, "https://evil.invalid").Code)
	require.Equal(t, 400, gameCall(r, "POST", "/lottery/draw", `{"count":1,"hack":true}`, "http://example.com").Code)

	w := gameCall(r, "POST", "/lottery/draw", `{"count":5}`, "http://example.com")
	require.Equal(t, 200, w.Code)
	require.Equal(t, 5, lot.drawCount)
	require.Equal(t, 200, gameCall(r, "GET", "/lottery/history", "", "").Code)
	require.Equal(t, 200, gameCall(r, "GET", "/lottery/winners", "", "").Code)
}

type gameEngagementStub struct {
	score int
	hits  int
	kudos int64
	item  string
}

func (s *gameEngagementStub) GetGameEngagement(_ context.Context, _ int64, _ *int64) (*service.GameEngagementView, error) {
	return &service.GameEngagementView{Day: "2026-12-05", TotalQuestCount: 5}, nil
}
func (s *gameEngagementStub) SubmitPracticeScore(_ context.Context, _ int64, _ *int64, score int) (*service.QuestActionResponse, error) {
	s.score = score
	return &service.QuestActionResponse{AwardedPoints: 8, Balance: 108}, nil
}
func (s *gameEngagementStub) ClaimBossPokeEasterEgg(_ context.Context, _ int64, _ *int64, hits int) (*service.QuestActionResponse, error) {
	s.hits = hits
	return &service.QuestActionResponse{AwardedPoints: 3, Balance: 111}, nil
}
func (s *gameEngagementStub) SendStationKudos(_ context.Context, _ int64, _ *int64, targetUserID int64) (*service.QuestActionResponse, error) {
	s.kudos = targetUserID
	return &service.QuestActionResponse{AwardedPoints: 2, TargetKudos: 5, Balance: 113}, nil
}
func (s *gameEngagementStub) RedeemPointsForBalance(_ context.Context, _ int64, _ *int64, itemID string) (*service.PointsRedeemResponse, error) {
	s.item = itemID
	return &service.PointsRedeemResponse{RedeemID: "rd-1", ItemID: itemID, CostPoints: 500, RewardUSD: 0.5, BalanceDelta: 0.5, Points: 500}, nil
}

func TestGameEngagementAndRedeemEndpoints(t *testing.T) {
	eng := &gameEngagementStub{}
	h := &GameHandler{ranking: &gameSnapshotStub{}, points: &gamePointsStub{}, lottery: &gameLotteryStub{}, engagement: eng}
	r := gameTestRouter(h, true)

	require.Equal(t, 200, gameCall(r, "GET", "/engagement", "", "").Code)
	require.Equal(t, 403, gameCall(r, "POST", "/engagement/practice", `{"score":600}`, "https://evil.invalid").Code)

	require.Equal(t, 200, gameCall(r, "POST", "/engagement/practice", `{"score":650}`, "http://example.com").Code)
	require.Equal(t, 650, eng.score)

	require.Equal(t, 200, gameCall(r, "POST", "/engagement/boss-egg", `{"hits":10}`, "http://example.com").Code)
	require.Equal(t, 10, eng.hits)

	require.Equal(t, 200, gameCall(r, "POST", "/engagement/kudos", `{"target_user_id":99}`, "http://example.com").Code)
	require.Equal(t, int64(99), eng.kudos)

	w := gameCall(r, "POST", "/points/redeem", `{"item_id":"redeem-050"}`, "http://example.com")
	require.Equal(t, 200, w.Code)
	require.Equal(t, "redeem-050", eng.item)
	require.Contains(t, w.Body.String(), `"balanceDelta":0.5`)
}
