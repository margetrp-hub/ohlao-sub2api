package service

import (
	"context"
	"fmt"
	"log/slog"
	"net/url"
	"reflect"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
)

const (
	modelRefreshInterval = time.Minute
	modelRefreshPageSize = 60
	modelRefreshBatch    = 6
	modelRefreshTimeout  = 7 * time.Second
	modelRefreshBackoff  = time.Hour
	modelRefreshLease    = "upstream_model_refresh"
)

// UpstreamModelRefreshService refreshes capabilities behind explicit OpenAI
// mappings, which bypass live discovery when clients request the local catalog.
type UpstreamModelRefreshService struct {
	syncer *AccountTestService
	locks  LeaderLockCache
	page   int
	offset int
	cancel context.CancelFunc
	done   chan struct{}
}

func ProvideUpstreamModelRefreshService(syncer *AccountTestService, locks LeaderLockCache) *UpstreamModelRefreshService {
	ctx, cancel := context.WithCancel(context.Background())
	s := &UpstreamModelRefreshService{syncer: syncer, locks: locks, cancel: cancel, done: make(chan struct{})}
	go func() {
		defer close(s.done)
		// Leave the startup path free of upstream traffic.
		ticker := time.NewTicker(modelRefreshInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if err := s.runBatch(ctx); err != nil && ctx.Err() == nil {
					slog.Warn("upstream model refresh batch skipped", "error", err)
				}
			}
		}
	}()
	return s
}

func (s *UpstreamModelRefreshService) Stop() {
	if s != nil {
		s.cancel()
		<-s.done
	}
}

func (s *UpstreamModelRefreshService) runBatch(parent context.Context) error {
	ctx, cancel := context.WithTimeout(parent, 50*time.Second)
	defer cancel()
	// These are rate limits, not mutexes. Let both leases expire naturally,
	// including on failure or process restart. Skip a cycle if Redis is down.
	ok, err := s.locks.TryAcquireLeaderLock(ctx, modelRefreshLease, "batch", 55*time.Second)
	if err != nil || !ok {
		return err
	}
	params := pagination.PaginationParams{
		Page: s.page + 1, PageSize: modelRefreshPageSize, SortBy: "id", SortOrder: pagination.SortOrderAsc,
	}
	accounts, result, err := s.syncer.accountRepo.ListWithFilters(ctx, params, PlatformOpenAI, "", StatusActive, "", 0, "")
	if err != nil {
		return err
	}
	// Scan past accounts without mappings cheaply, but cap upstream traffic.
	// Resume within a busy page next tick instead of skipping later accounts.
	attempts := 0
	for i := s.offset; i < len(accounts); i++ {
		if attempts == modelRefreshBatch {
			s.offset = i
			return nil
		}
		account := &accounts[i]
		if !modelRefreshDue(account, time.Now()) {
			continue
		}
		key := fmt.Sprintf("%s:account:%d", modelRefreshLease, account.ID)
		ok, err := s.locks.TryAcquireLeaderLock(ctx, key, "account", modelRefreshBackoff)
		if err != nil {
			return err
		}
		if !ok {
			continue
		}
		attempts++
		requestCtx, stop := context.WithTimeout(ctx, modelRefreshTimeout)
		_, err = s.syncer.syncUpstreamModelCatalog(requestCtx, account, true)
		stop()
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err != nil {
			slog.Warn("upstream model refresh failed", "account_id", account.ID, "status", upstreamModelSyncStatusCode(err))
		}
	}
	s.page, s.offset = 0, 0
	if result != nil && params.Page < result.Pages {
		s.page = params.Page
	}
	return nil
}

func modelRefreshEligible(account *Account) bool {
	if account == nil || account.ID <= 0 || !account.IsSchedulable() || account.IsShadow() {
		return false
	}
	switch {
	case account.IsOpenAIOAuth():
		return !account.IsOpenAIAgentIdentity() && !account.IsOpenAITokenExpired() &&
			strings.TrimSpace(account.GetOpenAIAccessToken()) != ""
	case account.IsOpenAIApiKey():
		base, err := url.Parse(account.GetOpenAIFormatBaseURL())
		return err == nil && base.Scheme == "https" && base.Hostname() != "" && base.User == nil &&
			strings.TrimSpace(account.GetOpenAIProtocolAPIKey()) != ""
	default:
		return false
	}
}

func modelRefreshDue(account *Account, now time.Time) bool {
	if !modelRefreshEligible(account) {
		return false
	}
	targets := capabilitySyncModelIDs(configuredUpstreamModelsForCapabilitySync(account))
	if len(targets) == 0 {
		return false
	}
	snapshot := account.GetUpstreamModelMetadataSnapshot()
	if snapshot == nil || upstreamCatalogNeedsRegistry(targets, snapshot.Models) {
		return true
	}
	last, err := time.Parse(time.RFC3339, snapshot.SyncedAt)
	return err != nil || last.After(now) || now.Sub(last) >= modelsDevRegistryTTL
}

// A slow request must not publish capabilities for a superseded mapping,
// rotated credentials, or a snapshot that an administrator has since updated.
func sameModelRefreshTarget(before, current *Account) bool {
	return modelRefreshEligible(current) && before.ID == current.ID && before.Type == current.Type &&
		reflect.DeepEqual(before.Credentials, current.Credentials) &&
		reflect.DeepEqual(before.ProxyID, current.ProxyID) &&
		reflect.DeepEqual(before.Extra[UpstreamModelMetadataExtraKey], current.Extra[UpstreamModelMetadataExtraKey])
}
