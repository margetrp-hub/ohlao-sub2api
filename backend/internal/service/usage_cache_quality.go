package service

import (
	"context"
	"errors"

	"github.com/Wei-Shaw/sub2api/internal/pkg/usagestats"
)

type CacheQualityRow struct {
	ID           int64   `json:"id"`
	Total        int64   `json:"total"`
	Tracked      int64   `json:"tracked"`
	Decisions    int64   `json:"decisions"`
	Hits         int64   `json:"hits"`
	Pairs        int64   `json:"pairs"`
	Switches     int64   `json:"switches"`
	BeforeRead   int64   `json:"before_read"`
	BeforeInput  int64   `json:"before_input"`
	AfterRead    int64   `json:"after_read"`
	AfterInput   int64   `json:"after_input"`
	UncachedCost float64 `json:"uncached_cost"`
}
type CacheQualityReport struct {
	Rows          []CacheQualityRow `json:"rows"`
	SampleLimited bool              `json:"sample_limited"`
}
type cacheQualityRepository interface {
	CacheQuality(context.Context, usagestats.UsageLogFilters, string) (CacheQualityReport, error)
}

func (s *UsageService) CacheQuality(ctx context.Context, f usagestats.UsageLogFilters, by string) (CacheQualityReport, error) {
	repo, ok := s.usageRepo.(cacheQualityRepository)
	if !ok {
		return CacheQualityReport{}, errors.New("cache quality read model unavailable")
	}
	return repo.CacheQuality(ctx, f, by)
}
