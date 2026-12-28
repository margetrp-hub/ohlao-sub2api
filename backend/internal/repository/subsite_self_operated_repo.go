package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

type subsiteSelfOperatedRepository struct {
	db        *sql.DB
	entClient *dbent.Client
}

func NewSubsiteSelfOperatedRepository(db *sql.DB, entClient *dbent.Client) service.SubsiteSelfOperatedRepository {
	return &subsiteSelfOperatedRepository{
		db:        db,
		entClient: entClient,
	}
}

func (r *subsiteSelfOperatedRepository) CountOwnerSelfOperatedResources(ctx context.Context, subsiteID int64) (int64, int64, error) {
	var accCnt, grpCnt int64
	if err := r.db.QueryRowContext(ctx, `
		SELECT
			(SELECT COUNT(*) FROM accounts WHERE subsite_id = $1 AND deleted_at IS NULL),
			(SELECT COUNT(*) FROM groups WHERE subsite_id = $1 AND deleted_at IS NULL)
	`, subsiteID).Scan(&accCnt, &grpCnt); err != nil {
		return 0, 0, err
	}
	return accCnt, grpCnt, nil
}

// --- Self-Operated Accounts ---

func (r *subsiteSelfOperatedRepository) ListOwnerSelfOperatedAccounts(
	ctx context.Context,
	subsiteID int64,
	platform, status, search string,
	params pagination.PaginationParams,
) ([]service.Account, []int64, map[int64][]int64, *pagination.PaginationResult, error) {
	where := []string{"a.subsite_id = $1", "a.deleted_at IS NULL"}
	args := []any{subsiteID}
	idx := 2
	if platform != "" {
		where = append(where, fmt.Sprintf("a.platform = $%d", idx))
		args = append(args, platform)
		idx++
	}
	if status != "" {
		where = append(where, fmt.Sprintf("a.status = $%d", idx))
		args = append(args, status)
		idx++
	}
	if search != "" {
		where = append(where, fmt.Sprintf("a.name ILIKE $%d", idx))
		args = append(args, "%"+search+"%")
		idx++
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM accounts a WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, nil, nil, err
	}

	query := fmt.Sprintf(`
		SELECT a.id, a.name, a.notes, a.platform, a.type, a.credentials, a.extra,
		       a.concurrency, a.priority, a.rate_multiplier::float8, a.status, a.schedulable,
		       a.last_used_at, a.created_at, a.updated_at, a.subsite_id
		FROM accounts a
		WHERE %s
		ORDER BY a.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, params.Limit(), params.Offset())

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	accounts := make([]service.Account, 0)
	accountIDs := make([]int64, 0)
	for rows.Next() {
		var acc service.Account
		var notes sql.NullString
		var credRaw, extraRaw []byte
		var rateMult sql.NullFloat64
		var lastUsedAt sql.NullTime
		var sid sql.NullInt64
		if err := rows.Scan(
			&acc.ID, &acc.Name, &notes, &acc.Platform, &acc.Type, &credRaw, &extraRaw,
			&acc.Concurrency, &acc.Priority, &rateMult, &acc.Status, &acc.Schedulable,
			&lastUsedAt, &acc.CreatedAt, &acc.UpdatedAt, &sid,
		); err != nil {
			return nil, nil, nil, nil, err
		}
		if notes.Valid {
			v := notes.String
			acc.Notes = &v
		}
		if len(credRaw) > 0 {
			_ = json.Unmarshal(credRaw, &acc.Credentials)
		}
		if len(extraRaw) > 0 {
			_ = json.Unmarshal(extraRaw, &acc.Extra)
		}
		if rateMult.Valid {
			v := rateMult.Float64
			acc.RateMultiplier = &v
		}
		if lastUsedAt.Valid {
			t := lastUsedAt.Time
			acc.LastUsedAt = &t
		}
		if sid.Valid {
			v := sid.Int64
			acc.SubsiteID = &v
		}
		accounts = append(accounts, acc)
		accountIDs = append(accountIDs, acc.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, nil, nil, err
	}

	groupsByAccount := make(map[int64][]int64, len(accountIDs))
	if len(accountIDs) > 0 {
		gRows, gErr := r.db.QueryContext(ctx, `
			SELECT ag.account_id, ag.group_id
			FROM account_groups ag
			JOIN groups g ON g.id = ag.group_id
			WHERE ag.account_id = ANY($1)
			  AND g.deleted_at IS NULL
			  AND g.subsite_id = $2
			ORDER BY ag.priority ASC, ag.group_id ASC
		`, pq.Array(accountIDs), subsiteID)
		if gErr != nil {
			return nil, nil, nil, nil, gErr
		}
		defer func() { _ = gRows.Close() }()
		for gRows.Next() {
			var aid, gid int64
			if err := gRows.Scan(&aid, &gid); err != nil {
				return nil, nil, nil, nil, err
			}
			groupsByAccount[aid] = append(groupsByAccount[aid], gid)
		}
		if err := gRows.Err(); err != nil {
			return nil, nil, nil, nil, err
		}
	}

	return accounts, accountIDs, groupsByAccount, paginationResult(total, params), nil
}

func (r *subsiteSelfOperatedRepository) GetOwnerSelfOperatedAccount(ctx context.Context, subsiteID, accountID int64) (*service.Account, []int64, error) {
	var acc service.Account
	var notes sql.NullString
	var credRaw, extraRaw []byte
	var rateMult sql.NullFloat64
	var lastUsedAt sql.NullTime
	var sid sql.NullInt64
	err := r.db.QueryRowContext(ctx, `
		SELECT id, name, notes, platform, type, credentials, extra,
		       concurrency, priority, rate_multiplier::float8, status, schedulable,
		       last_used_at, created_at, updated_at, subsite_id
		FROM accounts
		WHERE id = $1 AND subsite_id = $2 AND deleted_at IS NULL
	`, accountID, subsiteID).Scan(
		&acc.ID, &acc.Name, &notes, &acc.Platform, &acc.Type, &credRaw, &extraRaw,
		&acc.Concurrency, &acc.Priority, &rateMult, &acc.Status, &acc.Schedulable,
		&lastUsedAt, &acc.CreatedAt, &acc.UpdatedAt, &sid,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil, service.ErrAccountNotFound
	}
	if err != nil {
		return nil, nil, err
	}
	if notes.Valid {
		v := notes.String
		acc.Notes = &v
	}
	if len(credRaw) > 0 {
		_ = json.Unmarshal(credRaw, &acc.Credentials)
	}
	if len(extraRaw) > 0 {
		_ = json.Unmarshal(extraRaw, &acc.Extra)
	}
	if rateMult.Valid {
		v := rateMult.Float64
		acc.RateMultiplier = &v
	}
	if lastUsedAt.Valid {
		t := lastUsedAt.Time
		acc.LastUsedAt = &t
	}
	if sid.Valid {
		v := sid.Int64
		acc.SubsiteID = &v
	}

	rows, err := r.db.QueryContext(ctx, `
		SELECT ag.group_id
		FROM account_groups ag
		JOIN groups g ON g.id = ag.group_id
		WHERE ag.account_id = $1 AND g.deleted_at IS NULL AND g.subsite_id = $2
		ORDER BY ag.priority ASC, ag.group_id ASC
	`, accountID, subsiteID)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()
	groupIDs := make([]int64, 0)
	for rows.Next() {
		var gid int64
		if err := rows.Scan(&gid); err != nil {
			return nil, nil, err
		}
		groupIDs = append(groupIDs, gid)
	}
	return &acc, groupIDs, rows.Err()
}

func validateSubsiteOwnedGroupIDsTx(ctx context.Context, tx *sql.Tx, subsiteID int64, groupIDs []int64, platform string) ([]int64, error) {
	unique := uniquePositiveInt64s(groupIDs)
	if len(unique) == 0 {
		return nil, nil
	}
	rows, err := tx.QueryContext(ctx, `
		SELECT id, platform
		FROM groups
		WHERE id = ANY($1) AND subsite_id = $2 AND deleted_at IS NULL
		FOR SHARE
	`, pq.Array(unique), subsiteID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	found := 0
	for rows.Next() {
		var gid int64
		var gPlatform string
		if err := rows.Scan(&gid, &gPlatform); err != nil {
			return nil, err
		}
		if platform != "" && gPlatform != platform {
			return nil, service.ErrSubsiteInvalidInput
		}
		found++
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if found != len(unique) {
		return nil, service.ErrSubsiteAccountMismatch
	}
	return unique, nil
}

func validateSubsiteOwnedAccountIDsTx(ctx context.Context, tx *sql.Tx, subsiteID int64, accountIDs []int64, platform string) ([]int64, error) {
	unique := uniquePositiveInt64s(accountIDs)
	if len(unique) == 0 {
		return nil, nil
	}
	rows, err := tx.QueryContext(ctx, `
		SELECT id, platform
		FROM accounts
		WHERE id = ANY($1) AND subsite_id = $2 AND deleted_at IS NULL
		FOR SHARE
	`, pq.Array(unique), subsiteID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	found := 0
	for rows.Next() {
		var aid int64
		var aPlatform string
		if err := rows.Scan(&aid, &aPlatform); err != nil {
			return nil, err
		}
		if platform != "" && aPlatform != platform {
			return nil, service.ErrSubsiteInvalidInput
		}
		found++
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if found != len(unique) {
		return nil, service.ErrSubsiteAccountMismatch
	}
	return unique, nil
}

func (r *subsiteSelfOperatedRepository) CreateOwnerSelfOperatedAccount(ctx context.Context, subsiteID int64, acc *service.Account, groupIDs []int64) error {
	if acc == nil {
		return service.ErrSubsiteInvalidInput
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	validGroupIDs, err := validateSubsiteOwnedGroupIDsTx(ctx, tx, subsiteID, groupIDs, acc.Platform)
	if err != nil {
		return err
	}
	credJSON, err := json.Marshal(normalizeJSONMap(acc.Credentials))
	if err != nil {
		return err
	}
	extraJSON, err := json.Marshal(normalizeJSONMap(acc.Extra))
	if err != nil {
		return err
	}
	var notesArg sql.NullString
	if acc.Notes != nil {
		notesArg = sql.NullString{String: *acc.Notes, Valid: true}
	}
	now := time.Now().UTC()
	err = tx.QueryRowContext(ctx, `
		INSERT INTO accounts (
			name, notes, platform, type, credentials, extra,
			concurrency, priority, rate_multiplier, status, schedulable,
			auto_pause_on_expired, quota_dimension, subsite_id, created_at, updated_at
		) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9,$10,$11,FALSE,'default',$12,$13,$13)
		RETURNING id, created_at, updated_at
	`, acc.Name, notesArg, acc.Platform, acc.Type, credJSON, extraJSON,
		acc.Concurrency, acc.Priority, acc.RateMultiplier, acc.Status, acc.Schedulable, subsiteID, now,
	).Scan(&acc.ID, &acc.CreatedAt, &acc.UpdatedAt)
	if err != nil {
		return err
	}

	for i, gid := range validGroupIDs {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO account_groups (account_id, group_id, priority, created_at)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (account_id, group_id) DO UPDATE SET priority = EXCLUDED.priority
		`, acc.ID, gid, i+1, now); err != nil {
			return err
		}
	}

	if err := enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventAccountChanged, &acc.ID, nil, nil); err != nil {
		return err
	}
	if len(validGroupIDs) > 0 {
		_ = enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventAccountGroupsChanged, &acc.ID, nil, buildSchedulerGroupPayload(validGroupIDs))
	}
	return tx.Commit()
}

func (r *subsiteSelfOperatedRepository) UpdateOwnerSelfOperatedAccount(ctx context.Context, subsiteID int64, acc *service.Account, groupIDs *[]int64) error {
	if acc == nil {
		return service.ErrSubsiteInvalidInput
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var platform string
	if err := tx.QueryRowContext(ctx, `SELECT platform FROM accounts WHERE id = $1 AND subsite_id = $2 AND deleted_at IS NULL FOR UPDATE`, acc.ID, subsiteID).Scan(&platform); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return service.ErrAccountNotFound
		}
		return err
	}

	credJSON, err := json.Marshal(normalizeJSONMap(acc.Credentials))
	if err != nil {
		return err
	}
	extraJSON, err := json.Marshal(normalizeJSONMap(acc.Extra))
	if err != nil {
		return err
	}
	var notesArg sql.NullString
	if acc.Notes != nil {
		notesArg = sql.NullString{String: *acc.Notes, Valid: true}
	}
	now := time.Now().UTC()
	if err := tx.QueryRowContext(ctx, `
		UPDATE accounts
		SET name = $3,
		    notes = $4,
		    credentials = $5::jsonb,
		    extra = $6::jsonb,
		    concurrency = $7,
		    priority = $8,
		    rate_multiplier = $9,
		    status = $10,
		    schedulable = $11,
		    updated_at = $12
		WHERE id = $1 AND subsite_id = $2 AND deleted_at IS NULL
		RETURNING updated_at
	`, acc.ID, subsiteID, acc.Name, notesArg, credJSON, extraJSON,
		acc.Concurrency, acc.Priority, acc.RateMultiplier, acc.Status, acc.Schedulable, now,
	).Scan(&acc.UpdatedAt); err != nil {
		return err
	}

	if groupIDs != nil {
		validGroupIDs, err := validateSubsiteOwnedGroupIDsTx(ctx, tx, subsiteID, *groupIDs, platform)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM account_groups WHERE account_id = $1`, acc.ID); err != nil {
			return err
		}
		for i, gid := range validGroupIDs {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO account_groups (account_id, group_id, priority, created_at)
				VALUES ($1, $2, $3, $4)
			`, acc.ID, gid, i+1, now); err != nil {
				return err
			}
		}
		_ = enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventAccountGroupsChanged, &acc.ID, nil, buildSchedulerGroupPayload(validGroupIDs))
	}

	if err := enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventAccountChanged, &acc.ID, nil, nil); err != nil {
		return err
	}
	return tx.Commit()
}

func (r *subsiteSelfOperatedRepository) DeleteOwnerSelfOperatedAccount(ctx context.Context, subsiteID, accountID int64) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.ExecContext(ctx, `
		UPDATE accounts
		SET deleted_at = NOW(), schedulable = FALSE, updated_at = NOW()
		WHERE id = $1 AND subsite_id = $2 AND deleted_at IS NULL
	`, accountID, subsiteID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return service.ErrAccountNotFound
	}
	_, _ = tx.ExecContext(ctx, `DELETE FROM account_groups WHERE account_id = $1`, accountID)
	_ = enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventAccountChanged, &accountID, nil, nil)
	return tx.Commit()
}

// --- Self-Operated Groups ---

func (r *subsiteSelfOperatedRepository) ListOwnerSelfOperatedGroups(ctx context.Context, subsiteID int64) ([]service.SubsiteSelfOperatedGroupItem, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT g.id, g.subsite_id, g.name, COALESCE(g.description,''), g.platform, g.status,
		       g.rate_multiplier::float8, g.search_price_per_1k::float8, COALESCE(g.self_operated_funding_mode, 'balance_only'),
		       g.sort_order, g.created_at, g.updated_at,
		       COUNT(ag.account_id) FILTER (WHERE a.deleted_at IS NULL) AS acc_total,
		       COUNT(ag.account_id) FILTER (WHERE a.deleted_at IS NULL AND a.status = 'active' AND a.schedulable = TRUE) AS acc_active
		FROM groups g
		LEFT JOIN account_groups ag ON ag.group_id = g.id
		LEFT JOIN accounts a ON a.id = ag.account_id AND a.subsite_id = g.subsite_id
		WHERE g.subsite_id = $1 AND g.deleted_at IS NULL
		GROUP BY g.id
		ORDER BY g.sort_order ASC, g.id ASC
	`, subsiteID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteSelfOperatedGroupItem, 0)
	groupIDs := make([]int64, 0)
	for rows.Next() {
		var item service.SubsiteSelfOperatedGroupItem
		var searchPrice sql.NullFloat64
		if err := rows.Scan(
			&item.ID, &item.SubsiteID, &item.Name, &item.Description, &item.Platform, &item.Status,
			&item.RateMultiplier, &searchPrice, &item.SelfOperatedFundingMode, &item.SortOrder, &item.CreatedAt, &item.UpdatedAt,
			&item.AccountCount, &item.ActiveAccountCount,
		); err != nil {
			return nil, err
		}
		if searchPrice.Valid {
			v := searchPrice.Float64
			item.SearchPricePer1k = &v
		}
		item.AccountIDs = []int64{}
		items = append(items, item)
		groupIDs = append(groupIDs, item.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	if len(groupIDs) > 0 {
		aRows, aErr := r.db.QueryContext(ctx, `
			SELECT ag.group_id, ag.account_id
			FROM account_groups ag
			JOIN accounts a ON a.id = ag.account_id
			WHERE ag.group_id = ANY($1) AND a.deleted_at IS NULL AND a.subsite_id = $2
			ORDER BY ag.priority ASC, ag.account_id ASC
		`, pq.Array(groupIDs), subsiteID)
		if aErr != nil {
			return nil, aErr
		}
		defer func() { _ = aRows.Close() }()
		byGroup := make(map[int64][]int64, len(groupIDs))
		for aRows.Next() {
			var gid, aid int64
			if err := aRows.Scan(&gid, &aid); err != nil {
				return nil, err
			}
			byGroup[gid] = append(byGroup[gid], aid)
		}
		for i := range items {
			if list := byGroup[items[i].ID]; len(list) > 0 {
				items[i].AccountIDs = list
			}
		}
	}
	return items, nil
}

func (r *subsiteSelfOperatedRepository) GetOwnerSelfOperatedGroup(ctx context.Context, subsiteID, groupID int64) (*service.SubsiteSelfOperatedGroupItem, error) {
	items, err := r.ListOwnerSelfOperatedGroups(ctx, subsiteID)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if items[i].ID == groupID {
			return &items[i], nil
		}
	}
	return nil, service.ErrGroupNotFound
}

func (r *subsiteSelfOperatedRepository) CreateOwnerSelfOperatedGroup(ctx context.Context, subsiteID int64, grp *service.Group, accountIDs []int64) (*service.SubsiteSelfOperatedGroupItem, error) {
	if grp == nil {
		return nil, service.ErrSubsiteInvalidInput
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	validAccountIDs, err := validateSubsiteOwnedAccountIDsTx(ctx, tx, subsiteID, accountIDs, grp.Platform)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	var id int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO groups (
			name, description, platform, rate_multiplier, search_price_per_1k, sort_order,
			is_exclusive, status, subscription_type, subsite_id, self_operated_funding_mode,
			created_at, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,FALSE,'active','standard',$7,$8,$9,$9)
		RETURNING id
	`, grp.Name, grp.Description, grp.Platform, grp.RateMultiplier, nullableFloat64(grp.SearchPricePer1k), grp.SortOrder,
		subsiteID, grp.NormalizedSelfOperatedFundingMode(), now,
	).Scan(&id)
	if err != nil {
		if isPGUniqueViolation(err) {
			return nil, service.ErrGroupExists
		}
		return nil, err
	}

	for _, aid := range validAccountIDs {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO account_groups (account_id, group_id, priority, created_at)
			VALUES ($1, $2, 50, $3)
			ON CONFLICT (account_id, group_id) DO NOTHING
		`, aid, id, now); err != nil {
			return nil, err
		}
	}

	if err := enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventGroupChanged, nil, &id, nil); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetOwnerSelfOperatedGroup(ctx, subsiteID, id)
}

func (r *subsiteSelfOperatedRepository) UpdateOwnerSelfOperatedGroup(ctx context.Context, subsiteID, groupID int64, input service.SubsiteSelfOperatedGroupUpdateInput) (*service.SubsiteSelfOperatedGroupItem, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var name, desc, platform, status, mode string
	var rate float64
	var searchPriceNull sql.NullFloat64
	var sortOrder int
	if err := tx.QueryRowContext(ctx, `
		SELECT name, COALESCE(description,''), platform, status, rate_multiplier::float8,
		       search_price_per_1k::float8,
		       COALESCE(self_operated_funding_mode, 'balance_only'), sort_order
		FROM groups
		WHERE id = $1 AND subsite_id = $2 AND deleted_at IS NULL
		FOR UPDATE
	`, groupID, subsiteID).Scan(&name, &desc, &platform, &status, &rate, &searchPriceNull, &mode, &sortOrder); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrGroupNotFound
		}
		return nil, err
	}
	var searchPrice *float64
	if searchPriceNull.Valid {
		v := searchPriceNull.Float64
		searchPrice = &v
	}
	if input.Name != nil {
		name = *input.Name
	}
	if input.Description != nil {
		desc = *input.Description
	}
	if input.Status != nil {
		status = *input.Status
	}
	if input.RateMultiplier != nil {
		rate = *input.RateMultiplier
	}
	if input.SearchPricePer1kSet || input.SearchPricePer1k != nil {
		searchPrice = input.SearchPricePer1k
	}
	if input.SelfOperatedFundingMode != nil && *input.SelfOperatedFundingMode != mode {
		// P0-2 防套利：自营分组的资金模式创建后不可修改，防止在途请求切换 bonus_only/balance_only 骗取 96% 真钱分成。
		return nil, service.ErrSubsiteSelfOperatedModeMismatch
	}
	if input.SortOrder != nil {
		sortOrder = *input.SortOrder
	}

	now := time.Now().UTC()
	if _, err := tx.ExecContext(ctx, `
		UPDATE groups
		SET name = $3,
		    description = $4,
		    status = $5,
		    rate_multiplier = $6,
		    search_price_per_1k = $7,
		    self_operated_funding_mode = $8,
		    sort_order = $9,
		    updated_at = $10
		WHERE id = $1 AND subsite_id = $2 AND deleted_at IS NULL
	`, groupID, subsiteID, name, desc, status, rate, nullableFloat64(searchPrice), mode, sortOrder, now); err != nil {
		if isPGUniqueViolation(err) {
			return nil, service.ErrGroupExists
		}
		return nil, err
	}

	if input.AccountIDs != nil {
		validIDs, err := validateSubsiteOwnedAccountIDsTx(ctx, tx, subsiteID, *input.AccountIDs, platform)
		if err != nil {
			return nil, err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM account_groups WHERE group_id = $1`, groupID); err != nil {
			return nil, err
		}
		for _, aid := range validIDs {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO account_groups (account_id, group_id, priority, created_at)
				VALUES ($1, $2, 50, $3)
			`, aid, groupID, now); err != nil {
				return nil, err
			}
		}
	}

	if err := enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventGroupChanged, nil, &groupID, nil); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetOwnerSelfOperatedGroup(ctx, subsiteID, groupID)
}

func (r *subsiteSelfOperatedRepository) DeleteOwnerSelfOperatedGroup(ctx context.Context, subsiteID, groupID int64) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	res, err := tx.ExecContext(ctx, `
		UPDATE groups
		SET deleted_at = NOW(), status = 'inactive', updated_at = NOW()
		WHERE id = $1 AND subsite_id = $2 AND deleted_at IS NULL
	`, groupID, subsiteID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return service.ErrGroupNotFound
	}
	_, _ = tx.ExecContext(ctx, `DELETE FROM account_groups WHERE group_id = $1`, groupID)
	_, _ = tx.ExecContext(ctx, `DELETE FROM user_allowed_groups WHERE group_id = $1`, groupID)
	_ = enqueueSchedulerOutbox(ctx, tx, service.SchedulerOutboxEventGroupChanged, nil, &groupID, nil)
	return tx.Commit()
}

func (r *subsiteSelfOperatedRepository) BindOwnerSelfOperatedGroupAccounts(ctx context.Context, subsiteID, groupID int64, accountIDs []int64) (*service.SubsiteSelfOperatedGroupItem, error) {
	return r.UpdateOwnerSelfOperatedGroup(ctx, subsiteID, groupID, service.SubsiteSelfOperatedGroupUpdateInput{
		AccountIDs: &accountIDs,
	})
}

// --- Super Admin Governance ---

func (r *subsiteSelfOperatedRepository) ListAdminSelfOperatedOverview(
	ctx context.Context,
	filter service.AdminSubsiteSelfOperatedFilter,
) ([]service.AdminSubsiteSelfOperatedOverviewItem, *pagination.PaginationResult, error) {
	where := []string{"1=1"}
	args := []any{}
	idx := 1
	if st := strings.TrimSpace(filter.Status); st != "" {
		where = append(where, fmt.Sprintf("s.status = $%d", idx))
		args = append(args, st)
		idx++
	}
	if q := strings.TrimSpace(filter.Search); q != "" {
		where = append(where, fmt.Sprintf("(s.site_name ILIKE $%d OR COALESCE(u.email,'') ILIKE $%d OR CAST(s.id AS TEXT) = $%d)", idx, idx, idx+1))
		args = append(args, "%"+q+"%", q)
		idx += 2
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM subsites s LEFT JOIN users u ON u.id = s.owner_user_id WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	query := fmt.Sprintf(`
		SELECT s.id, s.site_name, s.owner_user_id, COALESCE(u.email,''), s.status,
		       COALESCE(s.self_operated_enabled, TRUE),
		       COALESCE(s.self_operated_max_accounts, 10),
		       COALESCE(s.self_operated_max_groups, 5),
		       s.self_operated_balance_fee_rate::float8,
		       s.self_operated_bonus_base_fee_rate::float8,
		       COALESCE((SELECT COUNT(*) FROM accounts a WHERE a.subsite_id = s.id AND a.deleted_at IS NULL), 0),
		       COALESCE((SELECT COUNT(*) FROM groups g WHERE g.subsite_id = s.id AND g.deleted_at IS NULL), 0),
		       COALESCE((SELECT SUM(l.billed_amount) FROM subsite_commission_ledger l WHERE l.subsite_id = s.id AND l.source_type = 'self_operated_usage' AND l.created_at >= NOW() - INTERVAL '30 days'), 0)::float8,
		       COALESCE((SELECT SUM(l.billed_amount) FROM subsite_commission_ledger l WHERE l.subsite_id = s.id AND l.source_type = 'self_operated_bonus_fee' AND l.created_at >= NOW() - INTERVAL '30 days'), 0)::float8,
		       COALESCE((SELECT SUM(l.platform_cost) FROM subsite_commission_ledger l WHERE l.subsite_id = s.id AND l.source_type IN ('self_operated_usage', 'self_operated_bonus_fee') AND l.created_at >= NOW() - INTERVAL '30 days'), 0)::float8
		FROM subsites s
		LEFT JOIN users u ON u.id = s.owner_user_id
		WHERE %s
		ORDER BY s.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, filter.Params.Limit(), filter.Params.Offset())

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.AdminSubsiteSelfOperatedOverviewItem, 0)
	for rows.Next() {
		var item service.AdminSubsiteSelfOperatedOverviewItem
		var balRate, bonusRate sql.NullFloat64
		if err := rows.Scan(
			&item.SubsiteID, &item.SiteName, &item.OwnerUserID, &item.OwnerEmail, &item.Status,
			&item.SelfOperatedEnabled, &item.SelfOperatedMaxAccounts, &item.SelfOperatedMaxGroups,
			&balRate, &bonusRate, &item.AccountCount, &item.GroupCount,
			&item.BalanceUsageVolume30D, &item.BonusUsageVolume30D, &item.PlatformServiceFees30D,
		); err != nil {
			return nil, nil, err
		}
		if balRate.Valid {
			v := balRate.Float64
			item.SelfOperatedBalanceFeeRate = &v
		}
		if bonusRate.Valid {
			v := bonusRate.Float64
			item.SelfOperatedBonusBaseFeeRate = &v
		}
		items = append(items, item)
	}
	return items, paginationResult(total, filter.Params), rows.Err()
}

func (r *subsiteSelfOperatedRepository) AdminSetSubsiteSelfOperatedEnabled(ctx context.Context, subsiteID int64, enabled bool) error {
	res, err := r.db.ExecContext(ctx, `UPDATE subsites SET self_operated_enabled = $2, updated_at = NOW() WHERE id = $1`, subsiteID, enabled)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return service.ErrSubsiteNotFound
	}
	return nil
}

// --- Zero-Cost Bonus Redeem Codes & Bonus Wallets ---

func (r *subsiteSelfOperatedRepository) ListSubsiteBonusRedeemCodes(
	ctx context.Context,
	subsiteID int64,
	status, search string,
	params pagination.PaginationParams,
) ([]service.SubsiteRedeemCodeItem, *service.SubsiteRedeemCodeSummary, *pagination.PaginationResult, error) {
	var summary service.SubsiteRedeemCodeSummary
	if err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(*),
		       COALESCE(SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN status = 'unused' THEN value ELSE 0 END), 0)::float8
		FROM redeem_codes
		WHERE subsite_id = $1 AND type = $2
	`, subsiteID, service.RedeemTypeSubsiteBonus).Scan(&summary.TotalCount, &summary.UnusedCount, &summary.UsedCount, &summary.UnusedFaceAmount); err != nil {
		return nil, nil, nil, err
	}

	where := []string{"rc.subsite_id = $1", "rc.type = $2"}
	args := []any{subsiteID, service.RedeemTypeSubsiteBonus}
	idx := 3
	if status != "" {
		where = append(where, fmt.Sprintf("rc.status = $%d", idx))
		args = append(args, status)
		idx++
	}
	if search != "" {
		where = append(where, fmt.Sprintf("(rc.code ILIKE $%d OR rc.notes ILIKE $%d)", idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM redeem_codes rc WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, nil, err
	}

	query := fmt.Sprintf(`
		SELECT rc.id, rc.code, rc.type, rc.value::float8, rc.status, rc.used_by, COALESCE(u.email,''),
		       rc.used_at, rc.expires_at, COALESCE(rc.notes,''), rc.created_at
		FROM redeem_codes rc
		LEFT JOIN users u ON u.id = rc.used_by
		WHERE %s
		ORDER BY rc.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1)
	args = append(args, params.Limit(), params.Offset())

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteRedeemCodeItem, 0)
	for rows.Next() {
		var item service.SubsiteRedeemCodeItem
		var usedBy sql.NullInt64
		var usedAt, expiresAt sql.NullTime
		if err := rows.Scan(
			&item.ID, &item.Code, &item.Type, &item.Value, &item.Status,
			&usedBy, &item.UsedEmail, &usedAt, &expiresAt, &item.Notes, &item.CreatedAt,
		); err != nil {
			return nil, nil, nil, err
		}
		if usedBy.Valid {
			v := usedBy.Int64
			item.UsedBy = &v
		}
		if usedAt.Valid {
			t := usedAt.Time
			item.UsedAt = &t
		}
		if expiresAt.Valid {
			t := expiresAt.Time
			item.ExpiresAt = &t
		}
		item.Funding = "zero_cost_bonus"
		items = append(items, item)
	}
	return items, &summary, paginationResult(total, params), rows.Err()
}

func (r *subsiteSelfOperatedRepository) IssueSubsiteBonusRedeemCodesAtomic(
	ctx context.Context,
	subsiteID int64,
	codes []service.RedeemCode,
) ([]service.SubsiteRedeemCodeItem, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	inserted := make([]service.SubsiteRedeemCodeItem, 0, len(codes))
	for i := range codes {
		c := codes[i]
		var item service.SubsiteRedeemCodeItem
		var exp sql.NullTime
		if err := tx.QueryRowContext(ctx, `
			INSERT INTO redeem_codes (code, type, value, status, subsite_id, expires_at, notes, created_at)
			VALUES ($1, $2, $3, 'unused', $4, $5, $6, $7)
			RETURNING id, code, type, value::float8, status, expires_at, COALESCE(notes,''), created_at
		`, c.Code, service.RedeemTypeSubsiteBonus, c.Value, subsiteID, nullableTime(c.ExpiresAt), c.Notes, c.CreatedAt.UTC()).Scan(
			&item.ID, &item.Code, &item.Type, &item.Value, &item.Status, &exp, &item.Notes, &item.CreatedAt,
		); err != nil {
			return nil, err
		}
		if exp.Valid {
			t := exp.Time
			item.ExpiresAt = &t
		}
		item.Funding = "zero_cost_bonus"
		inserted = append(inserted, item)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return inserted, nil
}

func (r *subsiteSelfOperatedRepository) RevokeSubsiteBonusRedeemCodeAtomic(ctx context.Context, subsiteID, codeID int64) (*service.SubsiteRedeemCodeItem, error) {
	var item service.SubsiteRedeemCodeItem
	var exp sql.NullTime
	err := r.db.QueryRowContext(ctx, `
		UPDATE redeem_codes
		SET status = 'expired'
		WHERE id = $1 AND subsite_id = $2 AND type = $3 AND status = 'unused'
		RETURNING id, code, type, value::float8, status, expires_at, COALESCE(notes,''), created_at
	`, codeID, subsiteID, service.RedeemTypeSubsiteBonus).Scan(
		&item.ID, &item.Code, &item.Type, &item.Value, &item.Status, &exp, &item.Notes, &item.CreatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		var exists bool
		_ = r.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM redeem_codes WHERE id = $1 AND subsite_id = $2 AND type = $3)`, codeID, subsiteID, service.RedeemTypeSubsiteBonus).Scan(&exists)
		if !exists {
			return nil, service.ErrSubsiteRedeemCodeNotFound
		}
		return nil, service.ErrSubsiteRedeemCodeNotRevocable
	}
	if err != nil {
		return nil, err
	}
	if exp.Valid {
		t := exp.Time
		item.ExpiresAt = &t
	}
	item.Funding = "zero_cost_bonus"
	return &item, nil
}

func (r *subsiteSelfOperatedRepository) GetSubsiteBonusWallet(ctx context.Context, subsiteID, userID int64) (*service.SubsiteBonusWalletView, error) {
	var v service.SubsiteBonusWalletView
	err := r.db.QueryRowContext(ctx, `
		SELECT $1::bigint, COALESCE(s.site_name,''), $2::bigint,
		       COALESCE(w.balance, 0)::float8, COALESCE(w.total_redeemed, 0)::float8,
		       COALESCE(w.total_consumed, 0)::float8, COALESCE(w.updated_at, NOW())
		FROM subsites s
		LEFT JOIN subsite_bonus_wallets w ON w.subsite_id = s.id AND w.user_id = $2
		WHERE s.id = $1
	`, subsiteID, userID).Scan(
		&v.SubsiteID, &v.SiteName, &v.UserID,
		&v.Balance, &v.TotalRedeemed, &v.TotalConsumed, &v.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return &service.SubsiteBonusWalletView{SubsiteID: subsiteID, UserID: userID}, nil
	}
	if err != nil {
		return nil, err
	}
	return &v, nil
}

func (r *subsiteSelfOperatedRepository) ListUserSubsiteBonusWallets(ctx context.Context, userID int64) ([]service.SubsiteBonusWalletView, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT w.subsite_id, COALESCE(s.site_name,''), w.user_id,
		       w.balance::float8, w.total_redeemed::float8, w.total_consumed::float8, w.updated_at
		FROM subsite_bonus_wallets w
		JOIN subsites s ON s.id = w.subsite_id
		WHERE w.user_id = $1
		ORDER BY w.updated_at DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := make([]service.SubsiteBonusWalletView, 0)
	for rows.Next() {
		var item service.SubsiteBonusWalletView
		if err := rows.Scan(&item.SubsiteID, &item.SiteName, &item.UserID, &item.Balance, &item.TotalRedeemed, &item.TotalConsumed, &item.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *subsiteSelfOperatedRepository) ListSubsiteBonusLedger(
	ctx context.Context,
	filter service.SubsiteBonusLedgerFilter,
) ([]service.SubsiteBonusLedgerItem, *pagination.PaginationResult, error) {
	where := []string{"subsite_id = $1", "user_id = $2"}
	args := []any{filter.SubsiteID, filter.UserID}
	whereSQL := strings.Join(where, " AND ")

	var total int64
	if err := r.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM subsite_bonus_ledger WHERE "+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}

	args = append(args, filter.Params.Limit(), filter.Params.Offset())
	rows, err := r.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT id, subsite_id, user_id, action, amount::float8, balance_before::float8, balance_after::float8,
		       redeem_code_id, COALESCE(request_id,''), usage_log_id, group_id, remark, created_at
		FROM subsite_bonus_ledger
		WHERE %s
		ORDER BY id DESC
		LIMIT $3 OFFSET $4
	`, whereSQL), args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	items := make([]service.SubsiteBonusLedgerItem, 0)
	for rows.Next() {
		var item service.SubsiteBonusLedgerItem
		var codeID, usageLogID, groupID sql.NullInt64
		if err := rows.Scan(
			&item.ID, &item.SubsiteID, &item.UserID, &item.Action, &item.Amount,
			&item.BalanceBefore, &item.BalanceAfter, &codeID, &item.RequestID,
			&usageLogID, &groupID, &item.Remark, &item.CreatedAt,
		); err != nil {
			return nil, nil, err
		}
		if codeID.Valid {
			v := codeID.Int64
			item.RedeemCodeID = &v
		}
		if usageLogID.Valid {
			v := usageLogID.Int64
			item.UsageLogID = &v
		}
		if groupID.Valid {
			v := groupID.Int64
			item.GroupID = &v
		}
		items = append(items, item)
	}
	return items, paginationResult(total, filter.Params), rows.Err()
}

func (r *subsiteSelfOperatedRepository) CreditSubsiteBonusAtomic(
	ctx context.Context,
	subsiteID, userID, redeemCodeID int64,
	amount float64,
	remark string,
) error {
	if subsiteID <= 0 || userID <= 0 || amount <= 0 {
		return service.ErrSubsiteInvalidInput
	}

	creditFn := func(exec sqlExecutor) error {
		var userSubsiteID sql.NullInt64
		if err := scanSingleRow(
			ctx, exec,
			`SELECT subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
			[]any{userID},
			&userSubsiteID,
		); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return service.ErrSubsiteTargetUserNotFound
			}
			return err
		}
		if !userSubsiteID.Valid || userSubsiteID.Int64 != subsiteID {
			return service.ErrSubsiteRedeemCodeMismatch
		}

		if _, err := exec.ExecContext(ctx, `
			INSERT INTO subsite_bonus_wallets (subsite_id, user_id, created_at, updated_at)
			VALUES ($1, $2, NOW(), NOW())
			ON CONFLICT (subsite_id, user_id) DO NOTHING
		`, subsiteID, userID); err != nil {
			return err
		}

		var before float64
		if err := scanSingleRow(
			ctx, exec,
			`SELECT balance::float8 FROM subsite_bonus_wallets WHERE subsite_id = $1 AND user_id = $2 FOR UPDATE`,
			[]any{subsiteID, userID},
			&before,
		); err != nil {
			return err
		}
		after := service.QuantizeUsageBillingAmount(before + amount)
		if _, err := exec.ExecContext(ctx, `
			UPDATE subsite_bonus_wallets
			SET balance = $3,
			    total_redeemed = total_redeemed + $4,
			    updated_at = NOW()
			WHERE subsite_id = $1 AND user_id = $2
		`, subsiteID, userID, after, amount); err != nil {
			return err
		}

		var codePtr *int64
		if redeemCodeID > 0 {
			codePtr = &redeemCodeID
		}
		_, err := exec.ExecContext(ctx, `
			INSERT INTO subsite_bonus_ledger (
				subsite_id, user_id, action, amount, balance_before, balance_after,
				redeem_code_id, remark, created_at
			) VALUES ($1, $2, 'redeem', $3, $4, $5, $6, $7, NOW())
		`, subsiteID, userID, amount, before, after, nullableInt64(codePtr), remark)
		return err
	}

	if existingTx := dbent.TxFromContext(ctx); existingTx != nil {
		return creditFn(existingTx.Client())
	}

	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := creditFn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// --- Gateway Context & Settlement ---

func (r *subsiteSelfOperatedRepository) ResolveGroupSelfOperatedContext(ctx context.Context, groupID int64) (*service.Subsite, *service.Group, error) {
	var grp service.Group
	var subsiteID sql.NullInt64
	if err := r.db.QueryRowContext(ctx, `
		SELECT id, name, platform, status, rate_multiplier::float8, subsite_id,
		       COALESCE(self_operated_funding_mode, 'balance_only')
		FROM groups
		WHERE id = $1 AND deleted_at IS NULL
	`, groupID).Scan(
		&grp.ID, &grp.Name, &grp.Platform, &grp.Status, &grp.RateMultiplier, &subsiteID, &grp.SelfOperatedFundingMode,
	); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, service.ErrGroupNotFound
		}
		return nil, nil, err
	}
	if !subsiteID.Valid || subsiteID.Int64 <= 0 {
		return nil, &grp, nil
	}
	sid := subsiteID.Int64
	grp.SubsiteID = &sid

	sub, err := scanSubsiteRow(r.db.QueryRowContext(ctx, selectSubsiteBase+" WHERE s.id = $1", sid))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, &grp, service.ErrSubsiteNotFound
	}
	if err != nil {
		return nil, &grp, err
	}
	return sub, &grp, nil
}

func (r *subsiteSelfOperatedRepository) GetSelfOperatedOwnerFeeFundingStatus(ctx context.Context, subsiteID, ownerUserID int64) (*service.SubsiteSelfOperatedFeeFundingStatus, error) {
	var comm, ownerBal, debt float64
	if err := r.db.QueryRowContext(ctx, `
		SELECT
			COALESCE((SELECT available_commission FROM subsite_wallets WHERE subsite_id = $1), 0)::float8,
			COALESCE((SELECT balance FROM users WHERE id = $2 AND deleted_at IS NULL), 0)::float8,
			COALESCE((SELECT debt_balance FROM subsite_wallets WHERE subsite_id = $1), 0)::float8
	`, subsiteID, ownerUserID).Scan(&comm, &ownerBal, &debt); err != nil {
		return nil, err
	}
	if comm < 0 {
		comm = 0
	}
	if ownerBal < 0 {
		ownerBal = 0
	}
	if debt < 0 {
		debt = 0
	}
	return &service.SubsiteSelfOperatedFeeFundingStatus{
		AvailableCommission:  comm,
		OwnerBalance:         ownerBal,
		DebtBalance:          debt,
		TotalAvailableForFee: comm + ownerBal,
	}, nil
}

func (r *subsiteSelfOperatedRepository) SettleSelfOperatedBalanceUsageAtomic(
	ctx context.Context,
	subsiteID int64,
	input service.SubsiteUsageCommissionInput,
	platformFee, ownerNet float64,
	freezeDays int,
) (bool, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback() }()

	now := input.OccurredAt.UTC()
	if now.IsZero() {
		now = time.Now().UTC()
	}

	status := "settled"
	var thawAt *time.Time
	var thawedAt *time.Time
	if ownerNet > 0 {
		if freezeDays <= 0 {
			status = "thawed"
			thawedAt = &now
		} else {
			status = "frozen"
			t := now.Add(time.Duration(freezeDays) * 24 * time.Hour)
			thawAt = &t
		}
	}

	var ledgerID int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, group_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, thaw_at, thawed_at, note, created_at)
		VALUES ($1, 'self_operated_usage', $2, $3, $4, 'personal', $5, $6, $7, $8, $9, $10, '自营余额消费分润结算', $11)
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
		RETURNING id
	`, subsiteID, input.RequestID, input.UserID, input.GroupID,
		input.BilledAmount, platformFee, ownerNet, status, thawAt, thawedAt, now,
	).Scan(&ledgerID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}

	if ownerNet > 0 {
		if status == "thawed" {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO subsite_wallets (subsite_id, available_commission, total_earned, updated_at)
				VALUES ($1, $2, $2, NOW())
				ON CONFLICT (subsite_id) DO UPDATE SET
					available_commission = subsite_wallets.available_commission + GREATEST(0, EXCLUDED.available_commission - LEAST(subsite_wallets.debt_balance, EXCLUDED.available_commission)),
					debt_balance = GREATEST(0, subsite_wallets.debt_balance - EXCLUDED.available_commission),
					total_earned = subsite_wallets.total_earned + EXCLUDED.total_earned,
					updated_at = NOW()
			`, subsiteID, ownerNet); err != nil {
				return false, err
			}
		} else {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO subsite_wallets (subsite_id, frozen_commission, total_earned, updated_at)
				VALUES ($1, $2, $2, NOW())
				ON CONFLICT (subsite_id) DO UPDATE SET
					frozen_commission = subsite_wallets.frozen_commission + EXCLUDED.frozen_commission,
					total_earned = subsite_wallets.total_earned + EXCLUDED.total_earned,
					updated_at = NOW()
			`, subsiteID, ownerNet); err != nil {
				return false, err
			}
		}
	}

	if err := upsertSubsiteSelfOperatedUsageStatsTx(ctx, tx, subsiteID, now, input.TotalTokens, input.BilledAmount, platformFee, ownerNet); err != nil {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return true, nil
}

func (r *subsiteSelfOperatedRepository) SettleSelfOperatedBonusUsageAtomic(
	ctx context.Context,
	subsiteID, ownerUserID int64,
	input service.SubsiteUsageCommissionInput,
	usageLogID *int64,
	ownerFee float64,
) (*service.SubsiteBonusSettlementResult, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	now := input.OccurredAt.UTC()
	if now.IsZero() {
		now = time.Now().UTC()
	}

	// 1. 先确保并锁定用户赠金钱包行（避免并发先查后改竞争）。
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_bonus_wallets (subsite_id, user_id, created_at, updated_at)
		VALUES ($1, $2, NOW(), NOW())
		ON CONFLICT (subsite_id, user_id) DO NOTHING
	`, subsiteID, input.UserID); err != nil {
		return nil, err
	}

	var bonusBefore float64
	if err := tx.QueryRowContext(ctx, `
		SELECT balance::float8 FROM subsite_bonus_wallets
		WHERE subsite_id = $1 AND user_id = $2
		FOR UPDATE
	`, subsiteID, input.UserID).Scan(&bonusBefore); err != nil {
		return nil, err
	}

	// 2. 在锁内做幂等校验，并用 ON CONFLICT DO NOTHING 保证绝不重复入账。
	var dup bool
	if err := tx.QueryRowContext(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM subsite_bonus_ledger
			WHERE subsite_id = $1 AND user_id = $2 AND request_id = $3
		)
	`, subsiteID, input.UserID, input.RequestID).Scan(&dup); err != nil {
		return nil, err
	}
	if dup {
		return &service.SubsiteBonusSettlementResult{Applied: false}, nil
	}

	bonusCharged := input.BilledAmount
	if bonusCharged < 0 {
		bonusCharged = 0
	}
	if bonusCharged > bonusBefore {
		bonusCharged = bonusBefore
	}
	bonusCharged = service.QuantizeUsageBillingAmount(bonusCharged)
	// Do not shrink ownerFee when user bonus balance truncates bonusCharged:
	// the upstream request has already been served through the platform gateway, so the owner
	// must still pay the full platform base-cost service fee floor.
	bonusAfter := service.QuantizeUsageBillingAmount(math.Max(0, bonusBefore-bonusCharged))

	var groupPtr *int64
	if input.GroupID > 0 {
		g := input.GroupID
		groupPtr = &g
	}
	var ledgerID int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO subsite_bonus_ledger (
			subsite_id, user_id, action, amount, balance_before, balance_after,
			request_id, usage_log_id, group_id, remark, created_at
		) VALUES ($1, $2, 'usage', $3, $4, $5, $6, $7, $8, '自营赠金通道消费', $9)
		ON CONFLICT (subsite_id, user_id, request_id) WHERE request_id IS NOT NULL DO NOTHING
		RETURNING id
	`, subsiteID, input.UserID, -bonusCharged, bonusBefore, bonusAfter,
		input.RequestID, nullableInt64(usageLogID), nullableInt64(groupPtr), now,
	).Scan(&ledgerID)
	if errors.Is(err, sql.ErrNoRows) {
		return &service.SubsiteBonusSettlementResult{Applied: false}, nil
	}
	if err != nil {
		return nil, err
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE subsite_bonus_wallets
		SET balance = $3,
		    total_consumed = total_consumed + $4,
		    updated_at = NOW()
		WHERE subsite_id = $1 AND user_id = $2
	`, subsiteID, input.UserID, bonusAfter, bonusCharged); err != nil {
		return nil, err
	}

	res := &service.SubsiteBonusSettlementResult{
		Applied:         true,
		BonusCharged:    bonusCharged,
		OwnerFee:        ownerFee,
		NewBonusBalance: bonusAfter,
	}

	// 3. 对站长实时扣除双轨取高平台服务费：先扣可用佣金，不足再扣站长主站余额。
	if ownerFee > 0 {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO subsite_wallets (subsite_id, updated_at)
			VALUES ($1, NOW())
			ON CONFLICT (subsite_id) DO NOTHING
		`, subsiteID); err != nil {
			return nil, err
		}

		var availComm float64
		if err := tx.QueryRowContext(ctx, `
			SELECT available_commission::float8
			FROM subsite_wallets
			WHERE subsite_id = $1
			FOR UPDATE
		`, subsiteID).Scan(&availComm); err != nil {
			return nil, err
		}
		if availComm < 0 {
			availComm = 0
		}

		commDeduct := math.Min(availComm, ownerFee)
		commDeduct = service.QuantizeUsageBillingAmount(commDeduct)
		if commDeduct > 0 {
			if _, err := tx.ExecContext(ctx, `
				UPDATE subsite_wallets
				SET available_commission = available_commission - $2,
				    total_service_fees = total_service_fees + $2,
				    updated_at = NOW()
				WHERE subsite_id = $1
			`, subsiteID, commDeduct); err != nil {
				return nil, err
			}
		}
		res.CommissionDeducted = commDeduct

		needOwnerBal := service.QuantizeUsageBillingAmount(math.Max(0, ownerFee-commDeduct))
		if needOwnerBal > 0 {
			var ownerBal float64
			ownerErr := tx.QueryRowContext(ctx, `
				SELECT balance::float8 FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE
			`, ownerUserID).Scan(&ownerBal)
			if ownerErr != nil && !errors.Is(ownerErr, sql.ErrNoRows) {
				return nil, ownerErr
			}
			balDeduct := 0.0
			if ownerErr == nil && ownerBal > 0 {
				balDeduct = service.QuantizeUsageBillingAmount(math.Min(ownerBal, needOwnerBal))
			}
			if balDeduct > 0 {
				if _, err := tx.ExecContext(ctx, `
					UPDATE users SET balance = balance - $2, updated_at = NOW()
					WHERE id = $1 AND deleted_at IS NULL
				`, ownerUserID, balDeduct); err != nil {
					return nil, err
				}
				if err := insertBalanceLedgerTx(ctx, tx, ownerUserID, -balDeduct, fmt.Sprintf("分站赠金自营通道服务费（请求 %s）", input.RequestID)); err != nil {
					return nil, err
				}
			}
			res.OwnerBalanceDeducted = balDeduct

			shortfall := service.QuantizeUsageBillingAmount(math.Max(0, needOwnerBal-balDeduct))
			if shortfall > 0 {
				res.OwnerBalanceExhausted = true
			}
			if _, err := tx.ExecContext(ctx, `
				UPDATE subsite_wallets
				SET debt_balance = debt_balance + $2,
				    total_service_fees = total_service_fees + $3,
				    updated_at = NOW()
				WHERE subsite_id = $1
			`, subsiteID, shortfall, needOwnerBal); err != nil {
				return nil, err
			}
		}
	}

	note := fmt.Sprintf("赠金消费服务费（佣金扣 %.6f + 余额扣 %.6f）", res.CommissionDeducted, res.OwnerBalanceDeducted)
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_commission_ledger
			(subsite_id, source_type, source_ref_id, user_id, group_id, funding_scope,
			 billed_amount, platform_cost, spread_amount, status, note, created_at)
		VALUES ($1, 'self_operated_bonus_fee', $2, $3, $4, 'personal', $5, $6, $7, 'settled', $8, $9)
		ON CONFLICT (source_type, source_ref_id) DO NOTHING
	`, subsiteID, input.RequestID, input.UserID, nullableInt64(groupPtr),
		bonusCharged, ownerFee, -ownerFee, note, now,
	); err != nil {
		return nil, err
	}

	// Bonus credits are zero-cost virtual credits; do not inflate cash billed_amount in subsite daily/hourly stats.
	if err := upsertSubsiteSelfOperatedUsageStatsTx(ctx, tx, subsiteID, now, input.TotalTokens, 0, ownerFee, 0); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return res, nil
}

func upsertSubsiteSelfOperatedUsageStatsTx(
	ctx context.Context,
	tx *sql.Tx,
	subsiteID int64,
	now time.Time,
	totalTokens int64,
	billedAmount, platformCost, spreadAmount float64,
) error {
	bucketHour := now.Truncate(time.Hour)
	bucketDate := now.Format("2006-01-02")
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_usage_hourly (subsite_id, bucket_time, requests, tokens, billed_amount, platform_cost, spread_amount, updated_at)
		VALUES ($1, $2, 1, $3, $4, $5, $6, NOW())
		ON CONFLICT (subsite_id, bucket_time) DO UPDATE SET
			requests = subsite_usage_hourly.requests + 1,
			tokens = subsite_usage_hourly.tokens + EXCLUDED.tokens,
			billed_amount = subsite_usage_hourly.billed_amount + EXCLUDED.billed_amount,
			platform_cost = subsite_usage_hourly.platform_cost + EXCLUDED.platform_cost,
			spread_amount = subsite_usage_hourly.spread_amount + EXCLUDED.spread_amount,
			updated_at = NOW()
	`, subsiteID, bucketHour, totalTokens, billedAmount, platformCost, spreadAmount); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `
		INSERT INTO subsite_usage_daily (subsite_id, bucket_date, requests, tokens, billed_amount, platform_cost, spread_amount, updated_at)
		VALUES ($1, $2::date, 1, $3, $4, $5, $6, NOW())
		ON CONFLICT (subsite_id, bucket_date) DO UPDATE SET
			requests = subsite_usage_daily.requests + 1,
			tokens = subsite_usage_daily.tokens + EXCLUDED.tokens,
			billed_amount = subsite_usage_daily.billed_amount + EXCLUDED.billed_amount,
			platform_cost = subsite_usage_daily.platform_cost + EXCLUDED.platform_cost,
			spread_amount = subsite_usage_daily.spread_amount + EXCLUDED.spread_amount,
			updated_at = NOW()
	`, subsiteID, bucketDate, totalTokens, billedAmount, platformCost, spreadAmount)
	return err
}
