//go:build integration

package repository

import (
	"context"
	"fmt"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestAccountRecentRequestsPostgresDeduplicatesFinalOutcomes(t *testing.T) {
	tx := testTx(t)
	id := insertHealthTestAccount(t, tx, "recent-history")
	empty := insertHealthTestAccount(t, tx, "recent-empty")
	var user, key int64
	require.NoError(t, tx.QueryRow("INSERT INTO users(email,password_hash) VALUES($1,'fixture') RETURNING id", fmt.Sprintf("recent-%d@example.invalid", id)).Scan(&user))
	require.NoError(t, tx.QueryRow("INSERT INTO api_keys(user_id,key,name) VALUES($1,$2,'fixture') RETURNING id", user, fmt.Sprintf("recent-%d", id)).Scan(&key))
	for _, req := range []string{"local:recovered", "local:partial", "local:ws"} {
		_, err := tx.Exec("INSERT INTO usage_logs(user_id,api_key_id,account_id,request_id,model,openai_ws_mode) VALUES($1,$2,$3,$4,'fixture',$5)", user, key, id, req, req == "local:ws")
		require.NoError(t, err)
	}
	for _, sample := range []struct {
		req    string
		status int
	}{{"recovered", 200}, {"partial", 502}, {"partial", 502}, {"failure", 429}} {
		_, err := tx.Exec("INSERT INTO ops_error_logs(account_id,api_key_id,request_id,error_owner,error_phase,error_type,status_code) VALUES($1,$2,$3,'provider','upstream','upstream_error',$4)", id, key, sample.req, sample.status)
		require.NoError(t, err)
	}
	svc := service.NewAccountHealthService(tx, nil, nil)
	result, err := svc.RecentRequests(context.Background(), []int64{id, empty})
	require.NoError(t, err)
	require.Len(t, result.Items[id], 4)
	require.Empty(t, result.Items[empty])
	outcomes := map[string]string{}
	for _, row := range result.Items[id] {
		outcomes[row.RequestID] = row.Outcome
	}
	require.Equal(t, "error", outcomes["partial"])
	require.Equal(t, "error", outcomes["failure"])
	require.NotEqual(t, "error", outcomes["local:recovered"])
	require.Equal(t, "unknown", outcomes["local:ws"])
	require.NotContains(t, outcomes, "local:partial", "failed partial usage is one final failure")
}
