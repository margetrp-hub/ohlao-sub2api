package repository

import (
	"context"
	"encoding/json"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

func (r *subsiteRepository) UpdateSubsiteGroupAutoSyncRule(
	ctx context.Context,
	subsiteID int64,
	rule service.SubsiteGroupAutoSyncRule,
) (*service.Subsite, error) {
	norm := service.NormalizeSubsiteGroupAutoSyncRule(rule)
	payload, err := json.Marshal(norm)
	if err != nil {
		return nil, err
	}
	res, err := r.db.ExecContext(ctx, `
		UPDATE subsites
		SET group_auto_sync_rule = $2::jsonb,
		    updated_at = NOW()
		WHERE id = $1
	`, subsiteID, string(payload))
	if err != nil {
		return nil, err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil, service.ErrSubsiteNotFound
	}
	return r.GetSubsiteByID(ctx, subsiteID)
}

func (r *subsiteRepository) ListActiveAutoSyncSubsites(ctx context.Context) ([]service.Subsite, error) {
	rows, err := r.db.QueryContext(ctx, selectSubsiteBase+`
		WHERE s.status = 'active'
		  AND COALESCE((s.group_auto_sync_rule->>'enabled')::boolean, FALSE) = TRUE
		ORDER BY s.id ASC
	`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.Subsite, 0)
	for rows.Next() {
		sub, scanErr := scanSubsiteRow(rows)
		if scanErr != nil {
			return nil, scanErr
		}
		out = append(out, *sub)
	}
	return out, rows.Err()
}

func (r *subsiteRepository) InsertSubsiteGroupConfigIfAbsent(
	ctx context.Context,
	subsiteID, groupID int64,
	input service.SubsiteGroupConfigUpsertInput,
) (bool, error) {
	mode := service.NormalizeSubsitePricingMode(input.PricingMode)
	res, err := r.db.ExecContext(ctx, `
		INSERT INTO subsite_group_configs (
			subsite_id, group_id, enabled, display_name, description,
			pricing_mode, markup_value, rate_multiplier, sort_order,
			created_at, updated_at
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
		ON CONFLICT (subsite_id, group_id) DO NOTHING
	`, subsiteID, groupID, input.Enabled, input.DisplayName, input.Description,
		mode, input.MarkupValue, input.RateMultiplier, input.SortOrder,
	)
	if err != nil {
		return false, err
	}
	affected, _ := res.RowsAffected()
	return affected > 0, nil
}

func (r *subsiteRepository) ListSubsiteGroupRateChangesSince(
	ctx context.Context,
	subsiteID int64,
	groupIDs []int64,
	since time.Time,
) ([]service.GroupRateChange, error) {
	if r == nil || r.db == nil || subsiteID <= 0 || len(groupIDs) == 0 {
		return []service.GroupRateChange{}, nil
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, group_id, old_rate::double precision, new_rate::double precision, changed_at
		FROM subsite_group_rate_history
		WHERE subsite_id = $1
		  AND group_id = ANY($2)
		  AND changed_at >= $3
		ORDER BY group_id, changed_at, id
		LIMIT $4
	`, subsiteID, pq.Array(groupIDs), since.UTC(), groupRateHistoryRowCap)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.GroupRateChange, 0, len(groupIDs))
	for rows.Next() {
		var row service.GroupRateChange
		if scanErr := rows.Scan(&row.ID, &row.GroupID, &row.OldRate, &row.NewRate, &row.ChangedAt); scanErr != nil {
			return nil, scanErr
		}
		out = append(out, row)
	}
	return out, rows.Err()
}
