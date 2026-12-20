package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"sort"
	"strconv"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/google/uuid"
	"github.com/lib/pq"
)

const consumptionPointsMicrosUnit int64 = 1_000_000

var ErrPointsAccountRequired = infraerrors.Conflict("points_account_required", "请先开通积分账户")

type PointsPolicy struct {
	CheckInEnabled           bool  `json:"check_in_enabled"`
	CheckInPoints            int64 `json:"check_in_points"`
	ConsumptionRewardEnabled bool  `json:"consumption_reward_enabled"`
	ConsumptionPointsPerUSD  int64 `json:"consumption_points_per_usd"`
}

type PointsIdentity struct {
	Transport string `json:"transport"`
	Instance  string `json:"instance"`
	Subject   string `json:"subject"`
}

func (i PointsIdentity) valid() bool {
	return (i.Transport == "qq_official" || i.Transport == "qq_official_webhook" || i.Transport == "aiocqhttp" || i.Transport == "onebot" || i.Transport == "newapi" || i.Transport == "bot_webhook") &&
		len(i.Instance) > 0 && len(i.Instance) <= 200 && len(i.Subject) > 0 && len(i.Subject) <= 128 && strings.TrimSpace(i.Instance) == i.Instance && strings.TrimSpace(i.Subject) == i.Subject
}

type PointsEntry struct {
	ID                string    `json:"id"`
	Type              string    `json:"type"`
	Points            int64     `json:"points"`
	ReferenceKey      string    `json:"referenceKey"`
	Note              string    `json:"note"`
	Transport         string    `json:"transport,omitempty"`
	TransportInstance string    `json:"transportInstance,omitempty"`
	SenderRef         string    `json:"senderRef,omitempty"`
	CreatedAt         time.Time `json:"createdAt"`
}

type PointsAccount struct {
	AccountID                string        `json:"accountId"`
	Balance                  int64         `json:"balance"`
	Day                      string        `json:"day"`
	CheckedIn                bool          `json:"checkedIn"`
	CheckInPoints            int64         `json:"checkInPoints"`
	CheckInEnabled           bool          `json:"checkInEnabled"`
	ConsumptionRewardEnabled bool          `json:"consumptionRewardEnabled"`
	ConsumptionPointsPerUSD  int64         `json:"consumptionPointsPerUsd"`
	PendingConsumptionMicros int64         `json:"pendingConsumptionMicros"`
	Linked                   bool          `json:"linked"`
	Entries                  []PointsEntry `json:"entries"`
	HasMore                  bool          `json:"hasMore"`
	Limit                    int           `json:"limit"`
	Offset                   int           `json:"offset"`
}

func pointsOne(ctx context.Context, db *dbent.Client, query string, args []any, dest ...any) error {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		if rows.Err() != nil {
			return rows.Err()
		}
		return sql.ErrNoRows
	}
	return rows.Scan(dest...)
}

func pointsDay(now time.Time) string {
	return now.In(time.FixedZone("Asia/Shanghai", 8*3600)).Format("2006-01-02")
}

func pointsPolicy(ctx context.Context, db *dbent.Client) (PointsPolicy, error) {
	p := PointsPolicy{
		CheckInEnabled:           true,
		CheckInPoints:            10,
		ConsumptionRewardEnabled: false,
		ConsumptionPointsPerUSD:  10,
	}
	var raw string
	if err := pointsOne(ctx, db, `SELECT COALESCE((SELECT value FROM settings WHERE key='ohlao_points_policy'),'')`, nil, &raw); err != nil {
		return p, err
	}
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &p); err != nil {
			return p, err
		}
	}
	if p.CheckInPoints < 1 || p.CheckInPoints > 100000 {
		return p, errors.New("invalid points policy")
	}
	if p.ConsumptionPointsPerUSD < 0 || p.ConsumptionPointsPerUSD > 100000 {
		return p, errors.New("invalid consumption points policy")
	}
	return p, nil
}

func (s *UsageService) GetPointsPolicy(ctx context.Context) (PointsPolicy, error) {
	return pointsPolicy(ctx, s.entClient)
}

func (s *UsageService) SavePointsPolicy(ctx context.Context, p PointsPolicy) error {
	if p.CheckInPoints < 1 || p.CheckInPoints > 100000 {
		return infraerrors.BadRequest("INVALID_POINTS_POLICY", "签到积分须为1至100000的整数")
	}
	if p.ConsumptionPointsPerUSD < 0 || p.ConsumptionPointsPerUSD > 100000 {
		return infraerrors.BadRequest("INVALID_POINTS_POLICY", "消费返积分倍率须为0至100000的整数")
	}
	if p.ConsumptionRewardEnabled && p.ConsumptionPointsPerUSD < 1 {
		return infraerrors.BadRequest("INVALID_POINTS_POLICY", "开启消费返积分时，每美元返还积分须为1至100000")
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return err
	}
	rateValue := "0"
	if p.ConsumptionRewardEnabled {
		rateValue = strconv.FormatInt(p.ConsumptionPointsPerUSD, 10)
	}
	return s.pointsTransaction(ctx, func(db *dbent.Client) error {
		if _, err := db.ExecContext(ctx, `INSERT INTO settings(key,value,updated_at) VALUES('ohlao_points_policy',$1,NOW()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()`, string(raw)); err != nil {
			return err
		}
		_, err = db.ExecContext(ctx, `INSERT INTO settings(key,value,updated_at) VALUES('points_consumption_rate_per_usd',$1,NOW()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()`, rateValue)
		return err
	})
}

func isUndefinedTableErr(err error) bool {
	var pqErr *pq.Error
	return errors.As(err, &pqErr) && pqErr != nil && string(pqErr.Code) == "42P01"
}

func pointsConsumptionAccrualTableExists(ctx context.Context, db *dbent.Client) (bool, error) {
	var reg sql.NullString
	err := pointsOne(ctx, db, `SELECT to_regclass('user_points_consumption_accrual')::text`, nil, &reg)
	if err != nil {
		return false, err
	}
	return reg.Valid && reg.String != "", nil
}

func readUserPendingConsumptionMicrosTx(ctx context.Context, db *dbent.Client, userID int64) (int64, error) {
	if userID <= 0 {
		return 0, nil
	}
	exists, err := pointsConsumptionAccrualTableExists(ctx, db)
	if err != nil || !exists {
		return 0, err
	}
	var pending int64
	err = pointsOne(ctx, db, `SELECT pending_micros FROM user_points_consumption_accrual WHERE user_id=$1`, []any{userID}, &pending)
	if errors.Is(err, sql.ErrNoRows) || isUndefinedTableErr(err) {
		return 0, nil
	}
	return pending, err
}

func (s *UsageService) hasSettleableConsumptionPoints(ctx context.Context, userID int64) (bool, error) {
	if userID <= 0 || s == nil || s.entClient == nil {
		return false, nil
	}
	var pending int64
	err := pointsOne(ctx, s.entClient, `SELECT pending_micros FROM user_points_consumption_accrual WHERE user_id=$1`, []any{userID}, &pending)
	if errors.Is(err, sql.ErrNoRows) || isUndefinedTableErr(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return pending >= consumptionPointsMicrosUnit, nil
}

// settlePendingConsumptionPointsTx 在持锁写事务内把累积满 1 积分的消费微积分正式入账，保留余数零头。
func settlePendingConsumptionPointsTx(ctx context.Context, db *dbent.Client, userID int64, accountID string) (int64, int64, error) {
	if userID <= 0 || accountID == "" {
		return 0, 0, nil
	}
	exists, err := pointsConsumptionAccrualTableExists(ctx, db)
	if err != nil || !exists {
		return 0, 0, err
	}
	var pending int64
	err = pointsOne(ctx, db, `SELECT pending_micros FROM user_points_consumption_accrual WHERE user_id=$1 FOR UPDATE`, []any{userID}, &pending)
	if errors.Is(err, sql.ErrNoRows) || isUndefinedTableErr(err) {
		return 0, 0, nil
	}
	if err != nil {
		return 0, 0, err
	}
	if pending < consumptionPointsMicrosUnit {
		return 0, pending, nil
	}
	award := pending / consumptionPointsMicrosUnit
	rem := pending % consumptionPointsMicrosUnit
	if _, err := db.ExecContext(ctx, `UPDATE user_points_consumption_accrual SET pending_micros=$2, total_rewarded_points=total_rewarded_points+$3, updated_at=NOW() WHERE user_id=$1`, userID, rem, award); err != nil {
		return 0, 0, err
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES($1,$2,'consumption_reward',$3,$4,$5)`, uuid.NewString(), accountID, award, "consumption:"+uuid.NewString(), "API/创作消费自动返积分"); err != nil {
		return 0, 0, err
	}
	return award, rem, nil
}

func pointsAdvisoryLockID(key string) int64 {
	h := fnv.New64a()
	_, _ = h.Write([]byte("ohlao:points:" + key))
	v := int64(h.Sum64())
	if v == 0 {
		return 1
	}
	return v
}

func pointsAccountLockKey(accountID string) string {
	return "acct:" + accountID
}

func pointsIdentityLockKey(identity PointsIdentity) string {
	return "identity:" + identity.Transport + ":" + identity.Instance + ":" + identity.Subject
}

func pointsUserLockKey(userID int64) string {
	return fmt.Sprintf("user:%d", userID)
}

func acquirePointsAdvisoryLock(ctx context.Context, db *dbent.Client, key string) error {
	_, err := db.ExecContext(ctx, `SELECT pg_advisory_xact_lock($1)`, pointsAdvisoryLockID(key))
	return err
}

func normalizePointsLockKeys(keys []string) []string {
	if len(keys) == 0 {
		return nil
	}
	seen := make(map[string]struct{}, len(keys))
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		if k == "" {
			continue
		}
		if _, ok := seen[k]; ok {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func (s *UsageService) pointsTransactionForKeys(ctx context.Context, keys []string, fn func(*dbent.Client) error) error {
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for _, key := range normalizePointsLockKeys(keys) {
		if err = acquirePointsAdvisoryLock(ctx, tx.Client(), key); err != nil {
			return err
		}
	}
	if err = fn(tx.Client()); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *UsageService) pointsTransaction(ctx context.Context, fn func(*dbent.Client) error) error {
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err = fn(tx.Client()); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *UsageService) pointsReadTransaction(ctx context.Context, fn func(*dbent.Client) error) error {
	tx, err := s.entClient.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err = fn(tx.Client()); err != nil {
		return err
	}
	return tx.Commit()
}

func validatePointsOperation(action string, limit, offset int) error {
	if (action != "read" && action != "register" && action != "checkin") || limit < 1 || limit > 50 || offset < 0 || offset > 1000000 {
		return infraerrors.BadRequest("INVALID_POINTS_REQUEST", "积分操作或分页无效")
	}
	return nil
}

func pointsBalance(ctx context.Context, db *dbent.Client, id string) (int64, error) {
	var balance int64
	err := pointsOne(ctx, db, `SELECT COALESCE(SUM(points),0) FROM user_points_entries WHERE account_id=$1`, []any{id}, &balance)
	if err == nil && (balance < -9007199254740991 || balance > 9007199254740991) {
		return 0, errors.New("points balance exceeds supported range")
	}
	return balance, err
}

func pointsUserAccount(ctx context.Context, db *dbent.Client, userID int64, create bool) (string, error) {
	if create {
		_, err := db.ExecContext(ctx, `INSERT INTO user_points_accounts(id,user_id) SELECT $1,id FROM users WHERE id=$2 AND deleted_at IS NULL AND status='active' ON CONFLICT(user_id) DO NOTHING`, uuid.NewString(), userID)
		if err != nil {
			return "", err
		}
	}
	var id string
	err := pointsOne(ctx, db, `SELECT a.id FROM user_points_accounts a JOIN users u ON u.id=a.user_id WHERE u.id=$1 AND u.deleted_at IS NULL AND u.status='active'`, []any{userID}, &id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrPointsAccountRequired
	}
	return id, err
}

func pointsRead(ctx context.Context, db *dbent.Client, id string, limit, offset int) (*PointsAccount, error) {
	p, err := pointsPolicy(ctx, db)
	if err != nil {
		return nil, err
	}
	a := &PointsAccount{
		AccountID:                id,
		Day:                      pointsDay(time.Now()),
		CheckInPoints:            p.CheckInPoints,
		CheckInEnabled:           p.CheckInEnabled,
		ConsumptionRewardEnabled: p.ConsumptionRewardEnabled,
		ConsumptionPointsPerUSD:  p.ConsumptionPointsPerUSD,
		Entries:                  []PointsEntry{},
		Limit:                    limit,
		Offset:                   offset,
	}
	var ownerID sql.NullInt64
	err = pointsOne(ctx, db, `SELECT COALESCE((SELECT SUM(points) FROM user_points_entries WHERE account_id=$1),0),EXISTS(SELECT 1 FROM user_points_checkins WHERE account_id=$1 AND day=$2),EXISTS(SELECT 1 FROM user_points_identities WHERE account_id=$1),(SELECT user_id FROM user_points_accounts WHERE id=$1)`, []any{id, a.Day}, &a.Balance, &a.CheckedIn, &a.Linked, &ownerID)
	if err != nil {
		return nil, err
	}
	if ownerID.Valid && ownerID.Int64 > 0 {
		pendingMicros, pErr := readUserPendingConsumptionMicrosTx(ctx, db, ownerID.Int64)
		if pErr != nil {
			return nil, pErr
		}
		a.PendingConsumptionMicros = pendingMicros
	}
	rows, err := db.QueryContext(ctx, `SELECT id,type,points,created_at,reference_key,note,COALESCE(origin_identity->>'transport',''),COALESCE(origin_identity->>'instance',''),COALESCE(origin_identity->>'subject','') FROM user_points_entries WHERE account_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`, id, limit+1, offset)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var e PointsEntry
		if err = rows.Scan(&e.ID, &e.Type, &e.Points, &e.CreatedAt, &e.ReferenceKey, &e.Note, &e.Transport, &e.TransportInstance, &e.SenderRef); err != nil {
			return nil, err
		}
		a.Entries = append(a.Entries, e)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	a.HasMore = len(a.Entries) > limit
	if a.HasMore {
		a.Entries = a.Entries[:limit]
	}
	return a, nil
}

func pointsCheckin(ctx context.Context, db *dbent.Client, id string) (bool, error) {
	p, err := pointsPolicy(ctx, db)
	if err != nil {
		return false, err
	}
	if !p.CheckInEnabled {
		return false, infraerrors.Conflict("checkin_disabled", "签到暂未开放")
	}
	day := pointsDay(time.Now())
	r, err := db.ExecContext(ctx, `INSERT INTO user_points_checkins(account_id,day) VALUES($1,$2) ON CONFLICT DO NOTHING`, id, day)
	if err != nil {
		return false, err
	}
	n, err := r.RowsAffected()
	if err != nil || n == 0 {
		return false, err
	}
	_, err = db.ExecContext(ctx, `INSERT INTO user_points_entries(id,account_id,type,points,reference_key,note) VALUES($1,$2,'check_in',$3,$4,'每日签到')`, uuid.NewString(), id, p.CheckInPoints, "check-in:"+day)
	if err == nil {
		_, err = pointsBalance(ctx, db, id)
	}
	return err == nil, err
}

func (s *UsageService) UserPoints(ctx context.Context, userID int64, action string, limit, offset int) (*PointsAccount, bool, error) {
	if err := validatePointsOperation(action, limit, offset); err != nil {
		return nil, false, err
	}
	needSettle := false
	if action == "read" {
		var err error
		needSettle, err = s.hasSettleableConsumptionPoints(ctx, userID)
		if err != nil {
			return nil, false, err
		}
	}
	var account *PointsAccount
	awarded := false
	run := func(db *dbent.Client) error {
		if action != "read" {
			if isActiveSubsiteOwnerTx(ctx, db, userID) {
				return infraerrors.Forbidden("SUBSITE_OWNER_POINTS_DISABLED", "分站站长账号不参与主站积分签到与注册")
			}
			effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, subErr := resolveEffectiveGameSubsiteTx(ctx, db, userID, nil)
			if subErr == nil && (isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)) {
				if pol, pErr := readLotteryPolicyTx(ctx, db); pErr == nil && (!pol.AllowSubsiteUsers || !subsiteGameEnabled) {
					return infraerrors.Forbidden("POINTS_SUBSITE_DISABLED", "当前分站暂未开放积分活动")
				}
			}
		}
		id, err := pointsUserAccount(ctx, db, userID, action == "register" || needSettle)
		if err != nil {
			return err
		}
		if action != "read" || needSettle {
			if _, _, err := settlePendingConsumptionPointsTx(ctx, db, userID, id); err != nil {
				return err
			}
		}
		if action == "checkin" {
			awarded, err = pointsCheckin(ctx, db, id)
			if err != nil {
				return err
			}
			offset = 0
		}
		account, err = pointsRead(ctx, db, id, limit, offset)
		return err
	}
	var err error
	if action == "read" && !needSettle {
		err = s.pointsReadTransaction(ctx, run)
	} else {
		err = s.pointsTransactionForKeys(ctx, []string{pointsUserLockKey(userID)}, run)
	}
	return account, awarded, err
}

func (s *UsageService) ExternalPoints(ctx context.Context, identity PointsIdentity, action string, limit, offset int) (*PointsAccount, bool, error) {
	if err := validatePointsOperation(action, limit, offset); err != nil {
		return nil, false, err
	}
	if !identity.valid() {
		return nil, false, infraerrors.BadRequest("INVALID_POINTS_IDENTITY", "无效的关联身份")
	}
	var account *PointsAccount
	awarded := false
	run := func(db *dbent.Client) error {
		var id string
		err := pointsOne(ctx, db, `SELECT account_id FROM user_points_identities WHERE transport=$1 AND instance=$2 AND subject=$3`, []any{identity.Transport, identity.Instance, identity.Subject}, &id)
		if errors.Is(err, sql.ErrNoRows) && action == "register" {
			id = uuid.NewString()
			if _, err = db.ExecContext(ctx, `INSERT INTO user_points_accounts(id) VALUES($1)`, id); err != nil {
				return err
			}
			_, err = db.ExecContext(ctx, `INSERT INTO user_points_identities(transport,instance,subject,account_id) VALUES($1,$2,$3,$4)`, identity.Transport, identity.Instance, identity.Subject, id)
		}
		if errors.Is(err, sql.ErrNoRows) {
			return ErrPointsAccountRequired
		}
		if err != nil {
			return err
		}
		var ownerID sql.NullInt64
		var disabled bool
		if err = pointsOne(ctx, db, `SELECT a.user_id, COALESCE(u.status<>'active' OR u.deleted_at IS NOT NULL, false) FROM user_points_accounts a LEFT JOIN users u ON a.user_id=u.id WHERE a.id=$1`, []any{id}, &ownerID, &disabled); err != nil {
			return err
		}
		if disabled {
			return infraerrors.Forbidden("POINTS_USER_DISABLED", "绑定账号已停用")
		}
		if action != "read" && ownerID.Valid && ownerID.Int64 > 0 {
			if err = acquirePointsAdvisoryLock(ctx, db, pointsUserLockKey(ownerID.Int64)); err != nil {
				return err
			}
		}
		if action == "checkin" {
			awarded, err = pointsCheckin(ctx, db, id)
			if err != nil {
				return err
			}
			offset = 0
		}
		account, err = pointsRead(ctx, db, id, limit, offset)
		return err
	}
	var err error
	if action == "read" {
		err = s.pointsReadTransaction(ctx, run)
	} else {
		err = s.pointsTransactionForKeys(ctx, []string{pointsIdentityLockKey(identity)}, run)
	}
	return account, awarded, err
}

type PointsBindingCode struct {
	Code      string    `json:"code"`
	ExpiresAt time.Time `json:"expires_at"`
}

func (s *UsageService) CreatePointsBindingCode(ctx context.Context, userID int64) (*PointsBindingCode, error) {
	var secret [16]byte
	if _, err := rand.Read(secret[:]); err != nil {
		return nil, err
	}
	code := strings.ToUpper(hex.EncodeToString(secret[:]))
	hash := sha256.Sum256([]byte(code))
	result := &PointsBindingCode{Code: code, ExpiresAt: time.Now().Add(10 * time.Minute)}
	err := s.pointsTransactionForKeys(ctx, []string{pointsUserLockKey(userID)}, func(db *dbent.Client) error {
		if isActiveSubsiteOwnerTx(ctx, db, userID) {
			return infraerrors.Forbidden("SUBSITE_OWNER_POINTS_DISABLED", "分站站长账号不支持绑定主站积分身份")
		}
		effectiveSubsiteID, isSubsiteUser, subsiteGameEnabled, subErr := resolveEffectiveGameSubsiteTx(ctx, db, userID, nil)
		if subErr == nil && (isSubsiteUser || (effectiveSubsiteID != nil && *effectiveSubsiteID > 0)) {
			if pol, pErr := readLotteryPolicyTx(ctx, db); pErr == nil && (!pol.AllowSubsiteUsers || !subsiteGameEnabled) {
				return infraerrors.Forbidden("POINTS_SUBSITE_DISABLED", "当前分站暂未开放积分绑定")
			}
		}
		if _, err := pointsUserAccount(ctx, db, userID, true); err != nil {
			return err
		}
		if _, err := db.ExecContext(ctx, `DELETE FROM user_points_binding_codes WHERE user_id=$1 OR expires_at<NOW()`, userID); err != nil {
			return err
		}
		_, err := db.ExecContext(ctx, `INSERT INTO user_points_binding_codes(code_hash,user_id,expires_at) VALUES($1,$2,$3)`, hex.EncodeToString(hash[:]), userID, result.ExpiresAt)
		return err
	})
	return result, err
}

func (s *UsageService) BindPointsIdentity(ctx context.Context, code string, identity PointsIdentity) error {
	code = strings.ToUpper(strings.TrimSpace(code))
	if len(code) != 32 || !identity.valid() {
		return infraerrors.BadRequest("INVALID_BINDING_CODE", "绑定码或身份无效")
	}
	hash := sha256.Sum256([]byte(code))
	raw, _ := json.Marshal(identity)
	return s.pointsTransactionForKeys(ctx, []string{pointsIdentityLockKey(identity)}, func(db *dbent.Client) error {
		var userID int64
		var expires time.Time
		var consumed sql.NullString
		err := pointsOne(ctx, db, `SELECT user_id,expires_at,consumed_by FROM user_points_binding_codes WHERE code_hash=$1 FOR UPDATE`, []any{hex.EncodeToString(hash[:])}, &userID, &expires, &consumed)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && time.Now().After(expires)) {
			return infraerrors.Conflict("BINDING_CODE_EXPIRED", "绑定码已失效，请在个人中心重新生成")
		}
		if err != nil {
			return err
		}
		if err = acquirePointsAdvisoryLock(ctx, db, pointsUserLockKey(userID)); err != nil {
			return err
		}
		if consumed.Valid {
			var previous PointsIdentity
			if json.Unmarshal([]byte(consumed.String), &previous) == nil && previous == identity {
				return nil
			}
			return infraerrors.Conflict("BINDING_CODE_USED", "绑定码已使用")
		}
		target, err := pointsUserAccount(ctx, db, userID, true)
		if err != nil {
			return err
		}
		var source string
		var owner sql.NullInt64
		err = pointsOne(ctx, db, `SELECT a.id,a.user_id FROM user_points_identities i JOIN user_points_accounts a ON a.id=i.account_id WHERE i.transport=$1 AND i.instance=$2 AND i.subject=$3`, []any{identity.Transport, identity.Instance, identity.Subject}, &source, &owner)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if owner.Valid && owner.Int64 != userID {
			return infraerrors.Conflict("IDENTITY_ALREADY_BOUND", "此账号已绑定其他用户，请先从原账号解除绑定")
		}
		if source != "" && source != target {
			// Acquire account advisory locks and row locks in deterministic sorted order to serialize
			// against concurrent ReservePointsOrder / ResolvePointsOrder operations.
			firstAcct, secondAcct := source, target
			if firstAcct > secondAcct {
				firstAcct, secondAcct = secondAcct, firstAcct
			}
			for _, acctID := range []string{firstAcct, secondAcct} {
				if err = acquirePointsAdvisoryLock(ctx, db, pointsAccountLockKey(acctID)); err != nil {
					return err
				}
			}
			for _, acctID := range []string{firstAcct, secondAcct} {
				var mergedInto sql.NullString
				if err = pointsOne(ctx, db, `SELECT merged_into FROM user_points_accounts WHERE id=$1 FOR UPDATE`, []any{acctID}, &mergedInto); err != nil {
					return err
				}
				if mergedInto.Valid && mergedInto.String != "" {
					return infraerrors.Conflict("POINTS_ACCOUNT_MERGED", "积分账号已发生合并，请重试")
				}
			}
			var reservedOrders int64
			if err = pointsOne(ctx, db, `SELECT COUNT(*) FROM user_points_orders WHERE account_id=$1 AND status='reserved'`, []any{source}, &reservedOrders); err != nil {
				return err
			}
			if reservedOrders > 0 {
				return infraerrors.Conflict("POINTS_PENDING_ORDERS", "源积分账号存在处理中的订单，请等待订单完成后再绑定")
			}

			// Enforce daily check-in cap across merged identities: skip check-in entries
			// whose day already has a check-in credit on the target account.
			if _, err = db.ExecContext(ctx, `
				UPDATE user_points_entries e
				SET account_id = $1
				WHERE e.account_id = $2
				  AND (
					e.type <> 'check_in'
					OR NOT EXISTS (
						SELECT 1 FROM user_points_entries existing
						WHERE existing.account_id = $1
						  AND existing.type = 'check_in'
						  AND existing.reference_key = e.reference_key
					)
				  )`, target, source); err != nil {
				return err
			}
			if _, err = db.ExecContext(ctx, `INSERT INTO user_points_checkins(account_id,day) SELECT $1,day FROM user_points_checkins WHERE account_id=$2 ON CONFLICT DO NOTHING`, target, source); err != nil {
				return err
			}
			if _, err = db.ExecContext(ctx, `UPDATE user_points_identities SET account_id=$1 WHERE account_id=$2`, target, source); err != nil {
				return err
			}
			if _, err = db.ExecContext(ctx, `UPDATE user_points_orders SET account_id=$1 WHERE account_id=$2`, target, source); err != nil {
				return err
			}
			if _, err = db.ExecContext(ctx, `UPDATE user_points_accounts SET merged_into=$1 WHERE id=$2`, target, source); err != nil {
				return err
			}
			bal, err := pointsBalance(ctx, db, target)
			if err != nil {
				return err
			}
			if bal < 0 {
				return infraerrors.Conflict("POINTS_MERGE_NEGATIVE_BALANCE", "合并后可用积分不足，无法完成绑定")
			}
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO user_points_identities(transport,instance,subject,account_id) VALUES($1,$2,$3,$4) ON CONFLICT(transport,instance,subject) DO UPDATE SET account_id=EXCLUDED.account_id`, identity.Transport, identity.Instance, identity.Subject, target); err != nil {
			return err
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO user_points_binding_events(user_id,action,identity) VALUES($1,'bind',$2)`, userID, string(raw)); err != nil {
			return err
		}
		_, err = db.ExecContext(ctx, `UPDATE user_points_binding_codes SET consumed_by=$1 WHERE code_hash=$2`, string(raw), hex.EncodeToString(hash[:]))
		return err
	})
}

func (s *UsageService) ListPointsBindings(ctx context.Context, userID int64) ([]PointsIdentity, error) {
	rows, err := s.entClient.QueryContext(ctx, `SELECT i.transport,i.instance,i.subject FROM user_points_identities i JOIN user_points_accounts a ON a.id=i.account_id WHERE a.user_id=$1 ORDER BY i.created_at,i.transport,i.subject`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	result := []PointsIdentity{}
	for rows.Next() {
		var identity PointsIdentity
		if err = rows.Scan(&identity.Transport, &identity.Instance, &identity.Subject); err != nil {
			return nil, err
		}
		result = append(result, identity)
	}
	return result, rows.Err()
}

func (s *UsageService) RevokePointsBinding(ctx context.Context, userID int64, identity PointsIdentity) error {
	if !identity.valid() {
		return infraerrors.BadRequest("INVALID_POINTS_IDENTITY", "无效的关联身份")
	}
	return s.pointsTransactionForKeys(ctx, []string{pointsIdentityLockKey(identity), pointsUserLockKey(userID)}, func(db *dbent.Client) error {
		var source string
		err := pointsOne(ctx, db, `SELECT a.id FROM user_points_accounts a JOIN user_points_identities i ON i.account_id=a.id WHERE a.user_id=$1 AND i.transport=$2 AND i.instance=$3 AND i.subject=$4`, []any{userID, identity.Transport, identity.Instance, identity.Subject}, &source)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		// Leave credited points with the site owner. The detached identity keeps
		// its check-in history, preventing unlink/register/relink reward farming.
		detached := uuid.NewString()
		if _, err = db.ExecContext(ctx, `INSERT INTO user_points_accounts(id) VALUES($1)`, detached); err != nil {
			return err
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO user_points_checkins(account_id,day) SELECT $1,day FROM user_points_checkins WHERE account_id=$2`, detached, source); err != nil {
			return err
		}
		if _, err = db.ExecContext(ctx, `UPDATE user_points_identities SET account_id=$1 WHERE transport=$2 AND instance=$3 AND subject=$4`, detached, identity.Transport, identity.Instance, identity.Subject); err != nil {
			return err
		}
		raw, _ := json.Marshal(identity)
		if _, err = db.ExecContext(ctx, `INSERT INTO user_points_binding_events(user_id,action,identity) VALUES($1,'revoke',$2)`, userID, string(raw)); err != nil {
			return err
		}
		// Replaying a previously consumed code must not silently rebind after revoke.
		_, err = db.ExecContext(ctx, `DELETE FROM user_points_binding_codes WHERE user_id=$1`, userID)
		return err
	})
}
