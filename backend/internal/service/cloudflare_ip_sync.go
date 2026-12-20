package service

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

const (
	defaultCloudflareAPIBaseURL = "https://api.cloudflare.com/client/v4"
	cloudflareAPITimeout        = 10 * time.Second
	cfTagSub2APIBlock           = "[sub2api-block]"
	cfTagSub2APIAdminWhitelist  = "[sub2api-wl]"
	cfTagSub2APIUserWhitelist   = "[sub2api-user-wl:"
)

var cfZoneIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{32}$`)

// CloudflareIPSyncClient 封装对 Cloudflare Zone IP Access Rules API 的访问。
type CloudflareIPSyncClient struct {
	baseURL    string
	httpClient *http.Client
}

func newCloudflareIPSyncClient() *CloudflareIPSyncClient {
	return &CloudflareIPSyncClient{
		baseURL:    defaultCloudflareAPIBaseURL,
		httpClient: &http.Client{Timeout: cloudflareAPITimeout},
	}
}

func (c *CloudflareIPSyncClient) resolvedBaseURL() string {
	if c == nil || strings.TrimSpace(c.baseURL) == "" {
		return defaultCloudflareAPIBaseURL
	}
	return strings.TrimRight(strings.TrimSpace(c.baseURL), "/")
}

func (c *CloudflareIPSyncClient) resolvedHTTPClient() *http.Client {
	if c == nil || c.httpClient == nil {
		return &http.Client{Timeout: cloudflareAPITimeout}
	}
	return c.httpClient
}

type cfAccessRuleConfig struct {
	Target string `json:"target"`
	Value  string `json:"value"`
}

type cfAccessRule struct {
	ID            string             `json:"id"`
	Paused        bool               `json:"paused"`
	Mode          string             `json:"mode"`
	Notes         string             `json:"notes"`
	Configuration cfAccessRuleConfig `json:"configuration"`
	CreatedOn     string             `json:"created_on,omitempty"`
}

type cfAPIError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type cfAPIEnvelope[T any] struct {
	Success    bool          `json:"success"`
	Errors     []cfAPIError  `json:"errors"`
	Result     T             `json:"result"`
	ResultInfo *cfResultInfo `json:"result_info,omitempty"`
}

type cfResultInfo struct {
	Page       int `json:"page"`
	PerPage    int `json:"per_page"`
	TotalPages int `json:"total_pages"`
	Count      int `json:"count"`
	TotalCount int `json:"total_count"`
}

// CloudflareSyncResult 描述一次与 Cloudflare 同步的结果统计。
type CloudflareSyncResult struct {
	Direction    string   `json:"direction"`
	Success      bool     `json:"success"`
	PulledBlocks int      `json:"pulled_blocks"`
	PushedBlocks int      `json:"pushed_blocks"`
	PushedAllows int      `json:"pushed_allows"`
	DeletedRules int      `json:"deleted_rules"`
	Warnings     []string `json:"warnings"`
	Message      string   `json:"message"`
	SyncedAt     string   `json:"synced_at"`
}

func (c *CloudflareIPSyncClient) doRequest(ctx context.Context, method, zoneID, token, subPath string, query url.Values, reqBody any, out any) error {
	if !cfZoneIDPattern.MatchString(zoneID) {
		return fmt.Errorf("invalid cloudflare zone_id")
	}
	if strings.TrimSpace(token) == "" {
		return fmt.Errorf("cloudflare api_token is required")
	}
	endpoint := fmt.Sprintf("%s/zones/%s%s", c.resolvedBaseURL(), zoneID, subPath)
	if len(query) > 0 {
		endpoint += "?" + query.Encode()
	}

	var bodyReader io.Reader
	if reqBody != nil {
		raw, err := json.Marshal(reqBody)
		if err != nil {
			return fmt.Errorf("marshal cloudflare request: %w", err)
		}
		bodyReader = bytes.NewReader(raw)
	}

	req, err := http.NewRequestWithContext(ctx, method, endpoint, bodyReader)
	if err != nil {
		return fmt.Errorf("build cloudflare request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.resolvedHTTPClient().Do(req)
	if err != nil {
		return fmt.Errorf("request cloudflare api: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return fmt.Errorf("read cloudflare response: %w", err)
	}
	if resp.StatusCode >= 400 {
		return fmt.Errorf("cloudflare api HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}
	if out != nil {
		if err := json.Unmarshal(respBytes, out); err != nil {
			return fmt.Errorf("decode cloudflare response: %w", err)
		}
	}
	return nil
}

func (c *CloudflareIPSyncClient) listRules(ctx context.Context, zoneID, token string) ([]cfAccessRule, error) {
	all := make([]cfAccessRule, 0, 32)
	for page := 1; page <= 20; page++ {
		q := url.Values{}
		q.Set("page", fmt.Sprintf("%d", page))
		q.Set("per_page", "100")
		var env cfAPIEnvelope[[]cfAccessRule]
		if err := c.doRequest(ctx, http.MethodGet, zoneID, token, "/firewall/access_rules/rules", q, nil, &env); err != nil {
			return nil, err
		}
		if !env.Success {
			return nil, fmt.Errorf("cloudflare list rules failed: %s", formatCFAPIErrors(env.Errors))
		}
		all = append(all, env.Result...)
		if env.ResultInfo == nil || page >= env.ResultInfo.TotalPages || len(env.Result) < 100 {
			break
		}
	}
	return all, nil
}

func (c *CloudflareIPSyncClient) createRule(ctx context.Context, zoneID, token, mode, target, value, notes string) (*cfAccessRule, error) {
	payload := map[string]any{
		"mode": mode,
		"configuration": map[string]string{
			"target": target,
			"value":  value,
		},
		"notes": sanitizeCFNotes(notes),
	}
	var env cfAPIEnvelope[cfAccessRule]
	if err := c.doRequest(ctx, http.MethodPost, zoneID, token, "/firewall/access_rules/rules", nil, payload, &env); err != nil {
		return nil, err
	}
	if !env.Success {
		return nil, fmt.Errorf("cloudflare create rule failed: %s", formatCFAPIErrors(env.Errors))
	}
	return &env.Result, nil
}

func (c *CloudflareIPSyncClient) deleteRule(ctx context.Context, zoneID, token, ruleID string) error {
	ruleID = strings.TrimSpace(ruleID)
	if ruleID == "" {
		return nil
	}
	var env cfAPIEnvelope[map[string]any]
	if err := c.doRequest(ctx, http.MethodDelete, zoneID, token, "/firewall/access_rules/rules/"+url.PathEscape(ruleID), nil, nil, &env); err != nil {
		if strings.Contains(err.Error(), "HTTP 404") {
			return nil
		}
		return err
	}
	if !env.Success {
		return fmt.Errorf("cloudflare delete rule failed: %s", formatCFAPIErrors(env.Errors))
	}
	return nil
}

func formatCFAPIErrors(errs []cfAPIError) string {
	if len(errs) == 0 {
		return "unknown error"
	}
	parts := make([]string, 0, len(errs))
	for _, e := range errs {
		parts = append(parts, fmt.Sprintf("%d:%s", e.Code, e.Message))
	}
	return strings.Join(parts, "; ")
}

func sanitizeCFNotes(raw string) string {
	cleaned := strings.NewReplacer("\r", " ", "\n", " ", ";", " ").Replace(strings.TrimSpace(raw))
	if len(cleaned) > 200 {
		cleaned = cleaned[:200]
	}
	return cleaned
}

func cfRuleTargetForValue(normValue string) (target, value string) {
	if strings.Contains(normValue, "/") {
		return "ip_range", normValue
	}
	if strings.Contains(normValue, ":") {
		return "ip6", normValue
	}
	return "ip", normValue
}

func syncInboundIPAccessWithCloudflare(
	ctx context.Context,
	client *CloudflareIPSyncClient,
	settings *InboundIPAccessSettings,
	entries []UserIPWhitelistEntry,
	direction string,
	deletedRuleIDs []string,
) (settingsChanged bool, entriesChanged bool, result CloudflareSyncResult) {
	nowStr := time.Now().UTC().Format(time.RFC3339)
	result = CloudflareSyncResult{
		Direction: direction,
		Warnings:  []string{},
		SyncedAt:  nowStr,
	}
	if settings == nil {
		result.Message = "settings is nil"
		return false, false, result
	}
	zoneID := strings.TrimSpace(settings.Cloudflare.ZoneID)
	token := strings.TrimSpace(settings.Cloudflare.apiTokenPlain)
	if !cfZoneIDPattern.MatchString(zoneID) || token == "" {
		result.Message = "Cloudflare Zone ID 或 API Token 未完整配置"
		return false, false, result
	}
	if client == nil {
		client = newCloudflareIPSyncClient()
	}

	syncCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 25*time.Second)
	defer cancel()

	// 1. 删除前端显式移除的追踪规则
	seenDelete := make(map[string]struct{}, len(deletedRuleIDs))
	for _, rid := range deletedRuleIDs {
		rid = strings.TrimSpace(rid)
		if rid == "" {
			continue
		}
		if _, ok := seenDelete[rid]; ok {
			continue
		}
		seenDelete[rid] = struct{}{}
		if err := client.deleteRule(syncCtx, zoneID, token, rid); err != nil {
			result.Warnings = append(result.Warnings, fmt.Sprintf("删除 CF 规则 %s 失败: %v", rid, err))
		} else {
			result.DeletedRules++
		}
	}

	rules, err := client.listRules(syncCtx, zoneID, token)
	if err != nil {
		result.Message = fmt.Sprintf("拉取 Cloudflare 规则失败: %v", err)
		return false, false, result
	}

	byID := make(map[string]cfAccessRule, len(rules))
	byModeValue := make(map[string]cfAccessRule, len(rules))
	for _, r := range rules {
		byID[r.ID] = r
		normVal, err := normalizeIPOrCIDR(r.Configuration.Value)
		if err != nil {
			normVal = strings.TrimSpace(r.Configuration.Value)
		}
		key := strings.ToLower(r.Mode) + "|" + normVal
		if _, exists := byModeValue[key]; !exists {
			byModeValue[key] = r
		}
	}

	// 2. Pull：拉取 CF 现存 block 规则到本地黑名单
	if direction == "pull" || direction == "both" {
		blockIndex := make(map[string]int, len(settings.BlockedIPs))
		for idx, item := range settings.BlockedIPs {
			blockIndex[item.Value] = idx
		}
		for _, r := range rules {
			if r.Paused || !strings.EqualFold(r.Mode, "block") {
				continue
			}
			t := strings.ToLower(strings.TrimSpace(r.Configuration.Target))
			if t != "ip" && t != "ip6" && t != "ip_range" {
				continue
			}
			normVal, err := validateInboundRuleTarget(r.Configuration.Value, true)
			if err != nil {
				result.Warnings = append(result.Warnings, fmt.Sprintf("跳过 CF 规则 %s (%s): %v", r.ID, r.Configuration.Value, err))
				continue
			}
			if idx, exists := blockIndex[normVal]; exists {
				if settings.BlockedIPs[idx].CFRuleID != r.ID {
					settings.BlockedIPs[idx].CFRuleID = r.ID
					settingsChanged = true
				}
				continue
			}
			note := strings.TrimSpace(strings.ReplaceAll(r.Notes, cfTagSub2APIBlock, ""))
			createdAt := strings.TrimSpace(r.CreatedOn)
			if createdAt == "" {
				createdAt = nowStr
			}
			settings.BlockedIPs = append(settings.BlockedIPs, BlockedIPEntry{
				Value:     normVal,
				Note:      note,
				CreatedAt: createdAt,
				CFRuleID:  r.ID,
			})
			blockIndex[normVal] = len(settings.BlockedIPs) - 1
			settingsChanged = true
			result.PulledBlocks++
		}
	}

	// 3. Push：推送本地黑名单 & 已批准白名单到 Cloudflare
	if direction == "push" || direction == "both" {
		desiredBlocks := make(map[string]struct{}, len(settings.BlockedIPs))
		for idx := range settings.BlockedIPs {
			item := &settings.BlockedIPs[idx]
			desiredBlocks[item.Value] = struct{}{}
			if item.CFRuleID != "" {
				if _, ok := byID[item.CFRuleID]; ok {
					continue
				}
			}
			if existing, ok := byModeValue["block|"+item.Value]; ok {
				if item.CFRuleID != existing.ID {
					item.CFRuleID = existing.ID
					settingsChanged = true
				}
				continue
			}
			target, val := cfRuleTargetForValue(item.Value)
			noteText := cfTagSub2APIBlock
			if strings.TrimSpace(item.Note) != "" {
				noteText += " " + strings.TrimSpace(item.Note)
			}
			created, err := client.createRule(syncCtx, zoneID, token, "block", target, val, noteText)
			if err != nil {
				result.Warnings = append(result.Warnings, fmt.Sprintf("推送黑名单 %s 到 CF 失败: %v", item.Value, err))
				continue
			}
			item.CFRuleID = created.ID
			byID[created.ID] = *created
			byModeValue["block|"+item.Value] = *created
			settingsChanged = true
			result.PushedBlocks++
		}

		// 清理 CF 中带 [sub2api-block] 标记但本地已解除的规则
		for _, r := range rules {
			if !strings.EqualFold(r.Mode, "block") || !strings.Contains(r.Notes, cfTagSub2APIBlock) {
				continue
			}
			normVal, err := normalizeIPOrCIDR(r.Configuration.Value)
			if err != nil {
				continue
			}
			if _, ok := desiredBlocks[normVal]; !ok {
				if _, deleted := seenDelete[r.ID]; !deleted {
					if err := client.deleteRule(syncCtx, zoneID, token, r.ID); err != nil {
						result.Warnings = append(result.Warnings, fmt.Sprintf("清理 CF 失效黑名单 %s 失败: %v", normVal, err))
					} else {
						result.DeletedRules++
					}
				}
			}
		}

		// 白名单同步（仅同步开启开关时执行）
		desiredAllows := make(map[string]string)
		if settings.SelfService.SyncWhitelistToCloudflare {
			for _, ipVal := range settings.TrustedIPs {
				if normVal, err := validateInboundRuleTarget(ipVal, true); err == nil {
					desiredAllows[normVal] = cfTagSub2APIAdminWhitelist
				}
			}
			for i := range entries {
				if entries[i].Status != UserIPWhitelistStatusApproved {
					continue
				}
				normVal, err := validateInboundRuleTarget(entries[i].IP, false)
				if err != nil {
					continue
				}
				if _, exists := desiredAllows[normVal]; !exists {
					noteText := fmt.Sprintf("%suid=%d]", cfTagSub2APIUserWhitelist, entries[i].UserID)
					if strings.TrimSpace(entries[i].Note) != "" {
						noteText += " " + strings.TrimSpace(entries[i].Note)
					}
					desiredAllows[normVal] = noteText
				}
				if entries[i].CFRuleID != "" {
					if _, ok := byID[entries[i].CFRuleID]; ok {
						continue
					}
				}
				if existing, ok := byModeValue["whitelist|"+normVal]; ok {
					// 仅认领由用户自助白名单同步创建的规则 ID，绝不认领管理员/外部手工规则，
					// 避免普通用户删除自己的白名单条目时误删管理员或外部 CF 放行规则。
					if strings.Contains(existing.Notes, cfTagSub2APIUserWhitelist) {
						if entries[i].CFRuleID != existing.ID {
							entries[i].CFRuleID = existing.ID
							entriesChanged = true
						}
					}
					continue
				}
				target, val := cfRuleTargetForValue(normVal)
				created, err := client.createRule(syncCtx, zoneID, token, "whitelist", target, val, desiredAllows[normVal])
				if err != nil {
					result.Warnings = append(result.Warnings, fmt.Sprintf("推送用户白名单 %s 到 CF 失败: %v", normVal, err))
					continue
				}
				entries[i].CFRuleID = created.ID
				byID[created.ID] = *created
				byModeValue["whitelist|"+normVal] = *created
				entriesChanged = true
				result.PushedAllows++
			}
			for _, ipVal := range settings.TrustedIPs {
				normVal, err := validateInboundRuleTarget(ipVal, true)
				if err != nil {
					continue
				}
				if _, ok := byModeValue["whitelist|"+normVal]; ok {
					continue
				}
				target, val := cfRuleTargetForValue(normVal)
				created, err := client.createRule(syncCtx, zoneID, token, "whitelist", target, val, desiredAllows[normVal])
				if err != nil {
					result.Warnings = append(result.Warnings, fmt.Sprintf("推送管理员白名单 %s 到 CF 失败: %v", normVal, err))
					continue
				}
				byID[created.ID] = *created
				byModeValue["whitelist|"+normVal] = *created
				result.PushedAllows++
			}
		}

		// 清理 CF 中由 Sub2API 创建但已撤销的白名单规则
		for _, r := range rules {
			if !strings.EqualFold(r.Mode, "whitelist") {
				continue
			}
			if !strings.Contains(r.Notes, cfTagSub2APIAdminWhitelist) && !strings.Contains(r.Notes, cfTagSub2APIUserWhitelist) {
				continue
			}
			normVal, err := normalizeIPOrCIDR(r.Configuration.Value)
			if err != nil {
				continue
			}
			if _, ok := desiredAllows[normVal]; !ok || !settings.SelfService.SyncWhitelistToCloudflare {
				if _, deleted := seenDelete[r.ID]; !deleted {
					if err := client.deleteRule(syncCtx, zoneID, token, r.ID); err != nil {
						result.Warnings = append(result.Warnings, fmt.Sprintf("清理 CF 失效白名单 %s 失败: %v", normVal, err))
					} else {
						result.DeletedRules++
					}
				}
			}
		}
	}

	result.Success = len(result.Warnings) == 0
	if result.Success {
		result.Message = fmt.Sprintf("同步完成：拉取黑名单 %d，推送黑名单 %d，推送白名单 %d，清理 %d",
			result.PulledBlocks, result.PushedBlocks, result.PushedAllows, result.DeletedRules)
	} else {
		result.Message = fmt.Sprintf("部分完成（%d 项告警）：%s", len(result.Warnings), strings.Join(result.Warnings, "；"))
	}
	return settingsChanged, entriesChanged, result
}
