package web

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	htmlpkg "html"
	"net/http"
	"net/url"
	"strings"
)

const (
	seoLastModDate      = "2026-12-21"
	seoNoncePlaceholder = "__CSP_NONCE_VALUE__"
)

// seoDocEntry defines server-side SEO metadata for a public documentation slug.
type seoDocEntry struct {
	Slug        string
	Category    string
	Title       string
	Description string
	Keywords    string
	Priority    string
	MainOnly    bool
}

var seoDocEntries = []seoDocEntry{
	// Quickstart
	{
		Slug:        "introduction",
		Category:    "快速上手",
		Title:       "文档导览与接入路线",
		Description: "从控制台创建 API Key 到编程工具接入、客户端配置与多协议应用开发的完整导览。",
		Keywords:    "AI API 网关文档,多模型中转教程,API Key 接入指南",
		Priority:    "0.8",
	},
	{
		Slug:        "quick-start",
		Category:    "快速上手",
		Title:       "快速开始：第一次 API 调用（cURL / Python / Node.js）",
		Description: "三步完成首次多模型 API 调用：创建密钥、查询可用模型并运行 cURL、Python 与 Node.js OpenAI SDK 示例。",
		Keywords:    "AI API 快速开始,OpenAI SDK Python,Node.js 调用大模型,cURL Chat Completions",
		Priority:    "0.9",
	},
	{
		Slug:        "authentication",
		Category:    "快速上手",
		Title:       "API 地址与身份验证（Base URL / Bearer / x-api-key）",
		Description: "了解 OpenAI 兼容 /v1 与 Anthropic Messages 根地址规则、请求头鉴权方式以及 API 密钥安全管理实践。",
		Keywords:    "Base URL 配置,ANTHROPIC_BASE_URL,Bearer API Key 鉴权,x-api-key",
		Priority:    "0.8",
	},
	{
		Slug:        "models",
		Category:    "快速上手",
		Title:       "模型、路由分组与计费倍率说明",
		Description: "区分模型 ID、路由分组、输入输出与缓存单价，以及同平台自动分组回退与倍率核算规则。",
		Keywords:    "大模型 API 价格,分组倍率,Prompt 缓存计费,模型 ID 查询",
		Priority:    "0.8",
	},
	{
		Slug:        "client-tools",
		Category:    "快速上手",
		Title:       "工具索引：按场景选择编程、聊天与工作流客户端",
		Description: "汇总编程 Agent、桌面与手机聊天软件、自托管平台及 SDK 调试工具的对应接入教程。",
		Keywords:    "AI 客户端接入,编程助手配置,大模型聊天工具索引",
		Priority:    "0.8",
	},

	// Agents & CLI
	{
		Slug:        "agent-setup",
		Category:    "编程工具",
		Title:       "编程 Agent 接入速查（Claude Code / Codex / Gemini CLI / Cursor）",
		Description: "一表对照主流 AI 编程工具的协议与 Base URL，支持 Magpie、CC Switch 与一键导入排错。",
		Keywords:    "AI 编程 Agent 接入,Claude Code 中转,Codex 网关,Gemini CLI 配置,Cursor API",
		Priority:    "0.9",
	},
	{
		Slug:        "codex",
		Category:    "编程工具",
		Title:       "Codex 接入教程（桌面端与 CLI 原生网关配置）",
		Description: "在 OpenAI Codex 桌面端或 CLI 中直接添加第三方 Responses 网关，支持向导配置与 config.toml 手动配置。",
		Keywords:    "Codex 接入中转,Codex config.toml,OpenAI Responses API 网关,Codex CLI 配置",
		Priority:    "0.9",
	},
	{
		Slug:        "claude-code",
		Category:    "编程工具",
		Title:       "Claude Code 接入教程（Anthropic 原生接口与全槽位配置）",
		Description: "配置 ANTHROPIC_BASE_URL 与 ANTHROPIC_AUTH_TOKEN，支持 macOS/Linux/PowerShell 及全槽位模型映射。",
		Keywords:    "Claude Code 接入,ANTHROPIC_BASE_URL 配置,Claude Code 中转 API,Claude Code 用 GPT",
		Priority:    "0.9",
	},
	{
		Slug:        "gemini-cli",
		Category:    "编程工具",
		Title:       "Gemini CLI 接入教程（原生 v1beta 端点配置）",
		Description: "通过 ~/.gemini/.env 与 settings.json 配置 GOOGLE_GEMINI_BASE_URL 与 GEMINI_API_KEY，可随时切回官方 OAuth。",
		Keywords:    "Gemini CLI 接入,GOOGLE_GEMINI_BASE_URL,Gemini v1beta 中转,Gemini CLI API Key",
		Priority:    "0.8",
	},
	{
		Slug:        "opencode",
		Category:    "编程工具",
		Title:       "OpenCode / OpenClaw 多协议分流接入教程",
		Description: "在 opencode.json 中按模型家族拆分 OpenAI、Anthropic 与 Gemini 原生端点，保留 Prompt 缓存与思考链。",
		Keywords:    "OpenCode 配置,OpenClaw 接入,opencode.json 多协议,终端 AI 编程",
		Priority:    "0.8",
	},
	{
		Slug:        "cursor",
		Category:    "编程工具",
		Title:       "Cursor 自定义 API Key 与 Base URL 接入指南",
		Description: "核对 Cursor 版本自定义 OpenAI Base URL 支持范围，完成密钥绑定、模型添加与连接验证。",
		Keywords:    "Cursor 自定义 API,Cursor Base URL 配置,Cursor 中转接入",
		Priority:    "0.8",
	},
	{
		Slug:        "cline",
		Category:    "编程工具",
		Title:       "Cline 配置 OpenAI Compatible API 教程",
		Description: "在 VS Code Cline 插件中选择 OpenAI Compatible 提供商，配置 Base URL、API Key 与 Plan/Act 模型参数。",
		Keywords:    "Cline 接入教程,Cline OpenAI Compatible,VS Code AI 编程 API",
		Priority:    "0.8",
	},
	{
		Slug:        "roo-code",
		Category:    "编程工具",
		Title:       "Roo Code 自定义模型提供商接入教程",
		Description: "为 Roo Code 创建独立的 OpenAI 兼容提供商配置，设置上下文与工具调用并核对用量。",
		Keywords:    "Roo Code 接入,Roo Code API 配置,OpenAI Compatible 编程助手",
		Priority:    "0.8",
	},

	// Clients
	{
		Slug:        "ohlao-assistant",
		Category:    "桌面客户端",
		Title:       "OHLAO 助手 v3.0 下载与使用教程（Win / Mac 7 栏全端工作台 · MCP 与安全护栏）",
		Description: "Windows 与 macOS 绿色免安装桌面助手与 CLI（v3.0.0），支持多端 KEY 配置、四端官方多账号额度看板、6 端 MCP 插件中心、上下文记忆同步、ohlao guard 防误删安全护栏与用量导出。",
		Keywords:    "OHLAO 助手下载,Claude Code 一键配置工具,Codex 配置助手,ohlao doctor,AI 开发工具管理",
		Priority:    "0.9",
		MainOnly:    true,
	},
	{
		Slug:        "cherry-studio",
		Category:    "客户端",
		Title:       "Cherry Studio 接入自定义大模型 API 教程",
		Description: "在 Cherry Studio 中添加自定义服务商，同步 Claude、GPT、Gemini 等模型并避免 /v1 路径重复拼接。",
		Keywords:    "Cherry Studio 接入,Cherry Studio 自定义 API,桌面 AI 聊天客户端",
		Priority:    "0.8",
	},
	{
		Slug:        "chatbox",
		Category:    "客户端",
		Title:       "Chatbox 使用自有 API Key 接入教程",
		Description: "在 Chatbox 桌面与移动端配置 OpenAI 兼容自定义服务商、核对接口路径与视觉模型排查。",
		Keywords:    "Chatbox 接入 API,Chatbox 自定义服务商,BYOK AI 客户端",
		Priority:    "0.8",
	},
	{
		Slug:        "mobile-clients",
		Category:    "客户端",
		Title:       "手机聊天 App 接入教程（iOS / Android）",
		Description: "在 iOS 与 Android 端通过 Chatbox、Kelivo、RikkaHub、OpenCat、Pal Chat 等 App 接入 OpenAI / Anthropic / Gemini 协议。",
		Keywords:    "手机 AI 聊天 App,iOS OpenCat 配置,Android RikkaHub Kelivo API 接入",
		Priority:    "0.8",
	},

	// Workflows & Self-Hosted
	{
		Slug:        "open-webui",
		Category:    "工作流与自托管",
		Title:       "Open WebUI 接入 OpenAI 兼容 API 教程",
		Description: "指导 Open WebUI 管理员添加 OpenAI 兼容连接、Docker 网络出口检查、模型筛选与知识库向量配置。",
		Keywords:    "Open WebUI 接入 API,Open WebUI OpenAI 兼容,Docker 自托管 AI",
		Priority:    "0.8",
	},
	{
		Slug:        "dify",
		Category:    "工作流与自托管",
		Title:       "Dify 配置自定义模型供应商与工作流教程",
		Description: "在 Dify 中配置 OpenAI 兼容 LLM 与 Embedding 向量模型，完成对话应用和知识库工作流验证。",
		Keywords:    "Dify 接入中转 API,Dify 自定义模型供应商,Dify Embedding 配置",
		Priority:    "0.8",
	},
	{
		Slug:        "n8n",
		Category:    "工作流与自托管",
		Title:       "n8n 配置 OpenAI Chat Model 与自动化工作流教程",
		Description: "在 n8n 中创建 API Key 凭据并配置 Base URL、HTTP Request 节点及安全重试策略。",
		Keywords:    "n8n 接入大模型 API,n8n OpenAI Base URL,AI 自动化工作流",
		Priority:    "0.8",
	},
	{
		Slug:        "sdk-tools",
		Category:    "工作流与自托管",
		Title:       "Python / Node.js SDK、cURL 与 Postman 调试教程",
		Description: "用最少依赖快速验证接口连通性：涵盖 OpenAI 官方 SDK 安装、Postman 集合配置与 PowerShell/Bash 终端差异。",
		Keywords:    "OpenAI Python SDK Base URL,Postman 调试大模型 API,cURL 调试教程",
		Priority:    "0.8",
	},

	// API & Multimodal
	{
		Slug:        "chat-completions",
		Category:    "API 与多模态",
		Title:       "Chat Completions 接口文档（POST /v1/chat/completions）",
		Description: "标准 OpenAI Chat Completions 文本对话接口说明，包含 messages 上下文格式、工具调用字段与响应解析。",
		Keywords:    "Chat Completions API,/v1/chat/completions,OpenAI 兼容对话接口",
		Priority:    "0.8",
	},
	{
		Slug:        "responses",
		Category:    "API 与多模态",
		Title:       "Responses 接口文档（POST /v1/responses）",
		Description: "新一代 OpenAI Responses API 接入指南，说明 input 提交格式、output 项解析与流式事件消费。",
		Keywords:    "OpenAI Responses API,/v1/responses,Codex Responses 接口",
		Priority:    "0.8",
	},
	{
		Slug:        "messages",
		Category:    "API 与多模态",
		Title:       "Anthropic Messages 接口文档（POST /v1/messages）",
		Description: "原生 Anthropic Claude Messages API 接入指南，包含 x-api-key、anthropic-version、system 指令与内容块处理。",
		Keywords:    "Anthropic Messages API,/v1/messages,Claude 原生接口文档",
		Priority:    "0.8",
	},
	{
		Slug:        "gemini",
		Category:    "API 与多模态",
		Title:       "Gemini 原生接口文档（/v1beta/models:generateContent）",
		Description: "通过 v1beta 路径原生调用 Google Gemini 模型，说明 contents 请求结构与 candidates 解析规则。",
		Keywords:    "Gemini 原生 API,v1beta generateContent,Google Gemini 接口文档",
		Priority:    "0.8",
	},
	{
		Slug:        "streaming",
		Category:    "API 与多模态",
		Title:       "流式输出 SSE 接入与断流恢复指南",
		Description: "讲解 Chat Completions、Responses 与 Messages 三种协议的 stream SSE 解析与断流安全恢复实践。",
		Keywords:    "大模型 SSE 流式输出,stream true 解析,AI API 断流处理",
		Priority:    "0.7",
	},
	{
		Slug:        "tools",
		Category:    "API 与多模态",
		Title:       "工具调用（Function Calling / Tool Use）指南",
		Description: "声明函数工具 schema、安全执行 tool_calls 并通过 tool_call_id 回传结果，避免副作用接口重复触发。",
		Keywords:    "Function Calling 教程,AI 工具调用 API,tool_calls 回传",
		Priority:    "0.7",
	},
	{
		Slug:        "vision",
		Category:    "API 与多模态",
		Title:       "图片理解与多模态视觉输入 API 指南",
		Description: "向支持视觉理解的大模型发送 text 与 image_url / data URL 内容，了解协议差异与常见报错排查。",
		Keywords:    "多模态图片理解 API,Vision image_url,大模型识图接口",
		Priority:    "0.7",
	},
	{
		Slug:        "structured-output",
		Category:    "API 与多模态",
		Title:       "JSON 与结构化输出（Structured Outputs）指南",
		Description: "使用 response_format 与 JSON Schema 获取稳定可校验的应用结构化数据，并处理截断与业务校验。",
		Keywords:    "JSON 结构化输出,response_format json_object,大模型 Schema 校验",
		Priority:    "0.7",
	},
	{
		Slug:        "embeddings",
		Category:    "API 与多模态",
		Title:       "Embeddings 文本向量与 RAG 知识库接口文档",
		Description: "调用 /v1/embeddings 生成文本向量，构建最小 RAG 检索知识库流程与向量维度兼容注意点。",
		Keywords:    "Embeddings API,/v1/embeddings,文本向量 RAG 知识库",
		Priority:    "0.7",
	},
	{
		Slug:        "image-generation",
		Category:    "API 与多模态",
		Title:       "AI 图像生成与编辑 API 文档（/v1/images）",
		Description: "同步与异步图像生成、图像编辑接口说明，包含 task_id 轮询与批量生图入口指引。",
		Keywords:    "AI 生图 API,/v1/images/generations,图像编辑接口,异步生图",
		Priority:    "0.8",
	},
	{
		Slug:        "video-generation",
		Category:    "API 与多模态",
		Title:       "AI 视频生成与异步取回 API 文档（/v1/videos）",
		Description: "提交 AI 视频生成任务、退避轮询任务状态并下载成品 MP4 视频的完整接口流程。",
		Keywords:    "AI 视频生成 API,/v1/videos/generations,文生视频接口文档",
		Priority:    "0.8",
	},
	{
		Slug:        "voice",
		Category:    "API 与多模态",
		Title:       "Grok 语音接口说明（TTS / STT / Realtime）",
		Description: "了解语音转发路由 /v1/tts、/v1/stt、WebSocket /v1/realtime 与自定义音色的协议要求与使用边界。",
		Keywords:    "Grok 语音 API,TTS STT Realtime WebSocket,大模型语音接口",
		Priority:    "0.7",
	},

	// Account & Troubleshooting
	{
		Slug:        "concepts",
		Category:    "站内与排错",
		Title:       "Token、协议与常用术语速查",
		Description: "快速看懂 API Key、Base URL、模型 ID、分组、Token、上下文窗口、RPM/TPM 与 SSE 流式等核心概念。",
		Keywords:    "大模型 Token 解释,RPM TPM 并发区别,AI API 常用术语",
		Priority:    "0.7",
	},
	{
		Slug:        "account",
		Category:    "站内与排错",
		Title:       "注册、登录、找回密码与第三方登录指引",
		Description: "账号注册邮箱验证、忘记密码重置、第三方 OAuth 登录与双重验证（2FA）排查说明。",
		Keywords:    "账号注册登录,找回密码,API 网关账户管理",
		Priority:    "0.6",
	},
	{
		Slug:        "api-keys",
		Category:    "站内与排错",
		Title:       "API 密钥管理、自动分组与泄露应急指南",
		Description: "按应用隔离创建 API Key、配置限额与自动分组，以及发生密钥泄露时的停用轮换步骤。",
		Keywords:    "API Key 管理,自动分组回退,密钥泄露应急处理",
		Priority:    "0.7",
	},
	{
		Slug:        "wallet",
		Category:    "站内与排错",
		Title:       "钱包余额、订阅套餐、兑换码与冻结金额说明",
		Description: "清晰区分账户余额、套餐订阅额度、异步任务冻结预留金额与累计实际消费的核对方式。",
		Keywords:    "API 余额充值,订阅套餐额度,冻结金额说明,兑换码使用",
		Priority:    "0.7",
	},
	{
		Slug:        "usage-records",
		Category:    "站内与排错",
		Title:       "使用记录、首字耗时与 Prompt 缓存命中率核算",
		Description: "按密钥与模型追踪每一笔请求的 Token、缓存读写、首字耗时 TTFT、TPS 与实际扣费明细。",
		Keywords:    "API 使用记录,Prompt 缓存命中率公式,TTFT TPS 指标",
		Priority:    "0.7",
	},
	{
		Slug:        "membership",
		Category:    "站内与排错",
		Title:       "会员等级与累计消费折扣说明",
		Description: "了解基于累计美元实际消费的会员成长档位、生效倍率折扣计算以及与订阅/积分的区别。",
		Keywords:    "会员等级折扣,大模型 API 阶梯优惠,消费成长体系",
		Priority:    "0.6",
		MainOnly:    true,
	},
	{
		Slug:        "points-guide",
		Category:    "站内与排错",
		Title:       "站内积分签到与外部账号绑定说明",
		Description: "开通积分账户、每日签到规则、一次性绑定码关联外部身份以及解绑后的积分归属说明。",
		Keywords:    "积分签到,一次性绑定码,站内活动积分指南",
		Priority:    "0.6",
		MainOnly:    true,
	},
	{
		Slug:        "affiliate-guide",
		Category:    "站内与排错",
		Title:       "邀请返利与返现转入余额指南",
		Description: "获取个人邀请链接与邀请码、核对返现明细以及将返现转入站点余额的操作说明。",
		Keywords:    "邀请返利,返现记录核对,API 推广返佣",
		Priority:    "0.6",
		MainOnly:    true,
	},
	{
		Slug:        "errors",
		Category:    "站内与排错",
		Title:       "常见错误码排查（400/401/403/404/429/5xx）与安全重试",
		Description: "逐项排查 400、401、403、404、429 与 5xx 错误原因，掌握退避重试与防止重复扣费的诊断方法。",
		Keywords:    "AI API 401 403 429 排查,大模型接口报错,安全重试策略",
		Priority:    "0.8",
	},
}

var seoDocBySlug = func() map[string]seoDocEntry {
	m := make(map[string]seoDocEntry, len(seoDocEntries))
	for _, entry := range seoDocEntries {
		m[entry.Slug] = entry
	}
	return m
}()

type seoPublicSettings struct {
	SiteName     string `json:"site_name"`
	SiteSubtitle string `json:"site_subtitle"`
	SiteLogo     string `json:"site_logo"`
}

type seoRouteMeta struct {
	RouteKey     string
	Title        string
	Description  string
	Keywords     string
	CanonicalURL string
	Robots       string
	OGType       string
	OGImage      string
	SiteName     string
	JSONLD       string
	NoscriptHTML string
}

func requestSEOHost(req *http.Request) string {
	if req == nil {
		return ""
	}
	host := strings.TrimSpace(req.Host)
	if host == "" && req.URL != nil {
		host = strings.TrimSpace(req.URL.Host)
	}
	return sanitizeSEOHost(host)
}

func isNonIndexableMirrorHost(rawHost string) bool {
	switch strings.ToLower(sanitizeSEOHost(rawHost)) {
	case "api.ohlaoai.com", "fast.ohlaoai.com", "cn.ohlaoai.com", "cf.ohlaoai.com",
		"api.ohlao.cfd", "fast.ohlao.cfd", "cn.ohlao.cfd", "cf.ohlao.cfd":
		return true
	default:
		return false
	}
}

func resolveSEOOrigin(req *http.Request, isSubsite bool) string {
	if req == nil {
		return "https://ohlaoai.com"
	}
	host := requestSEOHost(req)
	lowerHost := strings.ToLower(host)
	if !isSubsite {
		switch lowerHost {
		case "ohlaoai.com", "www.ohlaoai.com", "ohlao.cfd", "www.ohlao.cfd":
			return "https://ohlaoai.com"
		}
		if isNonIndexableMirrorHost(lowerHost) {
			return "https://ohlaoai.com"
		}
	}
	if host == "" {
		return "https://ohlaoai.com"
	}
	scheme := "https"
	if proto := strings.ToLower(strings.TrimSpace(req.Header.Get("X-Forwarded-Proto"))); proto == "http" || proto == "https" {
		scheme = proto
	} else if req.TLS == nil && (strings.HasPrefix(lowerHost, "localhost") || strings.HasPrefix(lowerHost, "127.0.0.1")) {
		scheme = "http"
	}
	return scheme + "://" + host
}

func sanitizeSEOHost(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" || strings.ContainsAny(raw, " \t\r\n/\\@?#") {
		return ""
	}
	// Strip default ports.
	if strings.HasSuffix(raw, ":443") {
		raw = strings.TrimSuffix(raw, ":443")
	} else if strings.HasSuffix(raw, ":80") {
		raw = strings.TrimSuffix(raw, ":80")
	}
	return raw
}

func normalizeSEOPath(rawPath string) string {
	trimmed := strings.TrimSpace(rawPath)
	if trimmed == "" || trimmed == "/" || trimmed == "/index.html" {
		return "/"
	}
	if !strings.HasPrefix(trimmed, "/") {
		trimmed = "/" + trimmed
	}
	trimmed = strings.TrimRight(trimmed, "/")
	if trimmed == "" {
		return "/"
	}
	return trimmed
}

func resolveAbsoluteAssetURL(origin, asset string) string {
	trimmed := strings.TrimSpace(asset)
	if trimmed == "" || strings.HasPrefix(strings.ToLower(trimmed), "data:") {
		return origin + "/logo.svg"
	}
	if strings.HasPrefix(trimmed, "/") && !strings.HasPrefix(trimmed, "//") {
		return origin + trimmed
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return origin + "/logo.svg"
	}
	return trimmed
}

// resolveLegacyDocsRedirect returns a canonical clean-path URL if the request targets /docs?page=<known-slug>.
func resolveLegacyDocsRedirect(req *http.Request, isSubsite bool) (string, bool) {
	if req == nil || req.URL == nil {
		return "", false
	}
	if req.Method != http.MethodGet && req.Method != http.MethodHead {
		return "", false
	}
	norm := normalizeSEOPath(req.URL.Path)
	if norm != "/docs" {
		return "", false
	}
	q := req.URL.Query()
	slug := strings.TrimSpace(q.Get("page"))
	if slug == "" {
		return "", false
	}
	entry, ok := seoDocBySlug[slug]
	if !ok || (isSubsite && entry.MainOnly) {
		return "", false
	}
	q.Del("page")
	target := "/docs/" + url.PathEscape(entry.Slug)
	if encoded := q.Encode(); encoded != "" {
		target += "?" + encoded
	}
	return target, true
}

func buildRobotsTxt(origin string) []byte {
	var sb strings.Builder
	_, _ = sb.WriteString("# Block training/model-development crawlers.\n\n")
	for _, bot := range []string{
		"GPTBot",
		"ClaudeBot",
		"CCBot",
		"Bytespider",
		"Google-Extended",
		"Google-CloudVertexBot",
		"Applebot-Extended",
		"Amazonbot",
		"Meta-ExternalAgent",
		"meta-externalagent",
	} {
		_, _ = sb.WriteString("User-agent: ")
		_, _ = sb.WriteString(bot)
		_, _ = sb.WriteString("\nDisallow: /\n\n")
	}

	_, _ = sb.WriteString("# Allow search & answer-engine crawlers on public pages while keeping private workspace routes out of indexes.\n\n")
	privateDisallows := []string{
		"/admin",
		"/api/",
		"/v1",
		"/v1/",
		"/v1beta/",
		"/auth/",
		"/oauth/",
		"/logout",
		"/dashboard",
		"/keys",
		"/usage",
		"/orders",
		"/purchase",
		"/subscriptions",
		"/redeem",
		"/profile",
		"/settings",
		"/tickets",
		"/team",
		"/affiliate",
		"/activities",
		"/payment",
		"/subsite-admin",
		"/subsite-apply",
		"/batch-image",
		"/docs/batch-image",
		"/login",
		"/register",
		"/forgot-password",
		"/reset-password",
		"/email-verify",
		"/setup",
		"/studio",
		"/game",
		"/ops",
	}
	for _, bot := range []string{
		"OAI-SearchBot",
		"ChatGPT-User",
		"Claude-SearchBot",
		"Claude-User",
		"PerplexityBot",
		"Googlebot",
		"Bingbot",
		"Baiduspider",
		"*",
	} {
		_, _ = sb.WriteString("User-agent: ")
		_, _ = sb.WriteString(bot)
		_, _ = sb.WriteString("\nAllow: /\n")
		for _, dis := range privateDisallows {
			_, _ = sb.WriteString("Disallow: ")
			_, _ = sb.WriteString(dis)
			_, _ = sb.WriteString("\n")
		}
		_, _ = sb.WriteString("\n")
	}

	_, _ = sb.WriteString("Sitemap: ")
	_, _ = sb.WriteString(strings.TrimRight(origin, "/"))
	_, _ = sb.WriteString("/sitemap.xml\n")
	return []byte(sb.String())
}

func buildSitemapXML(origin string, isSubsite bool) []byte {
	base := strings.TrimRight(origin, "/")
	type sitemapItem struct {
		Path       string
		ChangeFreq string
		Priority   string
	}
	items := []sitemapItem{
		{Path: "/", ChangeFreq: "daily", Priority: "1.0"},
		{Path: "/catalog", ChangeFreq: "daily", Priority: "0.9"},
		{Path: "/docs", ChangeFreq: "weekly", Priority: "0.9"},
	}
	if !isSubsite {
		items = append(items,
			sitemapItem{Path: "/image", ChangeFreq: "weekly", Priority: "0.8"},
			sitemapItem{Path: "/video", ChangeFreq: "weekly", Priority: "0.8"},
		)
	}
	items = append(items, sitemapItem{Path: "/monitor", ChangeFreq: "hourly", Priority: "0.6"})

	for _, doc := range seoDocEntries {
		if isSubsite && doc.MainOnly {
			continue
		}
		items = append(items, sitemapItem{
			Path:       "/docs/" + doc.Slug,
			ChangeFreq: "weekly",
			Priority:   doc.Priority,
		})
	}

	var sb strings.Builder
	_, _ = sb.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	_, _ = sb.WriteString(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` + "\n")
	for _, item := range items {
		loc := base + item.Path
		_, _ = sb.WriteString("  <url>\n")
		_, _ = sb.WriteString("    <loc>")
		_, _ = sb.WriteString(htmlpkg.EscapeString(loc))
		_, _ = sb.WriteString("</loc>\n")
		_, _ = sb.WriteString("    <lastmod>")
		_, _ = sb.WriteString(seoLastModDate)
		_, _ = sb.WriteString("</lastmod>\n")
		_, _ = sb.WriteString("    <changefreq>")
		_, _ = sb.WriteString(item.ChangeFreq)
		_, _ = sb.WriteString("</changefreq>\n")
		_, _ = sb.WriteString("    <priority>")
		_, _ = sb.WriteString(item.Priority)
		_, _ = sb.WriteString("</priority>\n")
		_, _ = sb.WriteString("  </url>\n")
	}
	_, _ = sb.WriteString("</urlset>\n")
	return []byte(sb.String())
}

func resolveRouteSEOMeta(req *http.Request, settingsJSON []byte, isSubsite bool) seoRouteMeta {
	var cfg seoPublicSettings
	_ = json.Unmarshal(settingsJSON, &cfg)
	siteName := strings.TrimSpace(cfg.SiteName)
	if siteName == "" {
		siteName = "OHLAO AI"
	}
	origin := resolveSEOOrigin(req, isSubsite)
	ogImage := resolveAbsoluteAssetURL(origin, cfg.SiteLogo)

	normPath := "/"
	if req != nil && req.URL != nil {
		normPath = normalizeSEOPath(req.URL.Path)
	}

	// Canonicalize alias paths for SEO metadata.
	effectivePath := normPath
	switch normPath {
	case "/home":
		effectivePath = "/"
	case "/model-plaza":
		effectivePath = "/catalog"
	}

	// API and regional mirror subdomains share the SPA bundle but must never compete
	// with ohlaoai.com in search indexes.
	if !isSubsite && isNonIndexableMirrorHost(requestSEOHost(req)) {
		return seoRouteMeta{
			RouteKey:    "mirror-noindex:" + effectivePath,
			Title:       siteName + " - AI API Gateway",
			Description: siteName + " 多模型 AI API 网关。",
			Robots:      "noindex, nofollow",
			OGType:      "website",
			OGImage:     ogImage,
			SiteName:    siteName,
		}
	}

	switch effectivePath {
	case "/":
		title := siteName + " - 一站式多模型 AI API 网关 | Claude / GPT / Gemini / Grok 原生直连"
		desc := siteName + " 提供企业级多模型 AI API 网关，一把密钥原生直连 Claude、GPT、Gemini、Grok、DeepSeek 等全系模型，完整兼容 OpenAI Chat/Responses、Anthropic Messages 与 Gemini v1beta 协议，支持 Claude Code、Codex、Cursor 与多模态生图视频。"
		if isSubsite {
			title = siteName + " - 多模型 AI API 网关"
			desc = siteName + " 提供稳定高效的多模型 AI API 聚合网关，兼容 OpenAI、Anthropic Messages 与 Gemini 原生协议，支持主流编程与对话客户端一键接入。"
		}
		return seoRouteMeta{
			RouteKey:     "/",
			Title:        title,
			Description:  desc,
			Keywords:     siteName + ",AI API 网关,大模型中转 API,Claude Code API,Codex API,OpenAI 兼容接口,Anthropic Messages,Gemini API,多模型聚合",
			CanonicalURL: origin + "/",
			Robots:       "index, follow",
			OGType:       "website",
			OGImage:      ogImage,
			SiteName:     siteName,
			JSONLD:       buildHomeJSONLD(origin, siteName, desc, ogImage, isSubsite),
			NoscriptHTML: buildHomeNoscript(siteName, desc, isSubsite),
		}

	case "/catalog":
		title := "模型广场与分组倍率价格 - " + siteName
		desc := "浏览 " + siteName + " 全系可调用大模型清单、协议分组、输入输出与 Prompt 缓存单价倍率，涵盖 Claude、GPT、Gemini、Grok、DeepSeek 等主流模型。"
		return seoRouteMeta{
			RouteKey:     "/catalog",
			Title:        title,
			Description:  desc,
			Keywords:     "大模型 API 价格表,Claude API 价格,GPT API 倍率,Gemini 模型列表," + siteName + " 模型广场",
			CanonicalURL: origin + "/catalog",
			Robots:       "index, follow",
			OGType:       "website",
			OGImage:      ogImage,
			SiteName:     siteName,
			JSONLD:       buildWebPageJSONLD(origin, origin+"/catalog", siteName, "模型广场与分组倍率价格", desc),
			NoscriptHTML: buildSimpleNoscript("模型广场与分组倍率价格", desc, []seoLink{
				{Href: "/docs/quick-start", Label: "第一次 API 调用"},
				{Href: "/docs/models", Label: "模型、路由分组与计费说明"},
				{Href: "/docs/agent-setup", Label: "编程 Agent 接入速查"},
			}),
		}

	case "/image":
		if !isSubsite {
			title := "AI 生图与图像编辑创作台 - " + siteName
			desc := "在线体验并接入多模型 AI 图像生成与图像编辑能力，同时提供标准 /v1/images 同步与异步 API 端点。"
			return seoRouteMeta{
				RouteKey:     "/image",
				Title:        title,
				Description:  desc,
				Keywords:     "AI 生图,AI 图像编辑,文生图 API,/v1/images/generations," + siteName,
				CanonicalURL: origin + "/image",
				Robots:       "index, follow",
				OGType:       "website",
				OGImage:      ogImage,
				SiteName:     siteName,
				JSONLD:       buildWebPageJSONLD(origin, origin+"/image", siteName, "AI 生图与图像编辑创作台", desc),
				NoscriptHTML: buildSimpleNoscript("AI 生图与图像编辑创作台", desc, []seoLink{
					{Href: "/docs/image-generation", Label: "图像生成与编辑 API 文档"},
					{Href: "/catalog", Label: "查看支持生图的模型与分组"},
				}),
			}
		}

	case "/video":
		if !isSubsite {
			title := "AI 视频生成创作台与接口 - " + siteName
			desc := "使用多模型 AI 文生视频与图生视频能力，支持异步任务进度轮询与标准 /v1/videos API 接入。"
			return seoRouteMeta{
				RouteKey:     "/video",
				Title:        title,
				Description:  desc,
				Keywords:     "AI 视频生成,文生视频 API,/v1/videos/generations," + siteName,
				CanonicalURL: origin + "/video",
				Robots:       "index, follow",
				OGType:       "website",
				OGImage:      ogImage,
				SiteName:     siteName,
				JSONLD:       buildWebPageJSONLD(origin, origin+"/video", siteName, "AI 视频生成创作台与接口", desc),
				NoscriptHTML: buildSimpleNoscript("AI 视频生成创作台与接口", desc, []seoLink{
					{Href: "/docs/video-generation", Label: "视频生成与取回 API 文档"},
					{Href: "/catalog", Label: "查看支持视频的模型与分组"},
				}),
			}
		}

	case "/monitor":
		title := "全站通道状态与模型可用性监控 - " + siteName
		desc := "实时查看 " + siteName + " 各上游模型分组健康状态、连通性与响应表现。"
		return seoRouteMeta{
			RouteKey:     "/monitor",
			Title:        title,
			Description:  desc,
			Keywords:     "API 状态监控,大模型可用性监控," + siteName + " 通道监控",
			CanonicalURL: origin + "/monitor",
			Robots:       "index, follow",
			OGType:       "website",
			OGImage:      ogImage,
			SiteName:     siteName,
			JSONLD:       buildWebPageJSONLD(origin, origin+"/monitor", siteName, "全站通道状态与模型可用性监控", desc),
			NoscriptHTML: buildSimpleNoscript("全站通道状态与模型可用性监控", desc, []seoLink{
				{Href: "/catalog", Label: "浏览模型广场"},
				{Href: "/docs/errors", Label: "错误码排查与重试指引"},
			}),
		}

	case "/docs":
		title := "开发文档与接入指南 - " + siteName
		desc := siteName + " 完整开发文档：涵盖快速开始、Claude Code、Codex、Gemini CLI、OpenCode、Cursor、Cline、Cherry Studio、Dify、n8n 与多模态 API 协议参考。"
		return seoRouteMeta{
			RouteKey:     "/docs",
			Title:        title,
			Description:  desc,
			Keywords:     siteName + " 开发文档,Claude Code 接入,Codex 接入,OpenAI 兼容文档,Anthropic Messages 文档,Gemini API 文档",
			CanonicalURL: origin + "/docs",
			Robots:       "index, follow",
			OGType:       "website",
			OGImage:      ogImage,
			SiteName:     siteName,
			JSONLD:       buildWebPageJSONLD(origin, origin+"/docs", siteName, "开发文档与接入指南", desc),
			NoscriptHTML: buildDocsIndexNoscript(siteName, desc, isSubsite),
		}
	}

	// Semantic documentation page: /docs/<slug> (except /docs/batch-image which is an authenticated guide).
	if strings.HasPrefix(effectivePath, "/docs/") && effectivePath != "/docs/batch-image" {
		slug := strings.TrimPrefix(effectivePath, "/docs/")
		if !strings.Contains(slug, "/") {
			if doc, ok := seoDocBySlug[slug]; ok && (!isSubsite || !doc.MainOnly) {
				canonical := origin + "/docs/" + doc.Slug
				title := doc.Title + " - 开发文档 - " + siteName
				return seoRouteMeta{
					RouteKey:     "/docs/" + doc.Slug,
					Title:        title,
					Description:  doc.Description,
					Keywords:     doc.Keywords + "," + siteName,
					CanonicalURL: canonical,
					Robots:       "index, follow",
					OGType:       "article",
					OGImage:      ogImage,
					SiteName:     siteName,
					JSONLD:       buildDocArticleJSONLD(origin, canonical, siteName, ogImage, doc),
					NoscriptHTML: buildSimpleNoscript(doc.Title, doc.Description, []seoLink{
						{Href: "/docs", Label: "返回开发文档目录"},
						{Href: "/docs/quick-start", Label: "快速开始：第一次 API 调用"},
						{Href: "/docs/agent-setup", Label: "编程 Agent 接入速查"},
						{Href: "/catalog", Label: "模型广场与价格倍率"},
					}),
				}
			}
		}
	}

	// All private, authenticated, admin, auth, payment, or unknown routes: noindex, nofollow.
	return seoRouteMeta{
		RouteKey:    "private:" + effectivePath,
		Title:       siteName + " - AI API Gateway",
		Description: siteName + " 多模型 AI API 网关控制台。",
		Robots:      "noindex, nofollow",
		OGType:      "website",
		OGImage:     ogImage,
		SiteName:    siteName,
	}
}

type seoLink struct {
	Href  string
	Label string
}

func buildHomeJSONLD(origin, siteName, desc, logoURL string, isSubsite bool) string {
	org := map[string]any{
		"@type": "Organization",
		"@id":   origin + "/#organization",
		"name":  siteName,
		"url":   origin + "/",
		"logo":  logoURL,
	}
	website := map[string]any{
		"@type":       "WebSite",
		"@id":         origin + "/#website",
		"name":        siteName,
		"url":         origin + "/",
		"inLanguage":  "zh-CN",
		"description": desc,
		"publisher":   map[string]string{"@id": origin + "/#organization"},
	}
	app := map[string]any{
		"@type":               "SoftwareApplication",
		"name":                siteName,
		"applicationCategory": "DeveloperApplication",
		"operatingSystem":     "Web, Windows, macOS, Linux",
		"url":                 origin + "/",
		"description":         desc,
		"publisher":           map[string]string{"@id": origin + "/#organization"},
	}
	graph := []any{org, website, app}
	if !isSubsite {
		graph = append(graph, map[string]any{
			"@type": "FAQPage",
			"mainEntity": []map[string]any{
				{
					"@type": "Question",
					"name":  "如何开始使用？",
					"acceptedAnswer": map[string]string{
						"@type": "Answer",
						"text":  "一把 API 密钥原生直连 Claude、GPT、Gemini、Grok、DeepSeek、GLM、Kimi 等全系主流模型，完整透传原生协议，一行配置即可接入。",
					},
				},
				{
					"@type": "Question",
					"name":  "如何控制成本？",
					"acceptedAnswer": map[string]string{
						"@type": "Answer",
						"text":  "固定月费、无限调用，成本始终可控。模型广场展示当前模型与分组价格，具体套餐内容在充值 / 订阅中查看；余额与使用记录在控制台查看。",
					},
				},
				{
					"@type": "Question",
					"name":  "可以直接使用现有客户端吗？",
					"acceptedAnswer": map[string]string{
						"@type": "Answer",
						"text":  "支持自定义地址和密钥的兼容客户端可以接入。控制台连接指引提供配置，文档也包含 Codex 与 Claude Code 接入说明。",
					},
				},
			},
		})
	}
	raw, err := json.Marshal(map[string]any{
		"@context": "https://schema.org",
		"@graph":   graph,
	})
	if err != nil {
		return ""
	}
	return string(raw)
}

func buildWebPageJSONLD(origin, pageURL, siteName, name, desc string) string {
	raw, err := json.Marshal(map[string]any{
		"@context": "https://schema.org",
		"@graph": []any{
			map[string]any{
				"@type":       "WebPage",
				"name":        name,
				"url":         pageURL,
				"description": desc,
				"inLanguage":  "zh-CN",
				"isPartOf":    map[string]string{"@type": "WebSite", "name": siteName, "url": origin + "/"},
			},
			map[string]any{
				"@type": "BreadcrumbList",
				"itemListElement": []map[string]any{
					{"@type": "ListItem", "position": 1, "name": siteName, "item": origin + "/"},
					{"@type": "ListItem", "position": 2, "name": name, "item": pageURL},
				},
			},
		},
	})
	if err != nil {
		return ""
	}
	return string(raw)
}

func buildDocArticleJSONLD(origin, canonical, siteName, logoURL string, doc seoDocEntry) string {
	raw, err := json.Marshal(map[string]any{
		"@context": "https://schema.org",
		"@graph": []any{
			map[string]any{
				"@type":            "TechArticle",
				"headline":         doc.Title,
				"description":      doc.Description,
				"url":              canonical,
				"inLanguage":       "zh-CN",
				"dateModified":     seoLastModDate,
				"articleSection":   doc.Category,
				"mainEntityOfPage": canonical,
				"publisher": map[string]any{
					"@type": "Organization",
					"name":  siteName,
					"url":   origin + "/",
					"logo":  logoURL,
				},
			},
			map[string]any{
				"@type": "BreadcrumbList",
				"itemListElement": []map[string]any{
					{"@type": "ListItem", "position": 1, "name": siteName, "item": origin + "/"},
					{"@type": "ListItem", "position": 2, "name": "开发文档", "item": origin + "/docs"},
					{"@type": "ListItem", "position": 3, "name": doc.Title, "item": canonical},
				},
			},
		},
	})
	if err != nil {
		return ""
	}
	return string(raw)
}

func buildHomeNoscript(siteName, desc string, isSubsite bool) string {
	links := []seoLink{
		{Href: "/catalog", Label: "模型广场与价格倍率"},
		{Href: "/docs/quick-start", Label: "快速开始：第一次 API 调用"},
		{Href: "/docs/agent-setup", Label: "编程 Agent 接入速查"},
		{Href: "/docs/claude-code", Label: "Claude Code 接入教程"},
		{Href: "/docs/codex", Label: "Codex 接入教程"},
		{Href: "/docs/gemini-cli", Label: "Gemini CLI 接入教程"},
		{Href: "/docs", Label: "全部开发文档"},
	}
	if !isSubsite {
		links = append(links,
			seoLink{Href: "/docs/ohlao-assistant", Label: "OHLAO 助手（Win / Mac 一键配置）"},
			seoLink{Href: "/image", Label: "AI 生图创作台"},
			seoLink{Href: "/video", Label: "AI 视频创作台"},
		)
	}
	return buildSimpleNoscript(siteName+" 多模型 AI API 网关", desc, links)
}

func buildDocsIndexNoscript(siteName, desc string, isSubsite bool) string {
	links := make([]seoLink, 0, len(seoDocEntries))
	for _, doc := range seoDocEntries {
		if isSubsite && doc.MainOnly {
			continue
		}
		links = append(links, seoLink{
			Href:  "/docs/" + doc.Slug,
			Label: doc.Title,
		})
	}
	return buildSimpleNoscript(siteName+" 开发文档与接入指南", desc, links)
}

func buildSimpleNoscript(heading, desc string, links []seoLink) string {
	var sb strings.Builder
	_, _ = sb.WriteString(`<noscript><main><h1>`)
	_, _ = sb.WriteString(htmlpkg.EscapeString(heading))
	_, _ = sb.WriteString(`</h1><p>`)
	_, _ = sb.WriteString(htmlpkg.EscapeString(desc))
	_, _ = sb.WriteString(`</p>`)
	if len(links) > 0 {
		_, _ = sb.WriteString(`<nav><ul>`)
		for _, item := range links {
			_, _ = sb.WriteString(`<li><a href="`)
			_, _ = sb.WriteString(htmlpkg.EscapeString(item.Href))
			_, _ = sb.WriteString(`">`)
			_, _ = sb.WriteString(htmlpkg.EscapeString(item.Label))
			_, _ = sb.WriteString(`</a></li>`)
		}
		_, _ = sb.WriteString(`</ul></nav>`)
	}
	_, _ = sb.WriteString(`</main></noscript>`)
	return sb.String()
}

// findHTMLTagOutsideComments returns the byte offset of the first occurrence of
// tag in html that is not inside an HTML comment (<!-- ... -->), or -1 if none.
func findHTMLTagOutsideComments(html, tag []byte) int {
	if len(tag) == 0 {
		return -1
	}
	commentOpen := []byte("<!--")
	commentClose := []byte("-->")
	for pos := 0; pos < len(html); {
		tagIdx := bytes.Index(html[pos:], tag)
		if tagIdx == -1 {
			return -1
		}
		commentIdx := bytes.Index(html[pos:], commentOpen)
		if commentIdx == -1 || tagIdx < commentIdx {
			return pos + tagIdx
		}
		closeStart := pos + commentIdx + len(commentOpen)
		closeIdx := bytes.Index(html[closeStart:], commentClose)
		if closeIdx == -1 {
			return -1
		}
		pos = closeStart + closeIdx + len(commentClose)
	}
	return -1
}

// injectRouteSEO injects per-route title, meta description, canonical, OpenGraph, Twitter card,
// JSON-LD structured data, and crawler-readable <noscript> summary into HTML.
func injectRouteSEO(html []byte, req *http.Request, settingsJSON []byte, isSubsite bool) ([]byte, string) {
	meta := resolveRouteSEOMeta(req, settingsJSON, isSubsite)
	result := html

	// Replace <title>...</title> with the route-specific title (ignoring any tags in HTML comments).
	if meta.Title != "" {
		if titleStart := findHTMLTagOutsideComments(result, []byte("<title>")); titleStart != -1 {
			if titleEnd := bytes.Index(result[titleStart:], []byte("</title>")); titleEnd > 0 {
				var buf bytes.Buffer
				buf.Grow(len(result) + len(meta.Title))
				_, _ = buf.Write(result[:titleStart])
				_, _ = buf.WriteString("<title>")
				_, _ = buf.WriteString(htmlpkg.EscapeString(meta.Title))
				_, _ = buf.WriteString("</title>")
				_, _ = buf.Write(result[titleStart+titleEnd+len("</title>"):])
				result = buf.Bytes()
			}
		}
	}

	var headTags strings.Builder
	if meta.Description != "" {
		_, _ = headTags.WriteString(`<meta name="description" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.Description))
		_, _ = headTags.WriteString(`" />`)
	}
	if meta.Keywords != "" {
		_, _ = headTags.WriteString(`<meta name="keywords" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.Keywords))
		_, _ = headTags.WriteString(`" />`)
	}
	if meta.Robots != "" {
		_, _ = headTags.WriteString(`<meta name="robots" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.Robots))
		_, _ = headTags.WriteString(`" />`)
	}
	if meta.CanonicalURL != "" {
		_, _ = headTags.WriteString(`<link rel="canonical" href="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.CanonicalURL))
		_, _ = headTags.WriteString(`" />`)
	}
	if meta.Robots == "index, follow" {
		if meta.SiteName != "" {
			_, _ = headTags.WriteString(`<meta property="og:site_name" content="`)
			_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.SiteName))
			_, _ = headTags.WriteString(`" />`)
		}
		_, _ = headTags.WriteString(`<meta property="og:type" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.OGType))
		_, _ = headTags.WriteString(`" />`)
		_, _ = headTags.WriteString(`<meta property="og:locale" content="zh_CN" />`)
		_, _ = headTags.WriteString(`<meta property="og:title" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.Title))
		_, _ = headTags.WriteString(`" />`)
		_, _ = headTags.WriteString(`<meta property="og:description" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.Description))
		_, _ = headTags.WriteString(`" />`)
		if meta.CanonicalURL != "" {
			_, _ = headTags.WriteString(`<meta property="og:url" content="`)
			_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.CanonicalURL))
			_, _ = headTags.WriteString(`" />`)
		}
		if meta.OGImage != "" {
			_, _ = headTags.WriteString(`<meta property="og:image" content="`)
			_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.OGImage))
			_, _ = headTags.WriteString(`" />`)
		}
		_, _ = headTags.WriteString(`<meta name="twitter:card" content="summary" />`)
		_, _ = headTags.WriteString(`<meta name="twitter:title" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.Title))
		_, _ = headTags.WriteString(`" />`)
		_, _ = headTags.WriteString(`<meta name="twitter:description" content="`)
		_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.Description))
		_, _ = headTags.WriteString(`" />`)
		if meta.OGImage != "" {
			_, _ = headTags.WriteString(`<meta name="twitter:image" content="`)
			_, _ = headTags.WriteString(htmlpkg.EscapeString(meta.OGImage))
			_, _ = headTags.WriteString(`" />`)
		}
		if meta.JSONLD != "" {
			_, _ = headTags.WriteString(`<script type="application/ld+json" nonce="`)
			_, _ = headTags.WriteString(seoNoncePlaceholder)
			_, _ = headTags.WriteString(`">`)
			_, _ = headTags.WriteString(meta.JSONLD)
			_, _ = headTags.WriteString(`</script>`)
		}
	}

	if headTags.Len() > 0 {
		headClose := []byte("</head>")
		if idx := findHTMLTagOutsideComments(result, headClose); idx != -1 {
			var buf bytes.Buffer
			buf.Grow(len(result) + headTags.Len())
			_, _ = buf.Write(result[:idx])
			_, _ = buf.WriteString(headTags.String())
			_, _ = buf.Write(result[idx:])
			result = buf.Bytes()
		}
	}

	if meta.NoscriptHTML != "" {
		var rootMarker []byte
		idx := -1
		for _, candidate := range [][]byte{[]byte(`<div id="app"></div>`), []byte(`<div id="root"></div>`)} {
			if found := findHTMLTagOutsideComments(result, candidate); found != -1 {
				rootMarker = candidate
				idx = found
				break
			}
		}
		if idx != -1 {
			insertAt := idx + len(rootMarker)
			var buf bytes.Buffer
			buf.Grow(len(result) + len(meta.NoscriptHTML))
			_, _ = buf.Write(result[:insertAt])
			_, _ = buf.WriteString(meta.NoscriptHTML)
			_, _ = buf.Write(result[insertAt:])
			result = buf.Bytes()
		}
	}

	return result, meta.RouteKey
}

//nolint:unused // invoked by embed_on.go when built with -tags embed
func routeScopedETag(baseETag, routeKey, origin string) string {
	if baseETag == "" {
		return ""
	}
	trimmed := strings.Trim(baseETag, `"`)
	sum := sha256.Sum256([]byte(trimmed + "|" + origin + "|" + routeKey))
	return `"` + trimmed + "-" + hex.EncodeToString(sum[:4]) + `"`
}
