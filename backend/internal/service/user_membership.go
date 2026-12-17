package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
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

const membershipSettingKey = "ohlao_membership_tiers"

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

func membershipForConsumption(total float64) UserMembership {
	return membershipForTiers(total, defaultMembershipTiers())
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
	if s.entClient == nil {
		return nil, errors.New("membership storage unavailable")
	}
	rows, err := s.entClient.QueryContext(ctx, `
		SELECT COALESCE(t.amount, 0), u.created_at >= s.started_at,
		       GREATEST(u.created_at, s.history_from), NOW(),
		       COALESCE((SELECT value FROM settings WHERE key = 'ohlao_membership_tiers'), ''),
		       u.subsite_id,
		       EXISTS (SELECT 1 FROM subsites sub WHERE sub.owner_user_id = u.id AND sub.status <> 'closed') AS is_subsite_owner,
		       (SELECT CASE WHEN et.status = 'active' THEN et.discount_rate::float8 ELSE 1.0::float8 END FROM enterprise_teams et WHERE et.owner_user_id = u.id AND et.status <> 'closed' ORDER BY (et.status = 'active') DESC, et.id ASC LIMIT 1) AS team_discount,
		       (SELECT CASE WHEN sub.status = 'active' THEN COALESCE(sub.discount_rate, 1.0000)::float8 ELSE 1.0::float8 END
		        FROM subsites sub WHERE sub.owner_user_id = u.id AND sub.status <> 'closed'
		        ORDER BY (sub.status = 'active') DESC, sub.id ASC LIMIT 1) AS subsite_owner_discount,
		       EXISTS (
		           SELECT 1 FROM enterprise_team_members etm
		           JOIN enterprise_teams et ON et.id = etm.team_id
		           WHERE etm.user_id = u.id AND etm.status = 'active' AND et.status <> 'closed'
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
	tiers, err := decodeMembershipTiers(raw)
	if err != nil {
		return nil, err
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
	if teamDiscount.Valid && teamDiscount.Float64 > 0 && teamDiscount.Float64 <= 1.0 {
		teamTier := MembershipTier{
			Level:     0,
			Name:      "企业团队",
			Threshold: 0,
			Discount:  teamDiscount.Float64,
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
	return decodeMembershipTiers(raw)
}

func (s *UsageService) SaveMembershipTiers(ctx context.Context, tiers []MembershipTier) error {
	if err := validateMembershipTiers(tiers); err != nil {
		return err
	}
	raw, err := json.Marshal(tiers)
	if err != nil {
		return err
	}
	_, err = s.entClient.ExecContext(ctx, `INSERT INTO settings(key,value,updated_at) VALUES($1,$2,NOW()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at`, membershipSettingKey, string(raw))
	return err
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
