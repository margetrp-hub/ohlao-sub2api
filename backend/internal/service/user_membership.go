package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"golang.org/x/sync/singleflight"
)

type MembershipTier struct {
	Level     int     `json:"level"`
	Name      string  `json:"name"`
	Threshold float64 `json:"threshold"`
	Discount  float64 `json:"discount"`
}

type UserMembership struct {
	Currency         string           `json:"currency"`
	TotalConsumption float64          `json:"total_consumption"`
	Tier             MembershipTier   `json:"tier"`
	NextTier         *MembershipTier  `json:"next_tier"`
	Remaining        float64          `json:"remaining"`
	Progress         float64          `json:"progress"`
	Tiers            []MembershipTier `json:"tiers"`
	HistoryComplete  bool             `json:"history_complete"`
	HistoryFrom      time.Time        `json:"history_from"`
	AsOf             time.Time        `json:"as_of"`
}

const (
	membershipSettingKey       = "ohlao_membership_tiers"
	userMembershipFreshTTL     = 45 * time.Second
	userMembershipStaleMaxAge  = 10 * time.Minute
	userMembershipErrorBackoff = 5 * time.Second
	membershipTiersCacheTTL    = 60 * time.Second
	userMembershipQueryTimeout = 2 * time.Second
)

type cachedUserMembershipEntry struct {
	value     UserMembership
	freshTill time.Time
	staleTill time.Time
	epoch     uint64
}

type cachedMembershipTiersEntry struct {
	tiers     []MembershipTier
	expiresAt time.Time
}

type userMembershipL1Cache struct {
	epoch      atomic.Uint64
	entries    sync.Map // map[int64]*cachedUserMembershipEntry
	sf         singleflight.Group
	tiersCache atomic.Pointer[cachedMembershipTiersEntry]
}

func cloneMembershipTiers(src []MembershipTier) []MembershipTier {
	if len(src) == 0 {
		return nil
	}
	out := make([]MembershipTier, len(src))
	copy(out, src)
	return out
}

func cloneUserMembership(src *UserMembership) *UserMembership {
	if src == nil {
		return nil
	}
	cp := *src
	cp.Tiers = cloneMembershipTiers(src.Tiers)
	if src.NextTier != nil {
		nt := *src.NextTier
		cp.NextTier = &nt
	}
	return &cp
}

// InvalidateUserMembership removes a single user's L1 membership snapshot.
func (s *UsageService) InvalidateUserMembership(userID int64) {
	if s == nil || userID <= 0 {
		return
	}
	s.membershipCache.entries.Delete(userID)
}

// InvalidateAllUserMemberships invalidates all L1 user membership snapshots and cached tier settings.
func (s *UsageService) InvalidateAllUserMemberships() {
	if s == nil {
		return
	}
	s.membershipCache.epoch.Add(1)
	s.membershipCache.tiersCache.Store(nil)
	s.membershipCache.entries.Range(func(k, _ any) bool {
		s.membershipCache.entries.Delete(k)
		return true
	})
}

func (s *UsageService) getCachedMembershipTiers(now time.Time) []MembershipTier {
	if s == nil {
		return nil
	}
	entry := s.membershipCache.tiersCache.Load()
	if entry == nil || !now.Before(entry.expiresAt) {
		return nil
	}
	return cloneMembershipTiers(entry.tiers)
}

func (s *UsageService) setCachedMembershipTiers(tiers []MembershipTier, now time.Time) {
	if s == nil || len(tiers) == 0 {
		return
	}
	s.membershipCache.tiersCache.Store(&cachedMembershipTiersEntry{
		tiers:     cloneMembershipTiers(tiers),
		expiresAt: now.Add(membershipTiersCacheTTL),
	})
}

type membershipDiscountContextKey struct{}

func WithMembershipPricing(ctx context.Context, tier MembershipTier) context.Context {
	return context.WithValue(ctx, membershipDiscountContextKey{}, tier.Discount)
}
func requestMembershipDiscount(ctx context.Context) float64 {
	if d, ok := ctx.Value(membershipDiscountContextKey{}).(float64); ok {
		return d
	}
	return 1
}

func defaultMembershipTiers() []MembershipTier {
	return []MembershipTier{
		{0, "普通会员", 0, 1}, {1, "青铜会员", 100, 1}, {2, "白银会员", 500, 1},
		{3, "黄金会员", 2000, 1}, {4, "钻石会员", 5000, 1}, {5, "星耀会员", 10000, 1},
	}
}

func validateMembershipTiers(tiers []MembershipTier) error {
	invalid := func() error {
		return infraerrors.BadRequest("INVALID_MEMBERSHIP_TIERS", "设置六个等级，首档门槛为0、其余递增；折扣须为0.01至1.00且随等级不增加")
	}
	if len(tiers) != 6 {
		return invalid()
	}
	for i, tier := range tiers {
		if tier.Level != i || strings.TrimSpace(tier.Name) != tier.Name || utf8.RuneCountInString(tier.Name) < 1 || utf8.RuneCountInString(tier.Name) > 24 ||
			math.IsNaN(tier.Threshold) || math.IsInf(tier.Threshold, 0) || tier.Threshold < 0 || tier.Threshold > 1e9 || math.Abs(tier.Threshold*100-math.Round(tier.Threshold*100)) > 1e-6 ||
			math.IsNaN(tier.Discount) || math.IsInf(tier.Discount, 0) || tier.Discount < .01 || tier.Discount > 1 || math.Abs(tier.Discount*100-math.Round(tier.Discount*100)) > 1e-6 ||
			(i == 0 && tier.Threshold != 0) || (i > 0 && (tier.Threshold <= tiers[i-1].Threshold || tier.Discount > tiers[i-1].Discount)) {
			return invalid()
		}
	}
	return nil
}

func decodeMembershipTiers(raw string) ([]MembershipTier, error) {
	if raw == "" {
		return defaultMembershipTiers(), nil
	}
	var tiers []MembershipTier
	if err := json.Unmarshal([]byte(raw), &tiers); err != nil {
		return nil, fmt.Errorf("membership settings: %w", err)
	}
	return tiers, validateMembershipTiers(tiers)
}

func membershipForTiers(total float64, tiers []MembershipTier) UserMembership {
	result := UserMembership{Currency: "USD", TotalConsumption: total, Tiers: tiers, Tier: tiers[0], Progress: 1}
	for _, tier := range tiers {
		if total >= tier.Threshold {
			result.Tier = tier
		}
	}
	if result.Tier.Level < len(tiers)-1 {
		next := tiers[result.Tier.Level+1]
		result.NextTier = &next
		result.Remaining = QuantizeUsageBillingAmount(math.Max(0, next.Threshold-total))
		result.Progress = math.Max(0, math.Min(1, (total-result.Tier.Threshold)/(next.Threshold-result.Tier.Threshold)))
	}
	return result
}

func (s *UsageService) GetUserMembership(ctx context.Context, userID int64) (*UserMembership, error) {
	if s == nil || s.entClient == nil {
		return nil, errors.New("membership storage unavailable")
	}
	now := time.Now()
	curEpoch := s.membershipCache.epoch.Load()
	var staleEntry *cachedUserMembershipEntry
	var staleSnapshot *UserMembership
	if userID > 0 {
		if raw, ok := s.membershipCache.entries.Load(userID); ok {
			if entry, ok := raw.(*cachedUserMembershipEntry); ok && entry != nil && entry.epoch == curEpoch {
				if now.Before(entry.freshTill) {
					return cloneUserMembership(&entry.value), nil
				}
				if now.Before(entry.staleTill) {
					staleEntry = entry
					staleSnapshot = cloneUserMembership(&entry.value)
				} else {
					s.membershipCache.entries.Delete(userID)
				}
			}
		}
	}
	if err := ctx.Err(); err != nil {
		if staleSnapshot != nil {
			return staleSnapshot, nil
		}
		return nil, err
	}

	sfKey := strconv.FormatInt(userID, 10)
	val, err, _ := s.membershipCache.sf.Do(sfKey, func() (any, error) {
		checkNow := time.Now()
		epochNow := s.membershipCache.epoch.Load()
		if userID > 0 {
			if raw, ok := s.membershipCache.entries.Load(userID); ok {
				if entry, ok := raw.(*cachedUserMembershipEntry); ok && entry != nil && entry.epoch == epochNow && checkNow.Before(entry.freshTill) {
					return cloneUserMembership(&entry.value), nil
				}
			}
		}
		queryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), userMembershipQueryTimeout)
		defer cancel()
		fresh, qErr := s.queryUserMembershipFromDB(queryCtx, userID, checkNow)
		if qErr != nil {
			return nil, qErr
		}
		finishNow := time.Now()
		if userID > 0 && fresh != nil && s.membershipCache.epoch.Load() == epochNow {
			s.membershipCache.entries.Store(userID, &cachedUserMembershipEntry{
				value:     *cloneUserMembership(fresh),
				freshTill: finishNow.Add(userMembershipFreshTTL),
				staleTill: finishNow.Add(userMembershipStaleMaxAge),
				epoch:     epochNow,
			})
		}
		return fresh, nil
	})
	if err != nil {
		if staleSnapshot != nil {
			// Degrade gracefully to last-known-good membership snapshot on transient DB errors/timeouts.
			backoffTill := time.Now().Add(userMembershipErrorBackoff)
			if staleEntry != nil && backoffTill.After(staleEntry.staleTill) {
				backoffTill = staleEntry.staleTill
			}
			if userID > 0 && staleEntry != nil && s.membershipCache.epoch.Load() == curEpoch {
				s.membershipCache.entries.Store(userID, &cachedUserMembershipEntry{
					value:     *cloneUserMembership(staleSnapshot),
					freshTill: backoffTill,
					staleTill: staleEntry.staleTill,
					epoch:     curEpoch,
				})
			}
			return staleSnapshot, nil
		}
		return nil, err
	}
	member, _ := val.(*UserMembership)
	return cloneUserMembership(member), nil
}

func (s *UsageService) queryUserMembershipFromDB(ctx context.Context, userID int64, now time.Time) (*UserMembership, error) {
	cachedTiers := s.getCachedMembershipTiers(now)
	settingsExpr := "COALESCE((SELECT value FROM settings WHERE key = 'ohlao_membership_tiers'), '')"
	if len(cachedTiers) > 0 {
		settingsExpr = "''::text"
	}
	rows, err := s.entClient.QueryContext(ctx, `
		SELECT COALESCE(t.amount, 0), u.created_at >= s.started_at,
		       GREATEST(u.created_at, s.history_from), NOW(),
		       `+settingsExpr+`,
		       u.subsite_id,
		       EXISTS (SELECT 1 FROM subsites sub WHERE sub.owner_user_id = u.id AND sub.status <> 'closed') AS is_subsite_owner,
		       (SELECT et.discount_rate::float8 FROM enterprise_teams et WHERE et.owner_user_id = u.id AND et.status = 'active' AND et.discount_rate < 1.0 ORDER BY et.discount_rate ASC, et.id ASC LIMIT 1) AS team_discount,
		       (SELECT CASE WHEN sub.status = 'active' THEN COALESCE(sub.discount_rate, 1.0000)::float8 ELSE 1.0::float8 END
		        FROM subsites sub WHERE sub.owner_user_id = u.id AND sub.status <> 'closed'
		        ORDER BY (sub.status = 'active') DESC, sub.id ASC LIMIT 1) AS subsite_owner_discount,
		       EXISTS (
		           SELECT 1 FROM enterprise_team_members etm
		           JOIN enterprise_teams et ON et.id = etm.team_id
		           WHERE etm.user_id = u.id AND etm.role <> 'owner' AND etm.status = 'active' AND et.status <> 'closed'
		       ) AS is_team_member
		FROM users u CROSS JOIN user_consumption_state s
		LEFT JOIN user_consumption_totals t ON t.user_id = u.id
		WHERE u.id = $1 AND u.deleted_at IS NULL AND s.id = 1 AND s.backfilled_at IS NOT NULL`, userID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	if !rows.Next() {
		if err := rows.Err(); err != nil {
			return nil, err
		}
		return nil, errors.New("membership history unavailable")
	}
	var total float64
	var complete bool
	var since, asOf time.Time
	var raw string
	var subsiteID sql.NullInt64
	var isSubsiteOwner bool
	var teamDiscount sql.NullFloat64
	var subsiteOwnerDiscount sql.NullFloat64
	var isTeamMember bool
	cols, colErr := rows.Columns()
	if colErr == nil && len(cols) >= 10 {
		if err := rows.Scan(&total, &complete, &since, &asOf, &raw, &subsiteID, &isSubsiteOwner, &teamDiscount, &subsiteOwnerDiscount, &isTeamMember); err != nil {
			return nil, err
		}
	} else if colErr == nil && len(cols) >= 9 {
		if err := rows.Scan(&total, &complete, &since, &asOf, &raw, &subsiteID, &isSubsiteOwner, &teamDiscount, &subsiteOwnerDiscount); err != nil {
			return nil, err
		}
	} else if colErr == nil && len(cols) >= 8 {
		if err := rows.Scan(&total, &complete, &since, &asOf, &raw, &subsiteID, &isSubsiteOwner, &teamDiscount); err != nil {
			return nil, err
		}
	} else if colErr == nil && len(cols) >= 6 {
		if err := rows.Scan(&total, &complete, &since, &asOf, &raw, &subsiteID); err != nil {
			return nil, err
		}
	} else {
		if err := rows.Scan(&total, &complete, &since, &asOf, &raw); err != nil {
			return nil, err
		}
	}
	var tiers []MembershipTier
	if raw != "" || len(cachedTiers) == 0 {
		tiers, err = decodeMembershipTiers(raw)
		if err != nil {
			return nil, err
		}
		if len(cachedTiers) == 0 {
			s.setCachedMembershipTiers(tiers, now)
		}
	} else {
		tiers = cachedTiers
	}
	if (subsiteID.Valid && subsiteID.Int64 > 0) || isSubsiteOwner {
		baseTier := MembershipTier{
			Level:     0,
			Name:      "分站账户",
			Threshold: 0,
			Discount:  1.0,
		}
		if isSubsiteOwner && (!subsiteID.Valid || subsiteID.Int64 <= 0) {
			disc := 1.0
			if subsiteOwnerDiscount.Valid && subsiteOwnerDiscount.Float64 > 0 && subsiteOwnerDiscount.Float64 <= 1.0 {
				disc = NormalizeSubsiteDiscountRate(subsiteOwnerDiscount.Float64)
			}
			baseTier.Name = "分站站长"
			baseTier.Discount = disc
		}
		return &UserMembership{
			Currency:         "USD",
			TotalConsumption: total,
			Tier:             baseTier,
			Tiers:            []MembershipTier{baseTier},
			HistoryComplete:  complete,
			HistoryFrom:      since,
			AsOf:             asOf,
		}, rows.Err()
	}
	if teamDiscount.Valid && teamDiscount.Float64 > 0 && teamDiscount.Float64 < 1.0 {
		personal := membershipForTiers(total, tiers)
		effectiveDiscount := teamDiscount.Float64
		if personal.Tier.Discount > 0 && personal.Tier.Discount < effectiveDiscount {
			effectiveDiscount = personal.Tier.Discount
		}
		teamTier := MembershipTier{
			Level:     0,
			Name:      "企业团队",
			Threshold: 0,
			Discount:  effectiveDiscount,
		}
		return &UserMembership{
			Currency:         "USD",
			TotalConsumption: total,
			Tier:             teamTier,
			Tiers:            []MembershipTier{teamTier},
			HistoryComplete:  complete,
			HistoryFrom:      since,
			AsOf:             asOf,
		}, rows.Err()
	}
	if isTeamMember {
		memberTier := MembershipTier{
			Level:     0,
			Name:      "企业团队成员",
			Threshold: 0,
			Discount:  1.0,
		}
		return &UserMembership{
			Currency:         "USD",
			TotalConsumption: total,
			Tier:             memberTier,
			Tiers:            []MembershipTier{memberTier},
			HistoryComplete:  complete,
			HistoryFrom:      since,
			AsOf:             asOf,
		}, rows.Err()
	}
	result := membershipForTiers(total, tiers)
	result.HistoryComplete, result.HistoryFrom, result.AsOf = complete, since, asOf
	return &result, rows.Err()
}

func (s *UsageService) GetMembershipTiers(ctx context.Context) ([]MembershipTier, error) {
	if s == nil || s.entClient == nil {
		return nil, errors.New("membership settings unavailable")
	}
	now := time.Now()
	if cached := s.getCachedMembershipTiers(now); len(cached) > 0 {
		return cached, nil
	}
	rows, err := s.entClient.QueryContext(ctx, `SELECT COALESCE((SELECT value FROM settings WHERE key=$1), '')`, membershipSettingKey)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var raw string
	if !rows.Next() {
		return nil, errors.New("membership settings unavailable")
	}
	if err := rows.Scan(&raw); err != nil {
		return nil, err
	}
	tiers, err := decodeMembershipTiers(raw)
	if err != nil {
		return nil, err
	}
	s.setCachedMembershipTiers(tiers, time.Now())
	return cloneMembershipTiers(tiers), nil
}

func (s *UsageService) SaveMembershipTiers(ctx context.Context, tiers []MembershipTier) error {
	if err := validateMembershipTiers(tiers); err != nil {
		return err
	}
	raw, err := json.Marshal(tiers)
	if err != nil {
		return err
	}
	if _, err := s.entClient.ExecContext(ctx, `INSERT INTO settings(key,value,updated_at) VALUES($1,$2,NOW()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at`, membershipSettingKey, string(raw)); err != nil {
		return err
	}
	s.InvalidateAllUserMemberships()
	s.setCachedMembershipTiers(tiers, time.Now())
	return nil
}

func isSubsiteOwnerMembership(m *MembershipTier) bool {
	return m != nil && m.Name == "分站站长"
}

// Request-local key copies carry the exact tier through group fallback and async
// billing. Auth-cache objects and supplier/account cost multipliers stay untouched.
func membershipDiscount(key *APIKey) float64 {
	// 分站自营分组由站长独立定价并按 4% 平台服务费结算，站长本人调用也不得叠乘主站拿货折。
	if key != nil && key.Group != nil && key.Group.IsSelfOperated() {
		return 1
	}
	if key != nil && key.Membership != nil {
		return key.Membership.Discount
	}
	return 1
}

func usageMembershipSnapshot(key *APIKey) (discount *float64, level *int) {
	if key != nil && key.Membership != nil {
		d, l := key.Membership.Discount, key.Membership.Level
		return &d, &l
	}
	return nil, nil
}
