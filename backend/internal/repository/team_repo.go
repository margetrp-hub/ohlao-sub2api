package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

type teamRepository struct {
	db *sql.DB
}

func NewTeamRepository(db *sql.DB) service.TeamRepository {
	return &teamRepository{db: db}
}

func maskTeamAPIKey(raw string) string {
	raw = strings.TrimSpace(raw)
	if len(raw) <= 10 {
		return raw
	}
	return raw[:6] + "..." + raw[len(raw)-4:]
}

func (r *teamRepository) GetUserSnapshot(ctx context.Context, userID int64) (*service.TeamUserSnapshot, error) {
	var snap service.TeamUserSnapshot
	var subsiteID sql.NullInt64
	err := r.db.QueryRowContext(ctx, `
		SELECT
			u.id,
			COALESCE(u.email, ''),
			u.balance,
			COALESCE(u.total_recharged, 0),
			u.subsite_id,
			EXISTS (SELECT 1 FROM subsites s WHERE s.owner_user_id = u.id AND s.status <> 'closed'),
			EXISTS (SELECT 1 FROM subsite_applications sa WHERE sa.user_id = u.id AND sa.status = 'pending'),
			EXISTS (
				SELECT 1 FROM enterprise_team_members m
				JOIN enterprise_teams et ON et.id = m.team_id
				WHERE m.user_id = u.id AND m.status = 'active' AND et.status <> 'closed'
			),
			EXISTS (SELECT 1 FROM enterprise_teams t WHERE t.owner_user_id = u.id AND t.status <> 'closed'),
			EXISTS (SELECT 1 FROM enterprise_team_applications a WHERE a.user_id = u.id AND a.status = 'pending')
		FROM users u
		WHERE u.id = $1 AND u.deleted_at IS NULL
	`, userID).Scan(
		&snap.UserID, &snap.Email, &snap.Balance, &snap.TotalRecharged,
		&subsiteID, &snap.IsSubsiteOwner, &snap.HasPendingSubsiteApp, &snap.IsTeamMember, &snap.HasTeam, &snap.HasPendingApp,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamUserNotFound
		}
		return nil, err
	}
	snap.IsSubsiteUser = subsiteID.Valid && subsiteID.Int64 > 0
	return &snap, nil
}

func (r *teamRepository) GetLatestApplication(ctx context.Context, userID int64) (*service.TeamApplication, error) {
	var app service.TeamApplication
	var feeRefundedAt, reviewedAt sql.NullTime
	var reviewedBy, teamID sql.NullInt64
	err := r.db.QueryRowContext(ctx, `
		SELECT
			id, user_id, team_name, apply_reason, qualification_type, fee_amount,
			fee_refunded_at, status, review_note, reviewed_by, reviewed_at, team_id,
			created_at, updated_at
		FROM enterprise_team_applications
		WHERE user_id = $1
		ORDER BY id DESC
		LIMIT 1
	`, userID).Scan(
		&app.ID, &app.UserID, &app.TeamName, &app.ApplyReason, &app.QualificationType, &app.FeeAmount,
		&feeRefundedAt, &app.Status, &app.ReviewNote, &reviewedBy, &reviewedAt, &teamID,
		&app.CreatedAt, &app.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if feeRefundedAt.Valid {
		v := feeRefundedAt.Time
		app.FeeRefundedAt = &v
	}
	if reviewedBy.Valid {
		v := reviewedBy.Int64
		app.ReviewedBy = &v
	}
	if reviewedAt.Valid {
		v := reviewedAt.Time
		app.ReviewedAt = &v
	}
	if teamID.Valid {
		v := teamID.Int64
		app.TeamID = &v
	}
	return &app, nil
}

func lockUserAndCheckSubsiteConflictTx(ctx context.Context, tx *sql.Tx, userID int64) error {
	var userSubsiteID sql.NullInt64
	if err := tx.QueryRowContext(ctx, `SELECT subsite_id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, userID).Scan(&userSubsiteID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return service.ErrTeamUserNotFound
		}
		return err
	}
	var hasSubsiteConflict bool
	if err := tx.QueryRowContext(ctx, `
		SELECT (
			$2::bigint IS NOT NULL
			OR EXISTS (SELECT 1 FROM subsites WHERE owner_user_id = $1 AND status <> 'closed')
			OR EXISTS (SELECT 1 FROM subsite_applications WHERE user_id = $1 AND status = 'pending')
		)
	`, userID, userSubsiteID).Scan(&hasSubsiteConflict); err != nil {
		return err
	}
	if hasSubsiteConflict {
		return service.ErrTeamSubsiteConflict
	}
	return nil
}

func (r *teamRepository) CreateApplicationAtomic(ctx context.Context, userID int64, teamName, reason, qualType string, feeAmount float64, autoApprove bool, maxMembers int, inviteCode string) (*service.TeamApplication, *service.EnterpriseTeam, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if err := lockUserAndCheckSubsiteConflictTx(ctx, tx, userID); err != nil {
		return nil, nil, err
	}
	var hasTeam bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM enterprise_teams WHERE owner_user_id = $1 AND status <> 'closed')`, userID).Scan(&hasTeam); err != nil {
		return nil, nil, err
	}
	if hasTeam {
		return nil, nil, service.ErrTeamAlreadyOwner
	}

	var pendingCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM enterprise_team_applications WHERE user_id = $1 AND status = 'pending'`, userID).Scan(&pendingCount); err != nil {
		return nil, nil, err
	}
	if pendingCount > 0 {
		return nil, nil, service.ErrTeamAppPending
	}

	if feeAmount > 0 {
		res, err := tx.ExecContext(ctx, `
			UPDATE users
			SET balance = balance - $2, updated_at = NOW()
			WHERE id = $1 AND deleted_at IS NULL AND balance >= $2
		`, userID, feeAmount)
		if err != nil {
			return nil, nil, err
		}
		affected, _ := res.RowsAffected()
		if affected == 0 {
			return nil, nil, service.ErrTeamInsufficientFunds
		}
		if err := insertBalanceLedgerTx(ctx, tx, userID, -feeAmount, "企业团队开通费"); err != nil {
			return nil, nil, err
		}
	}

	appStatus := service.TeamAppStatusPending
	var createdTeamID *int64
	if autoApprove {
		appStatus = service.TeamAppStatusApproved
		var tid int64
		err = tx.QueryRowContext(ctx, `
			INSERT INTO enterprise_teams (
				name, description, owner_user_id, status, discount_rate, max_members,
				allowed_group_ids, invite_code, qualification_type, fee_amount
			) VALUES ($1, '', $2, 'active', 1.0000, $3, '{}', $4, $5, $6)
			RETURNING id
		`, teamName, userID, maxMembers, inviteCode, qualType, feeAmount).Scan(&tid)
		if err != nil {
			var pqErr *pq.Error
			if errors.As(err, &pqErr) && pqErr.Code == "23505" {
				return nil, nil, service.ErrTeamAlreadyOwner
			}
			return nil, nil, err
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO enterprise_team_members (team_id, user_id, role, status)
			VALUES ($1, $2, 'owner', 'active')
			ON CONFLICT (team_id, user_id) DO NOTHING
		`, tid, userID); err != nil {
			return nil, nil, err
		}
		createdTeamID = &tid
	}

	var app service.TeamApplication
	var reviewedAt sql.NullTime
	var teamIDNull sql.NullInt64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO enterprise_team_applications (
			user_id, team_name, apply_reason, qualification_type, fee_amount,
			status, reviewed_at, team_id
		) VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 = 'approved' THEN NOW() ELSE NULL END, $7)
		RETURNING id, user_id, team_name, apply_reason, qualification_type, fee_amount, status, review_note, reviewed_at, team_id, created_at, updated_at
	`, userID, teamName, reason, qualType, feeAmount, appStatus, createdTeamID).Scan(
		&app.ID, &app.UserID, &app.TeamName, &app.ApplyReason, &app.QualificationType, &app.FeeAmount,
		&app.Status, &app.ReviewNote, &reviewedAt, &teamIDNull, &app.CreatedAt, &app.UpdatedAt,
	)
	if err != nil {
		var pqErr *pq.Error
		if errors.As(err, &pqErr) && pqErr.Code == "23505" {
			return nil, nil, service.ErrTeamAppPending
		}
		return nil, nil, err
	}
	if reviewedAt.Valid {
		v := reviewedAt.Time
		app.ReviewedAt = &v
	}
	if teamIDNull.Valid {
		v := teamIDNull.Int64
		app.TeamID = &v
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}

	var team *service.EnterpriseTeam
	if createdTeamID != nil {
		team, _ = r.GetTeamByID(ctx, *createdTeamID)
	}
	return &app, team, nil
}

func scanTeamRow(scanner interface{ Scan(...any) error }, withMyRole bool) (*service.EnterpriseTeam, error) {
	var t service.EnterpriseTeam
	var allowed pq.Int64Array
	var args []any
	args = append(args,
		&t.ID, &t.Name, &t.Description, &t.OwnerUserID, &t.OwnerEmail, &t.OwnerUsername, &t.OwnerBalance,
		&t.Status, &t.DiscountRate, &t.MaxMembers, &allowed, &t.InviteCode, &t.QualificationType,
		&t.FeeAmount, &t.MemberCount, &t.CreatedAt, &t.UpdatedAt,
	)
	if withMyRole {
		args = append(args, &t.MyRole)
	}
	if err := scanner.Scan(args...); err != nil {
		return nil, err
	}
	t.AllowedGroupIDs = []int64(allowed)
	return &t, nil
}

const selectTeamBase = `
	SELECT
		t.id, t.name, t.description, t.owner_user_id,
		COALESCE(u.email, ''), COALESCE(u.username, ''), COALESCE(u.balance, 0),
		t.status, t.discount_rate::float8, t.max_members, t.allowed_group_ids,
		t.invite_code, t.qualification_type, t.fee_amount,
		(SELECT COUNT(*) FROM enterprise_team_members m WHERE m.team_id = t.id AND m.status = 'active') AS member_count,
		t.created_at, t.updated_at`

func (r *teamRepository) ListTeamsByUser(ctx context.Context, userID int64) ([]service.EnterpriseTeam, error) {
	rows, err := r.db.QueryContext(ctx, selectTeamBase+`, m.role
		FROM enterprise_teams t
		JOIN users u ON u.id = t.owner_user_id
		JOIN enterprise_team_members m ON m.team_id = t.id AND m.user_id = $1 AND m.status = 'active'
		WHERE t.status <> 'closed'
		ORDER BY (m.role = 'owner') DESC, t.id ASC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.EnterpriseTeam, 0, 4)
	for rows.Next() {
		t, err := scanTeamRow(rows, true)
		if err != nil {
			return nil, err
		}
		if t.MyRole != service.TeamRoleOwner && t.MyRole != service.TeamRoleAdmin {
			t.InviteCode = ""
		}
		out = append(out, *t)
	}
	return out, rows.Err()
}

func (r *teamRepository) ListPendingInvitationsByUser(ctx context.Context, userID int64) ([]service.EnterpriseTeamInvitation, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT
			t.id, t.name, COALESCE(u.email, ''),
			m.role, m.daily_quota, m.monthly_quota, m.note, m.joined_at
		FROM enterprise_team_members m
		JOIN enterprise_teams t ON t.id = m.team_id
		JOIN users u ON u.id = t.owner_user_id
		WHERE m.user_id = $1
		  AND m.status = 'invited'
		  AND t.status = 'active'
		ORDER BY m.joined_at DESC, m.id DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.EnterpriseTeamInvitation, 0, 4)
	for rows.Next() {
		var inv service.EnterpriseTeamInvitation
		if err := rows.Scan(
			&inv.TeamID, &inv.TeamName, &inv.OwnerEmail,
			&inv.Role, &inv.DailyQuota, &inv.MonthlyQuota, &inv.Note, &inv.InvitedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, inv)
	}
	return out, rows.Err()
}

func (r *teamRepository) AcceptInvitationAtomic(ctx context.Context, teamID, userID int64) (*service.EnterpriseTeam, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if err := lockUserAndCheckSubsiteConflictTx(ctx, tx, userID); err != nil {
		return nil, err
	}

	var teamStatus string
	var maxMembers int
	if err := tx.QueryRowContext(ctx, `SELECT status, max_members FROM enterprise_teams WHERE id = $1 FOR UPDATE`, teamID).Scan(&teamStatus, &maxMembers); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamNotFound
		}
		return nil, err
	}
	if teamStatus != service.TeamStatusActive {
		return nil, service.ErrTeamForbidden
	}

	var existingStatus string
	if err := tx.QueryRowContext(ctx, `SELECT status FROM enterprise_team_members WHERE team_id = $1 AND user_id = $2 FOR UPDATE`, teamID, userID).Scan(&existingStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamNotFound
		}
		return nil, err
	}
	if existingStatus == service.TeamMemberStatusActive {
		return nil, service.ErrTeamMemberExists
	}
	if existingStatus != service.TeamMemberStatusInvited {
		return nil, service.ErrTeamForbidden
	}

	var activeCount int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM enterprise_team_members WHERE team_id = $1 AND status = 'active'`, teamID).Scan(&activeCount); err != nil {
		return nil, err
	}
	if activeCount >= maxMembers {
		return nil, service.ErrTeamMemberLimit
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE enterprise_team_members
		SET status = 'active', joined_at = NOW(), updated_at = NOW()
		WHERE team_id = $1 AND user_id = $2 AND status = 'invited'
	`, teamID, userID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetTeamByID(ctx, teamID)
}

func (r *teamRepository) DeclineInvitation(ctx context.Context, teamID, userID int64) error {
	res, err := r.db.ExecContext(ctx, `
		DELETE FROM enterprise_team_members
		WHERE team_id = $1 AND user_id = $2 AND status = 'invited'
	`, teamID, userID)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return service.ErrTeamNotFound
	}
	return nil
}

func (r *teamRepository) GetTeamByID(ctx context.Context, teamID int64) (*service.EnterpriseTeam, error) {
	row := r.db.QueryRowContext(ctx, selectTeamBase+`
		FROM enterprise_teams t
		JOIN users u ON u.id = t.owner_user_id
		WHERE t.id = $1
	`, teamID)
	t, err := scanTeamRow(row, false)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamNotFound
		}
		return nil, err
	}
	return t, nil
}

func (r *teamRepository) GetTeamByInviteCode(ctx context.Context, code string) (*service.EnterpriseTeam, error) {
	row := r.db.QueryRowContext(ctx, selectTeamBase+`
		FROM enterprise_teams t
		JOIN users u ON u.id = t.owner_user_id
		WHERE UPPER(t.invite_code) = UPPER($1)
	`, code)
	t, err := scanTeamRow(row, false)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamNotFound
		}
		return nil, err
	}
	return t, nil
}

func (r *teamRepository) GetMember(ctx context.Context, teamID, userID int64) (*service.EnterpriseTeamMember, error) {
	var m service.EnterpriseTeamMember
	err := r.db.QueryRowContext(ctx, `
		SELECT
			m.id, m.team_id, m.user_id, COALESCE(u.email, ''), COALESCE(u.username, ''),
			m.role, m.status, m.daily_quota, m.monthly_quota, m.note, m.joined_at, m.updated_at
		FROM enterprise_team_members m
		JOIN users u ON u.id = m.user_id
		WHERE m.team_id = $1 AND m.user_id = $2
	`, teamID, userID).Scan(
		&m.ID, &m.TeamID, &m.UserID, &m.Email, &m.Username,
		&m.Role, &m.Status, &m.DailyQuota, &m.MonthlyQuota, &m.Note, &m.JoinedAt, &m.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamNotFound
		}
		return nil, err
	}
	return &m, nil
}

func (r *teamRepository) ListMembers(ctx context.Context, teamID int64) ([]service.EnterpriseTeamMember, error) {
	now := time.Now().UTC()
	dayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)

	rows, err := r.db.QueryContext(ctx, `
		SELECT
			m.id, m.team_id, m.user_id, COALESCE(u.email, ''), COALESCE(u.username, ''),
			m.role, m.status, m.daily_quota, m.monthly_quota, m.note,
			COALESCE((
				SELECT SUM(ul.actual_cost)
				FROM enterprise_team_keys tk
				JOIN usage_logs ul ON ul.api_key_id = tk.api_key_id
				WHERE tk.team_id = m.team_id AND tk.member_user_id = m.user_id AND ul.created_at >= $2
			), 0) AS today_used,
			COALESCE((
				SELECT SUM(ul.actual_cost)
				FROM enterprise_team_keys tk
				JOIN usage_logs ul ON ul.api_key_id = tk.api_key_id
				WHERE tk.team_id = m.team_id AND tk.member_user_id = m.user_id AND ul.created_at >= $3
			), 0) AS month_used,
			(SELECT COUNT(*) FROM enterprise_team_keys tk WHERE tk.team_id = m.team_id AND tk.member_user_id = m.user_id) AS key_count,
			m.joined_at, m.updated_at
		FROM enterprise_team_members m
		JOIN users u ON u.id = m.user_id
		WHERE m.team_id = $1
		ORDER BY (m.role = 'owner') DESC, (m.role = 'admin') DESC, m.id ASC
	`, teamID, dayStart, monthStart)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.EnterpriseTeamMember, 0, 16)
	for rows.Next() {
		var m service.EnterpriseTeamMember
		if err := rows.Scan(
			&m.ID, &m.TeamID, &m.UserID, &m.Email, &m.Username,
			&m.Role, &m.Status, &m.DailyQuota, &m.MonthlyQuota, &m.Note,
			&m.TodayUsed, &m.MonthUsed, &m.KeyCount, &m.JoinedAt, &m.UpdatedAt,
		); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (r *teamRepository) FindUserByEmail(ctx context.Context, email string) (int64, string, error) {
	var uid int64
	var resolved string
	err := r.db.QueryRowContext(ctx, `
		SELECT id, email FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL LIMIT 1
	`, strings.TrimSpace(email)).Scan(&uid, &resolved)
	if err != nil {
		return 0, "", err
	}
	return uid, resolved, nil
}

func (r *teamRepository) AddMemberAtomic(ctx context.Context, teamID, userID int64, role string, dailyQuota, monthlyQuota float64, note string) (*service.EnterpriseTeamMember, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if err := lockUserAndCheckSubsiteConflictTx(ctx, tx, userID); err != nil {
		return nil, err
	}

	var maxMembers, curCount int
	if err := tx.QueryRowContext(ctx, `SELECT max_members FROM enterprise_teams WHERE id = $1 FOR UPDATE`, teamID).Scan(&maxMembers); err != nil {
		return nil, err
	}
	var existingStatus string
	err = tx.QueryRowContext(ctx, `SELECT status FROM enterprise_team_members WHERE team_id = $1 AND user_id = $2 FOR UPDATE`, teamID, userID).Scan(&existingStatus)
	if err == nil {
		if existingStatus == service.TeamMemberStatusInvited {
			if _, err := tx.ExecContext(ctx, `
				UPDATE enterprise_team_members
				SET status = 'active', joined_at = NOW(), updated_at = NOW()
				WHERE team_id = $1 AND user_id = $2
			`, teamID, userID); err != nil {
				return nil, err
			}
			if err := tx.Commit(); err != nil {
				return nil, err
			}
			return r.GetMember(ctx, teamID, userID)
		}
		return nil, service.ErrTeamMemberExists
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM enterprise_team_members WHERE team_id = $1`, teamID).Scan(&curCount); err != nil {
		return nil, err
	}
	if curCount >= maxMembers {
		return nil, service.ErrTeamMemberLimit
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO enterprise_team_members (team_id, user_id, role, status, daily_quota, monthly_quota, note)
		VALUES ($1, $2, $3, 'active', $4, $5, $6)
	`, teamID, userID, role, dailyQuota, monthlyQuota, note); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetMember(ctx, teamID, userID)
}

func (r *teamRepository) InviteMemberAtomic(ctx context.Context, teamID, userID int64, role string, dailyQuota, monthlyQuota float64, note string) (*service.EnterpriseTeamMember, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if err := lockUserAndCheckSubsiteConflictTx(ctx, tx, userID); err != nil {
		return nil, err
	}

	var maxMembers, curCount int
	if err := tx.QueryRowContext(ctx, `SELECT max_members FROM enterprise_teams WHERE id = $1 FOR UPDATE`, teamID).Scan(&maxMembers); err != nil {
		return nil, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM enterprise_team_members WHERE team_id = $1`, teamID).Scan(&curCount); err != nil {
		return nil, err
	}
	if curCount >= maxMembers {
		return nil, service.ErrTeamMemberLimit
	}

	var exists int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM enterprise_team_members WHERE team_id = $1 AND user_id = $2`, teamID, userID).Scan(&exists); err != nil {
		return nil, err
	}
	if exists > 0 {
		return nil, service.ErrTeamMemberExists
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO enterprise_team_members (team_id, user_id, role, status, daily_quota, monthly_quota, note)
		VALUES ($1, $2, $3, 'invited', $4, $5, $6)
	`, teamID, userID, role, dailyQuota, monthlyQuota, note); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetMember(ctx, teamID, userID)
}

func (r *teamRepository) UpdateMemberAndSyncKeys(ctx context.Context, teamID, memberUserID int64, role, status *string, dailyQuota, monthlyQuota *float64, note *string) (*service.EnterpriseTeamMember, []string, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var existingRole, existingStatus string
	if err := tx.QueryRowContext(ctx, `
		SELECT role, status FROM enterprise_team_members WHERE team_id = $1 AND user_id = $2 FOR UPDATE
	`, teamID, memberUserID).Scan(&existingRole, &existingStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, service.ErrTeamNotFound
		}
		return nil, nil, err
	}
	if existingStatus == service.TeamMemberStatusInvited && status != nil && strings.EqualFold(strings.TrimSpace(*status), service.TeamMemberStatusActive) {
		return nil, nil, service.ErrTeamForbidden
	}

	sets := []string{"updated_at = NOW()"}
	args := make([]any, 0, 8)
	idx := 1
	if role != nil {
		normRole := strings.ToLower(strings.TrimSpace(*role))
		if normRole == service.TeamRoleOwner {
			if existingRole != service.TeamRoleOwner {
				return nil, nil, service.ErrTeamForbidden
			}
		} else {
			if existingRole == service.TeamRoleOwner {
				return nil, nil, service.ErrTeamForbidden
			}
			rVal := service.TeamRoleMember
			if normRole == service.TeamRoleAdmin {
				rVal = service.TeamRoleAdmin
			} else if normRole != service.TeamRoleMember {
				return nil, nil, service.ErrTeamInvalidInput
			}
			sets = append(sets, fmt.Sprintf("role = $%d", idx))
			args = append(args, rVal)
			idx++
		}
	}
	if status != nil {
		sVal := service.TeamMemberStatusActive
		if *status == service.TeamMemberStatusDisabled {
			sVal = service.TeamMemberStatusDisabled
		}
		sets = append(sets, fmt.Sprintf("status = $%d", idx))
		args = append(args, sVal)
		idx++
	}
	if dailyQuota != nil {
		sets = append(sets, fmt.Sprintf("daily_quota = $%d", idx))
		args = append(args, *dailyQuota)
		idx++
	}
	if monthlyQuota != nil {
		sets = append(sets, fmt.Sprintf("monthly_quota = $%d", idx))
		args = append(args, *monthlyQuota)
		idx++
	}
	if note != nil {
		sets = append(sets, fmt.Sprintf("note = $%d", idx))
		args = append(args, *note)
		idx++
	}
	args = append(args, teamID, memberUserID)
	q := fmt.Sprintf("UPDATE enterprise_team_members SET %s WHERE team_id = $%d AND user_id = $%d", strings.Join(sets, ", "), idx, idx+1)
	if _, err := tx.ExecContext(ctx, q, args...); err != nil {
		return nil, nil, err
	}

	var curStatus string
	var curDaily, curMonthly float64
	if err := tx.QueryRowContext(ctx, `
		SELECT status, daily_quota, monthly_quota FROM enterprise_team_members WHERE team_id = $1 AND user_id = $2
	`, teamID, memberUserID).Scan(&curStatus, &curDaily, &curMonthly); err != nil {
		return nil, nil, err
	}

	keyStatus := "active"
	if curStatus != service.TeamMemberStatusActive {
		keyStatus = "disabled"
	}
	kRows, err := tx.QueryContext(ctx, `
		UPDATE api_keys k
		SET status = $1, rate_limit_1d = $2, quota = $3, updated_at = NOW()
		FROM enterprise_team_keys tk
		WHERE tk.api_key_id = k.id
		  AND tk.team_id = $4
		  AND tk.member_user_id = $5
		  AND k.deleted_at IS NULL
		RETURNING k.key
	`, keyStatus, curDaily, curMonthly, teamID, memberUserID)
	if err != nil {
		return nil, nil, err
	}
	keysToInvalidate := make([]string, 0, 4)
	for kRows.Next() {
		var rawKey string
		if scanErr := kRows.Scan(&rawKey); scanErr == nil && rawKey != "" {
			keysToInvalidate = append(keysToInvalidate, rawKey)
		}
	}
	_ = kRows.Close()

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	updated, err := r.GetMember(ctx, teamID, memberUserID)
	return updated, keysToInvalidate, err
}

func (r *teamRepository) RemoveMemberAndCollectKeys(ctx context.Context, teamID, memberUserID int64) ([]string, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	kRows, err := tx.QueryContext(ctx, `
		SELECT k.id, k.key
		FROM enterprise_team_keys tk
		JOIN api_keys k ON k.id = tk.api_key_id
		WHERE tk.team_id = $1 AND tk.member_user_id = $2
		FOR UPDATE OF k
	`, teamID, memberUserID)
	if err != nil {
		return nil, err
	}
	type keyPair struct {
		id  int64
		key string
	}
	pairs := make([]keyPair, 0, 4)
	for kRows.Next() {
		var p keyPair
		if scanErr := kRows.Scan(&p.id, &p.key); scanErr != nil {
			_ = kRows.Close()
			return nil, scanErr
		}
		pairs = append(pairs, p)
	}
	if err := kRows.Err(); err != nil {
		_ = kRows.Close()
		return nil, err
	}
	_ = kRows.Close()

	now := time.Now().UTC()
	rawKeys := make([]string, 0, len(pairs))
	for _, p := range pairs {
		if p.key != "" && !strings.HasPrefix(p.key, "__deleted__") {
			rawKeys = append(rawKeys, p.key)
		}
		tombstoneKey := fmt.Sprintf("__deleted__%d__%d", p.id, now.UnixNano())
		if _, err := tx.ExecContext(ctx, `
			UPDATE api_keys
			SET status = 'disabled',
			    deleted_at = COALESCE(deleted_at, $2),
			    key = CASE WHEN key LIKE '__deleted__%' THEN key ELSE $3 END,
			    updated_at = $2
			WHERE id = $1
		`, p.id, now, tombstoneKey); err != nil {
			return nil, err
		}
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM enterprise_team_keys WHERE team_id = $1 AND member_user_id = $2`, teamID, memberUserID); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM enterprise_team_members WHERE team_id = $1 AND user_id = $2`, teamID, memberUserID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return rawKeys, nil
}

func (r *teamRepository) ListTeamKeys(ctx context.Context, teamID, filterMemberID int64) ([]service.EnterpriseTeamKey, error) {
	where := "tk.team_id = $1 AND k.deleted_at IS NULL"
	args := []any{teamID}
	if filterMemberID > 0 {
		where += " AND tk.member_user_id = $2"
		args = append(args, filterMemberID)
	}
	rows, err := r.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT
			tk.id, tk.team_id, tk.member_user_id, COALESCE(u.email, ''), COALESCE(u.username, ''),
			tk.api_key_id, tk.key_name, k.key, k.group_id, COALESCE(g.name, ''),
			k.status, k.quota, k.quota_used, k.rate_limit_1d, k.usage_1d, k.last_used_at, tk.created_at
		FROM enterprise_team_keys tk
		JOIN api_keys k ON k.id = tk.api_key_id
		LEFT JOIN users u ON u.id = tk.member_user_id
		LEFT JOIN groups g ON g.id = k.group_id
		WHERE %s
		ORDER BY tk.id DESC
	`, where), args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.EnterpriseTeamKey, 0, 16)
	for rows.Next() {
		var item service.EnterpriseTeamKey
		var rawKey string
		var gid sql.NullInt64
		var lastUsed sql.NullTime
		if err := rows.Scan(
			&item.ID, &item.TeamID, &item.MemberUserID, &item.MemberEmail, &item.MemberUsername,
			&item.APIKeyID, &item.KeyName, &rawKey, &gid, &item.GroupName,
			&item.Status, &item.Quota, &item.QuotaUsed, &item.RateLimit1d, &item.Usage1d, &lastUsed, &item.CreatedAt,
		); err != nil {
			return nil, err
		}
		item.MaskedKey = maskTeamAPIKey(rawKey)
		if gid.Valid {
			v := gid.Int64
			item.GroupID = &v
		}
		if lastUsed.Valid {
			v := lastUsed.Time
			item.LastUsedAt = &v
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *teamRepository) CountMemberKeys(ctx context.Context, teamID, memberUserID int64) (int64, error) {
	var cnt int64
	err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM enterprise_team_keys tk
		JOIN api_keys k ON k.id = tk.api_key_id
		WHERE tk.team_id = $1 AND tk.member_user_id = $2 AND k.deleted_at IS NULL
	`, teamID, memberUserID).Scan(&cnt)
	return cnt, err
}

func (r *teamRepository) BindTeamKey(ctx context.Context, teamID, memberUserID, apiKeyID int64, keyName string) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	var memberStatus string
	if err := tx.QueryRowContext(ctx, `
		SELECT status FROM enterprise_team_members WHERE team_id = $1 AND user_id = $2 FOR UPDATE
	`, teamID, memberUserID).Scan(&memberStatus); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return service.ErrTeamForbidden
		}
		return err
	}
	if memberStatus != service.TeamMemberStatusActive {
		return service.ErrTeamForbidden
	}
	var cnt int64
	if err := tx.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM enterprise_team_keys tk
		JOIN api_keys k ON k.id = tk.api_key_id
		WHERE tk.team_id = $1 AND tk.member_user_id = $2 AND k.deleted_at IS NULL
	`, teamID, memberUserID).Scan(&cnt); err != nil {
		return err
	}
	if cnt >= service.TeamMaxKeysPerMember {
		return service.ErrTeamKeyLimit
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO enterprise_team_keys (team_id, member_user_id, api_key_id, key_name)
		VALUES ($1, $2, $3, $4)
	`, teamID, memberUserID, apiKeyID, keyName); err != nil {
		return err
	}
	return tx.Commit()
}

func (r *teamRepository) GetTeamKeyBindingPolicy(ctx context.Context, apiKeyID int64) (*service.TeamKeyBindingPolicy, error) {
	if apiKeyID <= 0 {
		return nil, nil
	}
	var p service.TeamKeyBindingPolicy
	var allowed pq.Int64Array
	err := r.db.QueryRowContext(ctx, `
		SELECT t.id, t.status, m.status, t.allowed_group_ids
		FROM enterprise_team_keys tk
		JOIN enterprise_teams t ON t.id = tk.team_id
		JOIN enterprise_team_members m ON m.team_id = tk.team_id AND m.user_id = tk.member_user_id
		WHERE tk.api_key_id = $1
		LIMIT 1
	`, apiKeyID).Scan(&p.TeamID, &p.TeamStatus, &p.MemberStatus, &allowed)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if len(allowed) > 0 {
		p.AllowedGroupIDs = []int64(allowed)
	}
	return &p, nil
}

func (r *teamRepository) GetTeamKeyByID(ctx context.Context, teamID, teamKeyID int64) (*service.EnterpriseTeamKey, error) {
	var item service.EnterpriseTeamKey
	err := r.db.QueryRowContext(ctx, `
		SELECT id, team_id, member_user_id, api_key_id, key_name, created_at
		FROM enterprise_team_keys
		WHERE team_id = $1 AND id = $2
	`, teamID, teamKeyID).Scan(&item.ID, &item.TeamID, &item.MemberUserID, &item.APIKeyID, &item.KeyName, &item.CreatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamNotFound
		}
		return nil, err
	}
	return &item, nil
}

func (r *teamRepository) GetTeamMemberQuotaByAPIKeyID(ctx context.Context, apiKeyID int64, now time.Time) (*service.TeamMemberQuotaSnapshot, error) {
	if apiKeyID <= 0 {
		return nil, nil
	}
	utcNow := now.UTC()
	dayStart := time.Date(utcNow.Year(), utcNow.Month(), utcNow.Day(), 0, 0, 0, 0, time.UTC)
	monthStart := time.Date(utcNow.Year(), utcNow.Month(), 1, 0, 0, 0, 0, time.UTC)

	var snap service.TeamMemberQuotaSnapshot
	// NOTE: Intentionally do NOT filter out soft-deleted api_keys (k.deleted_at IS NULL),
	// so historical window consumption of deleted team keys remains included in the member's
	// daily/monthly aggregate usage baseline.
	err := r.db.QueryRowContext(ctx, `
		SELECT
			t.id,
			cur.member_user_id,
			t.status,
			m.status,
			m.daily_quota,
			m.monthly_quota,
			COALESCE(SUM(CASE WHEN ul.created_at >= $2 THEN ul.actual_cost ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN ul.created_at >= $3 THEN ul.actual_cost ELSE 0 END), 0)
		FROM enterprise_team_keys cur
		JOIN enterprise_teams t ON t.id = cur.team_id
		JOIN enterprise_team_members m ON m.team_id = cur.team_id AND m.user_id = cur.member_user_id
		JOIN enterprise_team_keys tk ON tk.team_id = cur.team_id AND tk.member_user_id = cur.member_user_id
		LEFT JOIN usage_logs ul ON ul.api_key_id = tk.api_key_id AND ul.created_at >= $3
		WHERE cur.api_key_id = $1
		GROUP BY t.id, cur.member_user_id, t.status, m.status, m.daily_quota, m.monthly_quota
	`, apiKeyID, dayStart, monthStart).Scan(
		&snap.TeamID, &snap.MemberUserID, &snap.TeamStatus, &snap.MemberStatus,
		&snap.DailyQuota, &snap.MonthlyQuota, &snap.TodayUsed, &snap.MonthUsed,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &snap, nil
}

func (r *teamRepository) UpdateTeamInfo(ctx context.Context, teamID int64, name, desc *string, allowedGroupIDs *[]int64) (*service.EnterpriseTeam, []string, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	sets := []string{"updated_at = NOW()"}
	args := make([]any, 0, 5)
	idx := 1
	if name != nil {
		sets = append(sets, fmt.Sprintf("name = $%d", idx))
		args = append(args, *name)
		idx++
	}
	if desc != nil {
		sets = append(sets, fmt.Sprintf("description = $%d", idx))
		args = append(args, *desc)
		idx++
	}
	if allowedGroupIDs != nil {
		sets = append(sets, fmt.Sprintf("allowed_group_ids = $%d", idx))
		args = append(args, pq.Array(*allowedGroupIDs))
		idx++
	}
	args = append(args, teamID)
	q := fmt.Sprintf("UPDATE enterprise_teams SET %s WHERE id = $%d", strings.Join(sets, ", "), idx)
	if _, err := tx.ExecContext(ctx, q, args...); err != nil {
		return nil, nil, err
	}

	var keysToInvalidate []string
	if allowedGroupIDs != nil && len(*allowedGroupIDs) > 0 {
		kRows, err := tx.QueryContext(ctx, `
			UPDATE api_keys k
			SET status = 'disabled', updated_at = NOW()
			FROM enterprise_team_keys tk
			WHERE tk.api_key_id = k.id
			  AND tk.team_id = $1
			  AND k.deleted_at IS NULL
			  AND k.status = 'active'
			  AND (k.group_id IS NULL OR NOT (k.group_id = ANY($2)))
			RETURNING k.key
		`, teamID, pq.Array(*allowedGroupIDs))
		if err != nil {
			return nil, nil, err
		}
		for kRows.Next() {
			var rawKey string
			if scanErr := kRows.Scan(&rawKey); scanErr == nil && rawKey != "" {
				keysToInvalidate = append(keysToInvalidate, rawKey)
			}
		}
		_ = kRows.Close()
	}

	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	t, err := r.GetTeamByID(ctx, teamID)
	return t, keysToInvalidate, err
}

func (r *teamRepository) RegenerateInviteCode(ctx context.Context, teamID int64, newCode string) (string, error) {
	_, err := r.db.ExecContext(ctx, `UPDATE enterprise_teams SET invite_code = $2, updated_at = NOW() WHERE id = $1`, teamID, newCode)
	return newCode, err
}

func (r *teamRepository) GetTeamUsageWindowCosts(ctx context.Context, teamID int64, startAt, endAt time.Time) ([]service.TeamMemberUsageStat, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT
			m.user_id,
			COALESCE(u.email, ''),
			COALESCE(u.username, ''),
			m.role,
			COUNT(ul.id) AS reqs,
			COALESCE(SUM(ul.input_tokens + ul.output_tokens + ul.cache_creation_tokens + ul.cache_read_tokens), 0) AS total_tokens,
			COALESCE(SUM(ul.actual_cost), 0) AS actual_cost,
			m.daily_quota,
			m.monthly_quota
		FROM enterprise_team_members m
		JOIN users u ON u.id = m.user_id
		LEFT JOIN enterprise_team_keys tk ON tk.team_id = m.team_id AND tk.member_user_id = m.user_id
		LEFT JOIN usage_logs ul ON ul.api_key_id = tk.api_key_id AND ul.created_at >= $2 AND ul.created_at < $3
		WHERE m.team_id = $1
		GROUP BY m.user_id, u.email, u.username, m.role, m.daily_quota, m.monthly_quota
		ORDER BY actual_cost DESC, m.user_id ASC
	`, teamID, startAt, endAt)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.TeamMemberUsageStat, 0, 16)
	for rows.Next() {
		var st service.TeamMemberUsageStat
		if err := rows.Scan(
			&st.UserID, &st.Email, &st.Username, &st.Role,
			&st.Requests, &st.TotalTokens, &st.ActualCost, &st.DailyQuota, &st.MonthlyQuota,
		); err != nil {
			return nil, err
		}
		out = append(out, st)
	}
	return out, rows.Err()
}

func (r *teamRepository) GetTeamQuickTotals(ctx context.Context, teamID int64) (todayCost, monthCost float64, err error) {
	now := time.Now().UTC()
	dayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	err = r.db.QueryRowContext(ctx, `
		SELECT
			COALESCE(SUM(CASE WHEN ul.created_at >= $2 THEN ul.actual_cost ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN ul.created_at >= $3 THEN ul.actual_cost ELSE 0 END), 0)
		FROM enterprise_team_keys tk
		JOIN usage_logs ul ON ul.api_key_id = tk.api_key_id
		WHERE tk.team_id = $1 AND ul.created_at >= $3
	`, teamID, dayStart, monthStart).Scan(&todayCost, &monthCost)
	return todayCost, monthCost, err
}

func (r *teamRepository) AdminListTeams(ctx context.Context, status, search string, params pagination.PaginationParams) ([]service.EnterpriseTeam, *pagination.PaginationResult, error) {
	page := params.Page
	if page <= 0 {
		page = 1
	}
	pageSize := params.PageSize
	if pageSize <= 0 {
		pageSize = 20
	}
	where := make([]string, 0, 2)
	args := make([]any, 0, 4)
	idx := 1
	if status != "" {
		where = append(where, fmt.Sprintf("t.status = $%d", idx))
		args = append(args, status)
		idx++
	}
	if search != "" {
		where = append(where, fmt.Sprintf("(t.name ILIKE $%d OR u.email ILIKE $%d)", idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}
	whereSQL := "TRUE"
	if len(where) > 0 {
		whereSQL = strings.Join(where, " AND ")
	}
	var total int64
	if err := r.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM enterprise_teams t JOIN users u ON u.id = t.owner_user_id WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}
	offset := (page - 1) * pageSize
	args = append(args, pageSize, offset)
	rows, err := r.db.QueryContext(ctx, selectTeamBase+`
		FROM enterprise_teams t
		JOIN users u ON u.id = t.owner_user_id
		WHERE `+whereSQL+fmt.Sprintf(` ORDER BY t.id DESC LIMIT $%d OFFSET $%d`, idx, idx+1), args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.EnterpriseTeam, 0, pageSize)
	for rows.Next() {
		t, err := scanTeamRow(rows, false)
		if err != nil {
			return nil, nil, err
		}
		out = append(out, *t)
	}
	pages := int(math.Ceil(float64(total) / float64(pageSize)))
	if pages < 1 {
		pages = 1
	}
	return out, &pagination.PaginationResult{Total: total, Page: page, PageSize: pageSize, Pages: pages}, rows.Err()
}

func (r *teamRepository) AdminCreateTeam(ctx context.Context, ownerUserID int64, name, desc string, discountRate float64, maxMembers int, allowedGroupIDs []int64, inviteCode string) (*service.EnterpriseTeam, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if err := lockUserAndCheckSubsiteConflictTx(ctx, tx, ownerUserID); err != nil {
		return nil, err
	}

	var tid int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO enterprise_teams (
			name, description, owner_user_id, status, discount_rate, max_members,
			allowed_group_ids, invite_code, qualification_type, fee_amount
		) VALUES ($1, $2, $3, 'active', $4, $5, $6, $7, 'admin', 0)
		RETURNING id
	`, name, desc, ownerUserID, discountRate, maxMembers, pq.Array(allowedGroupIDs), inviteCode).Scan(&tid)
	if err != nil {
		var pqErr *pq.Error
		if errors.As(err, &pqErr) && pqErr.Code == "23505" {
			return nil, service.ErrTeamAlreadyOwner
		}
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO enterprise_team_members (team_id, user_id, role, status)
		VALUES ($1, $2, 'owner', 'active')
	`, tid, ownerUserID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return r.GetTeamByID(ctx, tid)
}

func (r *teamRepository) AdminUpdateTeam(ctx context.Context, teamID int64, status *string, discountRate *float64, maxMembers *int, allowedGroupIDs *[]int64) (*service.EnterpriseTeam, []string, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var oldStatus string
	var oldAllowed pq.Int64Array
	if err := tx.QueryRowContext(ctx, `
		SELECT status, allowed_group_ids FROM enterprise_teams WHERE id = $1 FOR UPDATE
	`, teamID).Scan(&oldStatus, &oldAllowed); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, service.ErrTeamNotFound
		}
		return nil, nil, err
	}

	sets := []string{"updated_at = NOW()"}
	args := make([]any, 0, 5)
	idx := 1
	if status != nil {
		sets = append(sets, fmt.Sprintf("status = $%d", idx))
		args = append(args, *status)
		idx++
	}
	if discountRate != nil {
		sets = append(sets, fmt.Sprintf("discount_rate = $%d", idx))
		args = append(args, *discountRate)
		idx++
	}
	if maxMembers != nil {
		sets = append(sets, fmt.Sprintf("max_members = $%d", idx))
		args = append(args, *maxMembers)
		idx++
	}
	if allowedGroupIDs != nil {
		sets = append(sets, fmt.Sprintf("allowed_group_ids = $%d", idx))
		args = append(args, pq.Array(*allowedGroupIDs))
		idx++
	}
	args = append(args, teamID)
	q := fmt.Sprintf("UPDATE enterprise_teams SET %s WHERE id = $%d", strings.Join(sets, ", "), idx)
	if _, err := tx.ExecContext(ctx, q, args...); err != nil {
		return nil, nil, err
	}

	finalStatus := oldStatus
	if status != nil {
		finalStatus = *status
	}
	finalAllowed := []int64(oldAllowed)
	if allowedGroupIDs != nil {
		finalAllowed = *allowedGroupIDs
	}

	var keysToInvalidate []string
	appendReturnedKeys := func(rows *sql.Rows) error {
		defer func() { _ = rows.Close() }()
		for rows.Next() {
			var rawKey string
			if scanErr := rows.Scan(&rawKey); scanErr != nil {
				return scanErr
			}
			if rawKey != "" {
				keysToInvalidate = append(keysToInvalidate, rawKey)
			}
		}
		return rows.Err()
	}

	if status != nil && (*status == service.TeamStatusSuspended || *status == service.TeamStatusClosed) {
		kRows, err := tx.QueryContext(ctx, `
			UPDATE api_keys k
			SET status = 'disabled', updated_at = NOW()
			FROM enterprise_team_keys tk
			WHERE tk.api_key_id = k.id AND tk.team_id = $1 AND k.deleted_at IS NULL
			RETURNING k.key
		`, teamID)
		if err != nil {
			return nil, nil, err
		}
		if err := appendReturnedKeys(kRows); err != nil {
			return nil, nil, err
		}
	} else {
		if allowedGroupIDs != nil && len(*allowedGroupIDs) > 0 {
			kRows, err := tx.QueryContext(ctx, `
				UPDATE api_keys k
				SET status = 'disabled', updated_at = NOW()
				FROM enterprise_team_keys tk
				WHERE tk.api_key_id = k.id
				  AND tk.team_id = $1
				  AND k.deleted_at IS NULL
				  AND k.status = 'active'
				  AND (k.group_id IS NULL OR NOT (k.group_id = ANY($2)))
				RETURNING k.key
			`, teamID, pq.Array(*allowedGroupIDs))
			if err != nil {
				return nil, nil, err
			}
			if err := appendReturnedKeys(kRows); err != nil {
				return nil, nil, err
			}
		}
		if oldStatus == service.TeamStatusSuspended && finalStatus == service.TeamStatusActive {
			var (
				kRows *sql.Rows
				qErr  error
			)
			if len(finalAllowed) > 0 {
				kRows, qErr = tx.QueryContext(ctx, `
					UPDATE api_keys k
					SET status = 'active', updated_at = NOW()
					FROM enterprise_team_keys tk
					JOIN enterprise_team_members m ON m.team_id = tk.team_id AND m.user_id = tk.member_user_id
					WHERE tk.api_key_id = k.id
					  AND tk.team_id = $1
					  AND m.status = 'active'
					  AND k.deleted_at IS NULL
					  AND k.status = 'disabled'
					  AND k.group_id IS NOT NULL
					  AND k.group_id = ANY($2)
					RETURNING k.key
				`, teamID, pq.Array(finalAllowed))
			} else {
				kRows, qErr = tx.QueryContext(ctx, `
					UPDATE api_keys k
					SET status = 'active', updated_at = NOW()
					FROM enterprise_team_keys tk
					JOIN enterprise_team_members m ON m.team_id = tk.team_id AND m.user_id = tk.member_user_id
					WHERE tk.api_key_id = k.id
					  AND tk.team_id = $1
					  AND m.status = 'active'
					  AND k.deleted_at IS NULL
					  AND k.status = 'disabled'
					RETURNING k.key
				`, teamID)
			}
			if qErr != nil {
				return nil, nil, qErr
			}
			if err := appendReturnedKeys(kRows); err != nil {
				return nil, nil, err
			}
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}
	t, err := r.GetTeamByID(ctx, teamID)
	return t, keysToInvalidate, err
}

func (r *teamRepository) AdminListApplications(ctx context.Context, status, search string, params pagination.PaginationParams) ([]service.TeamApplication, *pagination.PaginationResult, error) {
	page := params.Page
	if page <= 0 {
		page = 1
	}
	pageSize := params.PageSize
	if pageSize <= 0 {
		pageSize = 20
	}
	where := make([]string, 0, 2)
	args := make([]any, 0, 4)
	idx := 1
	if status != "" {
		where = append(where, fmt.Sprintf("a.status = $%d", idx))
		args = append(args, status)
		idx++
	}
	if search != "" {
		where = append(where, fmt.Sprintf("(a.team_name ILIKE $%d OR u.email ILIKE $%d)", idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}
	whereSQL := "TRUE"
	if len(where) > 0 {
		whereSQL = strings.Join(where, " AND ")
	}
	var total int64
	if err := r.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM enterprise_team_applications a JOIN users u ON u.id = a.user_id WHERE `+whereSQL, args...).Scan(&total); err != nil {
		return nil, nil, err
	}
	offset := (page - 1) * pageSize
	args = append(args, pageSize, offset)
	rows, err := r.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT
			a.id, a.user_id, COALESCE(u.email, ''), COALESCE(u.username, ''),
			a.team_name, a.apply_reason, a.qualification_type, a.fee_amount,
			a.fee_refunded_at, a.status, a.review_note, a.reviewed_by, a.reviewed_at,
			a.team_id, a.created_at, a.updated_at
		FROM enterprise_team_applications a
		JOIN users u ON u.id = a.user_id
		WHERE %s
		ORDER BY (a.status = 'pending') DESC, a.id DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, idx, idx+1), args...)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = rows.Close() }()

	out := make([]service.TeamApplication, 0, pageSize)
	for rows.Next() {
		var app service.TeamApplication
		var feeRefundedAt, reviewedAt sql.NullTime
		var reviewedBy, teamID sql.NullInt64
		if err := rows.Scan(
			&app.ID, &app.UserID, &app.UserEmail, &app.Username,
			&app.TeamName, &app.ApplyReason, &app.QualificationType, &app.FeeAmount,
			&feeRefundedAt, &app.Status, &app.ReviewNote, &reviewedBy, &reviewedAt,
			&teamID, &app.CreatedAt, &app.UpdatedAt,
		); err != nil {
			return nil, nil, err
		}
		if feeRefundedAt.Valid {
			v := feeRefundedAt.Time
			app.FeeRefundedAt = &v
		}
		if reviewedBy.Valid {
			v := reviewedBy.Int64
			app.ReviewedBy = &v
		}
		if reviewedAt.Valid {
			v := reviewedAt.Time
			app.ReviewedAt = &v
		}
		if teamID.Valid {
			v := teamID.Int64
			app.TeamID = &v
		}
		out = append(out, app)
	}
	pages := int(math.Ceil(float64(total) / float64(pageSize)))
	if pages < 1 {
		pages = 1
	}
	return out, &pagination.PaginationResult{Total: total, Page: page, PageSize: pageSize, Pages: pages}, rows.Err()
}

func (r *teamRepository) AdminApproveApplicationAtomic(ctx context.Context, appID, adminID int64, note string, discountRate float64, maxMembers int, allowedGroupIDs []int64, inviteCode string) (*service.TeamApplication, *service.EnterpriseTeam, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var app service.TeamApplication
	err = tx.QueryRowContext(ctx, `
		SELECT id, user_id, team_name, qualification_type, fee_amount, status
		FROM enterprise_team_applications
		WHERE id = $1
		FOR UPDATE
	`, appID).Scan(&app.ID, &app.UserID, &app.TeamName, &app.QualificationType, &app.FeeAmount, &app.Status)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil, service.ErrTeamAppNotFound
		}
		return nil, nil, err
	}
	if app.Status != service.TeamAppStatusPending {
		return nil, nil, service.ErrTeamAppAlreadyHandled
	}
	if err := lockUserAndCheckSubsiteConflictTx(ctx, tx, app.UserID); err != nil {
		return nil, nil, err
	}

	var tid int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO enterprise_teams (
			name, description, owner_user_id, status, discount_rate, max_members,
			allowed_group_ids, invite_code, qualification_type, fee_amount
		) VALUES ($1, '', $2, 'active', $3, $4, $5, $6, $7, $8)
		RETURNING id
	`, app.TeamName, app.UserID, discountRate, maxMembers, pq.Array(allowedGroupIDs), inviteCode, app.QualificationType, app.FeeAmount).Scan(&tid)
	if err != nil {
		var pqErr *pq.Error
		if errors.As(err, &pqErr) && pqErr.Code == "23505" {
			return nil, nil, service.ErrTeamAlreadyOwner
		}
		return nil, nil, err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO enterprise_team_members (team_id, user_id, role, status)
		VALUES ($1, $2, 'owner', 'active')
	`, tid, app.UserID); err != nil {
		return nil, nil, err
	}

	now := time.Now().UTC()
	if _, err := tx.ExecContext(ctx, `
		UPDATE enterprise_team_applications
		SET status = 'approved', review_note = $2, reviewed_by = $3, reviewed_at = $4, team_id = $5, updated_at = $4
		WHERE id = $1
	`, appID, note, adminID, now, tid); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}

	app.Status = service.TeamAppStatusApproved
	app.ReviewNote = note
	app.ReviewedBy = &adminID
	app.ReviewedAt = &now
	app.TeamID = &tid
	team, _ := r.GetTeamByID(ctx, tid)
	return &app, team, nil
}

func (r *teamRepository) AdminRejectApplicationAtomic(ctx context.Context, appID, adminID int64, note string) (*service.TeamApplication, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	var app service.TeamApplication
	err = tx.QueryRowContext(ctx, `
		SELECT id, user_id, team_name, qualification_type, fee_amount, status
		FROM enterprise_team_applications
		WHERE id = $1
		FOR UPDATE
	`, appID).Scan(&app.ID, &app.UserID, &app.TeamName, &app.QualificationType, &app.FeeAmount, &app.Status)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, service.ErrTeamAppNotFound
		}
		return nil, err
	}
	if app.Status != service.TeamAppStatusPending {
		return nil, service.ErrTeamAppAlreadyHandled
	}

	now := time.Now().UTC()
	if app.FeeAmount > 0 {
		if _, err := tx.ExecContext(ctx, `
			UPDATE users SET balance = balance + $2, updated_at = $3 WHERE id = $1 AND deleted_at IS NULL
		`, app.UserID, app.FeeAmount, now); err != nil {
			return nil, err
		}
		if err := insertBalanceLedgerTx(ctx, tx, app.UserID, app.FeeAmount, "企业团队申请驳回，退还开通费"); err != nil {
			return nil, err
		}
		app.FeeRefundedAt = &now
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE enterprise_team_applications
		SET status = 'rejected', review_note = $2, reviewed_by = $3, reviewed_at = $4,
		    fee_refunded_at = CASE WHEN fee_amount > 0 THEN $4 ELSE NULL END,
		    updated_at = $4
		WHERE id = $1
	`, appID, note, adminID, now); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	app.Status = service.TeamAppStatusRejected
	app.ReviewNote = note
	app.ReviewedBy = &adminID
	app.ReviewedAt = &now
	return &app, nil
}
