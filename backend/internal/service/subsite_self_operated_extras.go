package service

import (
	"math"
	"net/url"
	"sort"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

func validateAndNormalizeSubsiteSearchPrice(price *float64) (*float64, error) {
	if price == nil {
		return nil, nil
	}
	if math.IsNaN(*price) || math.IsInf(*price, 0) || *price > subsiteMaxDBRateMultiplier {
		return nil, infraerrors.BadRequest("INVALID_SEARCH_PRICE", "search_price_per_1k must be a finite number <= 999999")
	}
	normalized := normalizePrice(price)
	if normalized == nil {
		return nil, nil
	}
	cp := *normalized
	if cp == 0 {
		cp = 0 // normalize -0.0 to +0.0
	}
	return &cp, nil
}

type parsedUpstreamBalance struct {
	hasProbe        bool
	ok              bool
	stale           bool
	amount          float64
	unit            string
	sharedWalletKey string
	receivedAt      time.Time
	hasReceivedAt   bool
}

func extractSelfOperatedUpstreamHost(acc *Account) string {
	if acc == nil {
		return ""
	}
	raw := strings.TrimSpace(stringFromCredMap(acc.Credentials, "base_url"))
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || strings.TrimSpace(u.Host) == "" {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(u.Host))
}

func floatFromAny(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		if math.IsNaN(n) || math.IsInf(n, 0) {
			return 0, false
		}
		return n, true
	case float32:
		f := float64(n)
		if math.IsNaN(f) || math.IsInf(f, 0) {
			return 0, false
		}
		return f, true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	default:
		return 0, false
	}
}

func parseTimeFromAny(v any) (time.Time, bool) {
	s, ok := v.(string)
	if !ok {
		return time.Time{}, false
	}
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}, false
	}
	if t, err := time.Parse(time.RFC3339Nano, s); err == nil {
		return t, true
	}
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t, true
	}
	return time.Time{}, false
}

func extractAccountCachedUpstreamBalance(acc *Account, hostKey string, now time.Time) parsedUpstreamBalance {
	if acc == nil || len(acc.Extra) == 0 {
		return parsedUpstreamBalance{}
	}
	probe, ok := acc.Extra[UpstreamBillingProbeExtraKey].(map[string]any)
	if !ok || len(probe) == 0 {
		return parsedUpstreamBalance{}
	}

	// Support nested probe.balance schema as well as flat probe.data schema.
	balNode := probe
	if nested, hasNested := probe["balance"].(map[string]any); hasNested && len(nested) > 0 {
		balNode = nested
	}
	status, _ := balNode["status"].(string)
	status = strings.ToLower(strings.TrimSpace(status))
	if status == "" {
		topStatus, _ := probe["status"].(string)
		status = strings.ToLower(strings.TrimSpace(topStatus))
	}
	if status == "failed" {
		return parsedUpstreamBalance{hasProbe: true, ok: false}
	}

	data, _ := balNode["data"].(map[string]any)
	if len(data) == 0 {
		return parsedUpstreamBalance{}
	}
	var amount float64
	foundAmount := false
	for _, key := range []string{"remaining", "balance", "wallet_balance"} {
		if v, valid := floatFromAny(data[key]); valid {
			amount = v
			foundAmount = true
			break
		}
	}
	if !foundAmount {
		return parsedUpstreamBalance{}
	}

	unit := "USD"
	for _, key := range []string{"unit", "currency"} {
		if u, ok := data[key].(string); ok && strings.TrimSpace(u) != "" {
			unit = strings.ToUpper(strings.TrimSpace(u))
			break
		}
	}

	var stale bool
	if freshUntil, ok := parseTimeFromAny(balNode["fresh_until"]); ok && now.After(freshUntil) {
		stale = true
	} else if freshUntil, ok := parseTimeFromAny(probe["fresh_until"]); ok && now.After(freshUntil) {
		stale = true
	}

	receivedAt, hasReceivedAt := parseTimeFromAny(balNode["received_at"])
	if !hasReceivedAt {
		receivedAt, hasReceivedAt = parseTimeFromAny(probe["received_at"])
	}

	// Shared wallet deduplication: accounts pointing at the same upstream host
	// with the same upstream_billing_user_id and unrestricted/wallet balance share one wallet.
	var sharedWalletKey string
	if uid, ok := acc.Extra["upstream_billing_user_id"].(string); ok && strings.TrimSpace(uid) != "" {
		mode, _ := data["mode"].(string)
		_, hasWalletBal := floatFromAny(data["wallet_balance"])
		if strings.EqualFold(strings.TrimSpace(mode), "unrestricted") || hasWalletBal {
			sharedWalletKey = hostKey + "|" + strings.TrimSpace(uid)
		}
	}

	return parsedUpstreamBalance{
		hasProbe:        true,
		ok:              true,
		stale:           stale,
		amount:          amount,
		unit:            unit,
		sharedWalletKey: sharedWalletKey,
		receivedAt:      receivedAt,
		hasReceivedAt:   hasReceivedAt,
	}
}

func roundOverviewMoney(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*10000) / 10000
}

// aggregateSubsiteSelfOperatedUpstreamBalance aggregates cached upstream probe balances
// per currency and per canonical upstream host, deduplicating shared upstream wallets.
func aggregateSubsiteSelfOperatedUpstreamBalance(accounts []Account, now time.Time) *SubsiteUpstreamBalanceOverview {
	summary := &SubsiteUpstreamBalanceOverview{
		Currencies: []SubsiteUpstreamCurrencyBalance{},
	}
	if len(accounts) == 0 {
		return summary
	}

	type upstreamCurrencyKey struct {
		host     string
		currency string
	}
	type sharedWalletEntry struct {
		unit          string
		upstreamHost  string
		amount        float64
		receivedAt    time.Time
		hasReceivedAt bool
	}

	currencyTotals := make(map[string]*SubsiteUpstreamCurrencyBalance, 2)
	upstreamTotals := make(map[upstreamCurrencyKey]*SubsiteUpstreamHostBalance, 4)
	sharedWallets := make(map[string]sharedWalletEntry, 4)

	for i := range accounts {
		acc := &accounts[i]
		hostKey := extractSelfOperatedUpstreamHost(acc)
		bal := extractAccountCachedUpstreamBalance(acc, hostKey, now)
		if !bal.hasProbe {
			continue
		}
		if !bal.ok {
			summary.ProbeFailed++
			continue
		}
		summary.ProbedAccounts++
		if bal.stale {
			summary.Stale++
		}
		unitKey := bal.unit
		cBucket := currencyTotals[unitKey]
		if cBucket == nil {
			cBucket = &SubsiteUpstreamCurrencyBalance{Currency: unitKey}
			currencyTotals[unitKey] = cBucket
		}
		cBucket.Accounts++

		uKey := upstreamCurrencyKey{host: hostKey, currency: unitKey}
		uBucket := upstreamTotals[uKey]
		if uBucket == nil {
			uBucket = &SubsiteUpstreamHostBalance{
				UpstreamHost: hostKey,
				Currency:     unitKey,
			}
			upstreamTotals[uKey] = uBucket
		}
		uBucket.Accounts++

		if bal.sharedWalletKey == "" {
			cBucket.Total += bal.amount
			uBucket.Total += bal.amount
		} else {
			dedupKey := unitKey + "|" + bal.sharedWalletKey
			existing, exists := sharedWallets[dedupKey]
			shouldReplace := !exists
			if exists {
				if bal.hasReceivedAt && (!existing.hasReceivedAt || bal.receivedAt.After(existing.receivedAt)) {
					shouldReplace = true
				}
			}
			if shouldReplace {
				sharedWallets[dedupKey] = sharedWalletEntry{
					unit:          unitKey,
					upstreamHost:  hostKey,
					amount:        bal.amount,
					receivedAt:    bal.receivedAt,
					hasReceivedAt: bal.hasReceivedAt,
				}
			}
		}
	}

	for _, entry := range sharedWallets {
		if cBucket := currencyTotals[entry.unit]; cBucket != nil {
			cBucket.Total += entry.amount
		}
		if uBucket := upstreamTotals[upstreamCurrencyKey{host: entry.upstreamHost, currency: entry.unit}]; uBucket != nil {
			uBucket.Total += entry.amount
		}
	}

	for _, bucket := range currencyTotals {
		bucket.Total = roundOverviewMoney(bucket.Total)
		summary.Currencies = append(summary.Currencies, *bucket)
	}
	sort.Slice(summary.Currencies, func(i, j int) bool {
		if summary.Currencies[i].Total != summary.Currencies[j].Total {
			return summary.Currencies[i].Total > summary.Currencies[j].Total
		}
		return summary.Currencies[i].Currency < summary.Currencies[j].Currency
	})

	if len(upstreamTotals) > 0 {
		summary.Upstreams = make([]SubsiteUpstreamHostBalance, 0, len(upstreamTotals))
		for _, bucket := range upstreamTotals {
			bucket.Total = roundOverviewMoney(bucket.Total)
			summary.Upstreams = append(summary.Upstreams, *bucket)
		}
		sort.Slice(summary.Upstreams, func(i, j int) bool {
			if summary.Upstreams[i].Total != summary.Upstreams[j].Total {
				return summary.Upstreams[i].Total > summary.Upstreams[j].Total
			}
			if summary.Upstreams[i].UpstreamHost != summary.Upstreams[j].UpstreamHost {
				return summary.Upstreams[i].UpstreamHost < summary.Upstreams[j].UpstreamHost
			}
			return summary.Upstreams[i].Currency < summary.Upstreams[j].Currency
		})
	}
	return summary
}
