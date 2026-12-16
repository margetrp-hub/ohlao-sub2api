package repository

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestDashboardFundingModeColumnNames guards against the production regression
// where raw SQL queries referenced non-existent g.subsite_funding_mode instead
// of groups.self_operated_funding_mode (created in migration 278), which
// silently aborted dashboard hourly/daily aggregation and left admin today
// stats frozen at zero.
func TestDashboardFundingModeColumnNames(t *testing.T) {
	files := []string{
		"dashboard_aggregation_repo.go",
		"usage_log_repo_dashboard.go",
		"subsite_refund_reclaim_repo.go",
		filepath.Join("..", "service", "payment_subsite_refund.go"),
	}
	for _, rel := range files {
		raw, err := os.ReadFile(rel)
		if err != nil {
			t.Fatalf("read %s: %v", rel, err)
		}
		src := string(raw)
		if strings.Contains(src, "subsite_funding_mode") {
			t.Errorf("%s references nonexistent column subsite_funding_mode; must use self_operated_funding_mode", rel)
		}
		if !strings.Contains(src, "self_operated_funding_mode") {
			t.Errorf("%s expected to filter bonus_only via self_operated_funding_mode", rel)
		}
	}
}
