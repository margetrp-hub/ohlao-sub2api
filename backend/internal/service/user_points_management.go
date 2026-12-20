package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/google/uuid"
)

type PointsOrder struct {
	ID             string    `json:"id"`
	AccountID      string    `json:"accountId"`
	Source         string    `json:"source"`
	ExternalRef    string    `json:"externalRef"`
	Kind           string    `json:"kind"`
	Points         int64     `json:"points"`
	Status         string    `json:"status"`
	Note           string    `json:"note"`
	ResolutionNote string    `json:"resolutionNote"`
	CreatedAt      time.Time `json:"createdAt"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

const pointsOrderColumns = `id,account_id,source,external_ref,kind,points,status,note,resolution_note,created_at,updated_at`

func readPointsOrder(ctx context.Context, db *dbent.Client, where string, args ...any) (PointsOrder, error) {
	var o PointsOrder
	err := pointsOne(ctx, db, `SELECT `+pointsOrderColumns+` FROM user_points_orders WHERE `+where, args, &o.ID, &o.AccountID, &o.Source, &o.ExternalRef, &o.Kind, &o.Points, &o.Status, &o.Note, &o.ResolutionNote, &o.CreatedAt, &o.UpdatedAt)
	return o, err
}
func canonicalPointsAccount(ctx context.Context, db *dbent.Client, id string) (string, error) {
	for n := 0; n < 64; n++ {
		var next sql.NullString
		var disabled bool
		err := pointsOne(ctx, db, `SELECT a.merged_into,COALESCE(u.status<>'active' OR u.deleted_at IS NOT NULL,false) FROM user_points_accounts a LEFT JOIN users u ON a.user_id=u.id WHERE a.id=$1`, []any{id}, &next, &disabled)
		if errors.Is(err, sql.ErrNoRows) {
			return "", infraerrors.NotFound("POINTS_ACCOUNT_NOT_FOUND", "积分账户不存在")
		}
		if err != nil {
			return "", err
		}
		if disabled {
			return "", infraerrors.Forbidden("POINTS_USER_DISABLED", "绑定账号已停用")
		}
		if !next.Valid {
			return id, nil
		}
		id = next.String
	}
	return "", errors.New("points account merge cycle")
}
func (s *UsageService) ReservePointsOrder(ctx context.Context, in PointsOrder) (*PointsOrder, error) {
	if in.AccountID == "" || strings.TrimSpace(in.Source) == "" || len(in.Source) > 80 || strings.TrimSpace(in.ExternalRef) == "" || len(in.ExternalRef) > 160 || (in.Kind != "redemption" && in.Kind != "lottery") || in.Points < 1 || in.Points > 1000000000 || strings.TrimSpace(in.Note) == "" || len(in.Note) > 1000 {
		return nil, infraerrors.BadRequest("INVALID_POINTS_ORDER", "积分订单参数无效")
	}
	var result PointsOrder
	err := s.pointsTransactionForKeys(ctx, []string{pointsAccountLockKey(in.AccountID)}, func(db *dbent.Client) error {
		id, err := canonicalPointsAccount(ctx, db, in.AccountID)
		if err != nil {
			return err
		}
		if id != in.AccountID {
			if err = acquirePointsAdvisoryLock(ctx, db, pointsAccountLockKey(id)); err != nil {
				return err
			}
		}
		var ownerID sql.NullInt64
		var mergedInto sql.NullString
		if err = pointsOne(ctx, db, `SELECT user_id, merged_into FROM user_points_accounts WHERE id=$1 FOR UPDATE`, []any{id}, &ownerID, &mergedInto); err != nil {
			return err
		}
		if mergedInto.Valid && mergedInto.String != "" {
			return infraerrors.Conflict("POINTS_ACCOUNT_MERGED", "积分账号已发生合并，请重试")
		}
		if ownerID.Valid && ownerID.Int64 > 0 {
			if err = acquirePointsAdvisoryLock(ctx, db, pointsUserLockKey(ownerID.Int64)); err != nil {
				return err
			}
		}
		result, err = readPointsOrder(ctx, db, "source=$1 AND external_ref=$2", in.Source, in.ExternalRef)
		if err == nil {
			if result.AccountID != id || result.Kind != in.Kind || result.Points != in.Points || result.Note != in.Note {
				return infraerrors.Conflict("points_idempotency_conflict", "同一订单号不能用于不同交易")
			}
			return nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		balance, err := pointsBalance(ctx, db, id)
		if err != nil {
			return err
		}
		if balance < in.Points {
			return infraerrors.Conflict("insufficient_points", "可用积分不足")
		}
		in.ID = uuid.NewString()
		in.AccountID = id
		if _, err = db.ExecContext(ctx, `INSERT INTO user_points_orders(id,account_id,source,external_ref,kind,points,status,note) VALUES($1,$2,$3,$4,$5,$6,'reserved',$7)`, in.ID, id, in.Source, in.ExternalRef, in.Kind, in.Points, in.Note); err != nil {
			return err
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES($1,$2,'redemption',$3,$4,$5)`, in.ID+"_debit", id, -in.Points, "order:"+in.ID+":debit", in.Note); err != nil {
			return err
		}
		result, err = readPointsOrder(ctx, db, "id=$1", in.ID)
		return err
	})
	return &result, err
}
func (s *UsageService) ResolvePointsOrder(ctx context.Context, id, status, note string) (*PointsOrder, error) {
	if (status != "committed" && status != "refunded") || strings.TrimSpace(note) == "" || len(note) > 1000 {
		return nil, infraerrors.BadRequest("INVALID_POINTS_RESOLUTION", "处理状态及凭据必填")
	}
	var result PointsOrder
	err := s.pointsTransactionForKeys(ctx, []string{"order:" + id}, func(db *dbent.Client) error {
		var err error
		result, err = readPointsOrder(ctx, db, "id=$1", id)
		if errors.Is(err, sql.ErrNoRows) {
			return infraerrors.NotFound("POINTS_ORDER_NOT_FOUND", "积分订单不存在")
		}
		if err != nil {
			return err
		}
		var ownerID sql.NullInt64
		if err = pointsOne(ctx, db, `SELECT user_id FROM user_points_accounts WHERE id=$1`, []any{result.AccountID}, &ownerID); err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if ownerID.Valid && ownerID.Int64 > 0 {
			if err = acquirePointsAdvisoryLock(ctx, db, pointsUserLockKey(ownerID.Int64)); err != nil {
				return err
			}
		}
		if result.Status == status {
			return nil
		}
		if result.Status != "reserved" {
			return infraerrors.Conflict("points_order_finalized", "订单已结算")
		}
		if status == "refunded" {
			if _, err = db.ExecContext(ctx, `INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES($1,$2,'adjustment',$3,$4,$5)`, id+"_refund", result.AccountID, result.Points, "order:"+id+":refund", note); err != nil {
				return err
			}
			if _, err = pointsBalance(ctx, db, result.AccountID); err != nil {
				return err
			}
		}
		if _, err = db.ExecContext(ctx, `UPDATE user_points_orders SET status=$1,resolution_note=$2,updated_at=NOW() WHERE id=$3`, status, note, id); err != nil {
			return err
		}
		result, err = readPointsOrder(ctx, db, "id=$1", id)
		return err
	})
	return &result, err
}

// Invitation ownership is verified by the authenticated external points integration. A
// global per-code high-water mark preserves historical duplicate protection.
func (s *UsageService) CreditPointsInvite(ctx context.Context, identity PointsIdentity, code string, count, rate int64) error {
	validCode := len(code) >= 4 && len(code) <= 32
	for _, char := range code {
		allowed := (char >= 'A' && char <= 'Z') || (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9') || char == '_' || char == '-'
		if !allowed {
			validCode = false
		}
	}
	if !identity.valid() || !validCode || count < 0 || rate < 1 || rate > 100000 || count > 9007199254740991/rate {
		return infraerrors.BadRequest("INVALID_POINTS_INVITE", "邀请积分参数无效")
	}
	return s.pointsTransactionForKeys(ctx, []string{pointsIdentityLockKey(identity)}, func(db *dbent.Client) error {
		var id string
		err := pointsOne(ctx, db, `SELECT account_id FROM user_points_identities WHERE transport=$1 AND instance=$2 AND subject=$3`, []any{identity.Transport, identity.Instance, identity.Subject}, &id)
		if err != nil {
			return err
		}
		id, err = canonicalPointsAccount(ctx, db, id)
		if err != nil {
			return err
		}
		var ownerID sql.NullInt64
		if err = pointsOne(ctx, db, `SELECT user_id FROM user_points_accounts WHERE id=$1`, []any{id}, &ownerID); err != nil {
			return err
		}
		if ownerID.Valid && ownerID.Int64 > 0 {
			if err = acquirePointsAdvisoryLock(ctx, db, pointsUserLockKey(ownerID.Int64)); err != nil {
				return err
			}
		}
		prefix := "invite:" + strings.ToUpper(code) + ":"
		var previous int64
		err = pointsOne(ctx, db, `SELECT COALESCE(MAX(CASE WHEN substring(reference_key FROM $2::int) ~ '^[0-9]+$' THEN substring(reference_key FROM $2::int)::bigint END),0) FROM user_points_entries WHERE starts_with(reference_key,$1)`, []any{prefix, len(prefix) + 1}, &previous)
		if err != nil {
			return err
		}
		if count <= previous {
			return nil
		}
		_, err = db.ExecContext(ctx, `INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES($1,$2,'invite',$3,$4,'邀请奖励同步')`, uuid.NewString(), id, (count-previous)*rate, fmt.Sprintf("%s%d", prefix, count))
		if err != nil {
			return err
		}
		_, err = pointsBalance(ctx, db, id)
		return err
	})
}

func (s *UsageService) PointsManagement(ctx context.Context, path string, limit, offset int, q, status, accountID string) (any, error) {
	if limit < 1 || limit > 200 || offset < 0 || offset > 1000000 || len(q) > 160 {
		return nil, infraerrors.BadRequest("INVALID_POINTS_PAGE", "积分查询参数无效")
	}
	if path == "accounts" {
		rows, err := s.entClient.QueryContext(ctx, `SELECT a.id,COALESCE((SELECT SUM(points) FROM user_points_entries e WHERE e.account_id=a.id),0),(SELECT count(*) FROM user_points_identities i WHERE i.account_id=a.id),COALESCE(a.user_id::text,''),a.created_at FROM user_points_accounts a WHERE a.merged_into IS NULL AND ($1='' OR strpos(a.id,$1)>0 OR a.user_id::text=$1 OR EXISTS(SELECT 1 FROM user_points_identities i WHERE i.account_id=a.id AND strpos(i.subject,$1)>0)) ORDER BY a.created_at DESC,a.id LIMIT $2 OFFSET $3`, q, limit+1, offset)
		if err != nil {
			return nil, err
		}
		defer func() { _ = rows.Close() }()
		items := []map[string]any{}
		for rows.Next() {
			var id, user string
			var balance int64
			var identities int
			var created time.Time
			if err = rows.Scan(&id, &balance, &identities, &user, &created); err != nil {
				return nil, err
			}
			items = append(items, map[string]any{"id": id, "balance": balance, "identityCount": identities, "users": user, "createdAt": created})
		}
		if err = rows.Err(); err != nil {
			return nil, err
		}
		return map[string]any{"items": items[:min(limit, len(items))], "hasMore": len(items) > limit, "limit": limit, "offset": offset}, nil
	}
	if strings.HasPrefix(path, "accounts/") {
		var result any
		err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
			id, err := canonicalPointsAccount(ctx, db, strings.TrimPrefix(path, "accounts/"))
			if err != nil {
				return err
			}
			a, err := pointsRead(ctx, db, id, limit, offset)
			if err != nil {
				return err
			}
			rows, err := db.QueryContext(ctx, `SELECT transport,instance,subject FROM user_points_identities WHERE account_id=$1`, id)
			if err != nil {
				return err
			}
			defer func() { _ = rows.Close() }()
			identities := []map[string]string{}
			for rows.Next() {
				var t, i, u string
				if err = rows.Scan(&t, &i, &u); err != nil {
					return err
				}
				identities = append(identities, map[string]string{"transport": t, "transportInstance": i, "senderRef": u})
			}
			if err = rows.Err(); err != nil {
				return err
			}
			result = map[string]any{"id": id, "balance": a.Balance, "identities": identities, "entries": a.Entries, "hasMore": a.HasMore, "limit": limit, "offset": offset}
			return nil
		})
		return result, err
	}
	if path == "orders" {
		if status != "" && status != "reserved" && status != "committed" && status != "refunded" {
			return nil, infraerrors.BadRequest("INVALID_POINTS_STATUS", "订单状态无效")
		}
		rows, err := s.entClient.QueryContext(ctx, `SELECT row_to_json(o) FROM (SELECT id,account_id AS "accountId",source,external_ref AS "externalRef",kind,points,status,note,resolution_note AS "resolutionNote",created_at AS "createdAt",updated_at AS "updatedAt" FROM user_points_orders WHERE ($1='' OR status=$1) AND ($2='' OR account_id=$2) ORDER BY created_at DESC,id LIMIT $3 OFFSET $4)o`, status, accountID, limit+1, offset)
		if err != nil {
			return nil, err
		}
		defer func() { _ = rows.Close() }()
		items := []json.RawMessage{}
		for rows.Next() {
			var raw []byte
			if err = rows.Scan(&raw); err != nil {
				return nil, err
			}
			items = append(items, json.RawMessage(raw))
		}
		if err = rows.Err(); err != nil {
			return nil, err
		}
		return map[string]any{"items": items[:min(limit, len(items))], "hasMore": len(items) > limit, "limit": limit, "offset": offset}, nil
	}
	return nil, infraerrors.NotFound("POINTS_ROUTE_NOT_FOUND", "积分接口不存在")
}
