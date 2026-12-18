package repository

import (
	"context"
	"fmt"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

// Window first, then group: the first request on channel B needs its predecessor
// on channel A. The account filter must likewise apply after LAG. Keep all
// untracked rows in the denominator without grouping NULLs as a single session.
const cacheQualitySQL = `WITH recent AS MATERIALIZED (
 SELECT id, user_id, api_key_id, group_id, account_id, channel_id, created_at,
        scheduling_trace->>'id' AS sid, scheduling_trace->>'hit' AS hit,
        (scheduling_trace->>'started_at')::timestamptz AS started,
        cache_read_tokens AS read_tokens,
        (input_tokens::bigint+cache_read_tokens+cache_creation_tokens) AS input_total, input_cost
 FROM usage_logs %s ORDER BY created_at DESC, id DESC LIMIT 20001
), sample AS (
 SELECT * FROM recent ORDER BY created_at DESC,id DESC LIMIT 20000
), ordered AS (
 SELECT *,lag(account_id) OVER w AS prev_account,lag(read_tokens) OVER w AS prev_read,
         lag(input_total) OVER w AS prev_total
 FROM sample WINDOW w AS (PARTITION BY user_id,api_key_id,group_id,sid ORDER BY started,id)
), paired AS (
 SELECT *,sid IS NOT NULL AND prev_account IS NOT NULL AND account_id IS NOT NULL AS has_pair,
        sid IS NOT NULL AND prev_account<>account_id AS changed
 FROM ordered %s
)
SELECT coalesce(%s,0), count(*), count(sid),count(hit) FILTER(WHERE sid IS NOT NULL),
 count(*) FILTER(WHERE hit='true' AND sid IS NOT NULL),count(*) FILTER(WHERE has_pair),count(*) FILTER(WHERE changed),
 coalesce(sum(prev_read) FILTER(WHERE changed),0),coalesce(sum(prev_total) FILTER(WHERE changed),0),
 coalesce(sum(read_tokens) FILTER(WHERE changed),0),coalesce(sum(input_total) FILTER(WHERE changed),0),
 coalesce(sum(input_cost),0), (SELECT count(*)>20000 FROM recent)
 FROM paired GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 101`

func (r *usageLogRepository) CacheQuality(ctx context.Context, f UsageLogFilters, by string) (service.CacheQualityReport, error) {
	out := service.CacheQualityReport{Rows: []service.CacheQualityRow{}}
	column := map[string]string{"user": "user_id", "group": "group_id", "channel": "channel_id", "account": "account_id"}[by]
	if column == "" || f.StartTime == nil || f.EndTime == nil {
		return out, fmt.Errorf("invalid cache quality scope")
	}
	account := f.AccountID
	f.AccountID = 0
	where, args := usageLogWhere(f)
	post := ""
	if account > 0 {
		args = append(args, account)
		post = fmt.Sprintf("WHERE account_id=$%d", len(args))
	}
	rows, err := r.sql.QueryContext(ctx, fmt.Sprintf(cacheQualitySQL, where, post, column), args...)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var v service.CacheQualityRow
		if err := rows.Scan(&v.ID, &v.Total, &v.Tracked, &v.Decisions, &v.Hits, &v.Pairs, &v.Switches, &v.BeforeRead, &v.BeforeInput, &v.AfterRead, &v.AfterInput, &v.UncachedCost, &out.SampleLimited); err != nil {
			return out, err
		}
		if len(out.Rows) == 100 {
			out.SampleLimited = true
			break
		}
		out.Rows = append(out.Rows, v)
	}
	return out, rows.Err()
}
