package service

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/stretchr/testify/require"
)

type modelRefreshRepo struct {
	*upstreamModelMetadataRepoStub
	listed Account
	rows   []Account
	pages  []int
}

func (r *modelRefreshRepo) ListWithFilters(_ context.Context, params pagination.PaginationParams, platform, _, status, _ string, _ int64, _ string) ([]Account, *pagination.PaginationResult, error) {
	if platform != PlatformOpenAI || status != StatusActive || params.PageSize != modelRefreshPageSize || params.SortBy != "id" {
		return nil, nil, errors.New("unbounded model refresh query")
	}
	r.pages = append(r.pages, params.Page)
	if r.rows != nil {
		return r.rows, &pagination.PaginationResult{Pages: 2}, nil
	}
	return []Account{r.listed}, &pagination.PaginationResult{Pages: 2}, nil
}

func modelRefreshAccount() Account {
	return Account{ID: 23, Platform: PlatformOpenAI, Type: AccountTypeAPIKey, Status: StatusActive, Schedulable: true,
		Credentials: map[string]any{
			"base_url": "https://provider.example/v1", "api_key": "test",
			"model_mapping": map[string]any{"public-alias": "next-model"},
		},
	}
}

func modelRefreshWorker(status int, body string) (*UpstreamModelRefreshService, *modelRefreshRepo, *httpUpstreamRecorder) {
	account := modelRefreshAccount()
	repo := &modelRefreshRepo{upstreamModelMetadataRepoStub: &upstreamModelMetadataRepoStub{account: &account}, listed: account}
	upstream := &httpUpstreamRecorder{resp: &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}}
	syncer := &AccountTestService{accountRepo: repo, httpUpstream: upstream, cfg: upstreamModelSyncTestConfig()}
	return &UpstreamModelRefreshService{syncer: syncer, locks: &fakeLeaderLockCache{}}, repo, upstream
}

const modelRefreshManifest = `{"models":[
	{"slug":"next-model","supported_reasoning_levels":[{"effort":"low"},{"effort":"high"}],"input_modalities":["text","image"],"context_window":256000},
	{"slug":"unmapped","reasoning":false,"input_modalities":["text"],"context_window":64000}
]}`

func TestUpstreamModelRefreshPublishesMappedCapabilitiesAndRetainsManualModels(t *testing.T) {
	worker, repo, upstream := modelRefreshWorker(http.StatusOK, modelRefreshManifest)
	repo.listed.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{Models: map[string]UpstreamModelMetadata{
		"manual": {ID: "manual", ContextWindow: 12345},
	}})
	repo.account.Extra = repo.listed.Extra
	require.NoError(t, worker.runBatch(t.Context()))
	require.Len(t, upstream.requests, 1)
	require.Equal(t, CodexCanonicalClientVersion(), upstream.lastReq.URL.Query().Get("client_version"))
	require.Equal(t, "/v1/models", upstream.lastReq.URL.Path)
	require.Equal(t, repo.listed.ID, repo.accountID)
	snapshot, ok := repo.updates[UpstreamModelMetadataExtraKey].(UpstreamModelMetadataSnapshot)
	require.True(t, ok)
	require.Equal(t, int64(12345), snapshot.Models["manual"].ContextWindow)
	require.NotContains(t, snapshot.Models, "unmapped")
	require.Equal(t, []string{"text", "image"}, snapshot.Models["next-model"].InputModalities)
	require.Equal(t, []string{"low", "high"}, snapshot.Models["next-model"].SupportedReasoningLevels)
	require.False(t, modelRefreshDue(&repo.listed, time.Now()))
	require.True(t, modelRefreshDue(&repo.listed, time.Now().Add(modelsDevRegistryTTL)))
	repo.listed.Credentials["model_mapping"] = map[string]any{"alias": "newer"}
	require.True(t, modelRefreshDue(&repo.listed, time.Now()))
}

func TestUpstreamModelRefreshSkipsFailedEmptyIncompleteOrSupersededResults(t *testing.T) {
	for _, tc := range []struct {
		name string
		code int
		body string
	}{
		{"unsupported", 404, `{}`}, {"failure", 503, `{}`}, {"empty", 200, `{"models":[]}`},
		{"ids-only", 200, `{"data":[{"id":"next-model"}]}`}, {"mapping-changed", 200, modelRefreshManifest},
		{"unlisted", 200, `{"data":[{"id":"unrelated"}]}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			worker, repo, upstream := modelRefreshWorker(tc.code, tc.body)
			repo.listed.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{
				SyncedAt: "2020-01-01T00:00:00Z",
				Models: map[string]UpstreamModelMetadata{
					"next-model": {ID: "next-model", Reasoning: new(bool), InputModalities: []string{"text", "image"}, ContextWindow: 128000},
				},
			})
			repo.account.Extra = repo.listed.Extra
			if tc.name == "mapping-changed" {
				repo.account.Credentials = modelRefreshAccount().Credentials
				repo.account.Credentials["model_mapping"] = map[string]any{"alias": "other"}
			}
			worker.syncer.modelMetadataRegistry = map[string]modelsDevProvider{
				"provider": {API: "https://provider.example/v1", Models: map[string]modelsDevModel{
					"next-model": {ID: "next-model", Reasoning: new(bool), Modalities: modelsDevModalities{Input: []string{"text"}}, Limit: modelsDevLimit{Context: 32000}},
				}},
			}
			worker.syncer.modelMetadataRegistryAt = time.Now()
			require.NoError(t, worker.runBatch(t.Context()))
			require.Len(t, upstream.requests, 1)
			require.Nil(t, repo.updates)
			require.Equal(t, "2020-01-01T00:00:00Z", repo.listed.GetUpstreamModelMetadataSnapshot().SyncedAt)
		})
	}
}

func TestUpstreamModelRefreshResumesBusyPageAndSkipsIneligibleRows(t *testing.T) {
	worker, repo, upstream := modelRefreshWorker(503, `{}`)
	for i := range 24 {
		account := modelRefreshAccount()
		account.ID = int64(i + 1)
		if i%3 != 2 {
			delete(account.Credentials, "model_mapping")
		} else {
			upstream.responses = append(upstream.responses, &http.Response{StatusCode: 503, Body: io.NopCloser(strings.NewReader(`{}`))})
		}
		repo.rows = append(repo.rows, account)
	}
	ctx := t.Context()
	require.NoError(t, worker.runBatch(ctx))
	require.Len(t, upstream.requests, modelRefreshBatch)
	require.NoError(t, worker.locks.ReleaseLeaderLock(ctx, modelRefreshLease, "batch"))
	require.NoError(t, worker.runBatch(ctx))
	require.Equal(t, []int{1, 1}, repo.pages)
	require.Len(t, upstream.requests, 8)
	require.NoError(t, worker.locks.ReleaseLeaderLock(ctx, modelRefreshLease, "batch"))
	require.NoError(t, worker.runBatch(ctx))
	require.Equal(t, []int{1, 1, 2}, repo.pages)
	require.Len(t, upstream.requests, 8)
}

func TestUpstreamModelRefreshClusterCadenceAndFailureBackoff(t *testing.T) {
	worker, repo, upstream := modelRefreshWorker(503, `{}`)
	ctx := t.Context()
	require.NoError(t, worker.runBatch(ctx))
	peer := &UpstreamModelRefreshService{syncer: worker.syncer, locks: worker.locks}
	require.NoError(t, peer.runBatch(ctx))
	require.Equal(t, []int{1}, repo.pages)
	for range 2 {
		// Simulate expiration of the global cadence lease only.
		require.NoError(t, worker.locks.ReleaseLeaderLock(ctx, modelRefreshLease, "batch"))
		require.NoError(t, worker.runBatch(ctx))
	}
	require.Equal(t, []int{1, 2, 1}, repo.pages)
	require.Len(t, upstream.requests, 1)
	worker.locks = &fakeLeaderLockCache{acquireErr: errors.New("offline")}
	require.Error(t, worker.runBatch(ctx))
	require.Len(t, repo.pages, 3)
}

func TestUpstreamModelRefreshEligibilityAndStop(t *testing.T) {
	for _, mutate := range []func(*Account){
		func(a *Account) { a.Schedulable = false },
		func(a *Account) { a.Platform = PlatformGrok },
		func(a *Account) { a.ParentAccountID = new(int64) },
		func(a *Account) { a.Credentials["base_url"] = "http://provider.example" },
		func(a *Account) { a.Credentials["api_key"] = "" },
		func(a *Account) { delete(a.Credentials, "model_mapping") },
		func(a *Account) { a.Credentials["model_mapping"] = map[string]any{"*": "*"} },
		func(a *Account) { a.Credentials["model_mapping"] = map[string]any{"image": "gpt-image-2"} },
	} {
		account := modelRefreshAccount()
		mutate(&account)
		require.False(t, modelRefreshDue(&account, time.Now()))
	}
	account := modelRefreshAccount()
	account.Type = AccountTypeOAuth
	account.Credentials["access_token"] = "test"
	require.True(t, modelRefreshDue(&account, time.Now()))
	account.Credentials["expires_at"] = "2020-01-01T00:00:00Z"
	require.False(t, modelRefreshDue(&account, time.Now()))
	worker, repo, _ := modelRefreshWorker(200, modelRefreshManifest)
	running := ProvideUpstreamModelRefreshService(worker.syncer, worker.locks)
	running.Stop()
	require.Empty(t, repo.pages, "startup must not run an immediate sync")
}
