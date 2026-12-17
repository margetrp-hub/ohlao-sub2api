package routes

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// RegisterAgentSetupRoutes exposes the machine-readable Agent onboarding prompt
// at GET /agent-setup/prompt.md (tenant-aware for white-label subsites).
func RegisterAgentSetupRoutes(r *gin.Engine, settingService *service.SettingService) {
	handler := func(c *gin.Context) {
		siteName, siteOrigin, apiBase, isSubsite := resolveAgentSetupSiteContext(c, settingService)
		md := buildAgentSetupPromptMarkdown(siteName, siteOrigin, apiBase, isSubsite)
		c.Header("Cache-Control", "public, max-age=300")
		c.Header("X-Content-Type-Options", "nosniff")
		c.Data(http.StatusOK, "text/markdown; charset=utf-8", []byte(md))
	}
	r.GET("/agent-setup/prompt.md", handler)
	r.HEAD("/agent-setup/prompt.md", handler)
}

func resolveAgentSetupSiteContext(c *gin.Context, settingService *service.SettingService) (siteName, siteOrigin, apiBase string, isSubsite bool) {
	scheme := "https"
	if proto := strings.TrimSpace(c.GetHeader("X-Forwarded-Proto")); proto != "" {
		scheme = strings.Split(proto, ",")[0]
	} else if c.Request.TLS == nil && strings.HasPrefix(strings.ToLower(c.Request.Host), "localhost") || strings.HasPrefix(c.Request.Host, "127.0.0.1") {
		scheme = "http"
	}

	host := strings.TrimSpace(c.Request.Host)
	lowerHost := strings.ToLower(host)
	if lowerHost == "ohlao.cfd" || lowerHost == "www.ohlao.cfd" {
		host = "ohlaoai.com"
	}

	if tenant, ok := middleware.GetSubsiteTenantFromContext(c); ok && tenant != nil {
		siteName = strings.TrimSpace(tenant.SiteName)
		if siteName == "" {
			siteName = "AI API Gateway"
		}
		if domain := strings.TrimSpace(tenant.Domain); domain != "" {
			siteOrigin = "https://" + strings.TrimPrefix(strings.TrimPrefix(domain, "https://"), "http://")
		} else if host != "" {
			siteOrigin = scheme + "://" + host
		} else {
			siteOrigin = "https://localhost"
		}
		apiBase = strings.TrimRight(siteOrigin, "/")
		return siteName, strings.TrimRight(siteOrigin, "/"), apiBase, true
	}

	siteName = "OHLAO AI"
	if host != "" {
		siteOrigin = scheme + "://" + host
	} else {
		siteOrigin = "https://ohlaoai.com"
	}
	apiBase = "https://api.ohlaoai.com"

	if settingService != nil {
		if pub, err := settingService.GetPublicSettings(c.Request.Context()); err == nil && pub != nil {
			if name := strings.TrimSpace(pub.SiteName); name != "" {
				siteName = name
			}
			if rawBase := strings.TrimSpace(pub.APIBaseURL); rawBase != "" {
				cleanBase := strings.TrimRight(rawBase, "/")
				cleanBase = strings.ReplaceAll(cleanBase, "https://ohlao.cfd", "https://ohlaoai.com")
				cleanBase = strings.ReplaceAll(cleanBase, "https://api.ohlao.cfd", "https://api.ohlaoai.com")
				apiBase = cleanBase
			}
		}
	}

	return siteName, strings.TrimRight(siteOrigin, "/"), strings.TrimRight(apiBase, "/"), false
}

func buildAgentSetupPromptMarkdown(siteName, siteOrigin, apiBase string, isSubsite bool) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# %s — Coding Agent 自动接入指引\n\n", siteName)
	fmt.Fprintf(&b, "> 你正在协助用户将本地编程工具（Claude Code、OpenAI Codex CLI、Gemini CLI、OpenCode、Cursor、Cline、Python/Node SDK 等）接入 **%s**。\n", siteName)
	fmt.Fprintf(&b, "> 请严格按以下步骤执行：先查实时模型与分组状态，再安全备份原配置，写入配置并完成一次最小化实测。\n\n")

	_, _ = b.WriteString("## 0. 安全与防破坏护栏（必须遵守）\n\n")
	_, _ = b.WriteString("1. **绝不泄露完整密钥**：输出日志或回复时，只展示 API Key 后 4 位（如 `sk-...xxxx`），禁止在聊天或日志中回显完整密钥。\n")
	_, _ = b.WriteString("2. **先备份再修改**：改动任何现有本地配置文件前，先生成 `.bak-agent` 备份，保留用户原有注释与无关配置项。\n")
	fmt.Fprintf(&b, "3. **确认用户密钥**：若对话中尚未提供 `sk-...` API Key，先请用户在 `%s/keys` 创建或复制对应分组的密钥后再写入配置。\n\n", siteOrigin)

	_, _ = b.WriteString("## 1. 实时状态与模型目录查询\n\n")
	_, _ = b.WriteString("先查询平台实时在线的模型、分组与计费倍率（无需凭据），避免猜测已下线或拼写错误的模型 ID：\n\n")
	_, _ = b.WriteString("```bash\n")
	fmt.Fprintf(&b, "# 1) 查询实时模型广场（公开接口）\ncurl -fsS \"%s/api/v1/model-plaza\"\n\n", siteOrigin)
	fmt.Fprintf(&b, "# 2) 拿到用户 API Key 后，验证该 Key 实际可用模型列表\ncurl -fsS \"%s/v1/models\" \\\n  -H \"Authorization: Bearer $API_KEY\"\n", apiBase)
	_, _ = b.WriteString("```\n\n")

	_, _ = b.WriteString("## 2. 原生协议与端点矩阵\n\n")
	_, _ = b.WriteString("| 协议 / 客户端 | Base URL | 鉴权方式 |\n")
	_, _ = b.WriteString("| --- | --- | --- |\n")
	fmt.Fprintf(&b, "| **OpenAI Chat / 通用 SDK** | `%s/v1` | `Authorization: Bearer <API_KEY>` |\n", apiBase)
	fmt.Fprintf(&b, "| **OpenAI Responses / Codex CLI** | `%s/v1` (`wire_api = \"responses\"`) | `Authorization: Bearer <API_KEY>` |\n", apiBase)
	fmt.Fprintf(&b, "| **Anthropic Messages / Claude Code** | `%s`（SDK 自动拼 `/v1/messages`） | `x-api-key: <API_KEY>` 或 `ANTHROPIC_AUTH_TOKEN` |\n", apiBase)
	fmt.Fprintf(&b, "| **Google Gemini 原生 / Gemini CLI** | `%s`（`/v1beta/models/...`） | `x-goog-api-key: <API_KEY>` |\n\n", apiBase)

	_, _ = b.WriteString("## 3. 检测并配置用户本机工具\n\n")
	_, _ = b.WriteString("先检查用户当前系统已安装的工具（`claude`、`codex`、`gemini`、`opencode` 等），询问或按用户意图配置对应工具：\n\n")

	_, _ = b.WriteString("### 3.1 Claude Code (`~/.claude/settings.json`)\n\n")
	_, _ = b.WriteString("合并写入 `env` 字段（保留原有其他配置）：\n\n")
	_, _ = b.WriteString("```json\n{\n  \"env\": {\n")
	fmt.Fprintf(&b, "    \"ANTHROPIC_BASE_URL\": \"%s\",\n", apiBase)
	_, _ = b.WriteString("    \"ANTHROPIC_AUTH_TOKEN\": \"<USER_API_KEY>\"\n  }\n}\n```\n\n")

	_, _ = b.WriteString("### 3.2 OpenAI Codex CLI (`~/.codex/config.toml` & `~/.codex/auth.json`)\n\n")
	_, _ = b.WriteString("```toml\nmodel_provider = \"gateway\"\n\n[model_providers.gateway]\n")
	fmt.Fprintf(&b, "name = \"%s\"\n", siteName)
	fmt.Fprintf(&b, "base_url = \"%s/v1\"\n", apiBase)
	_, _ = b.WriteString("wire_api = \"responses\"\nrequires_openai_auth = true\n```\n\n")
	_, _ = b.WriteString("在 `~/.codex/auth.json` 中写入：\n\n")
	_, _ = b.WriteString("```json\n{\n  \"OPENAI_API_KEY\": \"<USER_API_KEY>\"\n}\n```\n\n")

	_, _ = b.WriteString("### 3.3 Gemini CLI (`~/.gemini/.env`)\n\n")
	_, _ = b.WriteString("```dotenv\n")
	fmt.Fprintf(&b, "GOOGLE_GEMINI_BASE_URL=%s\n", apiBase)
	_, _ = b.WriteString("GEMINI_API_KEY=<USER_API_KEY>\n```\n\n")

	_, _ = b.WriteString("### 3.4 OpenAI 兼容客户端（Cursor / Cline / OpenCode / Python SDK）\n\n")
	_, _ = b.WriteString("```python\nfrom openai import OpenAI\n\nclient = OpenAI(\n")
	fmt.Fprintf(&b, "    base_url=\"%s/v1\",\n", apiBase)
	_, _ = b.WriteString("    api_key=\"<USER_API_KEY>\",\n)\n```\n\n")

	if !isSubsite {
		_, _ = b.WriteString("### 3.5 可选：OHLAO 桌面助手（8 端一键图形化托管）\n\n")
		fmt.Fprintf(&b, "如果用户同时使用多款工具（Claude Code / Codex / Gemini CLI / OpenCode / Antigravity / Cursor / Magpie / Pi），可推荐下载免安装绿色桌面助手，支持本机 DPAPI/Keychain 加密多 Key 池、延迟测速与一键无损切回官方：\n- 文档与下载页：`%s/docs?page=ohlao-assistant`\n\n", siteOrigin)
	}

	_, _ = b.WriteString("## 4. 必做：最小化连通性实测\n\n")
	_, _ = b.WriteString("写入配置后，务必用真实密钥跑 1 条极小对话验证连通性，并汇报 HTTP 状态码、模型 ID 与延迟：\n\n")
	_, _ = b.WriteString("```bash\n")
	fmt.Fprintf(&b, "curl -fsS \"%s/v1/chat/completions\" \\\n", apiBase)
	_, _ = b.WriteString("  -H \"Content-Type: application/json\" \\\n")
	_, _ = b.WriteString("  -H \"Authorization: Bearer $API_KEY\" \\\n")
	_, _ = b.WriteString("  -d '{\"model\":\"<ACTIVE_MODEL_ID>\",\"max_tokens\":16,\"messages\":[{\"role\":\"user\",\"content\":\"ping\"}]}'\n")
	_, _ = b.WriteString("```\n\n")
	fmt.Fprintf(&b, "更多图文接入说明请参考：`%s/docs?page=agent-setup`\n", siteOrigin)

	return b.String()
}
