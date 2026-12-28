# Changelog

All notable changes to **OHLao Sub2API** (`margetrp-hub/ohlao-sub2api`) are documented in this file.

## [v0.2.33-OL.1.0] - 2026-12-28

### 同步上游 `Wei-Shaw/sub2api v0.2.33`
- **完整合入上游 `v0.2.33`**：同步网关流式心跳/首字超时/请求过滤故障转移加固、`GPT-6.3` 持久推理策略与模型解析修复、Gemini 思考档位与 8K 图片计费迁移（`254_allow_8k_image_usage.sql`）、密码重置前端 URL 白名单（`frontend_url_allowlist`）、Anthropic 思考签名自动重试与音频输入校验、支付结果页履约轮询与账单明细修复。
- **零回退保留全部 OHLao 二开能力**：保留分站多租户域名/支付/佣金/退款余额与 Wire 原生运行期依赖注入（25 处绑定 + `TestWireGen_PreservesOHLAORuntimeWiringInvariants`）、账号熔断观测与分组兜底标记、大请求体首字超时自适应缩放、UltraFast 路由与计费合约，以及 OHLao Craft UI `v1.44.3` 全站外观与 `SettingsView` 异步拆包结构。

## [v0.2.32-OL.1.22] - 2026-12-28

### OHLao Craft UI `v1.44.2` 同步、暗色黑曜石棱边 L1 流光、全链路液态玻璃与微缩侧栏版本号
- **恢复暗色黑曜石棱边冷蓝 L1 常驻流光 & 同心圆角对齐**：升级 5 个 `@ai-design-system/*@1.44.2` 依赖包（移除模糊外溢 `:after` 雾晕并修复 `UiCraftCard` 悬停内抠蒙版），同步将 `API 接入地址` `.workspace-quickbar-glow` 与 `.workspace-quickbar` 统一到 `var(--radius-panel)` 并保留冷蓝常驻流光束。
- **全链路液态玻璃 `0%–100%` 与硬编码清零**：消除 `--ios-glass-card` / `--ios-glass-strong` 双重不透明下限与 `rgba(255,255,255,0.36)` 乳白高光罩，接通全站 19 处 `UiCraftCard`、`<PearlDataTable>` 与弹窗/下拉浮层透明玻璃，修复全仓 `backdrop-filter` 前缀顺序、重置透明度 `56 → 86` 跳变、撤销未恢复玻璃参数及 `frost-gold` 侧栏渐变接缝。
- **侧栏版本号微缩与旧样式徽章/分段圆角收口**：收紧 `.pearl-brand-version` 为极细 `9.5px / 16px` 微型标并与品牌文字左齐平；修复液态玻璃分段条 `999px` 与圆角框冲突、无效 `--lg-*` 变量、`.badge` 圆角硬编码、`AccountStatusIndicator` 冲突旧类以及排行/模型广场无条件裁切。

## [v0.2.32-OL.1.21] - 2026-12-28

### 根治 Wire 重新生成覆盖分站与运行期后置注入的 P0 回归
- **将全部 25 处运行期后置注入正式纳入 Wire Provider 依赖图**：新增 `provideRuntimeWiring`（`backend/cmd/server/wire.go`）、`ProvideClaudeOAuthClient`、`ProvideOAuthService`、`ProvideSubsiteAdminHandler`、`ProvideUserPersonalAPIKeyService` 并在 `ProvideHandlers` 接入 `PersonalAPIKey`，通过 Google Wire 原生生成 `wire_gen.go`，杜绝未来合入上游或运行 `wire` 时再次覆盖丢注入。
- **全面恢复分站多租户注册、支付、计费、自营、佣金与通知链路**：恢复 `authService` / `paymentService` / `apiKeyService` / `gatewayService` / `openAIGatewayService` / `redeemService` / `announcementService` 的分站与自营服务注入、`subsiteService` 加密器/会员缓存失效/佣金自动解冻循环、独立 SMTP 与分站通知解析、`subsiteAdminHandler` 邮件与支付服务、个人 API 密钥（`uak_*`）路由与鉴权依赖、Claude OAuth TLS 指纹与 `HTTPUpstream`、主站调价与模型目录缓存联动钩子及工单孤儿附件清理循环。
- **新增 Wire 回归护栏单测**：在 `backend/cmd/server/wire_gen_test.go` 新增 `TestProvideRuntimeWiring_MinimalDependenciesNoPanic` 与 `TestWireGen_PreservesOHLAORuntimeWiringInvariants`，在 CI 中硬性守护全部关键运行期绑定。

## [v0.2.32-OL.1.20] - 2026-12-26

### OHLao Craft UI `v1.44.1` 全量升级、液态玻璃调节修复与订单徽章/同心圆角统一
- **单源令牌收口与设计系统 `v1.44.1` 升级（含 `v1.43.1` / `v1.43.2` / `v1.44.0`）**：同步 5 个 `@ai-design-system/*@1.44.1` 依赖包并接入 `tailwind-bridge.css`（同时修复 `tailwind.config.js` 重复 `borderRadius` 键导致的 ESLint 报错与圆角桥接被覆盖问题），清零下游对 `--ui-*` 的硬编码覆写，统一委托上游 `.ui-optical-surface` 光学聚光并落地 **C2 琉璃薄釉**徽章、**B2 玉瓷双边扫光**次级按钮与液态 **20 / 14 / 10 / 8 / 7px** 全同心圆角阶梯。
- **液态玻璃调节与左侧栏接缝同步修复**：降低液态玻璃过饱和放大（`--ios-sat: 1.24`）、柔化极光背景球占比并统一 `.pearl-sidebar` 为 `--ios-glass-strong`，消除浅色左侧栏青色渐变接缝；同时放宽浅色模式 `0%–100%` 雾度动态范围并透传 `data-ui-force-glass` 穿透 Windows `prefers-reduced-transparency` 降级保护，确保「清透 / 柔霜 / 冰川」与雾度滑块实时生效。
- **顶栏与订单状态徽章精细收口**：移除 `.pearl-mode-segment` 对明暗三态切换器的残留覆盖，使顶栏三态切换（`10px / 6px`）与快捷命令、通知、余额等控件严格同心齐平；将 `OrderStatusBadge.vue` 迁至 `<UiBadge>`，订单列表 `已过期 / 已完成 / 待支付 / 失败` 统一呈现 C2 琉璃薄釉与 3D 晶珠 / 空心校标环；同步修复多页实机巡检视觉缺陷（`ui audit --downstream` 1,319 文件 0 问题）。

## [v0.2.32-OL.1.19] - 2026-12-26

### OHLao Craft UI `v1.42.2` 同步、暗色分段与流光外溢修复及全站圆角统一
- **上游设计系统 `v1.42.2` 全量同步**：同步 5 个 `@ai-design-system/*@1.42.2` 依赖包，接入暗色模式 `designsDark` 词元与防塑料白边发丝高光，以及 `UiGlowBorder` 透明卡片零渗入外溢光晕遮罩（`mask-composite: exclude`）。
- **修复暗色分段刺眼白边与右侧裁切**：消除深色模式 `UiSegmentedControl` 选中态纯白顶描边；修正 `.usage-granularity` 宽度自适应，彻底解决「按天 / 按小时」切换条右侧裁切问题。
- **修复 `API 接入地址` 流光糊雾与双层外框**：全站 4 处 `UiGlowBorder`（工作台快捷栏、钱包卡、管理员账单主卡、订阅套餐卡）统一启用 `frame="flush"` 并绑定 `--ui-glow-radius: var(--radius-panel, 14px)`，消除透明液态玻璃内部灰雾与多余 18px 双层外框。
- **全站控件圆角统一与光学聚光去重**：统一顶栏胶囊、公告/账号入口、快捷栏按钮、钱包按钮、Ops 监控 8 张卡片与液态玻璃图例胶囊（`--radius-control` / `--ui-kc-chip-r`），告别「又圆又方」混搭；`spotlight.ts` 委托上游 `mountOpticalPointerGlow`（净减 73 行），`craft-motion.css` 对齐圆形多阶柔光与 `220ms/420ms` 缓动。

## [v0.2.32-OL.1.18] - 2026-12-26

### OHLao Craft UI `v1.42.1` 全量升级、全断点自适应顶栏与设置页异步拆包
- **设计系统 `v1.42.1` 升级与按需切片**：同步 5 个 `@ai-design-system/*@1.42.1` 依赖包，将全部 47 处 `/core` 导入迁移至精确 L2 子路径（`primitives` / `charts` / `kinetic` / `effects`）；`pearl.css` 拆分显式 L1 CSS 切片（`tokens + primitives + domain + micro`），默认液态霜度对齐 `86` 并支持 `aurora` 装饰层；移动端底栏新增 `v1.42.1` `.ui-bottom-nav-scrim` 渐进羽化衬底。
- **顶栏全断点自适应流式重排（零控件删减、零死空洞）**：重构 `PearlHeader` 与 `PearlAppearance` 容器查询阶梯（`1440 → 1120 → 860 → 640 → 440 → 390px`）；`<=640px` 三段明暗切换自动转为单点循环按钮，首行标题左对齐 + 天气胶囊右贴边，次行快捷命令 `flex: 1` 弹性撑满（`<=440px` 收束为居中搜索胶囊），彻底消除窄屏空洞与标题/文案截断。
- **液态玻璃光学统一与样式瘦身**：精简 `pearl-theme-liquid.css`（637 → 90 行），移除硬编码不透明卡片覆写并与 `[data-ui-design='ios']` 共用实时 `--ui-glass-tint` 霜镜通道；清理 `PearlSelect` / `PearlAnnouncementCenter` / `PearlWeatherBadge` 共 120 处硬编码 hex 为语义 token。
- **反拼贴治理与硬件微交互**：清理装饰性 UI Emoji 与非禁用态 `opacity` 文本弱化（`ui audit` 0 问题，`ui optimize` 223 → 127）；`GroupsView` / `SubsitesView` / `TicketsView`（用户&管理）/ `OpsConcurrencyCard` 迁移至 `UiBadge` 三层分级；`Toggle` 统一 `.ui-switch` 硬件按压行程；`PearlToast` 可撤销通知补 `⌘Z/Ctrl+Z` 提示；账务主卡与套餐卡接入 `hover` 触发 `UiGlowBorder`；`SubsitesView` 全局数值配置升级 `UiNumberInput`。
- **`SettingsView.vue` 按标签异步拆包**：拆分 4 个懒加载模块（`SettingsGatewayResilienceCards`、`SettingsFeaturesTab`、`SettingsEmailTab`、`SettingsAgreementTab`），主文件缩减 3,423 行，`SettingsView` 主包 raw 体积由 `382.1 KB` 降至 `304.14 KB`（`-20.4%`）。

## [v0.2.32-OL.1.17] - 2026-12-26

### 设计系统升级、动效底部导航与视觉交互修复
- **同步 OHLao Craft UI `v1.41.0`（含 `v1.40.1` / `v1.40.2` / `v1.41.0`）**：
  - 统一液态玻璃 `0%–100%`（左清透液态 → 中柔霜 → 右冰川）连续光学滑块与 rAF 零重渲染 120fps 拖拽体验。
  - 在 `PearlWorkspaceShell` 新增移动端（`<=767px`）主题自适应动效 `UiBottomNav`（管理员/用户分角色入口 + `更多` 抽屉，按当前主题自动匹配 `frosted-lens` / `spotlight` / `notch-island` / `drawer-bookmark` / `expand-pill` / `elastic-line`）。
- **修复数字切换后位置偏移（`PearlAnimatedNumber` / `PearlRollingNumber`）**：将默认水平对齐改为左对齐（`justify-self: start`，支持按需 `align` 覆盖），并在动画结束、`settle()` 或跳过动画时同步回收占位宽度，彻底修复管理员总览「今日 / 累计」消费切换回「今日」后数字右移悬空及伴随单位错位问题。
- **多项页面细节精修**：使用记录双卡改为 `42:58` 左窄右宽并提升图表高度上限至 `260px`；修复账号列表待同步黄条半行截断、用户密钥弹窗分组下拉被遮罩裁剪及横向滚动条、液态玻璃侧栏选中胶囊直角外溢，并替换 `PearlWeatherBadge` 装饰 emoji 为 Lucide 矢量图标。

## [v0.2.32-OL.1.16] - 2026-12-25

### 主站 / 分站多租户隔离、计费安全与白标收口
- **修复 `ChannelMonitorV2` 跨租户缓存污染与并发数据竞争（P0）**：`buildChannelMonitorV2CacheKey` 纳入 `RestrictGroups` 与归一化 `AllowedGroupIDs`，彻底隔离主站管理员、主站受限用户与各分站租户的监控缓存；`Matrix()` 返回浅拷贝与独立 `Items` 切片，防止请求侧分组名改写污染共享缓存或产生并发竞态。
- **修复分站用户 / 站长 / 企业团队余额充值丢失 `BalanceRechargeMultiplier`（P0）**：`PaymentService.CreateOrder` 在三轨互斥跳过 C2C 阶梯赠金/折扣时，仍通过 `calculateCreditedBalance` 按站点充值倍率折算到账额度，与结账页预览和入账口径完全一致。
- **封堵分站公开遥测与支付白标泄漏（P0/P1）**：`/api/v1/public/telemetry/overview` 与 `/stream` 在分站域名下强制返回 404（保留 `/ping` 测速），前端 `usePublicTelemetryHealth` 在分站环境下跳过轮询；`buildPaymentSubjectForContext` 在分站下单时使用分站站点名替代主站商品前后缀；`GET /api/v1/payment/config` 对分站与 B2B 账号剥离主站帮助文案、商品前后缀与阶梯赠金字段。
- **清理分站白标文案、导航与默认主题问题（P1）**：`AvailableChannelHandler` 在分站上下文改用中性通道名称；分站下游用户会员轨道名称改为中性「标准账户」并在侧栏徽章中不再误显示 `TEAM`；`PearlMembershipSummary`、`PearlUserDashboard` 及中英 i18n 清理「分站账户 / 分站赠金」外露字样；按 `subscription` / `game` 开关门控分站订阅卡、活动/签到入口与游戏中心快捷入口；分站文档与服务端 Sitemap 剔除 `membership` / `points-guide` / `affiliate-guide` 及 Cherry Studio 硬编码 `OH LAO`，路由守卫拦截分站直达 `/image`、`/video` 及未开放活动页；修复 `appearance.ts` 分站默认主题切换时未重置 `pearlDecoration`/`pearlModePreference` 且系统深浅色切换覆盖 `subsite_default_theme_mode` 的问题。

### 体验打磨、设计系统同步与流式修复
- **修复看板娘充值播报误报 `+$9.99`**：支付成功（`PaymentView` / `PaymentResultView`）与卡密余额兑换（`RedeemPanel`）显式派发精确入账金额事件供 `AITroupeMascotDock` 播报；无显式来源的被动余额跃升不再以净差值充当充值额，避免并发 API 扣费导致充 `$10` 报 `+$9.99`。
- **放缓并柔化侧栏导航图标微交互节奏**：在 `craft-motion.css`（并同步回 `design-assets`）调整 `--ui-icon-dur: 920ms`、`--ui-icon-part-dur: 760ms`、`--ui-icon-stagger: 115ms` 与 `cubic-bezier(0.4, 0, 0.2, 1)`，同时覆盖 `:hover` 与 `:focus-visible`，消除导航图标悬停动画过快发飘的观感。
- **包含前置主干变更**：同步 OHLao Craft UI `v1.39.0` / `v1.40.0`（双层光晕、12 主题合并、Liquid Glass 栏、`UiBadge` dot/compound/quiet 规范）及 `740cb99795`（客户端主动取消流不再记为上游错误）。

## [v0.2.32-OL.1.15] - 2026-12-25

### 第二批上游 API-Key 与网关核心修复全量合入（35 项上游补丁）
- **定价与计费精确性（`#9644`、`#9646`、`#8951`、`#9694`）**：
  - 支持价格目录 `alias_of` 解析并在命中后沿目标模型应用计费策略；补齐 Gemini 离线价卡（`gemini-helium`、`gemini-4-neon`、`gemini-3.5-flash-lite`）与 Antigravity 命名路由映射（完整保留本仓 `gemini-4-hydrogen` 与 `-xhigh` 思考档位支持）。
  - 修复 OpenAI 零图片响应误按生图计费问题（含主干多轮计费签名对齐 `a6a9252fb5`）；修复 Antigravity 流式累计 usage 丢失与终态 `message_delta` 同步问题。
- **流式保活、断流自动换号与错误脱敏（`#9506`、`#9549`、`#9673`、`#9691`、`#9674`、`#9403`）**：
  - Chat Completions / 组合池在首字节输出前发送 SSE 保活心跳后仍允许自动换号，上游首字节前读流中断自动切号并在耗尽时输出流内错误而非静默断流；OpenAI 兼容队列等待期主动发送 SSE 注释心跳防止代理/客户端超时断连。
  - 区分 Responses 上游传输异常为 `upstream_error`；从首字耗时（TTFT）中排除上游 `ping` 保活事件；已提交的流中失败帧同步应用错误透传规则自定义文案，不再泄露上游路由细节与请求 ID；API Key Responses 探测对官方端点省略 Codex 身份头并保留级联中转身份。
- **协议兼容、Claude/Gemini/OpenAI 稳定性与监控运维（`#9678`、`#9707`、`#9684`、`#9649`、`#9668`、`#9170`、`#9675`、`#9688`、`#9486`、`#9100`、`#9409`/`#9659`）**：
  - 修复 Anthropic 请求体改写时 64 位大整数经 `float64` 精度丢失问题；`count_tokens` 透传上游 400 明细；转发 Chat/旧版 Responses 到 Claude 时剔除历史 reasoning 防止触发 `reasoning_extraction` 拒答，并将 Anthropic `refusal` 规范映射为 `incomplete`/`content_filter`。
  - 修复 Gemini 工具 schema 清理后 `ARRAY` 缺 `items` 触发 400、Claude 5.6 默认采样参数误拒、裸 Gemini 4 XHIGH 路由到 `-xhigh`、OpenAI `usage_limit_reached` 无重置时间时立即换号且 429 兜底冷却不缩短既有长冷却、Anthropic/Bedrock/Gemini 代理抖动冷却缩短为 30s、OpenAI 手动强制探针失败释放冷却、渠道监控兼容 `/api/v3` 类版本后缀端点并将余额不足归类为 `quota_or_balance`、新建分组候选模型合并可调度账号模型及 `requestmodel` 元数据键大小写与引号文件名 `name*` 误判修复。
- **支付精度与履约追单（`#9521`、`#9609`）**：
  - 支付与分站部分退款的 1 分钱容差比较全面改用 `shopspring/decimal` 精确十进制，避免浮点边界误判及未履约订单计入对账恢复数；公开验单在 `RECHARGING` 履约期维持已支付状态，前端支付结果页在订阅订单履约完成后自动刷新有效订阅状态。

## [v0.2.32-OL.1.14] - 2026-12-25

### 后端断连续跑、价格缓存护栏、GPT-6.3 路由隔离与 OpenAI 探针防环
- **修复非流式断连续跑被错误截断**：`gateway_usage_billing.go` 中 `detachUpstreamContext` 未显式传入超时且上下文附带 `NonStreamDisconnectDrain` 时改为遵循其续跑上限（默认 `1800s`），保留 499 首字节前断连防白嫖计费能力，同时补齐 `nonstream_client_disconnect_test.go` 回归测试。
- **消除价格未命中无限负缓存增长**：`pricing_service.go` 中 `GetModelPricing` / `GetIdentifiedModelPricing` 不再缓存 `nil` 查无结果条目，并为 `resolvedFull` / `resolvedIdent` 增加 4096 条目上限，防止异常/伪造模型名长期拉高内存。
- **修复 `gpt-6.3-sol` 计费倍率与 Astra 持久模式串味**：补齐 `billing_service.go` 中 `gpt-6.3-sol` 的 `2.0×` Fast 档位倍率与 `openai_codex_models_service.go` Codex 描述符元数据；将 `openai_gateway_request_body.go`、`openai_reasoning_effort_policy.go` 及 Codex 清单中的持续模式（`persistent`）判定严格收口到 `gpt-6.3-astra`，避免 `gpt-6.3-sol` 被误判。
- **合入上游 OpenAI 账号自动刷新防死循环修复（`5e67bc6e43`）**：后端 `account_usage_service.go` 为强制探针增加 `30s` 冷却与锁隔离，前端 `AccountUsageCell.vue` 与 `AccountsView.vue` 移除自动刷新路径上的强制 `force: true`、为 `usageBatchCache` 恢复 `buildAccountUsageRefreshKey` 校验并将普通与强制批次拆分调度。

### 前端监控图表坐标修复、账务显示修正与 i18n/硬编码收口
- **修复运维账号切换趋势图 X 轴首尾裁切与刻度碰撞**：升级同步 OHLao Craft UI（`@ai-design-system/effects` / `@ai-design-system/ui`）`computeSpreadRibbonLayout` 默认边距与末尾刻度最小间距去重，首尾 X 轴标签改用 `start` / `end` 对齐，并将 `OpsSwitchRateTrendChart` SVG 标签字号由 `16px` 调整为 `12px`，消除左侧 `14:40` 裁切、与 Y 轴 `0.00` 重叠及尾部相邻时间标签撞车。
- **修复明细 TTL 替换徽章反转、大表 Excel 导出与 8K 图片计费展示**：合入 `80791199aa` 修复 `PearlUsageTable` 中 `R-1H` / `R-5m` 显示反置，合入 `8d3fac9b32` 将 `UsageView` Excel 导出改为 `type: 'buffer'` + `compression: true` 避免 V8 数组限制，合入 `3c76cb01b8` 补齐 `imageUsage.ts` 对 `8K` 计费尺寸的支持。
- **补齐运维查询模式切换与管理端订单详情操作**：在 `PearlOpsOverview` 工具栏接入 `queryMode`（`auto`/`raw`/`preagg`）下拉选择；在 `AdminOrdersView` 订单详情弹窗补齐用户 ID、订单类型、充值本金/赠送额度、完成时间与底部快捷操作按钮。
- **收敛残余中文硬编码与过期预设**：将 `PearlUsageTable`、`PearlUsageMetrics`、`UsageMetricPopover`、`PearlWorkspaceDetails`（同步切换至 `platformCatalog` 单一真源并覆盖 `ollama_cloud` / `qwen`）及 `PearlOpsOverview` 中的中文硬编码全面替换为中英 i18n 键；更新 `GPTDegradeMonitorPanel` 默认预设模型、`UseKeyModal` Gemini CLI 默认模型（`gemini-2.5-pro`）及 `docGuides.ts` 客户端数量文案。

## [v0.2.32-OL.1.13] - 2026-12-25

### GPT-6.3 Astra 持续模式清单修复与上游粘性保护合入
- **修复 `format=codex` 清单误裁 GPT-6.3 Astra 持续模式（`persistent`）**：`openai_codex_models_handler.go` 与 `gateway_handler.go` 在 `format=codex` 且未显式传入 `client_version`（如网页「使用密钥」下载 `codex-models.json`）时回落到网关当前规范版本（`CodexCanonicalClientVersion()`），完整保留 `gpt-6.3-astra` 的 `persistent` 推理档位；显式传入旧版本号（`< 0.177.0`）时仍按兼容策略剥离。
- **合入上游 PR `#9672`（`e94571549e`，`fix/openai-sticky-unsupported-side-model`）**：当 OpenAI 粘性会话中穿插辅助/侧边模型且主粘性账号不支持该模型时，本次临时溢出不清除也不覆写既有粘性绑定，避免主对话切号导致 Prompt Cache 断档。

## [v0.2.32-OL.1.12] - 2026-12-25

### 官网下载与开发文档同步至 OHLAO 助手 v3.0.0
- **官网首页下载弹窗与 `/docs/ohlao-assistant` 全量升级至 `v3.0.0`**：更新 Windows / macOS ARM64 / macOS Intel 下载包地址、实测包体积与安装指南，同步 7 栏全新架构、`ohlao guard` 高危命令拦截、跨端记忆与 MCP 插件中心及快捷键说明，并清理已退役的 DSH 文案。
- **SEO 元信息与代码风格收口**：更新 `/docs/ohlao-assistant` 服务端 SEO 标题与描述至 `v3.0.0`，合入 `usage_handler.go` / `payment_order.go` `gofmt` 与类型断言规范修复。

## [v0.2.32-OL.1.11] - 2026-12-25

### 全站交互卡顿与大表切换性能根治（前端）
- **彻底清零全局 `:has()` 样式重算炸弹与 Blink 全局 `*` 桶退化**：
  - 将 `PearlWorkspaceShell` / `PearlGameFrame` / `BackToTopButton` / `PearlAuthLayout` / `PearlDataTable` / `PearlPagination` / `PearlUsageMetrics` / `AnnouncementPopup` / `action-feedback.css` 中的高频 `:has()` 规则替换为显式状态属性或静态类，同步本地化 `styles/driver-base.css` 剔除第三方 `driver.js/dist/driver.css` 中的全树核弹规则 `:not(body):has(>.driver-active-element)`，消除全页 9,806 节点级联重算。
  - 新增构建期 PostCSS 插件 `flatten-selector-buckets.cjs`（含单测），无损按等权重分桶展开尾部 `:is(...)` 与零权重 `:where(...)` 选择器，并清理已退役非 Pearl 主题残留的 `*:hover` / `*:focus-within` 规则。
  - 移除静态历史趋势图头部常驻无限动画 `<PearlLiveBars>`、消除趋势图轴标签 `getComputedTextLength()` 同步 SVG 布局读取、为 `usePearlCraftEffects` 的 `MutationObserver` 增加 rAF 合并与噪声子树过滤、将 `HelpTooltip`/`PearlHint` 改为仅展开时挂载与监听、合并 `AccountUsageCell` 为模块级共享 `matchMedia` 监听、缩短下拉项 hover 过渡至 `80ms`、移除高频列表/粘性栏上的 `backdrop-blur-md`。
- **全站表格与监控面板无清屏 SWR + 请求取消**：
  - 为 `user/UsageView`、`admin/UsageView`、`useTableLoader`（新增 `staleWhileRevalidate` 模式并接入 `useKeyList` 与 `AccountsView`）、`GroupsView`、`UsersView`、`AuditLogView`、`AdminOrdersView`、`PearlOpsOverview` 及 10+ `<DataTable>` 调用方统一改为切筛选/翻页时保留既有数据并展示顶部刷新进度条（仅在新范围请求失败时清空防误导），补齐 `AbortController` 卸载/竞态取消、重复错误请求去重与 Tab `v-show` 保活，并将用户端 `DashboardView` 双请求合并为单次 `getDashboardSnapshotV2`。
  - 同口径 Chromium CDP 复测（`/usage` 50 行 × 31 分组 × `ios` 液态玻璃）：空闲 2s 样式重算 `121× → 0× (0ms)`，3 次分组切换重算（含 trace 开销）`8,248ms → 2,233ms (-72.9%)`，4x CPU 降频最长单帧卡顿 `5,316ms → 2,366ms (-55.5%)`，无追踪环境打开下拉 `98.8ms`、3 次切换总重算 `910ms`，悬停与滚轮锁定 60 FPS。

### 后端慢查询、复合索引与热点响应缓存
- **无锁并发复合索引迁移（`288_ohlao_perf_composite_indexes_notx.sql`）**：新增 11 条 `CREATE INDEX CONCURRENTLY` 覆盖 `usage_logs(user_id, group_id, created_at DESC, id DESC)`、`channel_monitor_v2` 延迟直方图、`payment_orders`、`redeem_codes`、`api_keys`、`ops_error_logs` 与 `usage_analytics_hourly` 高频筛选路径，并无锁清理 4 条冗余旧索引。
- **单飞缓存与并行聚合**：为用户端 `/api/v1/usage/*` 统计/趋势/模型/快照与公开监控 `channel_monitor_v2` 增加 20s 内存单飞缓存（带写变更失效与上限淘汰），`DashboardSnapshotV2` 内部多维查询改为 `errgroup` 并行；修复管理端 `ops_snapshot_v2` 相对时间窗缓存键 30s 对齐与 `dashboard_query_cache` 漏传 `model` 筛选问题，为批次查询接口补齐上限保护与日期键隔离。
- **消除多余全表扫描与参数上限风险**：普通用户 `/api/v1/usage` 列表跳过无关 `loadAccounts` JSONB 回填；合并 `api_keys` 双 `COUNT(*)`、`GetAccountUsageStats` 二次扫描、`GetOpenAITokenStats` 双 CTE 扫描（改为单次 `COUNT(*) OVER()`）及 `api_key_repo` 附加列查询；将 `user_repo` 站长角色筛选与 `payment_order` 分站过滤改为 SQL 谓词下推消除 `IDIn(...)` 参数溢出风险，补齐全部 12 个平台用量排序白名单、LIKE 通配符转义与 `loadErrorDetails` 90 分钟窗口边界。

### 组件封装、硬编码收敛与同步合入
- **父子组件属性透传与重复代码收敛**：为 `Input`/`TextArea`/`SearchInput` 补齐 `inheritAttrs: false` 与原生控件 `$attrs` 透传，补齐 `ConfirmDialog`/`ToggleSwitch` 缺失属性透传与 `ExportProgressDialog` 进度条宽度过渡；统一 `AnnouncementPopup`/`PearlOrderHistoryTable`/`PearlOpsOverview` 使用公共组件包装；抽离共用 `resolveCanonicalOrigin` 与 `PALETTE_DITHER_COLOR`，清理 `PearlAuthPlatforms` 写死时区及表格/提示组件硬编码中文标签并补齐中英 i18n。
- **同步合入主干变更**：包含 OHLao Craft UI 升级至 `v1.38.1`（`a53279a915`）与 Caddy 日志敏感 Header 脱敏规则（`a9680a320f`）。

## [v0.2.32-OL.1.10] - 2026-12-25

### 运维监控面板布局修复
- **消除运维监控信号卡片中部大块空白断层**：将 `OpsConcurrencyCard` 三个标签页列表容器（用户 / 平台分组 / 账号）改为自适应剩余高度的内部滚动容器（`flex-1` + `absolute inset-0 overflow-y-auto`），避免平台数增长（如接入 MiniMax 后增至 8 项）撑高整行并拖出右侧图表空白；同步移除 `OpsSwitchRateTrendChart` 与 `OpsErrorTrendChart` 的 `justify-between` 拉伸分布，优化 `OpsThroughputTrendChart` 与图例间距，在 `1920px` 至 `390px` 全视口保持卡片齐高与零横向溢出。

### 彻底移除 `chart.js` / `vue-chartjs` 与全仓冗余清理
- **全站图表统一收口至 OHLao Craft UI（移除 `175.9 kB` `vendor-chart` chunk）**：将 `AccountStatsModal` 折线趋势图迁移至 `UiTrendChart`，将 `ModelDistributionChart` 与 `EndpointDistributionChart` 环形分布图迁移至 `UiKineticRing`；同步删除 `frontend/src/ui/pearl/lib/chartCraft.ts`（306 行）、`vite.config.ts` 中 `vendor-chart` 分包规则、死测试 mock，并卸载 `chart.js` 与 `vue-chartjs` 依赖。
- **Pearl CSS 与内嵌应用死代码清理**：清理 9 份 Pearl CSS 样式表中约 760 行无引用死规则与 `usePearlCraftEffects.ts` 失效选择器，删除 `apps/studio` 2 份已失效残留文件（`translations.js` 与 `studioAdmin.jsx`，共 365 行），全仓净减约 1,200 行冗余代码。

### 设计系统同步（已合入主干）
- **同步 OHLao Craft UI `v1.37.0` – `v1.37.1`**：接入 6 项新版质感控件，清理剩余 CSS `cubic-bezier` 字面量，并折叠 1,844 处浅/深色灰阶 Token 对。

## [v0.2.32-OL.1.9] - 2026-12-25

### 设计库 v1.36.1 微交互与硬件级触感控件全面接入
- **侧栏与公告中心部件级图标微交互**：在 `PearlNavigation` 与 `PearlAnnouncementCenter` 接入 `@ai-design-system/ui/core` 的 `UiIcon` 部件级 SVG 微交互（覆盖钱包、网格、钥匙、柱状图、层级、星芒、卡面、小票、波形、日历、用户组、工单、齿轮、盾牌、服务器、文件夹、铃铛、书页、搜索放大镜等），未覆盖与自定义图标挂载 `data-motion` 整图标动效兜底，补齐 `:focus-visible` 触发与按压回弹，并严格遵循 `prefers-reduced-motion`。
- **修复 `ios`（液态玻璃）主题侧栏激活胶囊左竖线瑕疵**：在 `style-layouts.css` 隐藏 `[data-ui-design='ios'] .pearl-nav-item[aria-current='page']::before`，消除左侧 2px 竖线切入圆角胶囊弧边的问题；同步为公告中心未读红点启用 `data-pop="true"` 弹跳反馈。
- **硬件级触感控件升级（v1.35）**：
  - **`Toggle` / `ToggleSwitch`**：升级为凹槽导轨 + `I`/`○` 刻字 + 弹性陶瓷滑块（保持 `<button role="switch">` 兼容契约）。
  - **`UiPinInput`**：升级邮箱验证（`EmailVerifyView`）、登录 2FA（`PearlTotpDialog`）与敏感操作二次验证（`TotpStepUpDialog`）为 6 格陶瓷 OTP 输入框（`3 — 3` 分隔、剪贴板整串粘贴、输完波浪动画、错误抖动）。
  - **`UiSegmentedControl`**：在活动中心、使用记录（日/时粒度与请求/错误 Tab）、渠道监控视图切换及充值页顶部切换条落地凹槽托盘 + 弹簧滑块分段器。
- **日常微反馈与标签输入**：支付结果（`PearlPaymentState`）与兑换成功（`RedeemPanel`）接入 `UiSuccessCheck` 描边对勾，兑换失败触发 `ui-shake` + `ui-error-enter`；密钥表、密钥详情、接入配置代码块、API 端点与邀请返利复制统一启用 `ui-copy` 弹簧描边对勾；后台邮箱后缀白名单升级为 `UiTagsInput`（实时计数胶囊、弹性标签与 Backspace 二次删除确认）。

## [v0.2.32-OL.1.8] - 2026-12-24

### 设计系统与全站语义 Token 升级
- **升级 OHLao Craft UI 至 `v1.36.1`**（含离线 `.tgz` 同步与 12+ 主题包切换规格对齐），将 3,000+ 硬编码 Tailwind/CSS 颜色、动效与圆角/层级字面量迁移至 `--ui-*` 语义 Token，使 13 套主题包在浅色与深色模式下保持一致。
- **修复暗色模式与层叠回归**：修复 20 个组件/视图中 54 处 `hover:`/`focus:` 前缀误吞基础态 `dark:*` 类的回归（覆盖 `KeysView`、`GroupsView`、账号编辑弹窗、代理与设置页等），恢复登录弹窗遮罩与液态玻璃顶栏 `z-index` 层级关系。

### SEO 与工程质量收敛
- **API / 镜像子域防索引**：对 `api`/`fast`/`cn`/`cf` 子域返回 `X-Robots-Tag: noindex, nofollow`，`robots.txt` 禁止抓取 `/v1` 与 `/logout`，规范 `sitemap.xml` 与主域 canonical。
- **安全与 CI 收口**：升级前端 `axios` 修复 `GHSA-6746-99mh-37fc`，补齐 `check-sensitive` 规范域白名单，修复 2 组前端 Vitest 断言与后端 `golangci-lint` 全部告警。

## [v0.2.30-OL.1.11] - 2026-12-20

### API 密钥表格热修复
- **修复「最近活动」与「并发 / 额度」紧缩列溢出遮挡**：移除 `width: 1%` 单元格内 `display: grid; min-width: 0` 导致列宽退化为表头宽度的 intrinsic sizing 缺陷，改为 `display: flex; width: max-content`，彻底解决 `+ 加白` 按钮被相邻「用量」列遮挡及 `并发 0 / 不限` 折行问题。

## [v0.2.30-OL.1.10] - 2026-12-20

### API 密钥体验升级：弹窗倍率补齐与 7 列黄金信息密度
- **修复新建/编辑密钥弹窗分组选择框缺失倍率显示**：补传 `:rate` 与 `:user-rate` 至 `<PearlGroupBadge>`，选中分组后直接显示倍率与专属折扣划线价，并在右侧补充高峰加价时段及生图/视频独立倍率提示芯片。
- **默认展示「最近活动」列（相对时间 + 来源 IP + 一键加白）**：置于分组与用量之间，展示相对调用时间（悬停看精确时间戳）与最近来源 IP；对于尚未加入白名单的有效来源 IP，提供 **`+ 加白`** 一键按钮，点击即可乐观更新加入该密钥 IP 白名单，瞬间消除黄色风险徽章。
- **充实分组列并消除截断与留白**：放宽分组徽章最大宽度，完整显示较长分组名称；仅在有配置时于分组下方紧凑透出高峰倍率时段、自动备选组、非默认粘性模式及有效期倒计时（≤7 天标黄、过期标红）。
- **并发 / 额度单行利落排版**：修复 `并发 0 / 不限` 意外折行问题，优化宽屏 7 列均衡分配。

## [v0.2.30-OL.1.9] - 2026-12-20

### 安全增强：API 密钥默认白名单 IP 守卫与风险预警
- **创建密钥默认强制填写 IP 白名单**：将 `IP 白名单` 从次级标签页前移至基础配置主表单，默认必填，内置 IPv4 / IPv6 / CIDR 即时格式校验（支持换行、逗号、分号分隔）与「一键填入当前 IP」快捷按钮。
- **显式风险确认豁免**：提供「我已知晓风险，暂不设置白名单 IP（允许任意 IP 使用此密钥）」复选框；勾选后允许留空提交，并在表单内弹出醒目的**黄色安全风险提示框**。
- **列表与详情页标黄提示**：密钥列表与侧边详情面板中，未配置白名单 IP 的密钥统一展示**黄色 `未限 IP · 风险` 警示徽章**（点击可直达编辑补配），已配置密钥展示 `IP 白名单 (N)` 防护徽章。

### 界面交互修复：全站下拉菜单防裁切与密钥表格紧凑排版
- **根治表格/工具栏下拉菜单被粘性单元格遮挡与裁切**：新增 `<FloatingMenu>`（基于 `<Teleport to="body">` + `position: fixed` 视口边界自动翻转与水平防溢出），移除 `style-layouts.css` 中 `liquid-glass` / `ios` 卡片与表格外框上的 `contain: layout` 堆叠上下文陷阱，并为 `PearlDataTable` 展开行粘性列补齐 `z-index` 护栏。
- **全站 10 处下拉与悬浮层统一迁移**：涵盖用户密钥行 `...` 菜单与列设置、分站用户行菜单、管理端用户筛选/列设置/用量排序表头菜单与平台用量悬浮拆解、代理右键复制菜单、分组列设置、账号自动刷新菜单、订阅列设置、以及用户端/管理端使用记录列设置。
- **消除 API 密钥表格无意义大块留白**：移除 `KeysView` 固定百分比列宽（`22% / 19% / 22% / 16%`），改用内容自适应紧凑列宽，桌面端无需横向滚动即可完整显示 `接入配置` / `停用` / `...` 操作按钮。

### 发布工程化
- **GitHub Release 自动生成清晰更新日志**：升级 `.github/workflows/release.yml`，发布时按 `CHANGELOG.md` 对应版本段落 → 完整 Annotated Tag 说明 → 自动汇总提交记录与 Compare 链接三级兜底，杜绝空 Release 说明。

## [v0.2.30-OL.1.8] - 2026-12-20

### 首页体验优化
- **恢复丝滑的鼠标滚轮/触控板整屏章节切页**：重构 `useHomePaging.ts`，采用即时响应的缓出曲线（`320–540ms`）与触控板惯性尾波识别，彻底消除旧版 `1050ms` 死锁感与半屏漂移；`PublicHomeFilm.vue` 为视频加载增加 `220ms` 防抖，避免翻页途中触发 MP4 解码掉帧。
- **设计系统同步**：升级 `@ai-design-system/*` 至 `1.25.0`。

## [v0.2.30-OL.1.7] - 2026-12-20

### 渠道监控与页面流畅度修复
- **修复 `/monitor` 卡片视图空白与 TDZ 异常**：修复 `useMonitorData.ts` 在 `cards` 视图跳过矩阵拉取及 `ChannelStatusCardsView.vue` `isGuestView` 初始化顺序问题，恢复 27 个实时渠道卡片展示与顶栏操作停靠，修正已登录态空状态 CTA 跳转路径至 `/model-plaza`。
- **消除页面切换白闪与 iOS 主题卡顿**：移除 `ios` 主题逐卡片 `backdrop-filter: blur(20px)` 合成风暴、`pearl.css` 双重路由过渡、`pageMotion.ts` 切页白光扫过与 `paper-grid.css` SVG `feTurbulence` 滤镜，优化 `usePearlCraftEffects.ts` 为 `rAF` 合批监听。

## [v0.2.30-OL.1.6] - 2026-12-20

### 全站心智摩擦消除（Batch A + Batch B）
- **用户漏斗与工作区**：API 密钥行操作渐进式披露、创建后直接 Toast 提供复制/一键配置终端、乐观更新与可撤销切换、指令面板直达兑换与表单自动聚焦。
- **团队、分站与内嵌应用**：统一 AI 创作台（`/studio/`）、薅乐马（`/game/`）与分站管理端顶栏风格及交互反馈，补齐批量编辑、导入与移动端适配细节。

## [v0.2.30-OL.1.5] - 2026-12-19

### 上游 `v0.2.30` 对齐、审计加固与 9 标准 Pearl UI 升级
- **对齐上游 `Wei-Shaw/sub2api v0.2.30` 核心调度与粘性会话逻辑**，清零核心调度层与倍率逻辑的漂移。
- **安全与计费加固**：完成迁移 286、用户级分站费率数据库错误透传修复、积分消费累计单元测试与 lint 清障，以及全站 Pearl UI 9 项设计标准升级。

## [v0.2.29-OL.1.23] - 2026-12-17

基于上游 `Wei-Shaw/sub2api` `v0.2.29`，本版本聚合了自 `v0.2.29-OL.1.3` 以来的 20 个迭代（`OL.1.4` – `OL.1.23`），涵盖设计系统升级、公共门户与文档重构、控制台交互收口、双内嵌应用深度集成以及网关/安全/计费加固。

### 设计系统与 4 套结构化主题
- **升级 `AI-Design-System` 至 `v1.23.0`**（含离线 `.tgz` 同步至 `frontend/vendor/` 与 `apps/haolema/vendor/`），外观看板收敛为零标签单屏布局，默认主题切换为 **`温润纸墨`（`paper / astryx`）**（旧版默认 `frost` 会话自动平滑迁移一次），顶栏统一提供 `[🎨] + [浅色 | 深色 | 跟随系统]` 三态切换。
- **4 套真正结构/材质差异化的精选主题** + **6 颗独立点缀色** + **3 字体 / 4 字号 / 2 密度**：
  - **温润纸墨（`paper`）**：宣纸微纤维底纹、衬线展示标题、朱印压感主按钮。
  - **液态玻璃（`liquid`）**：极光渐变底幕、磨砂半透明悬浮侧栏与胶囊顶栏（`backdrop-filter: blur`）、`20px` 大圆角卡片与 `999px` 胶囊控件。
  - **黑金奢曜（`frost-gold`）**：浅色模式下预览仍锁定深邃曜石黑 + 24K 鎏金，点击自动切入深色模式；斜向拉丝底纹、碳黑玻璃卡片与 `1px` 鎏金棱线。
  - **极简工程（`ink`）**：`24px` 工程坐标网格、`3–4px` 锐角零阴影、高反差反色激活导航项与等宽大写标签。
- 为 4 套主题绘制差异化微缩界面预览（`data-pack` 材质纹理与材质副标签），并将下方 6 颗色点明确标注为 `点缀色` / `Accent`。

### 公共门户、模型广场与文档（`/catalog`、`/docs`、`/image`、`/video`）
- **统一 Quiet-Luxury Editorial 公共外壳与无刷新 SPA 路由**：将模型广场、AI 生图、AI 视频收编至持久化 `PublicSiteLayout` 内部切页（修复 Vue 3.5 `KeepAlive` 失活报错并新增 Pinia 模型广场缓存）。
- **公共顶栏按钮化**：居中导航收进带描边的分段胶囊容器（`.oh-site-nav`），当前页显示抬升胶囊 + 朱砂红状态圆点；已登录态 `控制台` 升级为实心主按钮 `控制台 ↗`，未登录态 `登录` 为描边按钮。
- **文档中心（`/docs`）重构**：放宽至 `1680px` 三栏布局（左侧目录 / 正文 / 右侧吸顶 TOC），新增顶部 8 分类按钮栏、表格内联代码胶囊渲染，以及桌面端、手机端与 Agent/CLI 接入指引扩展。
- **模型广场（`/catalog`）紧凑升级**：新增官方价对比折扣价列表视图；头部收窄并内联「价格与计费说明」，倍率与搜索框合并为统一筛选卡片。
- **分站首页与主题工坊**：重新设计分站白标首页并开放分站站长默认主题设置。

### 控制台信息架构与单页中心
- **顶栏操作吸顶收口**：移除冗余 `工作空间 >` 面包屑前缀，将用户端与管理端所有页面操作按钮统一收拢至顶部导航栏；公告弹窗加宽并去重展示形式。
- **用户侧栏高频重排**：前五项固定为 `充值/兑换 → 个人总览 → API 密钥 → 使用记录 → 模型中心`，修复侧栏会员等级徽章裁切，统一桌面/移动侧栏与 `/profile` 用户头像展示。
- **大一统「充值/兑换」（`/purchase`）**：合并原 `充值/订阅`、`在线充值（备用）`、`兑换` 为单一侧栏入口，页内顶部 4 按钮统一切换（备用充值新窗口打开外部页）。
- **大一统单页 4 Tab「活动中心」（`/activities`）**：合并 `每日签到`、`薅乐马中心`、`邀请返利`、`返现记录` 为单一顶层侧栏入口，页内 4 Tab 切换（保留旧路由直达并保持侧栏高亮）；将每日签到从 `/profile` 迁入活动中心，并均衡 `/profile`、`/redeem`、`/team` 布局。

### 双内嵌应用深度集成（`AI 创作台` & `OH! 薅乐马`）
- **「薅乐马」（`/game/`）瘦身与联动**：嵌入态（`?embed=1`）隐藏重复的 `OH! 薅乐马` 品牌头；点击积分入口不再弹出重复签到抽屉，而是通过 `postMessage` 切回宿主「每日签到」Tab；实时同步宿主计算 CSS 变量至 `--hlm-*` 并补传鉴权 token。
- **「AI 创作台」（`/studio/`）瘦身、主题同步与 SSO 防回跳**：
  - 修复网关代理模式下刷新 iframe 或点击全屏 `↗` 打开新标签页时因 `sessionStorage` 为空而跳回 `/studio/login.html` 的问题：自动使用同源 `localStorage.auth_token` 调 `/studio-api/auth/embedded` 换取网关会话；嵌入态未登录时改为通知宿主提示重试，不再在 iframe 内套娃跳转登录页。
  - 嵌入态隐藏重复的品牌/返回、主题切换、语言切换、充值、管理与退出控件，仅保留核心创作工作流；首帧即同步宿主计算 CSS 变量（`--studio-*` / `--ias-*`）与中英文语言。
- 嵌入式静态资源（主前端、`dist/studio`、`dist/game`）统一执行 level-9 `.gz` 预压缩，并确保生产包不包含 `studio/admin.html`。

### 网关、缓存、安全与计费加固
- **Prompt 缓存与流式修复（包 A）**，提升上游缓存命中与流式稳定性。
- **客户端快捷接入与粘性路由**：API 密钥页新增 `ohlao://connect` 与 `magpie://import` 一键动作；支持显式 `sticky_mode`（`session` / `turn` / `off`）与高倍率回退确认。
- **网关容错与安全加固**：
  - 新增 Base URL `/v1` 路径别名容错中间件、P0 JSON 深度 DoS 防护与 P1 Anthropic usage 净化。
  - 加固 `urlvalidator` SSRF 校验（含内容审核配置拒绝回环/私网地址）、分站 `tls-ask` `EdgeSecret` 严格校验、OPS WebSocket/快照与在途缓存上限。
  - 早期 Chat Completions `400` 错误补齐 OPS 日志 `model` 字段归因。
- **媒体计费、退款追偿与分站隔离**：
  - 修复通配 `*` 价卡、生图/视频独立倍率与 `Seedance` 异步视频倍率透传及结算一致性；拦截分站下级调用未闭环的 `OpenAI Live`。
  - 修复退款跨用户冻结佣金扣抵错改他人 `reversed_amount` 及重试重复扣款问题；完善自营分站最低倍率下限、服务费叠加与纯卡密分站返佣守门。
  - 强制分站域名下 `/model-plaza` 视图隔离，禁止主站编辑/绑定自营分组；修复 `self_operated_funding_mode` SQL 拼写错误。

## [v0.2.29-OL.1.3] - 2026-12-15

- 对齐分站媒体计费与佣金解冻逻辑，并完成首个 `v0.2.29` 分支多平台自动化 Release（含 `linux/darwin/windows` 归档与 GHCR 镜像）。
