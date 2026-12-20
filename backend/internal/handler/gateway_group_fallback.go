package handler

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"maps"
	"net"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/httputil"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requestmodel"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/tidwall/gjson"
)

type groupFallbackResolver interface {
	ResolveGroupFallbackCandidates(context.Context, *service.APIKey, time.Time) ([]service.APIKeyGroupFallbackCandidate, error)
}

type groupFallbackSubscriptionPreparer interface {
	PrepareGroupFallbackSubscription(context.Context, service.APIKeyGroupFallbackCandidate) (*service.UserSubscription, error)
}

type groupFallbackAttemptKey struct{}

// An attempt has exactly three outcomes: safely rejected before work (may move
// to the next group), accepted/unknown (terminal for fallback), or completed
// with one usage submission. Handler defers run before the next attempt starts.
type groupFallbackAttempt struct {
	retryRequested bool
	unsafe         bool
	usage          atomic.Bool
}

func groupAttempt(ctx context.Context) *groupFallbackAttempt {
	if ctx == nil {
		return nil
	}
	attempt, _ := ctx.Value(groupFallbackAttemptKey{}).(*groupFallbackAttempt)
	return attempt
}

func markGroupFallbackUsage(ctx context.Context) {
	if attempt := groupAttempt(ctx); attempt != nil {
		attempt.usage.Store(true)
	}
}

// Observe every retryable upstream failure, including earlier account attempts.
// A later rejection must not erase evidence of an earlier unknown acceptance.
func observeGroupFallbackError(ctx context.Context, err error) {
	attempt := groupAttempt(ctx)
	if attempt == nil || err == nil {
		return
	}
	var failover *service.UpstreamFailoverError
	if !errors.As(err, &failover) || !failover.AllowsGroupFallback() {
		attempt.unsafe = true
	}
}

func markGroupFallbackNoAccount(c *gin.Context) {
	if c == nil || c.Request == nil || c.Writer == nil || c.Writer.Written() {
		return
	}
	if attempt := groupAttempt(c.Request.Context()); attempt != nil && !attempt.unsafe && !attempt.usage.Load() {
		attempt.retryRequested = true
	}
}

func markGroupFallbackExhausted(c *gin.Context, err *service.UpstreamFailoverError) {
	if err != nil && err.AllowsGroupFallback() {
		markGroupFallbackNoAccount(c)
	}
}

// APIKeyGroupFallback runs before group model/composite middleware. The first
// attempt runs the normal Gin chain. Later attempts call the same final route
// handler after reapplying the group-specific policies through prepare. This
// deliberately avoids resetting Gin's private handler index or re-authenticating
// the request, and never replays the outer logging/body-memory middleware.
func APIKeyGroupFallback(resolver groupFallbackResolver, prepare func(*gin.Context) bool, subscriptions ...groupFallbackSubscriptionPreparer) gin.HandlerFunc {
	return func(c *gin.Context) {
		key, ok := middleware.GetAPIKeyFromContext(c)
		if !ok || key == nil || !key.GroupFallbackEnabled || resolver == nil || !groupFallbackInferenceRoute(c) {
			c.Next()
			return
		}
		body, err := httputil.ReadRequestBodyWithPrealloc(c.Request)
		if err != nil {
			if !middleware.RejectRequestBodyReadError(c, "gateway.group_fallback", err) {
				middleware.AbortWithRequestBodyReadFailure(c, "gateway.group_fallback", err)
			}
			return
		}
		requestmodel.ResetRequestBody(c.Request, body)
		// Continuations/cache handles belong to an existing upstream execution.
		if groupFallbackHasBoundResource(body) {
			c.Next()
			return
		}
		pricingAt := time.Now()
		candidates, err := resolver.ResolveGroupFallbackCandidates(c.Request.Context(), key, pricingAt)
		if err != nil || len(candidates) == 0 {
			// Optional fallback lookups must not make a healthy primary depend on
			// a backup/rate repository. Explicit revoked primary/user evidence is
			// authoritative; transient planning errors retain normal primary flow.
			if errors.Is(err, service.ErrGroupNotAllowed) || errors.Is(err, service.ErrGroupNotFound) || errors.Is(err, service.ErrUserNotActive) || infraerrors.Reason(err) == "API_KEY_GROUP_FALLBACK_INVALID" {
				groupFallbackError(c, http.StatusForbidden, "The primary group is unavailable")
				c.Abort()
			} else {
				c.Next()
			}
			return
		}
		// The coordinator owns only immutable original request material; every
		// handler obtains a fresh request, key map, parameters and billing handle.
		original := c.Request.Clone(service.WithGroupFallbackRequest(c.Request.Context()))
		models := middleware.GroupRequestModelCandidates(c, body)
		keys := maps.Clone(c.Keys)
		params := append(gin.Params(nil), c.Params...)
		initialErrors := append(c.Errors[:0:0], c.Errors...)
		writer := c.Writer
		headers := writer.Header().Clone()
		endpoint := c.Handler()
		var pending *groupFallbackWriter
		defer func() { c.Writer = writer }()
		for index, candidate := range candidates {
			if c.Request.Context().Err() != nil {
				if pending != nil {
					pending.commit()
				}
				return
			}
			// Backup allowlists are evaluated on the original public model, before
			// any composite mapping; ineligible backups are skipped silently.
			if index > 0 && !groupFallbackModelsAllowed(candidate.Group, models) {
				continue
			}
			if index > 0 && candidate.Group.IsSubscriptionType() {
				if len(subscriptions) == 0 || subscriptions[0] == nil {
					continue
				}
				subscription, subscriptionErr := subscriptions[0].PrepareGroupFallbackSubscription(original.Context(), candidate)
				if subscriptionErr != nil || subscription == nil {
					continue
				}
				candidate.Subscription = subscription
			}
			attempt := &groupFallbackAttempt{}
			ctx := service.WithInflightReservation(original.Context(), nil)
			if index > 0 {
				// 切换备用分组时清除原主分组的自营快照，避免后扣拿主分组快照去结算备用分组。
				ctx = service.WithSubsiteSelfOperatedSnapshot(ctx, nil)
			}
			ctx = service.WithGroupFallbackSafety(ctx)
			ctx = context.WithValue(ctx, groupFallbackAttemptKey{}, attempt)
			ctx = context.WithValue(ctx, ctxkey.Group, candidate.Group)
			ctx = service.WithRequestGroupPricing(ctx, service.RequestGroupPricing{
				UserID: candidate.APIKey.UserID, GroupID: candidate.Group.ID,
				BaseMultiplier: candidate.BaseRateMultiplier, PricingAt: pricingAt,
				SubsiteBilling: candidate.SubsiteBilling,
			})
			c.Request = original.Clone(ctx)
			requestmodel.ResetRequestBody(c.Request, body)
			c.Keys = maps.Clone(keys)
			c.Params = append(c.Params[:0], params...)
			c.Errors = append(c.Errors[:0], initialErrors...)
			c.Set(string(middleware.ContextKeyAPIKey), candidate.APIKey)
			c.Set(string(middleware.ContextKeySubscription), candidate.Subscription)
			c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: candidate.APIKey.User.ID, Concurrency: candidate.APIKey.User.Concurrency})
			c.Set(string(middleware.ContextKeyUserRole), candidate.APIKey.User.Role)
			for name := range writer.Header() {
				delete(writer.Header(), name)
			}
			for name, values := range headers {
				writer.Header()[name] = append([]string(nil), values...)
			}
			current := &groupFallbackWriter{ResponseWriter: writer, attempt: attempt, status: http.StatusOK, size: -1}
			c.Writer = current
			if index == 0 {
				c.Next()
			} else if prepare == nil || prepare(c) {
				endpoint(c)
			}
			if !current.canRetry(c.Request.Context()) {
				current.commit()
				return
			}
			// The handler, its concurrency release and reservation release have all
			// returned. Only its explicitly marked rejection response is retained.
			pending = current
		}
		if pending != nil {
			pending.commit()
		}
	}
}

func groupFallbackError(c *gin.Context, status int, message string) {
	switch {
	case strings.Contains(c.FullPath(), "/v1beta/"):
		middleware.GoogleErrorWriter(c, status, message)
	case strings.HasSuffix(c.FullPath(), "/messages"):
		middleware.AnthropicErrorWriter(c, status, message)
	default:
		middleware.OpenAIErrorWriter(c, status, message)
	}
}

func groupFallbackModelsAllowed(group *service.Group, models []string) bool {
	if group == nil {
		return false
	}
	if !group.ModelAllowlistEnabled() {
		return true
	}
	for _, model := range models {
		if !group.ModelAllowlist.Allows(model) {
			return false
		}
	}
	return true
}

// Deliberate allowlist: new synchronous HTTP inference only. Async video and
// stored local async/batch jobs, management, resource lookups,
// counts, WebSockets and live sessions preserve their existing ownership.
func groupFallbackInferenceRoute(c *gin.Context) bool {
	if c.Request == nil || c.Request.Method != http.MethodPost {
		return false
	}
	path := c.FullPath()
	for _, prefix := range []string{"/antigravity", "/backend-api/codex", "/api/v3", "/v3", "/v1"} {
		if strings.HasPrefix(path, prefix+"/") {
			path = strings.TrimPrefix(path, prefix)
		}
	}
	switch path {
	case "/messages", "/systemone", "/responses", "/chat/completions", "/embeddings", "/alpha/search",
		"/images/generations", "/images/edits", "/tts", "/stt", "/web_search", "/x_search":
		return true
	case "/responses/*subpath":
		return strings.Trim(c.Param("subpath"), "/") == "compact"
	case "/v1beta/models/*modelAction":
		action := c.Param("modelAction")
		return strings.HasSuffix(action, ":generateContent") || strings.HasSuffix(action, ":streamGenerateContent")
	default:
		return false
	}
}

func groupFallbackHasBoundResource(body []byte) bool {
	var bound func(gjson.Result) bool
	bound = func(value gjson.Result) bool {
		found := false
		value.ForEach(func(key, child gjson.Result) bool {
			switch strings.ToLower(key.String()) {
			case "previous_response_id", "conversation", "cachedcontent", "cached_content", "file_id":
				found = child.Type != gjson.Null && strings.TrimSpace(child.String()) != ""
			case "type":
				found = child.String() == "item_reference"
			}
			if !found && (child.IsObject() || child.IsArray()) {
				found = bound(child)
			}
			return !found
		})
		return found
	}
	return bound(gjson.ParseBytes(body))
}

// Normal responses pass through untouched. Buffering starts only at an explicit
// safe rejection marker; streaming success is never buffered. Flush/hijack or
// any prior output irreversibly closes the cross-group retry boundary.
type groupFallbackWriter struct {
	gin.ResponseWriter
	attempt  *groupFallbackAttempt
	buffer   bytes.Buffer
	status   int
	size     int
	buffered bool
}

func (w *groupFallbackWriter) buffering() bool {
	return w.attempt.retryRequested && !w.ResponseWriter.Written()
}

func (w *groupFallbackWriter) WriteHeader(status int) {
	if w.buffering() {
		if w.size < 0 {
			w.status = status
		}
		w.buffered = true
		return
	}
	w.ResponseWriter.WriteHeader(status)
}

func (w *groupFallbackWriter) WriteHeaderNow() {
	if w.buffering() {
		w.buffered = true
		if w.size < 0 {
			w.size = 0
		}
		return
	}
	w.ResponseWriter.WriteHeaderNow()
}

func (w *groupFallbackWriter) Write(body []byte) (int, error) {
	if w.buffering() {
		if w.buffer.Len()+len(body) > 1<<20 {
			w.attempt.unsafe = true
			w.commit()
			return w.ResponseWriter.Write(body)
		}
		w.WriteHeaderNow()
		n, err := w.buffer.Write(body)
		w.size += n
		return n, err
	}
	return w.ResponseWriter.Write(body)
}

func (w *groupFallbackWriter) WriteString(body string) (int, error) { return w.Write([]byte(body)) }
func (w *groupFallbackWriter) Status() int {
	if w.buffering() {
		return w.status
	}
	return w.ResponseWriter.Status()
}
func (w *groupFallbackWriter) Size() int {
	if w.buffering() {
		return w.size
	}
	return w.ResponseWriter.Size()
}
func (w *groupFallbackWriter) Written() bool { return w.size >= 0 || w.ResponseWriter.Written() }
func (w *groupFallbackWriter) Flush()        { w.commit(); w.ResponseWriter.Flush() }
func (w *groupFallbackWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	w.commit()
	return w.ResponseWriter.Hijack()
}

func (w *groupFallbackWriter) canRetry(ctx context.Context) bool {
	return ctx.Err() == nil && w.attempt.retryRequested && !w.attempt.unsafe && !w.attempt.usage.Load() && !service.GroupFallbackAcceptanceUnknown(ctx) && !w.ResponseWriter.Written()
}

func (w *groupFallbackWriter) commit() {
	if !w.buffered {
		return
	}
	w.ResponseWriter.WriteHeader(w.status)
	if w.buffer.Len() > 0 {
		_, _ = w.ResponseWriter.Write(w.buffer.Bytes())
	} else {
		w.ResponseWriter.WriteHeaderNow()
	}
	w.buffered = false
}
