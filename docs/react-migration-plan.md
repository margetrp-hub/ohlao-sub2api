# ohlao-sub2api 前端 React 19 渐进替换方案

> 状态：方案稿（draft），未实施。本文只新增方案文件，不改现有 Vue 代码、不改线上文案、不部署。
> 基线：`margetrp-hub/ohlao-sub2api` main @ `92e51a580a34e195737cb877d26ce317674a7133`（2026-12-26，Craft UI v1.44.1 / 上游 v0.2.32 线）。
> 定版约束（用户）：另起目录渐进替换 Vue 3；薄封装上游 API；严禁直接改线上文案；统一 CI 发布；生产由用户自己部署，有真实客户在用。

---

## 0. 结论先行

1. **不重写、不原地改**：新建顶层 `frontend-react/`，与现有 `frontend/`（Vue 3.5）长期并存。Vue 继续承接全部线上流量，直到某条路由在 React 侧验收通过才逐条切换；任何时刻可按路由回滚到 Vue。
2. **切换单位是「路由」，不是「应用」**：后端 Go 服务按路径决定吐 Vue 的 `index.html` 还是 React 的 `index.html`（见 §5）。两套 SPA 共用同一域名、同一 `/api/v1`、同一套 localStorage 登录态，客户无感、无需重新登录。
3. **API 只经一层薄封装**：React 侧禁止页面组件直接 `fetch/axios` 拼 URL；全部经 `src/api/` 的 transport + domain 两层（见 §4）。上游 Wei-Shaw/sub2api 改字段/改路径时，只改适配层一处，并由契约测试兜底。
4. **文案零改动原则**：React 页面复用现有 i18n 词条（zh/en）与现有线上文案原文，迁移 PR 只搬运不润色；文案变更走独立 PR、独立审批，与迁移解耦。
5. **发布走现有统一 CI**：不另建发布通道。React 构建产物与 Vue 产物一起进同一个 Go 二进制 / 同一个 Docker 镜像 / 同一个 `v*` tag release（见 §6），用户照旧自己部署。

---

## 1. 现状盘点（实查，2026-12-28）

### 1.1 仓库与前端结构

| 项 | 现状 |
|---|---|
| 仓库 | `margetrp-hub/ohlao-sub2api`，Wei-Shaw/sub2api maintained fork |
| 后端 | Go（CI 校验 `go1.27.5`，`backend/go.mod`），Gin，前端产物 `//go:embed all:dist` 嵌入单二进制（`backend/internal/web/embed_on.go`，build tag `embed`） |
| 前端 | `frontend/`：Vue `^3.5.43` + vue-router `^4.2.5` + Pinia `^2.1.7` + vue-i18n `^11.4.25` + Vite `^5.0.10` + Tailwind `^3.4.0` + axios `^1.23.0`，pnpm 9 / Node 24 |
| 设计系统 | `@ai-design-system/{ui,styles,tokens,effects}` 以 `file:./vendor/*.tgz`（1.44.1）vendored 进 `frontend/vendor/`，pnpm overrides 锁定 |
| 构建产物 | `frontend/vite.config.ts` 的 `build.outDir = ../backend/internal/web/dist`，`emptyOutDir: true`；另有 `apps/studio`、`apps/haolema` 两个独立嵌入式 SPA 构建后拷入 `dist/studio`、`dist/game` |
| 入口 | `frontend/src/main.ts`（Pinia → 注入配置 `initFromInjectedConfig()` → i18n → router → mount）；另有 `public-entry.ts`、`auth-style.css` / `shared-style.css` 分包样式 |
| 静态服务 | Go `FrontendServer.Middleware()`：跳过 API 路由、SEO（robots/sitemap）、`data/public` 本地 override、`/assets/*` 缺失返回 404+no-store、其余路径回退 `index.html` 并注入公开设置（site_name/logo 等）+ CSP nonce 占位 `__CSP_NONCE_VALUE__` |

`frontend/src/` 目录：`api/`、`components/`（account/admin/auth/channels/charts/common/connection/icons/keys/layout/modelPlaza/payment/subsite/theme/tickets/user + 验证码组件）、`composables/`、`constants/`、`features/`（channel-monitor-v2、prompt-audit）、`i18n/`（locales: zh、en）、`router/`、`stores/`、`styles/`、`theme/`、`types/`、`ui/`（pearl、public）、`utils/`、`views/`。

### 1.2 路由 / 页面清单

`frontend/src/router/index.ts` 共约 **97 条 path 记录**（含 alias/redirect/守卫跳转），全部懒加载。分组如下：

- **Setup**：`/setup`
- **公开**：`/`（alias `/home`）、`/docs`、`/docs/:slug`、`/image`、`/video`、`/key-usage`、`/legal/:documentId`、`/model-plaza`（alias `/catalog`；`/models` 重定向到 `/catalog`，因 `/models` 属 API 网关）
- **Auth**：`/login`、`/register`、`/email-verify`、`/forgot-password`、`/reset-password`、`/auth/callback`、`/auth/linuxdo/callback`、`/auth/wechat/callback`、`/auth/wechat/payment/callback`、`/auth/dingtalk/callback`、`/auth/dingtalk/email-completion`、`/auth/oidc/callback`
- **用户**：`/dashboard`、`/keys`、`/keys/connect`、`/batch-image`、`/usage`、`/redeem`、`/affiliate`、`/affiliate/rebates`、`/studio`、`/activities`、`/activities/checkin`、`/activities/game`、`/subsite-apply`、`/subsite-admin/*`（overview/site/channels/users/finance/support）、`/tickets`、`/ip-whitelist`、`/team`、`/available-channels`、`/settings/mcp`、`/oauth/mcp/authorize`、`/profile`、`/subscriptions`、`/purchase`、`/orders`、`/payment/qrcode`、`/payment/result`、`/payment/stripe`、`/payment/airwallex`、`/payment/stripe-popup`、`/custom/:id`，及渠道状态 `/monitor`、`/monitor/cards` 等
- **Admin**：`/admin`、`/admin/dashboard`、`/admin/ops`、`/admin/audit-logs`、`/admin/users`、`/admin/groups`、`/admin/channels`、`/admin/channels/pricing`、`/admin/channels/monitor`、`/admin/subscriptions`、`/admin/accounts`、`/admin/account-health`、`/admin/plugins`、`/admin/announcements`、`/admin/proxies`、`/admin/redeem`、`/admin/promo-codes`、`/admin/settings`、`/admin/risk-control`、`/admin/prompt-audit`、`/admin/usage`、`/admin/affiliates`（+invites/rebates/transfers）、`/admin/subsites`、`/admin/tickets`、`/admin/teams`、`/admin/orders`（+dashboard/plans）
- **兜底**：`/:pathMatch(.*)*` → NotFound

路由守卫承担的横切逻辑（迁移时必须等价复刻，不能丢）：登录/管理员权限、setup 未完成重定向（`setupRedirect.ts`）、simple mode 隐藏路由、feature flags / 受限路由规则（`utils/featureFlags`，含 channel-monitor v1/v2 模式）、batch-image 与 subsite workspace 访问检查、admin compliance、页面标题（`title.ts` / `titleKey`）、导航 loading 与 link-intent 预取。

视图文件规模：`views/admin/` 约 21 个 View + affiliates/ops/orders/settings 子目录；`views/user/` 约 30 个 View；`views/auth/` 约 13 个 View；另有 Home/KeyUsage/ModelPlaza/NotFound 及 `ui/public/` 公开页。

### 1.3 API 调用方式（现状即薄封装雏形）

- 统一客户端 `frontend/src/api/client.ts`：单个 axios 实例，`baseURL = getAPIBaseURL()`（`api/url.ts`，默认 `/api/v1`，可由 `VITE_API_BASE_URL` 覆盖），`withCredentials: true`，30s 超时。
- 请求拦截：localStorage `auth_token` → `Authorization: Bearer`；`Accept-Language` = 当前 locale；GET 自动带 `timezone` 参数；admin/user UI 请求打标记头（`adminUIRequest.ts`）。
- 响应拦截：解包 `{code, message, data}` 信封（`code===0` 取 `data`）；错误归一化为 `{status, code, message, reason, metadata, response:{...detail}}`；401 且有 `refresh_token` 时走 `tokenRefresh.ts` 刷新并重试一次（auth 端点除外、会话变更保护）；特殊码：ops 监控禁用 404、admin compliance 423、Retry-After 解析、取消请求透传。
- 领域模块：`api/` 下约 35 个文件（auth/keys/usage/user/payment/subscriptions/groups/channels/redeem/totp/passkey/announcements/tickets/teams/mcp/lottery/points/membership/modelPlaza/batchImage/channelMonitor(V2)/affiliateRecords/personalKeys/subsite*/setup/codex/publicTelemetry…）+ `api/admin/` 约 43 个文件（accounts/users/groups/channels/ops/settings/payment/usage/riskControl/backup/plugins/…）+ `api/user/` 子目录；`api/index.ts` 统一导出。
- 状态：Pinia stores（auth/app/adminSettings/adminCompliance/announcements/payment/subscriptions/userDashboard/onboarding）；auth store 持久化键：`auth_token`、`auth_user`、`refresh_token`、`token_expires_at`、`pending_auth_session`（及 studio session 键），含自动刷新/轮询。
- 类型：`src/types/`（index/payment/openaiReferrals/global.d.ts）。

**关键判断**：现有 API 层已经是「单客户端 + 领域模块」的薄封装形态，React 侧应**平移这套契约**（信封、错误形状、刷新语义、存储键名），而不是重新设计一套。页面组件在 Vue 侧基本不直连 axios，迁移时保持这一纪律即可把上游变更面压到最小。

### 1.4 构建与 CI（现状）

- `frontend/package.json` scripts：`build = pnpm run check:i18n && vue-tsc -b && vite build`；`lint:check`、`typecheck`、`test:run`（vitest）。
- 根 `Makefile`：`build-frontend`、`test-frontend`（lint + typecheck + `test-frontend-critical` 一组约 30 个关键 vitest，含 i18n 完整性、api client、tokenRefresh、keys、payment、channel status、settings 等）。
- `.github/workflows/backend-ci.yml`（push/PR）：shell 部署脚本检查、Go unit+integration、**frontend job**（pnpm 9 / Node 24，`pnpm install --frozen-lockfile` → `make test-frontend`）、golangci-lint、release-helpers。
- `.github/workflows/release.yml`（`v*` tag / 手动 dispatch，支持 simple/dry-run）：prepare（解析 tag/版本/矩阵）→ **build-frontend**（构建 Vue + studio/haolema，上传 `frontend-dist` artifact）→ build-binaries（矩阵交叉编译，embed dist）→ 镜像/Release 发布。另有 `security-scan.yml`、`sensitive-check.yml`、`upstream-watch.yml`。
- `Dockerfile` 多阶段：node:24-alpine 构建 frontend（pnpm 9，frozen lockfile；注意 `docs/legal/*.md?raw` 被 LegalDocumentView 构建期 import，镜像里需拷 `docs/legal/`）+ studio/haolema → golang:1.27.5-alpine 交叉编译 embed → alpine 运行镜像。

---

## 2. 目标与非目标

**目标**

- React 19 新前端可独立开发、独立构建、按路由灰度接管，最终全量替换 Vue 后删除 `frontend/`。
- 上游同步成本不升反降：上游改 API 时只动适配层；上游改 Vue 页面时不再需要把 UI 改动手工合并进 fork（React 页面是 fork 自有资产）。
- 客户体验连续：同域名、同登录态、同文案、同视觉语言（OHLao Craft UI / AI-Design-System token）。

**非目标（本方案不做）**

- 不改后端 API 契约、不改 Go 路由语义（§5 的静态分发开关是唯一后端改动，且默认关、行为等价）。
- 不改线上文案、不借迁移做信息架构重排/功能增删。
- 不引入 SSR/Next.js：现有形态是 Go embed 的纯 SPA + 注入配置，React 侧保持纯 SPA（Vite），避免新增运行时与部署面。
- 不动 `apps/studio`、`apps/haolema` 两个已独立的嵌入式应用。

---

## 3. 另起目录方案：`frontend-react/`

### 3.1 目录布局

```
frontend-react/
  package.json            # 独立依赖与 lockfile，与 frontend/ 互不影响
  pnpm-lock.yaml
  vite.config.ts          # outDir 见 §5.2；base 与资产路径与 Vue 侧隔离
  tsconfig.json
  index.html              # 与 Vue 同等支持后端注入（公开设置 / CSP nonce / branding）
  public/
  src/
    main.tsx              # 挂载、注入配置读取、i18n、router（对应 Vue main.ts 顺序）
    app/                  # App shell、layout、路由表、守卫（等价复刻 §1.2 横切逻辑）
    api/
      transport.ts        # 唯一 HTTP 出口：信封解包、错误归一化、401 刷新、标记头、timezone/locale
      url.ts              # 平移 api/url.ts 语义（/api/v1 默认、VITE_API_BASE_URL）
      tokenRefresh.ts     # 平移刷新语义与存储键
      domains/            # 按领域拆：auth.ts keys.ts usage.ts payment.ts admin/*.ts …
      contracts/          # 上游 DTO 类型 + zod（或手写）运行时校验 + 适配映射（见 §4）
    stores/               # zustand（或等价轻量 store）：auth/app/settings…
    i18n/                 # 复用现有 zh/en 词条源（见 §3.3）
    components/           # 通用组件（对齐 Craft UI token，不复制 Vue 组件实现）
    features/             # 按页面域组织：dashboard/ keys/ usage/ admin-accounts/ …
    styles/               # token 引入、全局样式（与 Vue 侧同源 token，类名前缀隔离）
    types/
    __tests__/
```

### 3.2 技术选型（建议，待用户拍板）

| 维度 | 建议 | 理由 |
|---|---|---|
| 框架 | React 19 + TypeScript + Vite（与 Vue 侧同为 Vite，构建心智一致） | 用户定版 React 19；Vite 与现有 CI/Docker 链路同构 |
| 路由 | react-router（data router）或 TanStack Router | 需要守卫、懒加载、标题/meta、重定向等价复刻；二选一后全站统一 |
| 服务端状态 | TanStack Query | 列表/详情/轮询/失效重试是本产品主体；替代手写 composables 拉取逻辑 |
| 客户端状态 | zustand（auth/app/settings 等少量全局态） | 对应 Pinia stores，迁移映射清晰 |
| 表单 | react-hook-form + zod | admin 侧大量复杂表单（accounts/groups/settings），需要 schema 化校验 |
| 样式 | Tailwind（版本与 Vue 侧对齐或升 4，二选一并锁定）+ `@ai-design-system/tokens` 同源 token | 视觉连续性靠 token 同源，不靠复制 CSS；注意 Vue 侧 vendor tgz 是 Vue 包，React 侧只取 tokens/styles 中框架无关部分，组件层自建 |
| i18n | i18next 或等价，词条源与 Vue 共用（§3.3） | 文案零改动 |
| 测试 | vitest + Testing Library；关键流程 Playwright（可选，后置） | 与现有 vitest 习惯一致 |
| 包管理 | pnpm 9 / Node 24，与现有 CI 完全一致 | 统一 CI 的前提 |

> 选型原则：每引入一个新依赖都要回答「Vue 侧对应物是什么、迁移映射是否一对一」。避免借迁移堆新范式。

### 3.3 共享资产策略（文案 / token / 类型）

- **i18n 词条**：单一事实源。过渡期以现有 `frontend/src/i18n/locales/{zh,en}` 为源，React 构建期生成/同步一份只读副本（脚本拷贝 + CI 校验 diff 为空），禁止在 React 侧手改词条；全量切换后再把源迁入 `frontend-react/`。现有 `check:i18n`（localeKeyCompleteness）继续守 Vue 侧，React 侧加等价 key 完整性检查。
- **设计 token**：两边引用同一版本 `@ai-design-system/tokens`（vendored tgz 同步升级，两边 lockfile 各自锁定同一版本，CI 校验版本号一致）。
- **API 类型**：不共享 Vue 的 `src/types` 实现文件；React 侧在 `api/contracts/` 独立定义 DTO，以契约测试（§4.3）保证与后端/上游一致，避免跨目录 import 把两个前端耦合死。
- **静态资源**：logo/favicon 等品牌资产由后端注入配置决定（site_name/site_logo），React `index.html` 必须支持与 Vue 相同的注入点（标题、icon、公开设置、CSP nonce），否则灰度切换会出现品牌闪烁/不一致。

---

## 4. API 薄封装设计（隔离上游变更）

### 4.1 三层结构，页面只见最上层

```
features/* 页面组件
    │  只调用 domain 函数，拿到已适配的领域模型；禁止 import transport/axios/fetch
    ▼
api/domains/*.ts        ← 领域 API：keys.list() / usage.summary() / admin.accounts.update() …
    │  负责：路径拼接、请求/响应 DTO ↔ 领域模型映射、字段改名/默认值/兼容旧字段
    ▼
api/transport.ts        ← 唯一 HTTP 出口：baseURL、Bearer、locale/timezone、UI 标记头、
    │                      {code,message,data} 解包、错误归一化、401 刷新重试、取消、Retry-After
    ▼
后端 /api/v1/*（上游 Wei-Shaw/sub2api 契约）
```

### 4.2 必须平移的现有语义（清单，逐项有测试）

1. 信封：`code===0` 取 `data`；非 0 抛归一化错误，保留 `status/code/message/reason/metadata` 及 `response.data.detail` 兼容形状。
2. 鉴权：`auth_token`/`refresh_token`/`auth_user`/`token_expires_at` 存储键名与 Vue 完全一致（灰度期两 SPA 共享登录态的前提）；401 刷新单飞（single-flight）+ 会话变更保护 + auth 端点不刷新；刷新失败清会话并跳登录（保留 redirect）。
3. 请求头：`Accept-Language`、GET `timezone` 参数、admin/user UI 标记头（`adminUIRequest.ts` 的判定规则平移）。
4. 特殊码：ops 禁用 404、admin compliance 423 事件、quota 类 401 不刷新、取消请求不误报网络错误。
5. URL：默认 `/api/v1`、`VITE_API_BASE_URL` 覆盖、`buildApiUrl/buildGatewayUrl` 语义（网关路径如 `/v1/*`、`/models` 不走 API base）。
6. 超时 30s、`withCredentials: true`。

### 4.3 隔离上游变更的机制

- **DTO 与领域模型分离**：`contracts/` 定义上游原始 DTO（字段名照抄后端），`domains/` 映射为页面使用的模型。上游改字段名/加字段/改嵌套时，只改映射函数；页面与组件零改动。
- **运行时校验（渐进）**：关键接口（auth、keys、usage、payment、admin accounts/groups/settings）用 zod 对响应做宽松校验（未知字段透传、缺失字段给默认值并上报），把「上游悄悄改契约」变成 CI/日志里可见的信号，而不是客户页面白屏。
- **契约测试**：每个 domain 配 fixture（脱敏的真实响应样本）+ 单测断言映射结果；上游同步 PR 必须跑 React 契约测试，红了就说明适配层要跟改——这是上游变更的**唯一**预期落点。
- **版本注记**：每个 domain 文件头注明「对应上游版本 / 最后核对的后端 handler 路径」，上游大版本同步时按清单逐个核对，不靠记忆。
- **禁止事项（lint 规则固化）**：`features/`、`components/` 禁止 import `transport`、禁止裸 `fetch(`、禁止硬编码 `/api/` 字符串；CI lint 拦截。Vue 侧现有纪律靠约定，React 侧靠工具。

### 4.4 与 Vue 侧 API 层的关系

过渡期两套 API 层并存、各自独立（不跨目录 import）。Vue 侧继续随上游同步维护；React 侧只在路由切换时接管对应 domain。某 domain 的全部路由切换完成后，Vue 侧对应模块随页面一起删除，避免双维护无限延长。

---

## 5. 与 Vue 并存：路由与部署切换策略

### 5.1 核心机制：后端按路径分发两套 index.html

现状 Go `FrontendServer` 对非 API、非静态文件的路径统一回退 Vue `index.html`。并存期改为：

- 构建产物布局：Vue 产物保持 `backend/internal/web/dist/` 现状不变；React 产物进 `dist/react/`（`index.html` + `assets/`，资产路径带 `/react/` 前缀或独立 hash 目录，避免与 Vue `/assets/*` 冲突与缓存串扰）。
- 分发规则（后端一处小改，默认全 Vue）：维护一张**路由切换表**（路径前缀 → `vue|react`），请求命中 react 前缀时吐 React `index.html`（同样做公开设置注入、CSP nonce、branding），否则吐 Vue。API/网关/studio/game/SEO/override 逻辑不变。
- 切换表来源：优先后端配置/环境变量（如 `FRONTEND_REACT_ROUTES=/model-plaza,/key-usage`），其次可落 DB settings 做后台开关；**默认空 = 全部 Vue，与今天行为完全一致**。回滚 = 改配置重启/热加载，不需要重新发版（配置方式）或发一个只改默认值的版本。
- SPA 内跳转跨界处理：Vue 页面点到已切换路由、React 页面点回未切换路由时，用整页跳转（`window.location`）跨界；同侧内跳转走各自 router。导航菜单链接按切换表决定是 SPA 跳转还是整页跳转——由共享的切换表常量驱动，两边各维护一份并 CI 校验一致（或由后端注入公开设置下发，优先后者，单一事实源）。
- 登录态共享：同域名 + 相同 localStorage 键（§4.2）→ 跨界不掉登录。locale/主题偏好键名同样对齐，避免跨界变语言/变主题。

### 5.2 构建产物与缓存

- React `vite.config.ts`：`outDir = ../backend/internal/web/dist/react`，**禁止 `emptyOutDir` 清掉 Vue 产物**；构建顺序固定 Vue → studio/haolema → React（或 React 先行但 outDir 隔离），CI 与 Dockerfile 同步。
- 资产缓存：沿用现有策略（hash 资产长缓存、index.html 不缓存/注入、缺失资产 404+no-store 防旧标签页串版）；React 侧同样接 `vite:preloadError` 自动刷新恢复（平移 `main.ts` 逻辑）。
- CSP：React 产物不得引入需要 `unsafe-eval` 的运行时（i18n 用预编译/运行时安全方案，与 Vue 侧 vue-i18n runtime+JIT 的取向一致）；nonce 注入点与 Vue 对齐。

### 5.3 灰度节奏（每批一个可独立回滚的开关）

1. **影子期**：React 只在内部路径（如 `/react-preview/*` 或仅管理员可见开关）可达，不接任何正式路由；验收 shell、登录态、i18n、token、注入配置。
2. **公开低风险批**：接管首批页面（§7 批次 1），观察错误率/客户反馈至少一个发布周期。
3. **用户批 → 支付批 → Admin 批**：按 §7 顺序逐批扩大切换表；每批独立 PR、独立开关、独立回滚预案。
4. **全量后**：切换表覆盖全部路由且稳定一个大版本周期后，删除 `frontend/`、后端分发逻辑退化为只吐 React、i18n 源迁入 `frontend-react/`。删除动作单独 PR、单独审批。

### 5.4 明确不采用的方案

- **微前端框架（qiankun/module-federation 等）**：本产品是同域名单团队 SPA，路由级分发已够用；微前端引入的运行时耦合与样式隔离成本大于收益，且与 Go embed 单二进制形态不合。
- **同页混挂（Vue 页内嵌 React 组件）**：双运行时、双状态、样式串扰，灰度与回滚都变模糊；只在极少数独立小部件（如验证码）才考虑，且默认不做。
- **子域名分流（react.xxx）**：登录态/localStorage 不共享、客户认知分裂、证书/CORS 额外面；否决。

---

## 6. CI / 发布流程（统一，不另建通道）

### 6.1 PR CI（扩展现有 `backend-ci.yml`，不新建 workflow 文件亦可）

- 新增 `frontend-react` job（与现有 frontend job 并列）：pnpm 9 / Node 24 → `pnpm install --frozen-lockfile`（`frontend-react/pnpm-lock.yaml`）→ lint（含 §4.3 禁止事项规则）→ typecheck → vitest（含契约测试、i18n key 完整性）→ build（验证产物可生成、体积预算）。
- 路径过滤：只改 `frontend-react/**` 的 PR 可跳过 Vue frontend job，反之亦然；改后端分发/切换表时两边都跑。过渡初期可不做过滤、全跑，稳定后再优化时长。
- 一致性校验 job（轻量脚本）：两边 design-token 版本一致、i18n 词条 diff 为空、切换表常量一致（若采用双份维护）。
- 现有 shell/Go/golangci-lint/security/sensitive 检查不变；React 代码同样过 sensitive-check。

### 6.2 Release（扩展现有 `release.yml` 的 build-frontend）

- `build-frontend` job 内依次：构建 Vue（现状）→ studio/haolema（现状）→ 构建 React 并落入 `dist/react/` → 上传同一 `frontend-dist` artifact。后续 build-binaries/镜像/Release 流程**零改动**，仍是同一个 `v*` tag、同一套矩阵、同一镜像。
- Dockerfile 同步：frontend-builder 阶段增加 React 构建（复用 pnpm store cache mount；注意 `docs/legal` 拷贝依赖只与 Vue 侧有关，React 若复用法律文案需同样处理），产物拷入 dist 后再进 backend-builder embed。
- 版本与回滚：React 随整包版本发布，不单独打 tag；线上问题优先用切换表回滚到 Vue（不发版），其次走现有 release 回滚。dry-run/simple release 语义保持不变。
- 部署：仍由用户自己部署生产；本方案及后续迁移 PR 均不触发部署、不改生产配置默认值（切换表默认空）。

### 6.3 上游同步时的 CI 责任

上游 Wei-Shaw/sub2api 同步 PR 必须同时跑：Vue frontend job（现状）、React 契约测试（§4.3）。契约红 = 适配层跟改后再合；页面层不应出现在上游同步的冲突清单里——若出现，说明薄封装被绕过，先修封装再同步。

---

## 7. 首批替换清单（按风险 × 流量排序）

排序原则：**先低风险验证全链路，再高流量核心页，最后高风险（支付/Auth/Admin 写操作）**。流量判断基于页面性质（公开页与用户日常页高、Admin 低但写操作风险高），无生产埋点数据支撑，上线前建议用后端访问日志校准一次。

| 批次 | 路由 | 理由 / 风险 |
|---|---|---|
| 0 影子 | （内部预览，不接正式路由）shell + 登录态 + i18n + token | 验证 §5 全链路，零客户影响 |
| 1 公开只读 | `/model-plaza`（`/catalog`）、`/key-usage`、`/legal/:documentId`、`/docs`、`/docs/:slug` | 公开、高曝光但只读、无登录态依赖（key-usage 除外需查 key）；文案搬运校验的最佳样本。注意 `/docs` 有后端 legacy 重定向、legal 有构建期 md import 与 compliance 关联，逐个核对 |
| 2 用户只读/轻交互 | `/available-channels`、`/monitor`、`/monitor/cards`（渠道状态）、`/usage`、`/subscriptions`（只读部分）、`/orders` | 登录态内只读为主，验证 Query/表格/图表与刷新语义；channel-monitor 有 v1/v2 feature flag，先确认模式判定平移 |
| 3 用户核心 | `/dashboard`、`/keys`、`/keys/connect`、`/profile`、`/redeem`、`/affiliate`(+rebates)、`/tickets`、`/team`、`/activities/*`、`/batch-image`、`/settings/mcp`、`/custom/:id`、`/image`、`/video`、`/studio` 入口页 | 客户日常高频；keys 涉及密钥展示/复制/IP 白名单等敏感交互，需专项验收；studio/image/video 与嵌入式应用边界先划清 |
| 4 Auth | `/login`、`/register`、`/email-verify`、`/forgot-password`、`/reset-password`、各 OAuth callback、`/oauth/mcp/authorize` | 流量入口、验证码（Turnstile/腾讯/阿里云）、pending_auth_session、2FA/passkey 关联；必须等登录态共享被前几批充分验证后再动。callback 页可先于 login 页（低频、独立） |
| 5 支付 | `/purchase`、`/payment/qrcode`、`/payment/result`、`/payment/stripe`、`/payment/airwallex`、`/payment/stripe-popup`、微信支付 callback | 真金白银、第三方 SDK（Stripe/Airwallex 懒加载分包）、支付恢复快照（paymentFlow）语义；最后动，且需支付全链路回归（下单/回调/结果/恢复） |
| 6 Admin 只读→写 | 先 `/admin/dashboard`、`/admin/usage`、`/admin/audit-logs`、`/admin/announcements`；后 `/admin/users`、`/admin/groups`、`/admin/channels`(+pricing/monitor)、`/admin/accounts`、`/admin/account-health`、`/admin/subscriptions`、`/admin/proxies`、`/admin/redeem`、`/admin/promo-codes`、`/admin/affiliates/*`、`/admin/subsites`、`/admin/teams`、`/admin/tickets`、`/admin/orders/*`、`/admin/plugins`、`/admin/risk-control`、`/admin/prompt-audit`、`/admin/ops`、`/admin/settings`、subsite-admin/*、`/setup` | Admin 流量低但写操作与配置风险最高，settings/ops/setup 放最后；simple mode、compliance、feature flags 守卫必须全等价。`/setup` 仅新装场景，可与 Admin 末批一起 |
| 7 收尾 | `/`（Home）、`/:pathMatch(.*)*` NotFound | Home 是品牌门面且与注入配置/SEO 强相关，等全站稳定后最后切换；NotFound 随全量一起 |

每批的准入/准出：

- 准入：对应 domain 契约测试绿、文案 diff 为空（词条 key 与原文逐项核对）、视觉对照（同 token、同布局断点、移动端）、守卫等价清单逐项打勾。
- 准出（扩大切换表前）：内部/管理员开关下真实账号走通主流程、错误监控无新增、回滚演练（切回 Vue）做过一次。

---

## 8. 风险与对策

| 风险 | 对策 |
|---|---|
| 灰度期双维护（上游改 Vue 页 + React 页并存） | 批次推进有明确删除点（§4.4）；上游 UI 改动只合 Vue 侧已切换路由不再跟改，冲突面随批次单调缩小 |
| 登录态/刷新双 SPA 竞争（两边同时刷 token） | 存储键与刷新语义完全平移 + single-flight + 会话变更保护；跨界整页跳转避免双运行时同页共存 |
| 文案被顺手改动 | 词条单一事实源 + CI diff 校验 + 迁移 PR 评审清单明示「文案零改动」 |
| 资产缓存串版（旧标签页加载新 chunk） | 路径隔离（`dist/react/`）+ 缺失资产 404/no-store + preloadError 自动刷新，与 Vue 现有机制对齐 |
| 支付/Auth 回归 | 排在最后批次 + 专项回归清单 + 开关秒回滚 |
| 构建时长/镜像体积增长 | 双前端并存期必然增长；路径过滤 CI、pnpm store 缓存、体积预算；全量后删除 Vue 即回落 |
| 设计系统 Vue 包不可直接用于 React | 只共享 token/styles 框架无关部分，组件层自建并对照 Craft UI 视觉验收；不为了复用组件而混挂双框架 |

---

## 9. 落地步骤（建议 PR 切分，全部 draft 起步、用户审批后推进）

1. **PR-0（本文件）**：方案评审。只加 `docs/react-migration-plan.md`。
2. **PR-1 脚手架**：`frontend-react/` 空壳（Vite+React19+TS、shell、i18n 同步脚本、transport 平移 + 单测），CI 新增 frontend-react job；不接任何正式路由，构建产物暂不进 dist（或进 dist/react 但切换表为空）。
3. **PR-2 后端分发开关**：`FrontendServer` 路由切换表（默认空=全 Vue）+ 单测（等价性：空表时行为与现状逐项一致）；Dockerfile/release 接入 React 构建。
4. **PR-3 批次 1 页面**：公开只读页 + 契约测试 + 文案/视觉验收；切换表仍默认空，靠配置灰度。
5. 后续按 §7 批次逐批 PR；每批含：页面、domain、契约 fixture、守卫等价清单、回滚说明。
6. **收尾 PR**：删 `frontend/`、分发逻辑简化、文档更新。单独审批。

每一步的硬边界：不 merge 未经用户确认的 PR；不部署生产；不改线上文案；不动现有 Vue 页面实现（PR-2 只动后端静态分发且默认等价，单独评审）。

---

## 10. 待用户拍板

1. 路由库（react-router vs TanStack Router）、状态（TanStack Query + zustand 是否认可）、Tailwind 版本对齐策略。
2. 切换表载体：环境变量（简单、需重启）vs DB settings 后台开关（热切换、需后端小改 + Admin UI 入口——注意这会动 Admin 页面，排期靠后）。
3. 批次 1 是否按 §7（model-plaza/key-usage/legal/docs）起步，还是先拿某个内部低频页练手。
4. 是否接错误监控/埋点来校准流量排序与灰度观察（现状未见前端埋点，本文流量判断为性质推断）。
5. React 侧组件库取向：完全自建对齐 Craft UI，还是引入 Radix 等无样式基座（Vue 侧用 reka-ui，React 侧对应 Radix 语义接近）。
