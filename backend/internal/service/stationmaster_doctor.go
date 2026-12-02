package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
)

const (
	proxySafeMaxAccountsPerPlatform     = 3
	proxyCriticalMaxAccountsPerPlatform = 5
	doctorMaxAffectedItems              = 8
)

// AntiBanDoctorSummary 汇总全站号池与开站就绪度关键计数。
type AntiBanDoctorSummary struct {
	TotalActiveAccounts      int `json:"total_active_accounts"`
	OAuthWithoutProxyCount   int `json:"oauth_without_proxy_count"`
	HighDensityProxyCount    int `json:"high_density_proxy_count"`
	OAuthWithoutTLSCount     int `json:"oauth_without_tls_count"`
	IsolatedOrCooldownCount  int `json:"isolated_or_cooldown_count"`
	ErrorAccountsCount       int `json:"error_accounts_count"`
	ActiveGroupsCount        int `json:"active_groups_count"`
}

// AntiBanDoctorCheck 描述一条面向非技术站长的防封或开站体检项。
type AntiBanDoctorCheck struct {
	ID            string   `json:"id"`
	Severity      string   `json:"severity"` // critical | warning | pass
	Category      string   `json:"category"`
	TitleZh       string   `json:"title_zh"`
	TitleEn       string   `json:"title_en"`
	DetailZh      string   `json:"detail_zh"`
	DetailEn      string   `json:"detail_en"`
	ActionLabelZh string   `json:"action_label_zh"`
	ActionLabelEn string   `json:"action_label_en"`
	ActionRoute   string   `json:"action_route"`
	AffectedItems []string `json:"affected_items"`
}

// AntiBanDoctorReport 为后台防封体检结果报告。
type AntiBanDoctorReport struct {
	Score     int                  `json:"score"`
	Grade     string               `json:"grade"` // excellent | good | warning | critical
	CheckedAt time.Time            `json:"checked_at"`
	Summary   AntiBanDoctorSummary `json:"summary"`
	Checks    []AntiBanDoctorCheck `json:"checks"`
}

const doctorAccountsSQL = `
SELECT a.id, COALESCE(a.name, ''), COALESCE(a.platform, ''), COALESCE(a.type, ''),
       COALESCE(a.status, ''), a.schedulable, a.proxy_id,
       COALESCE(p.name, ''), COALESCE(p.host, ''), p.port,
       a.temp_unschedulable_until, COALESCE(a.extra, '{}'::jsonb)
FROM accounts a
LEFT JOIN proxies p ON p.id = a.proxy_id AND p.deleted_at IS NULL
WHERE a.deleted_at IS NULL
ORDER BY a.id`

type doctorAccountRow struct {
	id         int64
	name       string
	platform   string
	accType    string
	status     string
	sched      bool
	proxyID    sql.NullInt64
	proxyName  string
	proxyHost  string
	proxyPort  sql.NullInt64
	until      sql.NullTime
	extraBytes []byte
}

func isAntiBanOAuthPlatform(platform string) bool {
	switch strings.ToLower(strings.TrimSpace(platform)) {
	case PlatformAnthropic, PlatformOpenAI, PlatformGemini, PlatformAntigravity, PlatformGrok:
		return true
	default:
		return false
	}
}

func isAntiBanOAuthType(accType string) bool {
	t := strings.ToLower(strings.TrimSpace(accType))
	return t == AccountTypeOAuth || t == AccountTypeSetupToken
}

func appendBoundedDoctorItem(items []string, entry string) []string {
	if len(items) >= doctorMaxAffectedItems || strings.TrimSpace(entry) == "" {
		return items
	}
	return append(items, entry)
}

func formatAccountDoctorLabel(id int64, name, platform string) string {
	label := fmt.Sprintf("#%d", id)
	if strings.TrimSpace(name) != "" {
		label += " " + strings.TrimSpace(name)
	}
	if strings.TrimSpace(platform) != "" {
		label += " (" + strings.TrimSpace(platform) + ")"
	}
	return label
}

func formatProxyDoctorLabel(proxyID int64, name, host string, port sql.NullInt64, platform string, count int) string {
	base := fmt.Sprintf("代理#%d", proxyID)
	if strings.TrimSpace(name) != "" {
		base = strings.TrimSpace(name)
	}
	if strings.TrimSpace(host) != "" {
		if port.Valid && port.Int64 > 0 {
			base += fmt.Sprintf(" (%s:%d)", strings.TrimSpace(host), port.Int64)
		} else {
			base += fmt.Sprintf(" (%s)", strings.TrimSpace(host))
		}
	}
	return fmt.Sprintf("%s · %s 已绑 %d 个账号", base, platform, count)
}

// RunAntiBanDoctor 扫描号池代理覆盖率、单代理绑号密度、TLS 伪装开启情况与开站分组就绪度。
func (s *AccountHealthService) RunAntiBanDoctor(ctx context.Context) (*AntiBanDoctorReport, error) {
	if s == nil || s.db == nil {
		return nil, errors.New("account health db unavailable")
	}

	now := time.Now().UTC()
	rows, err := s.db.QueryContext(ctx, doctorAccountsSQL)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var (
		summary               AntiBanDoctorSummary
		noProxyItems          []string
		noTLSItems            []string
		errorAndBlastItems    []string
		proxyCounts           = make(map[proxyBlastKey]int)
		proxyLabels           = make(map[proxyBlastKey]doctorAccountRow)
	)

	for rows.Next() {
		var r doctorAccountRow
		if err := rows.Scan(
			&r.id, &r.name, &r.platform, &r.accType,
			&r.status, &r.sched, &r.proxyID,
			&r.proxyName, &r.proxyHost, &r.proxyPort,
			&r.until, &r.extraBytes,
		); err != nil {
			return nil, err
		}

		isActive := r.status == StatusActive
		if isActive {
			summary.TotalActiveAccounts++
		}

		isCooling := r.until.Valid && r.until.Time.After(now)
		if r.status == StatusError {
			summary.ErrorAccountsCount++
			errorAndBlastItems = appendBoundedDoctorItem(errorAndBlastItems, formatAccountDoctorLabel(r.id, r.name, r.platform)+" · 状态异常")
		} else if isCooling {
			summary.IsolatedOrCooldownCount++
			errorAndBlastItems = appendBoundedDoctorItem(errorAndBlastItems, formatAccountDoctorLabel(r.id, r.name, r.platform)+" · 冷却/隔离中")
		}

		if !isActive || !r.sched || !isAntiBanOAuthPlatform(r.platform) || !isAntiBanOAuthType(r.accType) {
			continue
		}

		// 1. OAuth 直连未绑代理检测
		if !r.proxyID.Valid || r.proxyID.Int64 <= 0 {
			summary.OAuthWithoutProxyCount++
			noProxyItems = appendBoundedDoctorItem(noProxyItems, formatAccountDoctorLabel(r.id, r.name, r.platform))
		} else {
			pkey := proxyBlastKey{proxyID: r.proxyID.Int64, platform: strings.ToLower(strings.TrimSpace(r.platform))}
			proxyCounts[pkey]++
			if _, exists := proxyLabels[pkey]; !exists {
				proxyLabels[pkey] = r
			}
		}

		// 2. Anthropic OAuth/SetupToken 是否开启推理侧 TLS 指纹检测
		if strings.EqualFold(r.platform, PlatformAnthropic) {
			var extra map[string]any
			if len(r.extraBytes) > 0 {
				_ = json.Unmarshal(r.extraBytes, &extra)
			}
			acc := &Account{Platform: r.platform, Type: r.accType, Extra: extra}
			if !acc.IsTLSFingerprintEnabled() {
				summary.OAuthWithoutTLSCount++
				noTLSItems = appendBoundedDoctorItem(noTLSItems, formatAccountDoctorLabel(r.id, r.name, r.platform))
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	var activeGroups int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM groups WHERE status = $1 AND deleted_at IS NULL`, StatusActive).Scan(&activeGroups); err != nil {
		return nil, err
	}
	summary.ActiveGroupsCount = activeGroups

	// 汇总超密代理
	type highDensityEntry struct {
		key   proxyBlastKey
		count int
	}
	var highDensity []highDensityEntry
	maxDensity := 0
	for k, cnt := range proxyCounts {
		if cnt > proxySafeMaxAccountsPerPlatform {
			highDensity = append(highDensity, highDensityEntry{key: k, count: cnt})
			if cnt > maxDensity {
				maxDensity = cnt
			}
		}
	}
	sort.Slice(highDensity, func(i, j int) bool {
		if highDensity[i].count != highDensity[j].count {
			return highDensity[i].count > highDensity[j].count
		}
		return highDensity[i].key.proxyID < highDensity[j].key.proxyID
	})
	summary.HighDensityProxyCount = len(highDensity)
	highDensityItems := make([]string, 0, min(len(highDensity), doctorMaxAffectedItems))
	for _, entry := range highDensity {
		sample := proxyLabels[entry.key]
		highDensityItems = appendBoundedDoctorItem(highDensityItems, formatProxyDoctorLabel(entry.key.proxyID, sample.proxyName, sample.proxyHost, sample.proxyPort, entry.key.platform, entry.count))
	}

	score := 100
	checks := make([]AntiBanDoctorCheck, 0, 5)

	// 检查项 1：OAuth 直连未绑代理
	if summary.OAuthWithoutProxyCount > 0 {
		score -= 30
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "oauth_direct_no_proxy",
			Severity:      "critical",
			Category:      "anti_ban",
			TitleZh:       fmt.Sprintf("%d 个活跃 OAuth 账号正在用本机直连（未绑代理）", summary.OAuthWithoutProxyCount),
			TitleEn:       fmt.Sprintf("%d active OAuth account(s) have no proxy bound", summary.OAuthWithoutProxyCount),
			DetailZh:      "同一台服务器机房 IP 直连跑多个订阅号最容易触发上游风控连环封禁。建议为每个 OAuth 账号绑定干净的住宅/ISP 代理。",
			DetailEn:      "Running multiple OAuth accounts directly from a datacenter server IP risks correlated bans. Bind clean residential/ISP proxies per account.",
			ActionLabelZh: "去账号管理绑定代理",
			ActionLabelEn: "Bind Proxies in Accounts",
			ActionRoute:   "/admin/accounts",
			AffectedItems: noProxyItems,
		})
	} else {
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "oauth_direct_no_proxy",
			Severity:      "pass",
			Category:      "anti_ban",
			TitleZh:       "OAuth 账号代理绑定已就绪",
			TitleEn:       "All active OAuth accounts use proxies",
			DetailZh:      "所有可调度的 OAuth / SetupToken 账号均已配置出站代理，未发生机房 IP 直连裸跑。",
			DetailEn:      "All schedulable OAuth/SetupToken accounts route through configured proxies.",
			ActionLabelZh: "查看账号列表",
			ActionLabelEn: "View Accounts",
			ActionRoute:   "/admin/accounts",
			AffectedItems: []string{},
		})
	}

	// 检查项 2：单代理绑号密度
	if summary.HighDensityProxyCount > 0 {
		severity := "warning"
		deduction := 12
		if maxDensity > proxyCriticalMaxAccountsPerPlatform {
			severity = "critical"
			deduction = 25
		}
		score -= deduction
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "proxy_high_density",
			Severity:      severity,
			Category:      "anti_ban",
			TitleZh:       fmt.Sprintf("%d 条代理单平台绑号超过 %d 个（最高 %d 个）", summary.HighDensityProxyCount, proxySafeMaxAccountsPerPlatform, maxDensity),
			TitleEn:       fmt.Sprintf("%d proxy/platform pair(s) exceed %d accounts (max %d)", summary.HighDensityProxyCount, proxySafeMaxAccountsPerPlatform, maxDensity),
			DetailZh:      "单个出口 IP 下绑定过多同平台订阅账号会显著提高风控关联概率，建议拆分到多条独立代理（推荐每条代理同平台 ≤ 3 个号）。",
			DetailEn:      "Overcrowding too many same-platform accounts behind one proxy raises correlation risk. Keep <= 3 accounts per proxy per platform.",
			ActionLabelZh: "去代理池拆分代理",
			ActionLabelEn: "Manage Proxies",
			ActionRoute:   "/admin/proxies",
			AffectedItems: highDensityItems,
		})
	} else {
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "proxy_high_density",
			Severity:      "pass",
			Category:      "anti_ban",
			TitleZh:       "单代理绑号密度健康",
			TitleEn:       "Proxy binding density is healthy",
			DetailZh:      fmt.Sprintf("每条代理同一平台均控制在 %d 个账号以内，有效分散关联封号风险。", proxySafeMaxAccountsPerPlatform),
			DetailEn:      fmt.Sprintf("Every proxy holds at most %d accounts per platform.", proxySafeMaxAccountsPerPlatform),
			ActionLabelZh: "查看代理列表",
			ActionLabelEn: "View Proxies",
			ActionRoute:   "/admin/proxies",
			AffectedItems: []string{},
		})
	}

	// 检查项 3：Claude 推理侧 TLS 指纹开关
	if summary.OAuthWithoutTLSCount > 0 {
		score -= 10
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "oauth_tls_profile",
			Severity:      "warning",
			Category:      "anti_ban",
			TitleZh:       fmt.Sprintf("%d 个 Claude OAuth 账号未开启推理侧 TLS 指纹", summary.OAuthWithoutTLSCount),
			TitleEn:       fmt.Sprintf("%d Claude OAuth account(s) have TLS fingerprint disabled", summary.OAuthWithoutTLSCount),
			DetailZh:      "后台 Token 刷新与额度查询已默认开启 Node.js TLS 指纹护航；建议在账号编辑页同步勾选启用推理侧 TLS 指纹伪装，确保全链路完全一致。",
			DetailEn:      "Background OAuth refresh/usage already default to Node.js TLS impersonation; enable TLS fingerprint on the account for full-path alignment.",
			ActionLabelZh: "前往开启 TLS 指纹",
			ActionLabelEn: "Enable TLS Fingerprint",
			ActionRoute:   "/admin/accounts",
			AffectedItems: noTLSItems,
		})
	} else {
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "oauth_tls_profile",
			Severity:      "pass",
			Category:      "anti_ban",
			TitleZh:       "Claude 账号全链路 TLS 指纹已对齐",
			TitleEn:       "Claude OAuth TLS fingerprint alignment passed",
			DetailZh:      "所有活跃 Anthropic OAuth / SetupToken 账号的推理、刷新、查额度链路均使用一致的伪装握手。",
			DetailEn:      "Active Anthropic OAuth/SetupToken accounts use consistent TLS fingerprints across inference, refresh, and usage.",
			ActionLabelZh: "查看账号列表",
			ActionLabelEn: "View Accounts",
			ActionRoute:   "/admin/accounts",
			AffectedItems: []string{},
		})
	}

	// 检查项 4：异常与连坐隔离账号
	if summary.ErrorAccountsCount > 0 || summary.IsolatedOrCooldownCount > 0 {
		if summary.ErrorAccountsCount > 0 {
			score -= 10
		} else {
			score -= 5
		}
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "error_and_blast_accounts",
			Severity:      "warning",
			Category:      "stability",
			TitleZh:       fmt.Sprintf("当前有 %d 个异常账号、%d 个冷却/隔离中账号", summary.ErrorAccountsCount, summary.IsolatedOrCooldownCount),
			TitleEn:       fmt.Sprintf("%d error account(s) and %d cooling/isolated account(s)", summary.ErrorAccountsCount, summary.IsolatedOrCooldownCount),
			DetailZh:      "请优先排查异常账号是否因代理 IP 被污染或凭据失效导致；触发同代理连坐保护后，系统会自动暂停同代理兄弟账号 30 分钟止损。",
			DetailEn:      "Inspect error accounts for invalid credentials or tainted proxies. Proxy blast-radius protection pauses sibling accounts automatically.",
			ActionLabelZh: "去处理异常账号",
			ActionLabelEn: "Review Accounts",
			ActionRoute:   "/admin/accounts",
			AffectedItems: errorAndBlastItems,
		})
	} else {
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "error_and_blast_accounts",
			Severity:      "pass",
			Category:      "stability",
			TitleZh:       "当前无异常停用或连坐隔离账号",
			TitleEn:       "No error or isolated accounts",
			DetailZh:      "号池当前全部处于正常调度周期内。",
			DetailEn:      "All accounts in the pool are currently healthy.",
			ActionLabelZh: "查看账号列表",
			ActionLabelEn: "View Accounts",
			ActionRoute:   "/admin/accounts",
			AffectedItems: []string{},
		})
	}

	// 检查项 5：开站分组就绪度
	if summary.ActiveGroupsCount == 0 {
		score -= 25
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "store_ready_groups",
			Severity:      "critical",
			Category:      "onboarding",
			TitleZh:       "尚未创建可用的客户接入分组",
			TitleEn:       "No active user group configured yet",
			DetailZh:      "用户必须先拥有至少一个可用分组才能创建 API Key 或在接入向导中选择模型通道。",
			DetailEn:      "Create at least one active group before users can create API keys or run onboarding smoke tests.",
			ActionLabelZh: "去创建接入分组",
			ActionLabelEn: "Create Group",
			ActionRoute:   "/admin/groups",
			AffectedItems: []string{},
		})
	} else {
		checks = append(checks, AntiBanDoctorCheck{
			ID:            "store_ready_groups",
			Severity:      "pass",
			Category:      "onboarding",
			TitleZh:       fmt.Sprintf("已配置 %d 个可对外售卖/接入的分组", summary.ActiveGroupsCount),
			TitleEn:       fmt.Sprintf("%d active group(s) ready for customer onboarding", summary.ActiveGroupsCount),
			DetailZh:      "用户可在后台直接生成 API Key 并通过接入向导完成终端配置与对话测试。",
			DetailEn:      "Customers can create API keys and complete one-click onboarding tests.",
			ActionLabelZh: "管理分组与倍率",
			ActionLabelEn: "Manage Groups",
			ActionRoute:   "/admin/groups",
			AffectedItems: []string{},
		})
	}

	if score < 0 {
		score = 0
	}
	grade := "critical"
	switch {
	case score >= 90:
		grade = "excellent"
	case score >= 75:
		grade = "good"
	case score >= 50:
		grade = "warning"
	}

	return &AntiBanDoctorReport{
		Score:     score,
		Grade:     grade,
		CheckedAt: now,
		Summary:   summary,
		Checks:    checks,
	}, nil
}
