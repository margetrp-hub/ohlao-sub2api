package service

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/gin-gonic/gin"
)

const (
	openAIFirstOutputStageMemoryLimit        = 64 * 1024
	openAIFirstOutputStageMaxBytes           = 8 * 1024 * 1024
	openAIFirstOutputScannerFramingAllowance = 64
	openAIFirstOutputGuardQueueSize          = 1
	openAIDefaultStreamQueueSize             = 16

	// 上下文体积分档（按发往上游的请求体字节数估算；防止中大/超大上下文请求在 60s 被误杀切流导致上游重复扣费）。
	openAIFirstOutputMediumPayloadBytes = 32 * 1024  // ~8k+ tokens (典型 Agent/Coding 请求)
	openAIFirstOutputLargePayloadBytes  = 160 * 1024 // ~40k+ tokens
	openAIFirstOutputHugePayloadBytes   = 400 * 1024 // ~100k~480k+ tokens

	// 仅在生产有效基线（config 校验 >=30s）下应用绝对下限，避免拖慢使用 1s~3s 极短超时的单元测试。
	openAIFirstOutputProductionBaseMinSeconds = 30

	openAIFirstOutputMediumMinSeconds = 120
	openAIFirstOutputLargeMinSeconds  = 150
	openAIFirstOutputHugeMinSeconds   = 210

	openAIFirstOutputHighEffortMediumMinSeconds = 180
	openAIFirstOutputHighEffortLargeMinSeconds  = 210
	openAIFirstOutputHighEffortHugeMinSeconds   = 270

	// 非流式普通链路（/v1/chat/completions 及非流式 /v1/responses）的响应头等待兜底，
	// 防止 OpenAIResponseHeaderTimeout=0 遇到上游黑洞卡死拖满客户端 599s 超时。
	openAINonStreamHeaderMinSeconds = 150
	openAINonStreamHeaderMaxSeconds = 270

	// 单次请求跨多次 failover 切号的首字/响应头累计总预算上限（远低于客户端 599s 超时），
	// 每次切号至少保留 30s 尝试窗口。
	openAIFirstOutputTotalBudgetSeconds = 360
	openAIFirstOutputRetryFloorSeconds  = 30

	openAIFirstOutputRequestBodyBytesContextKey = "openai_first_output_request_body_bytes"
	openAIFirstOutputBudgetOriginContextKey     = "openai_first_output_budget_origin"
)

var (
	errOpenAIFirstOutputStageLimit   = errors.New("openai first-output staging limit exceeded")
	errOpenAIFirstOutputScannerLimit = errors.New("openai pre-output scanner token limit exceeded")
)

type openAIFirstOutputStage struct {
	limit      int64
	size       int64
	memory     bytes.Buffer
	tempFile   *os.File
	tempPath   string
	createTemp func() (*os.File, error)
	removeFile func(string) error
	memoryOnly bool
	cleanupErr error
	closed     bool
}

func newOpenAIFirstOutputStage(limit int64) *openAIFirstOutputStage {
	if limit < 1 {
		limit = 1
	}
	return &openAIFirstOutputStage{
		limit:      limit,
		createTemp: func() (*os.File, error) { return os.CreateTemp("", "sub2api-openai-first-output-*") },
		removeFile: os.Remove,
		memoryOnly: runtime.GOOS == "windows",
	}
}

func newDefaultOpenAIFirstOutputStage() *openAIFirstOutputStage {
	return newOpenAIFirstOutputStage(openAIFirstOutputStageMaxBytes)
}

func openAIFirstOutputEventQueueSize(guardFirstOutput bool) int {
	if guardFirstOutput {
		return openAIFirstOutputGuardQueueSize
	}
	return openAIDefaultStreamQueueSize
}

func openAIFirstOutputDynamicScanLines(guardActive *atomic.Bool) bufio.SplitFunc {
	return func(data []byte, atEOF bool) (advance int, token []byte, err error) {
		advance, token, err = bufio.ScanLines(data, atEOF)
		if err != nil || guardActive == nil || !guardActive.Load() {
			return advance, token, err
		}
		limit := openAIFirstOutputStageMaxBytes + openAIFirstOutputScannerFramingAllowance
		if token != nil {
			if len(token) > limit {
				return 0, nil, errOpenAIFirstOutputScannerLimit
			}
			return advance, token, nil
		}
		// At the limit with no delimiter, another byte would necessarily exceed
		// the guarded token budget. Fail before Scanner grows toward MaxLineSize.
		if len(data) >= limit {
			return 0, nil, errOpenAIFirstOutputScannerLimit
		}
		return advance, token, nil
	}
}

func (s *openAIFirstOutputStage) Buffered() int64 {
	if s == nil {
		return 0
	}
	return s.size
}

func (s *openAIFirstOutputStage) WriteString(value string) (int, error) {
	if err := s.prepareWrite(len(value)); err != nil {
		return 0, err
	}
	var n int
	var err error
	if s.tempFile == nil {
		n, err = s.memory.WriteString(value)
	} else {
		n, err = io.WriteString(s.tempFile, value)
	}
	s.size += int64(n)
	if err != nil {
		return n, fmt.Errorf("write first-output stage: %w", err)
	}
	return n, nil
}

func (s *openAIFirstOutputStage) Write(p []byte) (int, error) {
	if err := s.prepareWrite(len(p)); err != nil {
		return 0, err
	}
	var n int
	var err error
	if s.tempFile == nil {
		n, err = s.memory.Write(p)
	} else {
		n, err = s.tempFile.Write(p)
	}
	s.size += int64(n)
	if err != nil {
		return n, fmt.Errorf("write first-output stage: %w", err)
	}
	return n, nil
}

func (s *openAIFirstOutputStage) prepareWrite(incoming int) error {
	if s == nil || s.closed {
		return os.ErrClosed
	}
	if int64(incoming) > s.limit-s.size {
		return fmt.Errorf("%w: buffered=%d incoming=%d limit=%d", errOpenAIFirstOutputStageLimit, s.size, incoming, s.limit)
	}
	if s.tempFile != nil || s.memoryOnly || s.size+int64(incoming) <= openAIFirstOutputStageMemoryLimit {
		return nil
	}
	file, err := s.createTemp()
	if err != nil {
		// Unavailable temporary storage must not fail an otherwise valid stream.
		// Keep buffering in memory under the same stage limit.
		s.memoryOnly = true
		return nil
	}
	path := file.Name()
	// Unlink before writing any request data. Unix keeps the file descriptor
	// readable, while crashes and SIGKILL cannot leave a named plaintext spool.
	if unlinkErr := s.removeFile(path); unlinkErr != nil {
		closeErr := file.Close()
		removeErr := s.removeFile(path)
		if errors.Is(removeErr, os.ErrNotExist) {
			removeErr = nil
		}
		s.memoryOnly = true
		if removeErr != nil && !errors.Is(removeErr, os.ErrNotExist) {
			s.tempPath = path
		}
		s.cleanupErr = errors.Join(
			s.cleanupErr,
			fmt.Errorf("unlink first-output spool before use: %w", unlinkErr),
			closeErr,
			removeErr,
		)
		return nil
	}
	if _, err := file.Write(s.memory.Bytes()); err != nil {
		_ = file.Close()
		return fmt.Errorf("initialize first-output spool: %w", err)
	}
	s.tempFile = file
	s.tempPath = path
	s.memory.Reset()
	return nil
}

func (s *openAIFirstOutputStage) CommitTo(dst io.Writer) error {
	if s == nil || s.closed {
		return os.ErrClosed
	}
	if s.tempFile == nil {
		if _, err := io.Copy(dst, bytes.NewReader(s.memory.Bytes())); err != nil {
			return err
		}
	} else {
		if _, err := s.tempFile.Seek(0, io.SeekStart); err != nil {
			return fmt.Errorf("seek first-output spool: %w", err)
		}
		if _, err := io.CopyN(dst, s.tempFile, s.size); err != nil {
			return err
		}
	}
	if err := s.Close(); err != nil {
		// Delivery succeeded. Preserve cleanup failures for the handler's deferred
		// cleanup/logging pass instead of turning committed bytes into a stream error.
		s.cleanupErr = errors.Join(s.cleanupErr, err)
	}
	return nil
}

func (s *openAIFirstOutputStage) Close() error {
	if s == nil {
		return nil
	}
	if s.closed && s.tempFile == nil && s.tempPath == "" && s.cleanupErr == nil {
		return nil
	}
	s.closed = true
	s.size = 0
	s.memory.Reset()
	closeErr := s.cleanupErr
	s.cleanupErr = nil
	if s.tempFile != nil {
		closeErr = errors.Join(closeErr, s.tempFile.Close())
		s.tempFile = nil
	}
	if s.tempPath != "" {
		removeErr := s.removeFile(s.tempPath)
		if removeErr == nil || errors.Is(removeErr, os.ErrNotExist) {
			s.tempPath = ""
		} else {
			closeErr = errors.Join(closeErr, removeErr)
		}
	}
	return closeErr
}

func setOpenAIFirstOutputRequestBodyBytes(c *gin.Context, bodyBytes int) {
	if c == nil || bodyBytes <= 0 {
		return
	}
	c.Set(openAIFirstOutputRequestBodyBytesContextKey, bodyBytes)
}

func openAIFirstOutputRequestBodyBytes(c *gin.Context) int {
	if c == nil {
		return 0
	}
	if raw, ok := c.Get(openAIFirstOutputRequestBodyBytesContextKey); ok {
		if n, ok := raw.(int); ok && n > 0 {
			return n
		}
	}
	if c.Request != nil && c.Request.ContentLength > 0 {
		if c.Request.ContentLength > int64(int(^uint(0)>>1)) {
			return openAIFirstOutputHugePayloadBytes
		}
		return int(c.Request.ContentLength)
	}
	return 0
}

func isOpenAIHighReasoningEffort(reasoningEffort string) bool {
	switch strings.ToLower(strings.TrimSpace(reasoningEffort)) {
	case "high", "xhigh", "max", ReasoningEffortPersistent:
		return true
	default:
		return false
	}
}

func (s *OpenAIGatewayService) openAIFirstOutputTimeout(reasoningEffort string) time.Duration {
	return s.openAIFirstOutputTimeoutForRequest(reasoningEffort, 0)
}

// openAIFirstOutputTimeoutForRequest 根据推理强度与请求体大小动态计算首个语义输出超时。
// 轻量小请求维持基线超时以快速切号；中大/超大上下文请求逐档放宽，避免上游已完成大 prompt prefill 却被提前掐断重试导致双倍扣费。
func (s *OpenAIGatewayService) openAIFirstOutputTimeoutForRequest(reasoningEffort string, requestBodyBytes int) time.Duration {
	if s == nil || s.cfg == nil || s.cfg.Gateway.OpenAIFirstOutputTimeoutSeconds <= 0 {
		return 0
	}
	baseSeconds := s.cfg.Gateway.OpenAIFirstOutputTimeoutSeconds
	seconds := baseSeconds
	highEffort := isOpenAIHighReasoningEffort(reasoningEffort)
	if highEffort {
		if override := s.cfg.Gateway.OpenAIHighEffortFirstOutputTimeoutSeconds; override > 0 {
			seconds = override
		}
	}
	if baseSeconds >= openAIFirstOutputProductionBaseMinSeconds && requestBodyBytes >= openAIFirstOutputMediumPayloadBytes {
		floor := openAIFirstOutputMediumMinSeconds
		if highEffort {
			floor = openAIFirstOutputHighEffortMediumMinSeconds
		}
		switch {
		case requestBodyBytes >= openAIFirstOutputHugePayloadBytes:
			floor = openAIFirstOutputHugeMinSeconds
			if highEffort {
				floor = openAIFirstOutputHighEffortHugeMinSeconds
			}
		case requestBodyBytes >= openAIFirstOutputLargePayloadBytes:
			floor = openAIFirstOutputLargeMinSeconds
			if highEffort {
				floor = openAIFirstOutputHighEffortLargeMinSeconds
			}
		}
		if seconds < floor {
			seconds = floor
		}
	}
	return time.Duration(seconds) * time.Second
}

// clampOpenAIFirstOutputTimeoutToRequestBudget 将单次尝试超时收敛到单请求总首字预算内，
// 避免连续切号时每次都叠加 180s~270s 顶爆客户端 599s 超时。
func (s *OpenAIGatewayService) clampOpenAIFirstOutputTimeoutToRequestBudget(c *gin.Context, timeout time.Duration) time.Duration {
	if timeout <= 0 || c == nil || s == nil || s.cfg == nil {
		return timeout
	}
	if s.cfg.Gateway.OpenAIFirstOutputTimeoutSeconds < openAIFirstOutputProductionBaseMinSeconds {
		return timeout
	}
	origin := time.Now()
	if raw, ok := c.Get(openAIFirstOutputBudgetOriginContextKey); ok {
		if ts, ok := raw.(time.Time); ok && !ts.IsZero() {
			origin = ts
		}
	} else {
		c.Set(openAIFirstOutputBudgetOriginContextKey, origin)
	}
	totalBudget := time.Duration(openAIFirstOutputTotalBudgetSeconds) * time.Second
	if totalBudget < timeout {
		totalBudget = timeout
	}
	remaining := totalBudget - time.Since(origin)
	retryFloor := time.Duration(openAIFirstOutputRetryFloorSeconds) * time.Second
	if remaining < retryFloor {
		remaining = retryFloor
	}
	if timeout > remaining {
		return remaining
	}
	return timeout
}

// openAINonStreamResponseHeaderTimeout 计算 OpenAI 非流式普通链路的响应头等待上限。
// 若管理员显式配置了 OpenAIResponseHeaderTimeout 则优先遵循传输层配置；
// 否则在生产首字超时基线启用时提供 150s~270s 兜底，防止上游黑洞导致无限死等。
func (s *OpenAIGatewayService) openAINonStreamResponseHeaderTimeout(c *gin.Context, reasoningEffort string, requestBodyBytes int) time.Duration {
	if s == nil || s.cfg == nil {
		return 0
	}
	if s.cfg.Gateway.OpenAIResponseHeaderTimeout > 0 {
		return 0
	}
	if s.cfg.Gateway.OpenAIFirstOutputTimeoutSeconds < openAIFirstOutputProductionBaseMinSeconds {
		return 0
	}
	timeout := s.openAIFirstOutputTimeoutForRequest(reasoningEffort, requestBodyBytes)
	minTimeout := time.Duration(openAINonStreamHeaderMinSeconds) * time.Second
	maxTimeout := time.Duration(openAINonStreamHeaderMaxSeconds) * time.Second
	if timeout < minTimeout {
		timeout = minTimeout
	}
	if timeout > maxTimeout {
		timeout = maxTimeout
	}
	return s.clampOpenAIFirstOutputTimeoutToRequestBudget(c, timeout)
}

// newOpenAIFirstOutputTimeoutError records the timeout as an upstream attempt
// and returns the failover error. proxyID/proxyName are supplied by the caller
// because the same deadline is enforced over HTTP and WebSocket transports,
// whose direct-route semantics differ (see opsUpstreamWSProxyAttribution).
func (s *OpenAIGatewayService) newOpenAIFirstOutputTimeoutError(
	ctx context.Context,
	c *gin.Context,
	account *Account,
	proxyID *int64,
	proxyName string,
	startTime time.Time,
	originalModel string,
	reasoningEffort string,
	timeout time.Duration,
	phase string,
	responseHeaders http.Header,
) *UpstreamFailoverError {
	elapsed := time.Since(startTime)
	reqBytes := openAIFirstOutputRequestBodyBytes(c)
	logger.LegacyPrintf(
		"service.openai_gateway",
		"OpenAI first output timeout: account=%d model=%s effort=%s phase=%s req_bytes=%d elapsed=%s limit=%s",
		account.ID, originalModel, reasoningEffort, phase, reqBytes, elapsed, timeout,
	)
	requestID := strings.TrimSpace(responseHeaders.Get("x-request-id"))
	appendOpsUpstreamError(c, OpsUpstreamErrorEvent{
		ProxyID:   proxyID,
		ProxyName: proxyName,
		Platform:  account.Platform, AccountID: account.ID, AccountName: account.Name,
		UpstreamStatusCode: http.StatusGatewayTimeout, UpstreamRequestID: requestID,
		Kind: "first_output_timeout", Message: "OpenAI upstream produced no semantic output before the deadline",
		Detail: fmt.Sprintf("phase=%s req_bytes=%d elapsed_ms=%d timeout_ms=%d", phase, reqBytes, elapsed.Milliseconds(), timeout.Milliseconds()),
	})
	if s.rateLimitService != nil {
		s.rateLimitService.HandleStreamTimeout(ctx, account, originalModel)
	}
	return &UpstreamFailoverError{
		StatusCode:      http.StatusGatewayTimeout,
		ResponseBody:    []byte(`{"error":{"type":"first_output_timeout","message":"Upstream produced no output before the deadline"}}`),
		ResponseHeaders: responseHeaders.Clone(), SafeToFailoverAfterWrite: true,
	}
}

type openAIFirstOutputHeaderGuard struct {
	cancel  context.CancelFunc
	release context.CancelFunc
	timer   *time.Timer
	fired   chan struct{}
	once    sync.Once
}

func newOpenAIFirstOutputHeaderGuard(
	ctx context.Context,
	release context.CancelFunc,
	deadline time.Time,
) (context.Context, *openAIFirstOutputHeaderGuard) {
	guardedCtx, cancel := context.WithCancel(ctx)
	guard := &openAIFirstOutputHeaderGuard{cancel: cancel, release: release, fired: make(chan struct{})}
	remaining := time.Until(deadline)
	if remaining <= 0 {
		remaining = time.Nanosecond
	}
	guard.timer = time.AfterFunc(remaining, func() {
		close(guard.fired)
		cancel()
	})
	return guardedCtx, guard
}

func (g *openAIFirstOutputHeaderGuard) stopHeaderWait() bool {
	if g.timer.Stop() {
		return false
	}
	<-g.fired
	return true
}

func (g *openAIFirstOutputHeaderGuard) close() {
	g.once.Do(func() {
		g.timer.Stop()
		g.cancel()
		g.release()
	})
}

type openAIRequestContextReadCloser struct {
	io.ReadCloser
	cleanup func()
	once    sync.Once
	err     error
}

func (r *openAIRequestContextReadCloser) Close() error {
	r.once.Do(func() {
		r.cleanup()
		r.err = r.ReadCloser.Close()
	})
	return r.err
}
