package service

import (
	"context"
	"math"
	"sort"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
)

const (
	// GroupRateChangeWindow is how long a base rate change stays visible.
	GroupRateChangeWindow = 48 * time.Hour
	// GroupNewWindow is how long a freshly created group is flagged as new.
	GroupNewWindow = 24 * time.Hour

	groupRateEpsilon = 5e-5
	groupRateScale   = 1e4
)

// GroupRateChange is one row of group_rate_history or subsite_group_rate_history.
type GroupRateChange struct {
	ID        int64
	GroupID   int64
	OldRate   float64
	NewRate   float64
	ChangedAt time.Time
}

// GroupRateHistoryReader reads main-site / self-operated group rate change history.
type GroupRateHistoryReader interface {
	ListGroupRateChangesSince(ctx context.Context, groupIDs []int64, since time.Time) ([]GroupRateChange, error)
}

// SubsiteGroupRateHistoryReader reads tenant-isolated subsite distributed group rate history.
type SubsiteGroupRateHistoryReader interface {
	ListSubsiteGroupRateChangesSince(ctx context.Context, subsiteID int64, groupIDs []int64, since time.Time) ([]GroupRateChange, error)
}

// GroupRateDirection says which way the rate moved.
type GroupRateDirection string

const (
	GroupRateUp   GroupRateDirection = "up"
	GroupRateDown GroupRateDirection = "down"
)

// GroupRecentRateChange describes the latest rate edit of a group inside 48h.
type GroupRecentRateChange struct {
	Direction    GroupRateDirection
	Delta        float64
	PreviousRate float64
	ChangedAt    time.Time
}

// GroupSignals are optional read-only presentation hints of one group for one viewer.
type GroupSignals struct {
	RecentRateChange *GroupRecentRateChange
	IsNew            bool
	LaunchedAt       time.Time
	LaunchRate       *float64
}

func (s GroupSignals) IsZero() bool {
	return s.RecentRateChange == nil && !s.IsNew
}

type GroupSignalOptions struct {
	PersonalRate       bool
	HistoryUnavailable bool
}

func roundGroupRate(v float64) float64 {
	return math.Round(v*groupRateScale) / groupRateScale
}

// ComputeGroupSignals derives the hints of one group.
func ComputeGroupSignals(group *Group, history []GroupRateChange, opts GroupSignalOptions, now time.Time) GroupSignals {
	var out GroupSignals
	if group == nil {
		return out
	}
	rows := groupRateRows(group.ID, history)

	if !group.CreatedAt.IsZero() && now.Sub(group.CreatedAt) < GroupNewWindow {
		out.IsNew = true
		out.LaunchedAt = group.CreatedAt
		if !opts.PersonalRate && !opts.HistoryUnavailable {
			rate := group.RateMultiplier
			if len(rows) > 0 {
				rate = rows[0].OldRate
			}
			out.LaunchRate = &rate
		}
	}

	if opts.PersonalRate || opts.HistoryUnavailable || len(rows) == 0 {
		return out
	}
	last := rows[len(rows)-1]
	if now.Sub(last.ChangedAt) >= GroupRateChangeWindow {
		return out
	}
	if math.Abs(last.NewRate-group.RateMultiplier) > groupRateEpsilon {
		return out
	}
	delta := roundGroupRate(last.NewRate - last.OldRate)
	if delta == 0 {
		return out
	}
	direction := GroupRateUp
	if delta < 0 {
		direction = GroupRateDown
	}
	out.RecentRateChange = &GroupRecentRateChange{
		Direction:    direction,
		Delta:        math.Abs(delta),
		PreviousRate: last.OldRate,
		ChangedAt:    last.ChangedAt,
	}
	return out
}

func groupRateRows(groupID int64, history []GroupRateChange) []GroupRateChange {
	rows := make([]GroupRateChange, 0, len(history))
	for _, row := range history {
		if row.GroupID == groupID {
			rows = append(rows, row)
		}
	}
	sort.SliceStable(rows, func(i, j int) bool {
		if !rows[i].ChangedAt.Equal(rows[j].ChangedAt) {
			return rows[i].ChangedAt.Before(rows[j].ChangedAt)
		}
		return rows[i].ID < rows[j].ID
	})
	return rows
}

// GetGroupSignals computes the read-only display hints of the given groups for one viewer.
// Main-site and subsite viewers are strictly tenant-isolated; subsite hints respect show_rate_change_hints.
func (s *APIKeyService) GetGroupSignals(ctx context.Context, userID int64, groups []Group, now time.Time) map[int64]GroupSignals {
	if s == nil || len(groups) == 0 {
		return nil
	}
	if s.subsiteService != nil {
		var subsiteID int64
		if userID > 0 {
			if sid, err := s.subsiteService.GetUserSubsiteID(ctx, userID); err == nil && sid > 0 {
				subsiteID = sid
			}
		}
		if subsiteID == 0 {
			if tenant, isSub := SubsiteTenantFromContext(ctx); isSub && tenant != nil && tenant.ID > 0 {
				subsiteID = tenant.ID
			}
		}
		if subsiteID > 0 {
			return s.getSubsiteGroupSignals(ctx, subsiteID, userID, groups, now)
		}
	}

	ids := make([]int64, 0, len(groups))
	for i := range groups {
		ids = append(ids, groups[i].ID)
	}

	personal, err := s.GetUserGroupRates(ctx, userID)
	personalUnknown := err != nil
	if personalUnknown {
		logger.LegacyPrintf("service.api_key", "[GroupSignals] load personal rates failed: user=%d err=%v", userID, err)
	}

	historyByGroup := make(map[int64][]GroupRateChange, len(groups))
	historyUnavailable := true
	if reader, ok := s.groupRepo.(GroupRateHistoryReader); ok {
		rows, readErr := reader.ListGroupRateChangesSince(ctx, ids, now.Add(-GroupRateChangeWindow))
		if readErr != nil {
			logger.LegacyPrintf("service.api_key", "[GroupSignals] load rate history failed: groups=%d err=%v", len(ids), readErr)
		} else {
			historyUnavailable = false
			for _, row := range rows {
				historyByGroup[row.GroupID] = append(historyByGroup[row.GroupID], row)
			}
		}
	}

	out := make(map[int64]GroupSignals, len(groups))
	for i := range groups {
		group := &groups[i]
		_, hasPersonal := personal[group.ID]
		signals := ComputeGroupSignals(group, historyByGroup[group.ID], GroupSignalOptions{
			PersonalRate:       personalUnknown || hasPersonal,
			HistoryUnavailable: historyUnavailable,
		}, now)
		if !signals.IsZero() {
			out[group.ID] = signals
		}
	}
	return out
}

func (s *APIKeyService) getSubsiteGroupSignals(
	ctx context.Context,
	subsiteID int64,
	userID int64,
	groups []Group,
	now time.Time,
) map[int64]GroupSignals {
	sub, err := s.subsiteService.GetSubsiteByIDCached(ctx, subsiteID)
	activeSubsite := err == nil && sub != nil && sub.Status == SubsiteStatusActive
	showHints := activeSubsite && sub.ShouldShowRateChangeHints()

	distIDs := make([]int64, 0, len(groups))
	selfOpIDs := make([]int64, 0, len(groups))
	selfOpSet := make(map[int64]struct{})
	for i := range groups {
		g := &groups[i]
		if g.SubsiteID != nil && *g.SubsiteID == subsiteID {
			selfOpIDs = append(selfOpIDs, g.ID)
			selfOpSet[g.ID] = struct{}{}
		} else {
			distIDs = append(distIDs, g.ID)
		}
	}

	var (
		subsiteViews    map[int64]SubsiteGroupConfigView
		personalRates   map[int64]float64
		personalUnknown bool
		distHistory     = make(map[int64][]GroupRateChange)
		selfHistory     = make(map[int64][]GroupRateChange)
		distHistUnavail = true
		selfHistUnavail = true
		mainHistByGroup = make(map[int64][]GroupRateChange)
		mainHistAvail   = false
	)

	if showHints {
		since := now.Add(-GroupRateChangeWindow)
		if userID > 0 {
			if rates, isSub, rErr := s.subsiteService.GetCustomGroupRatesForUser(ctx, userID); rErr != nil {
				personalUnknown = true
			} else if isSub {
				personalRates = rates
			}
		}
		if views, vErr := s.subsiteService.GetSubsiteGroupViewsForSubsite(ctx, subsiteID); vErr == nil {
			subsiteViews = views
		}
		if len(distIDs) > 0 && s.subsiteService != nil {
			if rows, rErr := s.subsiteService.ListSubsiteGroupRateChangesSince(ctx, subsiteID, distIDs, since); rErr == nil {
				distHistUnavail = false
				for _, row := range rows {
					distHistory[row.GroupID] = append(distHistory[row.GroupID], row)
				}
			}
			// Dynamic-follow distributed groups (markup_percent / markup_delta) follow main-site
			// rate changes without mutating subsite_group_configs.rate_multiplier directly.
			// Project those main-site rate changes into this subsite's effective price without
			// ever leaking main-site base rates.
			dynIDs := make([]int64, 0, len(distIDs))
			for _, gid := range distIDs {
				if view, ok := subsiteViews[gid]; ok {
					mode := NormalizeSubsitePricingMode(view.PricingMode)
					if mode == SubsitePricingModeMarkupPercent || mode == SubsitePricingModeMarkupDelta {
						dynIDs = append(dynIDs, gid)
					}
				}
			}
			if len(dynIDs) > 0 {
				if reader, ok := s.groupRepo.(GroupRateHistoryReader); ok {
					if rows, mErr := reader.ListGroupRateChangesSince(ctx, dynIDs, since); mErr == nil {
						mainHistAvail = true
						for _, row := range rows {
							mainHistByGroup[row.GroupID] = append(mainHistByGroup[row.GroupID], row)
						}
					}
				}
			}
		}
		if len(selfOpIDs) > 0 {
			if reader, ok := s.groupRepo.(GroupRateHistoryReader); ok {
				if rows, rErr := reader.ListGroupRateChangesSince(ctx, selfOpIDs, since); rErr == nil {
					selfHistUnavail = false
					for _, row := range rows {
						selfHistory[row.GroupID] = append(selfHistory[row.GroupID], row)
					}
				}
			}
		}
	}

	out := make(map[int64]GroupSignals, len(groups))
	for i := range groups {
		g := &groups[i]
		_, isSelfOp := selfOpSet[g.ID]
		opts := GroupSignalOptions{
			PersonalRate:       true,
			HistoryUnavailable: true,
		}
		var rows []GroupRateChange
		if showHints {
			_, hasPersonal := personalRates[g.ID]
			if isSelfOp {
				opts = GroupSignalOptions{
					PersonalRate:       personalUnknown || hasPersonal,
					HistoryUnavailable: selfHistUnavail,
				}
				rows = selfHistory[g.ID]
			} else {
				opts = GroupSignalOptions{
					PersonalRate:       personalUnknown || hasPersonal,
					HistoryUnavailable: distHistUnavail,
				}
				rows = append([]GroupRateChange(nil), distHistory[g.ID]...)
				if view, ok := subsiteViews[g.ID]; ok {
					mode := NormalizeSubsitePricingMode(view.PricingMode)
					if (mode == SubsitePricingModeMarkupPercent || mode == SubsitePricingModeMarkupDelta) && mainHistAvail {
						for _, mRow := range mainHistByGroup[g.ID] {
							oldFloor := EffectiveSubsiteBaseRate(mRow.OldRate, sub.DiscountRate)
							newFloor := EffectiveSubsiteBaseRate(mRow.NewRate, sub.DiscountRate)
							oldCap := math.Max(mRow.OldRate, oldFloor)
							newCap := math.Max(mRow.NewRate, newFloor)
							oldEff, _ := ComputeSubsiteEffectiveGroupRate(mode, view.MarkupValue, view.RateMultiplier, oldFloor, oldCap, sub.MaxMarkupRatio)
							newEff, _ := ComputeSubsiteEffectiveGroupRate(mode, view.MarkupValue, view.RateMultiplier, newFloor, newCap, sub.MaxMarkupRatio)
							if math.Abs(newEff-oldEff) > groupRateEpsilon {
								rows = append(rows, GroupRateChange{
									ID:        mRow.ID,
									GroupID:   g.ID,
									OldRate:   oldEff,
									NewRate:   newEff,
									ChangedAt: mRow.ChangedAt,
								})
							}
						}
					}
				}
			}
		}

		signals := ComputeGroupSignals(g, rows, opts, now)
		if !signals.IsZero() {
			out[g.ID] = signals
		}
	}
	return out
}
