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
	Rank     *int   `json:"rank"`
	UserID   int64  `json:"user_id"`
	Name     string `json:"name"`
	Tokens   int64  `json:"tokens"`
	Requests int64  `json:"requests"`
	Mode     string `json:"mode"`
	Listed   bool   `json:"listed"`
	InTop    bool   `json:"in_top"`
}

type GameSnapshot struct {
	Source         string    `json:"source"`
	Period         string    `json:"period"`
	GeneratedAt    time.Time `json:"generated_at"`
	TotalTokens    int64     `json:"total_tokens"`
	ActiveTopUsers int       `json:"active_top_users"`
	Users          []GameRow `json:"users"`
	CurrentUser    GameRow   `json:"current_user"`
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

func (s *GameService) board(ctx context.Context, period string) (GameSnapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	start, period := gameRange(period, now)
	if cached, ok := s.cache[period]; ok && now.Sub(cached.GeneratedAt) < 15*time.Second && !cached.GeneratedAt.Before(start) {
		return cached, nil
	}
	rows, err := s.repo.GetUserUsageTrend(ctx, start, now, "day", 10, "tokens")
	if err != nil {
		return GameSnapshot{}, err
	}
	totals, err := s.repo.GetGlobalStats(ctx, start, now)
	if err != nil {
		return GameSnapshot{}, err
	}
	active, err := s.repo.GetUserUsageTrend(ctx, now.Add(-20*time.Minute), now, "day", 50, "tokens")
	if err != nil {
		return GameSnapshot{}, err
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
	result := GameSnapshot{Source: "sub2api", Period: period, GeneratedAt: now, TotalTokens: totals.TotalTokens, Users: make([]GameRow, 0, len(users))}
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
	s.cache[period] = result
	return result, nil
}

func (s *GameService) Snapshot(ctx context.Context, userID int64, period string, limit int) (GameSnapshot, error) {
	result, err := s.board(ctx, period)
	if err != nil {
		return GameSnapshot{}, err
	}
	// Copy before tailoring: a user's current row must never enter the shared cache.
	result.Users = append([]GameRow{}, result.Users...)
	result.CurrentUser = GameRow{UserID: userID, Name: gameName("", userID), Mode: "sleep"}
	for _, row := range result.Users {
		if row.UserID == userID {
			result.CurrentUser = row
			break
		}
	}
	if !result.CurrentUser.Listed {
		start, _ := gameRange(result.Period, result.GeneratedAt)
		stats, err := s.usage.GetStatsByUser(ctx, userID, start, result.GeneratedAt)
		if err != nil {
			return GameSnapshot{}, err
		}
		result.CurrentUser.Tokens, result.CurrentUser.Requests = stats.TotalTokens, stats.TotalRequests
	}
	if limit < len(result.Users) {
		result.Users = result.Users[:limit]
	}
	result.CurrentUser.InTop = result.CurrentUser.Rank != nil && *result.CurrentUser.Rank <= limit
	result.ActiveTopUsers = 0
	for _, row := range result.Users {
		if row.Mode != "sleep" {
			result.ActiveTopUsers++
		}
	}
	return result, nil
}
