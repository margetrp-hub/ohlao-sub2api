package service

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
)

// GameRow is deliberately narrower than the administrator usage projection.
// Email, prices, keys, balances and upstream identities never leave this boundary.
type GameRow struct {
	Rank                *int   `json:"rank"`
	UserID              int64  `json:"user_id"`
	Name                string `json:"name"`
	Tokens              int64  `json:"tokens"`
	Requests            int64  `json:"requests"`
	Mode                string `json:"mode"`
	Listed              bool   `json:"listed"`
	InTop               bool   `json:"in_top"`
	TopModel            string `json:"top_model,omitempty"`
	FavoriteVIPID       string `json:"favorite_vip_id,omitempty"`
	FavoriteModelFamily string `json:"favorite_model_family,omitempty"`
}

type GameSnapshot struct {
	Source                string    `json:"source"`
	Period                string    `json:"period"`
	GeneratedAt           time.Time `json:"generated_at"`
	TotalTokens           int64     `json:"total_tokens"`
	ActiveTopUsers        int       `json:"active_top_users"`
	Top10ThresholdTokens  int64     `json:"top10_threshold_tokens"`
	StationTopModel       string    `json:"station_top_model,omitempty"`
	StationFavoriteVIPID  string    `json:"station_favorite_vip_id,omitempty"`
	StationFavoriteFamily string    `json:"station_favorite_family,omitempty"`
	Users                 []GameRow `json:"users"`
	CurrentUser           GameRow   `json:"current_user"`
}

type gameUsageReader interface {
	GetUserUsageTrend(context.Context, time.Time, time.Time, string, int, string) ([]usagestats.UserUsageTrendPoint, error)
	GetGlobalStats(context.Context, time.Time, time.Time) (*usagestats.UsageStats, error)
}

type GameService struct {
	usage *UsageService
	repo  gameUsageReader
	mu    sync.Mutex
	cache map[string]GameSnapshot
	now   func() time.Time
}

func NewGameService(usage *UsageService) *GameService {
	return &GameService{usage: usage, repo: usage.usageRepo, cache: make(map[string]GameSnapshot), now: time.Now}
}

func gameRange(period string, now time.Time) (time.Time, string) {
	days := 7
	switch period {
	case "today":
		days = 1
	case "month":
		days = 30
	default:
		period = "week"
	}
	local := now.In(time.FixedZone("Asia/Shanghai", 8*60*60))
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, local.Location()).AddDate(0, 0, 1-days), period
}

func GameDisplayName(name string, id int64) string {
	return gameName(name, id)
}

func gameName(name string, id int64) string {
	// Emails are never useful as a public game identity (including their domains).
	if name == "" || strings.Contains(name, "@") {
		return fmt.Sprintf("玩家 %d", id)
	}
	r := []rune(strings.TrimSpace(name))
	if len(r) > 2 {
		r = r[:2]
	}
	return string(r) + "***"
}

func gameCacheKey(period string, subsiteID *int64) string {
	if subsiteID != nil && *subsiteID > 0 {
		return fmt.Sprintf("%s:subsite:%d", period, *subsiteID)
	}
	return period
}

func (s *GameService) subsiteUsageSnapshot(ctx context.Context, subsiteID int64, start, now time.Time) (rows []usagestats.UserUsageTrendPoint, totalTokens int64, activeRows []usagestats.UserUsageTrendPoint, err error) {
	if s == nil || s.usage == nil || s.usage.entClient == nil {
		return nil, 0, nil, fmt.Errorf("subsite ranking storage unavailable")
	}
	totRows, err := s.usage.entClient.QueryContext(ctx, `
		SELECT COALESCE(SUM(u.input_tokens + u.output_tokens + u.cache_creation_tokens + u.cache_read_tokens), 0)
		FROM usage_logs u
		JOIN users us ON us.id = u.user_id
		WHERE us.subsite_id = $1 AND us.deleted_at IS NULL
		  AND u.created_at >= $2 AND u.created_at < $3
	`, subsiteID, start, now)
	if err != nil {
		return nil, 0, nil, err
	}
	if totRows.Next() {
		if scanErr := totRows.Scan(&totalTokens); scanErr != nil {
			_ = totRows.Close()
			return nil, 0, nil, scanErr
		}
	}
	if err := totRows.Err(); err != nil {
		_ = totRows.Close()
		return nil, 0, nil, err
	}
	_ = totRows.Close()

	topQ, err := s.usage.entClient.QueryContext(ctx, `
		SELECT u.user_id, COALESCE(us.username, ''), COUNT(*),
		       COALESCE(SUM(u.input_tokens + u.output_tokens + u.cache_creation_tokens + u.cache_read_tokens), 0) AS tokens
		FROM usage_logs u
		JOIN users us ON u.user_id = us.id
		WHERE us.subsite_id = $1 AND us.deleted_at IS NULL
		  AND u.created_at >= $2 AND u.created_at < $3
		GROUP BY u.user_id, us.username
		ORDER BY tokens DESC, u.user_id ASC
		LIMIT 10
	`, subsiteID, start, now)
	if err != nil {
		return nil, 0, nil, err
	}
	defer func() { _ = topQ.Close() }()
	for topQ.Next() {
		var p usagestats.UserUsageTrendPoint
		if err := topQ.Scan(&p.UserID, &p.Username, &p.Requests, &p.Tokens); err != nil {
			return nil, 0, nil, err
		}
		rows = append(rows, p)
	}
	if err := topQ.Err(); err != nil {
		return nil, 0, nil, err
	}

	actQ, err := s.usage.entClient.QueryContext(ctx, `
		SELECT u.user_id, COALESCE(SUM(u.input_tokens + u.output_tokens + u.cache_creation_tokens + u.cache_read_tokens), 0) AS tokens
		FROM usage_logs u
		JOIN users us ON us.id = u.user_id
		WHERE us.subsite_id = $1 AND us.deleted_at IS NULL
		  AND u.created_at >= $2 AND u.created_at < $3
		GROUP BY u.user_id
		ORDER BY tokens DESC
		LIMIT 50
	`, subsiteID, now.Add(-20*time.Minute), now)
	if err != nil {
		return nil, 0, nil, err
	}
	defer func() { _ = actQ.Close() }()
	for actQ.Next() {
		var p usagestats.UserUsageTrendPoint
		if err := actQ.Scan(&p.UserID, &p.Tokens); err != nil {
			return nil, 0, nil, err
		}
		activeRows = append(activeRows, p)
	}
	return rows, totalTokens, activeRows, actQ.Err()
}

func (s *GameService) boardForSite(ctx context.Context, period string, subsiteID *int64) (GameSnapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	start, period := gameRange(period, now)
	key := gameCacheKey(period, subsiteID)
	if cached, ok := s.cache[key]; ok && now.Sub(cached.GeneratedAt) < 15*time.Second && !cached.GeneratedAt.Before(start) {
		return cached, nil
	}
	var rows []usagestats.UserUsageTrendPoint
	var active []usagestats.UserUsageTrendPoint
	var totalTokens int64
	if subsiteID != nil && *subsiteID > 0 {
		var err error
		rows, totalTokens, active, err = s.subsiteUsageSnapshot(ctx, *subsiteID, start, now)
		if err != nil {
			return GameSnapshot{}, err
		}
	} else {
		var err error
		rows, err = s.repo.GetUserUsageTrend(ctx, start, now, "day", 10, "tokens")
		if err != nil {
			return GameSnapshot{}, err
		}
		totals, err := s.repo.GetGlobalStats(ctx, start, now)
		if err != nil {
			return GameSnapshot{}, err
		}
		totalTokens = totals.TotalTokens
		active, err = s.repo.GetUserUsageTrend(ctx, now.Add(-20*time.Minute), now, "day", 50, "tokens")
		if err != nil {
			return GameSnapshot{}, err
		}
	}
	recent := make(map[int64]int64)
	for _, row := range active {
		recent[row.UserID] += row.Tokens
	}
	users := make(map[int64]GameRow)
	for _, row := range rows {
		user := users[row.UserID]
		user.UserID, user.Name = row.UserID, gameName(row.Username, row.UserID)
		user.Tokens += row.Tokens
		user.Requests += row.Requests
		users[row.UserID] = user
	}
	result := GameSnapshot{Source: "sub2api", Period: period, GeneratedAt: now, TotalTokens: totalTokens, Users: make([]GameRow, 0, len(users))}
	if topModel := s.queryTopModel(ctx, 0, subsiteID, start, now); topModel != "" {
		vipID, family := MapModelToSquadVIP(topModel)
		result.StationTopModel = topModel
		result.StationFavoriteVIPID = vipID
		result.StationFavoriteFamily = family
	}
	for _, user := range users {
		if user.Tokens > 0 {
			result.Users = append(result.Users, user)
		}
	}
	sort.Slice(result.Users, func(i, j int) bool {
		if result.Users[i].Tokens == result.Users[j].Tokens {
			return result.Users[i].UserID < result.Users[j].UserID
		}
		return result.Users[i].Tokens > result.Users[j].Tokens
	})
	for i := range result.Users {
		row := &result.Users[i]
		rank := i + 1
		row.Rank, row.Listed, row.InTop, row.Mode = &rank, true, true, "sleep"
		if recent[row.UserID] > 0 {
			row.Mode = "game"
			result.ActiveTopUsers++
		}
		if recent[row.UserID] >= 30000 {
			row.Mode = "work"
		}
	}
	s.cache[key] = result
	return result, nil
}

func (s *GameService) Snapshot(ctx context.Context, userID int64, period string, limit int) (GameSnapshot, error) {
	return s.SnapshotForSite(ctx, userID, nil, period, limit)
}

func (s *GameService) SnapshotForSite(ctx context.Context, userID int64, subsiteID *int64, period string, limit int) (GameSnapshot, error) {
	result, err := s.boardForSite(ctx, period, subsiteID)
	if err != nil {
		return GameSnapshot{}, err
	}
	// Copy before tailoring: a user's current row must never enter the shared cache.
	result.Users = append([]GameRow{}, result.Users...)
	if userID > 0 {
		result.CurrentUser = GameRow{UserID: userID, Name: gameName("", userID), Mode: "sleep"}
		for _, row := range result.Users {
			if row.UserID == userID {
				result.CurrentUser = row
				break
			}
		}
		start, _ := gameRange(result.Period, result.GeneratedAt)
		if !result.CurrentUser.Listed {
			stats, err := s.usage.GetStatsByUser(ctx, userID, start, result.GeneratedAt)
			if err != nil {
				return GameSnapshot{}, err
			}
			result.CurrentUser.Tokens, result.CurrentUser.Requests = stats.TotalTokens, stats.TotalRequests
		}
		if topModel := s.queryTopModel(ctx, userID, subsiteID, start, result.GeneratedAt); topModel != "" {
			vipID, family := MapModelToSquadVIP(topModel)
			result.CurrentUser.TopModel = topModel
			result.CurrentUser.FavoriteVIPID = vipID
			result.CurrentUser.FavoriteModelFamily = family
		}
	} else {
		result.CurrentUser = GameRow{Mode: "sleep"}
	}
	if limit < len(result.Users) {
		result.Users = result.Users[:limit]
	}
	result.CurrentUser.InTop = result.CurrentUser.Rank != nil && *result.CurrentUser.Rank <= limit
	if len(result.Users) >= 10 {
		result.Top10ThresholdTokens = result.Users[9].Tokens
	} else if len(result.Users) > 0 {
		result.Top10ThresholdTokens = 1
	}
	result.ActiveTopUsers = 0
	for _, row := range result.Users {
		if row.Mode != "sleep" {
			result.ActiveTopUsers++
		}
	}
	return result, nil
}

// WeeklyTotalTokens returns authoritative station-wide weekly tokens from the cached board.
func (s *GameService) WeeklyTotalTokens(ctx context.Context, subsiteID *int64) int64 {
	if s == nil {
		return 0
	}
	board, err := s.boardForSite(ctx, "week", subsiteID)
	if err != nil {
		return 0
	}
	return board.TotalTokens
}

func (s *GameService) queryTopModel(ctx context.Context, userID int64, subsiteID *int64, start, end time.Time) string {
	if s == nil || s.usage == nil || s.usage.entClient == nil {
		return ""
	}
	var q string
	var args []any
	switch {
	case userID > 0:
		q = `
			SELECT u.model
			FROM usage_logs u
			WHERE u.user_id = $1 AND u.created_at >= $2 AND u.created_at < $3 AND u.model <> ''
			GROUP BY u.model
			ORDER BY COALESCE(SUM(u.input_tokens + u.output_tokens + u.cache_creation_tokens + u.cache_read_tokens), 0) DESC
			LIMIT 1`
		args = []any{userID, start, end}
	case subsiteID != nil && *subsiteID > 0:
		q = `
			SELECT u.model
			FROM usage_logs u
			JOIN users us ON us.id = u.user_id
			WHERE us.subsite_id = $1 AND us.deleted_at IS NULL
			  AND u.created_at >= $2 AND u.created_at < $3 AND u.model <> ''
			GROUP BY u.model
			ORDER BY COALESCE(SUM(u.input_tokens + u.output_tokens + u.cache_creation_tokens + u.cache_read_tokens), 0) DESC
			LIMIT 1`
		args = []any{*subsiteID, start, end}
	default:
		q = `
			SELECT u.model
			FROM usage_logs u
			WHERE u.created_at >= $1 AND u.created_at < $2 AND u.model <> ''
			GROUP BY u.model
			ORDER BY COALESCE(SUM(u.input_tokens + u.output_tokens + u.cache_creation_tokens + u.cache_read_tokens), 0) DESC
			LIMIT 1`
		args = []any{start, end}
	}
	var model string
	if err := pointsOne(ctx, s.usage.entClient, q, args, &model); err != nil {
		return ""
	}
	return strings.TrimSpace(model)
}
