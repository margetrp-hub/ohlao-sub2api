package service

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
)

// OpenAIDiagnosticResult 记录一次内部 OpenAI 诊断探针的真实上游返回与指标。
type OpenAIDiagnosticResult struct {
	Text            string `json:"text"`
	RequestedModel  string `json:"requested_model"`
	UpstreamModel   string `json:"upstream_model"`
	ResponseModel   string `json:"response_model"`
	Protocol        string `json:"protocol"`
	HTTPStatus      int    `json:"http_status"`
	InputTokens     int    `json:"input_tokens"`
	OutputTokens    int    `json:"output_tokens"`
	ReasoningTokens int    `json:"reasoning_tokens"`
	TTFTMs          int64  `json:"ttft_ms"`
	TotalMs         int64  `json:"total_ms"`
}

// ListSchedulableOpenAIAccountsByGroup 返回指定分组内当前可调度的 OpenAI 活跃账号列表。
func (s *AccountTestService) ListSchedulableOpenAIAccountsByGroup(ctx context.Context, groupID int64) ([]Account, error) {
	if s == nil || s.accountRepo == nil {
		return nil, fmt.Errorf("account repository unavailable")
	}
	return s.accountRepo.ListSchedulableByGroupIDAndPlatform(ctx, groupID, PlatformOpenAI)
}

// RunOpenAIDiagnosticPrompt 复用与真实网关一致的 OpenAI 上游认证、Codex 协议头、代理与 TLS 指纹，
// 执行一次无计费、不污染用户用量表的内部诊断探针调用。
func (s *AccountTestService) RunOpenAIDiagnosticPrompt(
	ctx context.Context,
	account *Account,
	modelID string,
	prompt string,
	reasoningEffort string,
) (*OpenAIDiagnosticResult, error) {
	if s == nil || s.httpUpstream == nil {
		return nil, fmt.Errorf("http upstream unavailable")
	}
	if account == nil {
		return nil, fmt.Errorf("account is nil")
	}

	requestedModel := strings.TrimSpace(modelID)
	if requestedModel == "" {
		requestedModel = openai.DefaultTestModel
	}
	testModelID := account.GetMappedModel(requestedModel)

	credentialAccount := account
	if account.IsCredentialShadow() {
		resolved, err := resolveCredentialAccount(ctx, s.accountRepo, account)
		if err != nil {
			return nil, err
		}
		credentialAccount = resolved
	}

	var authToken string
	var apiURL string
	var isOAuth bool
	var useChatCompletions bool

	if credentialAccount.IsOAuth() {
		isOAuth = true
		if !credentialAccount.IsOpenAIAgentIdentity() {
			authToken = credentialAccount.GetOpenAIAccessToken()
		}
		if authToken == "" && !credentialAccount.IsOpenAIAgentIdentity() {
			return nil, fmt.Errorf("no oauth access token available")
		}
		apiURL = chatgptCodexAPIURL
	} else if credentialAccount.Type == "apikey" {
		authToken = credentialAccount.GetOpenAIProtocolAPIKey()
		if authToken == "" {
			return nil, fmt.Errorf("no api key available")
		}
		baseURL := credentialAccount.GetOpenAIBaseURL()
		if baseURL == "" {
			baseURL = "https://api.openai.com"
		}
		normalizedBaseURL, err := s.validateUpstreamBaseURL(baseURL)
		if err != nil {
			return nil, fmt.Errorf("invalid base url: %w", err)
		}
		if !openai_compat.ShouldUseResponsesAPI(account.Extra) {
			useChatCompletions = true
			apiURL = buildOpenAIChatCompletionsURL(normalizedBaseURL)
		} else {
			apiURL = buildOpenAIResponsesURLForPlatform(credentialAccount.Platform, normalizedBaseURL)
		}
	} else {
		return nil, fmt.Errorf("unsupported account type: %s", account.Type)
	}

	upstreamModelID := testModelID
	if isOAuth {
		upstreamModelID = normalizeOpenAIModelForUpstream(credentialAccount, testModelID)
	}

	var payload map[string]any
	protocol := "responses"
	if useChatCompletions {
		protocol = "chat_completions"
		payload = createOpenAIChatCompletionsTestPayload(upstreamModelID, prompt)
		payload["stream_options"] = map[string]any{"include_usage": true}
		if eff := normalizeDiagnosticReasoningEffort(reasoningEffort); eff != "" {
			payload["reasoning_effort"] = eff
		}
	} else {
		payload = createOpenAIDiagnosticResponsesPayload(upstreamModelID, prompt, isOAuth, reasoningEffort)
	}

	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal diagnostic payload: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, apiURL, bytes.NewReader(payloadBytes))
	if err != nil {
		return nil, fmt.Errorf("create diagnostic request: %w", err)
	}
	req = req.WithContext(WithHTTPUpstreamProfile(req.Context(), HTTPUpstreamProfileOpenAI))
	req.Header.Set("Content-Type", "application/json")

	if useChatCompletions {
		req.Header.Set("Accept", "text/event-stream")
		req.Header.Set("Authorization", "Bearer "+authToken)
		applyOpenCodeUpstreamUserAgent(account, apiURL, req.Header)
		account.ApplyHeaderOverrides(req.Context(), req.Header)
	} else {
		if !isOAuth {
			applyOpenAICodexProbeHeaders(req.Header)
		}
		if credentialAccount.IsOpenAIAgentIdentity() {
			authHeaders, authErr := buildAgentIdentityAuthenticationHeaders(ctx, s.accountRepo, s.agentIdentityWS, &s.agentIdentityTaskMu, credentialAccount)
			if authErr != nil {
				return nil, fmt.Errorf("build agent identity auth: %w", authErr)
			}
			for key, values := range authHeaders {
				for _, value := range values {
					req.Header.Add(key, value)
				}
			}
		} else {
			req.Header.Set("Authorization", "Bearer "+authToken)
		}
		if isOAuth {
			req.Host = "chatgpt.com"
			req.Header.Set("accept", "text/event-stream")
			req.Header.Set("OpenAI-Beta", "responses=experimental")
			canonical := resolveCodexOutboundIdentity("")
			req.Header.Set("Originator", canonical.originator)
			if customUA := strings.TrimSpace(credentialAccount.GetOpenAIUserAgent()); customUA != "" {
				req.Header.Set("User-Agent", customUA)
			} else {
				req.Header.Set("User-Agent", canonical.userAgent)
			}
			setOpenAIChatGPTAccountHeaders(req.Header, credentialAccount)
			enforceCodexIdentityHeadersWithUA(req.Header, credentialAccount.GetOpenAIUserAgent())
		}
		credentialAccount.ApplyHeaderOverrides(req.Context(), req.Header)
	}

	proxyURL := ""
	if account.ProxyID != nil && account.Proxy != nil {
		proxyURL = account.Proxy.URL()
	}

	startedAt := time.Now()
	var resp *http.Response
	if useChatCompletions {
		resp, err = s.httpUpstream.DoWithTLS(req, proxyURL, account.ID, account.Concurrency, s.tlsFPProfileService.ResolveTLSProfile(account))
	} else {
		resp, err = s.doOpenAIAccountTestUpstream(req, proxyURL, account, true)
	}
	if err != nil {
		return nil, fmt.Errorf("upstream request failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		body = redactAgentIdentitySensitiveBodyForAccount(ctx, s.accountRepo, credentialAccount, body)
		if resp.StatusCode == http.StatusTooManyRequests {
			s.reconcileOpenAI429State(ctx, account, resp.Header, body)
		}
		return &OpenAIDiagnosticResult{
			RequestedModel: requestedModel,
			UpstreamModel:  upstreamModelID,
			Protocol:       protocol,
			HTTPStatus:     resp.StatusCode,
			TotalMs:        time.Since(startedAt).Milliseconds(),
		}, fmt.Errorf("upstream returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	result := &OpenAIDiagnosticResult{
		RequestedModel: requestedModel,
		UpstreamModel:  upstreamModelID,
		Protocol:       protocol,
		HTTPStatus:     resp.StatusCode,
	}

	if useChatCompletions {
		if err := parseOpenAIChatCompletionsDiagnosticStream(resp.Body, startedAt, result); err != nil {
			result.TotalMs = time.Since(startedAt).Milliseconds()
			return result, err
		}
	} else {
		if err := parseOpenAIResponsesDiagnosticStream(resp.Body, startedAt, result); err != nil {
			result.TotalMs = time.Since(startedAt).Milliseconds()
			return result, err
		}
	}

	result.TotalMs = time.Since(startedAt).Milliseconds()
	return result, nil
}

func normalizeDiagnosticReasoningEffort(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "low", "medium", "high":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return ""
	}
}

func createOpenAIDiagnosticResponsesPayload(modelID string, prompt string, isOAuth bool, reasoningEffort string) map[string]any {
	payload := map[string]any{
		"model": modelID,
		"input": []map[string]any{
			{
				"role": "user",
				"content": []map[string]any{
					{
						"type": "input_text",
						"text": prompt,
					},
				},
			},
		},
		"stream":       true,
		"instructions": openai.DefaultInstructions,
	}
	if isOAuth {
		payload["store"] = false
	}
	if eff := normalizeDiagnosticReasoningEffort(reasoningEffort); eff != "" {
		payload["reasoning"] = map[string]any{"effort": eff}
	}
	return payload
}

func parseOpenAIResponsesDiagnosticStream(body io.Reader, startedAt time.Time, out *OpenAIDiagnosticResult) error {
	reader := bufio.NewReader(body)
	var textBuilder strings.Builder
	seenCompleted := false

	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			if err == io.EOF {
				out.Text = textBuilder.String()
				if seenCompleted || strings.TrimSpace(out.Text) != "" {
					return nil
				}
				return fmt.Errorf("stream ended before response.completed")
			}
			out.Text = textBuilder.String()
			return fmt.Errorf("read stream: %w", err)
		}

		line = strings.TrimSpace(line)
		if line == "" || !sseDataPrefix.MatchString(line) {
			continue
		}
		jsonStr := sseDataPrefix.ReplaceAllString(line, "")
		if jsonStr == "[DONE]" {
			out.Text = textBuilder.String()
			if seenCompleted || strings.TrimSpace(out.Text) != "" {
				return nil
			}
			return fmt.Errorf("stream ended before response.completed")
		}

		var evt map[string]any
		if err := json.Unmarshal([]byte(jsonStr), &evt); err != nil {
			continue
		}

		eventType, _ := evt["type"].(string)
		switch eventType {
		case "response.output_text.delta":
			if delta, ok := evt["delta"].(string); ok && delta != "" {
				if out.TTFTMs == 0 {
					out.TTFTMs = time.Since(startedAt).Milliseconds()
				}
				textBuilder.WriteString(delta)
			}
		case "response.completed", "response.done":
			seenCompleted = true
			if respObj, ok := evt["response"].(map[string]any); ok {
				if m, ok := respObj["model"].(string); ok && strings.TrimSpace(m) != "" {
					out.ResponseModel = strings.TrimSpace(m)
				}
				if usage, ok := respObj["usage"].(map[string]any); ok {
					out.InputTokens = jsonInt(usage["input_tokens"])
					out.OutputTokens = jsonInt(usage["output_tokens"])
					if details, ok := usage["output_tokens_details"].(map[string]any); ok {
						out.ReasoningTokens = jsonInt(details["reasoning_tokens"])
					}
				}
				// 若 delta 缺失但 completed 带完整 output，做兜底提取
				if textBuilder.Len() == 0 {
					if fallbackText := extractResponsesOutputText(respObj); fallbackText != "" {
						textBuilder.WriteString(fallbackText)
					}
				}
			}
			out.Text = textBuilder.String()
			return nil
		case "response.failed":
			msg := "openai response failed"
			if respObj, ok := evt["response"].(map[string]any); ok {
				if errObj, ok := respObj["error"].(map[string]any); ok {
					if m, ok := errObj["message"].(string); ok && strings.TrimSpace(m) != "" {
						msg = m
					}
				}
			}
			out.Text = textBuilder.String()
			return fmt.Errorf("%s", msg)
		case "error":
			msg := "openai stream error"
			if errObj, ok := evt["error"].(map[string]any); ok {
				if m, ok := errObj["message"].(string); ok && strings.TrimSpace(m) != "" {
					msg = m
				}
			}
			out.Text = textBuilder.String()
			return fmt.Errorf("%s", msg)
		}
	}
}

func parseOpenAIChatCompletionsDiagnosticStream(body io.Reader, startedAt time.Time, out *OpenAIDiagnosticResult) error {
	reader := bufio.NewReader(body)
	var textBuilder strings.Builder

	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			if err == io.EOF {
				out.Text = textBuilder.String()
				if strings.TrimSpace(out.Text) == "" {
					return fmt.Errorf("empty chat completions stream")
				}
				return nil
			}
			out.Text = textBuilder.String()
			return fmt.Errorf("read chat stream: %w", err)
		}

		line = strings.TrimSpace(line)
		if line == "" || !sseDataPrefix.MatchString(line) {
			continue
		}
		jsonStr := sseDataPrefix.ReplaceAllString(line, "")
		if jsonStr == "[DONE]" {
			out.Text = textBuilder.String()
			if strings.TrimSpace(out.Text) == "" {
				return fmt.Errorf("empty chat completions response")
			}
			return nil
		}

		var chunk map[string]any
		if err := json.Unmarshal([]byte(jsonStr), &chunk); err != nil {
			continue
		}
		if m, ok := chunk["model"].(string); ok && strings.TrimSpace(m) != "" {
			out.ResponseModel = strings.TrimSpace(m)
		}
		if usage, ok := chunk["usage"].(map[string]any); ok {
			out.InputTokens = jsonInt(usage["prompt_tokens"])
			out.OutputTokens = jsonInt(usage["completion_tokens"])
			if details, ok := usage["completion_tokens_details"].(map[string]any); ok {
				out.ReasoningTokens = jsonInt(details["reasoning_tokens"])
			}
		}
		if choices, ok := chunk["choices"].([]any); ok && len(choices) > 0 {
			if first, ok := choices[0].(map[string]any); ok {
				if delta, ok := first["delta"].(map[string]any); ok {
					if content, ok := delta["content"].(string); ok && content != "" {
						if out.TTFTMs == 0 {
							out.TTFTMs = time.Since(startedAt).Milliseconds()
						}
						textBuilder.WriteString(content)
					}
				}
			}
		}
	}
}

func extractResponsesOutputText(respObj map[string]any) string {
	output, ok := respObj["output"].([]any)
	if !ok {
		return ""
	}
	var sb strings.Builder
	for _, item := range output {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		contents, ok := m["content"].([]any)
		if !ok {
			continue
		}
		for _, c := range contents {
			cm, ok := c.(map[string]any)
			if !ok {
				continue
			}
			if txt, ok := cm["text"].(string); ok && txt != "" {
				sb.WriteString(txt)
			}
		}
	}
	return sb.String()
}

func jsonInt(v any) int {
	switch n := v.(type) {
	case float64:
		return int(n)
	case int:
		return n
	case int64:
		return int(n)
	default:
		return 0
	}
}
