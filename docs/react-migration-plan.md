# ohlao-sub2api 前端 React 19 渐进迁移方案与 `@ai-design-system/react` 缺口评估

> 状态：方案已获用户拍板（2026-12-28 确认终态、先补 React P0+P1 并同步加 Admin 可视化热切换开关），待按 §9 分 PR 落地；本文档仍在 Draft PR `#1`，未改动现有 Vue 生产代码、未改线上文案、未部署。
> 基线：`margetrp-hub/ohlao-sub2api` `main` @ `v0.2.33-OL.1.0`（`acd371699f` / CI 补丁 `e015a01550`，2026-12-28，已同步上游 `Wei-Shaw/sub2api v0.2.33` 与 OHLao Craft UI `v1.44.3`）；设计系统基线：`design-assets` `v1.44.3`（`9b611c3`）。
> 关联草稿：Draft PR `#1`（`docs/react-migration-plan`，本方案）、Draft PR `#2`（`react19-frontend-plan`，批次 0–1 脚手架与公开只读页草案，需先对齐 `@ai-design-system/react` 真包）。
> 定版约束（用户）：先补 `@ai-design-system/react`；另起目录渐进迁移；薄封装上游 API；严禁顺手改线上文案；统一 CI 发布；生产由用户确认后蓝绿部署。

---

## 0. 结论先行（2026-12-28 修订要点）

1. **终态策略升级为「C 端 React 19 + Admin Vue 3 长期共存（双平面路由分发）」**：
   - 实查 `frontend/src` 体量达 **439 个 `.vue`（169,767 LOC）+ 845 个 `.ts`（146,175 LOC）= 315,942 LOC**。其中 Admin 侧（`views/admin`、`components/admin`、1 万+行 `SettingsView` 及 `AccountsView`/`GroupsView`/`UsageView`/`OpsDashboard`）与上游 `Wei-Shaw/sub2api` 演进强耦合（本次 `v0.2.33` 同步的 10 个前端冲突文件中有 **8 个集中在 Admin 侧**）。
   - **主计划（Phase A）聚焦 C 端全量迁移**：公开页、门户首页、用户工作台、Auth、支付与分站用户面迁至 `frontend-react/`（React 19 + `@ai-design-system/react`），承接 99% 外部客户流量、SEO、品牌体验与 OHLao 差异化自研能力，彻底脱离上游 Vue 冲突面。
   - **Admin 侧（`/admin/*`、`/subsite-admin/*`、`/setup`）默认长期保留 `frontend/`（Vue 3.5）**：继续低成本吃上游每个版本的新功能与修复红利，只做必要的 Craft UI 令牌同步；是否迁移 Admin 降级为 **Phase B 可选远期项**，不再作为主计划完成条件或删除 `frontend/` 的前提。
2. **设计系统路线重大更正：直接采用 `@ai-design-system/react@1.44.3`，严禁手写自建或 stub 替代**：
   - 实查 `design-assets@1.44.3`：`@ai-design-system/react` **已原生存在**，含 **290 个导出 `Ui*` 组件**（相对 Vue 292 个非 Studio 组件覆盖率 **97.3%**），共享同一套 `--ui-*` 令牌、CSS 分层切片（`primitives.css`/`domain.css`/`micro.css`/`languages/*.css`）与 L2 子路径（`./primitives`、`./domain`、`./charts`、`./kinetic`、`./ai`、`./effects`），声明支持 `react ^18.3.0 || ^19.0.0`，且自带 `npm run pack:react` / `npm run pack:all` 打包流程。
   - 实查 `ohlao-sub2api/frontend/src` 当前实际引用的 **31 个 `@ai-design-system/*` 符号** 中，**29/31 在 React 包已就绪**；但代码级深度核验发现 **5 项 P0 级缺口与交互漂移**（见 **§3.4**）。
   - **硬门禁（Batch -1）**：**先在 `design-assets` 补齐 §3.4 的 P0 缺口并打包真 `@ai-design-system/react` tgz**，再改造 Draft PR `#2` 接入真包（移除其临时 `make-local-vendor-stubs.mjs` 与裸色值样式），随后推进后端分发开关与灰度批次。
3. **切换单位仍是「路由」，共享登录态与单一事实源**：后端 Go `FrontendServer` 按路径切换表分发 Vue 或 React `index.html`；同域名、同 `/api/v1`、同 localStorage 登录/语言/外观键，跨界跳转无感不掉登录。
4. **API 只经三层薄封装 + 文案零改动 + 统一 CI/Release**：所有页面禁止直连 `fetch/axios`；沿用 `frontend/src/i18n/locales/{zh,en}` 单一词条源；构建产物统一并入单 Go 二进制 / Docker 镜像 / `v*` Release。

---

## 1. 现状盘点（实查，2026-12-28 `v0.2.33-OL.1.0`）

### 1.1 仓库与前端结构

| 项 | 现状 |
|---|---|
| 仓库与线上基线 | `margetrp-hub/ohlao-sub2api` `v0.2.33-OL.1.0`（已同步上游 `Wei-Shaw/sub2api v0.2.33`，生产环境线上已稳跑） |
| 后端 | Go 1.27.5、Gin、Ent、Google Wire（25 处 OHLao 运行期注入已收归原生 Provider 并受单测守护）；前端产物通过 `//go:embed all:dist` 嵌入单二进制（`backend/internal/web/embed_on.go`，build tag `embed`） |
| 现有 Vue 前端 | `frontend/`：Vue `3.5.43` + vue-router `4.6.4` + Pinia `2.1.7` + vue-i18n `11.4.25` + Vite `5.4.21` + Tailwind `3.4.19` + axios `1.23.0` + `reka-ui 2.11.0`，pnpm 10 / Node 24 |
| 代码规模 | `frontend/src` 共 **439 `.vue`（169,767 LOC）+ 845 `.ts`（146,175 LOC）= 315,942 LOC**；其中非 Admin Vue 文件 **325 个**（含 `ui/pearl/` **121 个文件**） |
| 设计系统 | `frontend/vendor/` 已 vendored 5 个 `v1.44.3` 包（`tokens`、`styles`、`effects`、`stream`、`ui`）；`design-assets@1.44.3` 侧已同步维护第 6 个包 `@ai-design-system/react@1.44.3`（尚未 vendored 进本仓） |
| 构建产物 | `frontend/vite.config.ts` 输出 `../backend/internal/web/dist`（`emptyOutDir: true`）；独立嵌入式应用 `apps/studio`、`apps/haolema` 构建后落入 `dist/studio`、`dist/game` |
| 静态服务与注入 | Go `FrontendServer.Middleware()` 跳过 API/网关/SEO/`data/public` 本地覆写；`/assets/*` 缺失返回 404+no-store；其余路径回退 `index.html` 并按主站/分站上下文注入 `window.__APP_CONFIG__`（含 `site_name`/`logo`/`is_subsite`）与 CSP nonce 占位 `__CSP_NONCE_VALUE__` |

### 1.2 路由 / 页面清单与双平面切分

`frontend/src/router/index.ts` 共约 **97 条 path 记录**（全懒加载），按双平面划分如下：

- **Phase A — React 19 承接平面（C 端与公开面）**：
  - **公开只读**：`/`（alias `/home`）、`/docs`、`/docs/:slug`、`/image`、`/video`、`/key-usage`、`/legal/:documentId`、`/model-plaza`（alias `/catalog`；`/models` 重定向 `/catalog`）
  - **Auth**：`/login`、`/register`、`/email-verify`、`/forgot-password`、`/reset-password`、`/auth/callback`、`/auth/linuxdo/callback`、`/auth/wechat/callback`、`/auth/wechat/payment/callback`、`/auth/dingtalk/callback`、`/auth/dingtalk/email-completion`、`/auth/oidc/callback`、`/oauth/mcp/authorize`
  - **用户工作台**：`/dashboard`、`/keys`、`/keys/connect`、`/batch-image`、`/usage`、`/redeem`、`/affiliate`、`/affiliate/rebates`、`/studio`、`/activities`、`/activities/checkin`、`/activities/game`、`/subsite-apply`、`/tickets`、`/ip-whitelist`、`/team`、`/available-channels`、`/settings/mcp`、`/profile`、`/subscriptions`、`/orders`、`/custom/:id`、`/monitor`、`/monitor/cards`
  - **支付**：`/purchase`、`/payment/qrcode`、`/payment/result`、`/payment/stripe`、`/payment/airwallex`、`/payment/stripe-popup`
  - **兜底**：`/:pathMatch(.*)*` → NotFound
- **Phase B（默认长期保留 Vue 3 平面）**：
  - **Admin**：`/admin/*` 全部 25+ 视图（含 `dashboard`/`ops`/`accounts`/`groups`/`channels`/`users`/`usage`/`settings`/`subsites`/`orders`/`risk-control`/`prompt-audit`/`plugins` 等）、`/subsite-admin/*`、`/setup`

路由守卫必须等价复刻的横切规则：登录/管理员权限、分站域名白标门控（分站屏蔽主站 `/image`/`/video`、活动与主站遥测，遵循 `is_subsite` 与开关）、`setupRedirect`、`simple mode`、`featureFlags`（含 `channel-monitor` v1/v2）、`batch-image` / `subsite` 权限、`admin compliance`、页面标题（`title.ts` / `titleKey`）与 `preloadError` 自恢复。

### 1.3 API 调用方式（现状即薄封装雏形）

- 单一 HTTP 出口 `frontend/src/api/client.ts`：`baseURL = getAPIBaseURL()`（默认 `/api/v1`，可由 `VITE_API_BASE_URL` 覆盖），`withCredentials: true`，30s 超时。
- 请求拦截：`auth_token` Bearer、`Accept-Language`、GET `timezone`、admin/user UI 标记头（`adminUIRequest.ts`）。
- 响应拦截：解包 `{code, message, data}` 信封；错误归一化 `{status, code, message, reason, metadata, response:{data:{detail}}}`；401 单飞刷新（`tokenRefresh.ts`，同文档共享 Promise + 跨标签保护 + 会话变更保护 + auth/quota 端点不刷新）；特殊码（ops 禁用 404、admin compliance 423、Retry-After、取消透传）。
- 持久化键（双 SPA 共享前提，**必须原样保持**）：`auth_token`、`auth_user`、`refresh_token`、`token_expires_at`、`pending_auth_session`、`sub2api_locale` 及 Pearl 外观存储键（`pearl_*`）。

### 1.4 构建与 CI（现状）

- `frontend/package.json`：`build = pnpm run check:i18n && vue-tsc -b && vite build`；`lint:check`、`typecheck`、`test:run`。
- `.github/workflows/backend-ci.yml`：Go unit/integration、`frontend` job（`make test-frontend`）、`golangci-lint`、`shell`、`release-helpers`。
- `.github/workflows/release.yml`：`prepare` → `build-frontend`（Vue + studio/haolema，上传 `frontend-dist`）→ `build-binaries`（embed dist）→ Docker/Release。另有 `security-scan.yml`、`sensitive-check.yml`。

---

## 2. 目标与非目标

**目标**

- 先补齐 `@ai-design-system/react` 的 P0 缺口，使 React 19 C 端开箱获得与 Vue 侧 100% 同源的 Craft UI `v1.44.3+` 视觉语言（4 套主力样式 `paper`/`liquid`/`frost-gold`/`ink`、连续 `0–100%` 液态玻璃、暗色黑曜石棱边流光、C2 琉璃薄釉徽章、零位移数字滚动）。
- `frontend-react/` 独立开发、独立构建、按路由灰度接管 C 端全量路由；任何时刻可按路由秒级回滚至 Vue。
- 上游同步成本显著降低：Admin 继续吃上游 Vue 改动红利，C 端彻底脱离上游 Vue 页面冲突，仅通过 API 契约测试跟踪接口变化。

**非目标**

- 不改后端业务 API 契约（§5 的静态路由分发开关是唯一后端改动，且默认空 = 全 Vue 等价）。
- 不借迁移改线上文案、不引入 SSR/Next.js、不动 `apps/studio` 与 `apps/haolema`。
- 不强制重写 Admin 后台（避免在低外部流量、高上游变动区制造双倍维护债）。

---

## 3. 另起目录方案：`frontend-react/` 与 `@ai-design-system/react`

### 3.1 目录布局

```text
frontend-react/
  package.json              # 独立依赖与 lockfile；直接引用 vendored @ai-design-system/react 等 5 包
  pnpm-lock.yaml
  vite.config.ts            # outDir = ../backend/internal/web/dist/react，emptyOutDir: true（隔离目录不碰 Vue 产物）
  tsconfig.json
  index.html                # 与 Vue 同等支持后端注入（window.__APP_CONFIG__ / 品牌 / CSP nonce / 主题预置）
  vendor/                   # 或与 frontend/vendor 共用同版本 tgz（CI 校验 5 个共用包版本完全一致）
  scripts/
    sync-i18n.mjs           # 从 ../frontend/src/i18n/locales 只读同步 + sha256 --check
    check-boundaries.mjs    # 禁止 features/components/app 绕过 api/domains 或硬编码 /api/
  src/
    main.tsx                # 注入配置 → 外观初始化 → i18n → QueryClient → router → mount
    app/                    # Pearl React 壳（基于 UiAppShell/UiSidebarNav/UiTopbar/UiBottomNav/UiCommand/UiToastProvider）、路由与守卫
    api/
      transport.ts          # 唯一 HTTP 出口（平移 api/client.ts 全部语义）
      url.ts
      tokenRefresh.ts
      adminUIRequest.ts
      contracts/            # 上游 DTO 类型 + 宽松运行时校验
      domains/              # 领域适配层（页面唯一允许调用的 API 出口）
    stores/                 # zustand（auth / app / appearance / announcements）
    i18n/                   # 复用单一词条源
    components/             # 仅放 OHLao 业务复合物（直接组合 @ai-design-system/react，禁止重造底层原语）
    features/               # 按 C 端业务域拆分：model-plaza / key-usage / docs / legal / dashboard / keys / usage / auth / payment / home …
    styles/                 # 仅 L3 主题适配切片（引入 tokens.css + primitives.css + domain.css + micro.css + languages/*.css）
    __tests__/
```

### 3.2 技术选型（与 Draft PR `#2` 对齐并修正设计系统层）

| 维度 | 推荐方案 | 说明 / 对 PR `#2` 的修正 |
|---|---|---|
| 框架 | React 19 + TypeScript 5.7 + Vite 6 | 与 PR `#2` 一致 |
| 路由 | `react-router` v7（Data Router） | 与 PR `#2` 一致；补充全量守卫与跨平面整页跳转封装 |
| 服务端状态 | `@tanstack/react-query` v5 | 与 PR `#2` 一致；天然提供 SWR 保留旧数据防闪屏与请求取消 |
| 客户端状态 | `zustand` v5 | 与 PR `#2` 一致；对应 Pinia 全局态 |
| 表单校验 | `react-hook-form` + `zod` | 批次 3–5（Keys/Profile/Auth/支付）引入 |
| **组件库与样式** | **`@ai-design-system/{react,tokens,styles,effects,stream}`（真 vendored tgz，L2 精确子路径导入）** + Tailwind CSS（与 `@ai-design-system/styles/layered.css` 或 Tailwind 3.4 对齐） | **关键修正**：废除 PR `#2` 的 `@ai-design-system/ui` 错配引用、`make-local-vendor-stubs.mjs` 与手写裸色值 `global.css`；直接用 `@ai-design-system/react/{primitives,domain,charts,kinetic,effects}` |
| 图标与辅助 | `lucide-react`（对应 `@lucide/vue` 95 处）、`@tanstack/react-virtual`（对应 2 处）、`driver.js`（框架无关直接复用） | 不再在业务层散装 `reka-ui` / 全套 Radix 原语，浮层与选择器统一收口到 `@ai-design-system/react` |
| i18n | 轻量运行时 `t()` + `sync-i18n.mjs` 单源同步（零 `unsafe-eval`，满足 CSP） | 与 PR `#2` 一致；入仓后删除临时子树快照，切至完整同步词条树 |
| 测试 | Vitest + React Testing Library + 契约测试 + Playwright 关键流 | 与现有习惯一致 |

### 3.3 共享资产策略（文案 / Token / 外观状态）

- **i18n 单一事实源**：`frontend/src/i18n/locales/{zh,en}` 保持唯一真源；`frontend-react/scripts/sync-i18n.mjs` 同步只读副本并写 sha256 manifest，CI 跑 `--check` 保证零漂移。
- **设计系统同源锁定**：`frontend/` 与 `frontend-react/` 共享完全相同版本的 `@ai-design-system/{tokens,styles,effects,stream}`（`v1.44.4+` / `v1.45.0`），CI 校验版本号一致；双平面切换时明暗模式、4 套主力主题、`0–100%` 液态玻璃参数通过同一 localStorage 键无缝继承。
- **法律文档与嵌入式应用**：`docs/legal/*.md?raw` 在 `frontend-react/` 按同路径引入；`apps/studio` 与 `apps/haolema` 不改动。

---

### 3.4 `@ai-design-system/react@1.44.3` 实查盘点与缺口评估清单（迁移前置门禁 Batch -1）

> 核验依据：2026-12-28 实查 `design-assets@1.44.3`（`9b611c3`）`packages/react/src`、`packages/ui/src`、`dist/*.d.ts`、`tests/react-components.test.mjs` 与 `ohlao-sub2api/frontend/src` 全量导入。

#### A. 现状盘点总览

| 维度 | 实查数据 | 结论 |
|---|---|---|
| 非 Studio 组件总数 | Vue `292` vs React `284`（`index.js` 总导出 `Ui*` 共 **290** 个） | 整体覆盖率 **97.3%**，基础远超旧稿预期 |
| L2 分层子路径 | `./primitives`(63)、`./domain`(108)、`./charts`(22)、`./kinetic`(22)、`./ai`(34)、`./effects`(35) | 与 Vue 子路径结构完全对称 |
| OHLAO 现役 31 个 `@ai-design-system/*` 导入 | **29/31 已就绪**（含 `UiCraftCard`、`UiGlowBorder` `frame="flush"`、`UiBadge` `dot/quiet/tone/mono`、`UiBottomNav`、`UiSegmentedControl`、`UiSwitch`、`UiPinInput`、`UiNumberInput`、`UiTagsInput`、`UiKineticRing`、`UiTrendChart`、`UiMetricBarChart`、`UiDitherCanvas`、`UiSlotCounter`、`UiSuccessCheck`、`UiIcon` 及全部 `effects`/`tokens` 工具） | 仅 **2 个现役符号缺失**（见 P0-1） |
| 浮层基础设施 | `UiDialog`/`UiDrawer`/`UiPopover`/`UiDropdownMenu`/`UiCombobox`/`UiToastProvider` 已内置 `createPortal` + `useUiPortalThemeProps`（含 `data-ui-force-glass` 自动透传）+ Esc/焦点回收 + `isUndoHotkeyEvent` | 具备直接替换 OHLAO 19 处 `reka-ui` 的骨架，但表单选择器/日历与若干细节需补齐（见 P0-2~P0-5） |
| 打包与 React 19 兼容 | `peerDependencies: "react": "^18.3.0 || ^19.0.0"`；已有 `npm run pack:react` 与 `npm run pack:all` | 打包链路现成，补完缺口即可出 tgz |

#### B. 缺口清单（按优先级排序，作为先补 `@ai-design-system/react` 的执行 Backlog）

##### P0 — 阻塞项（必须先在 `design-assets` 补齐并出包，再推进 `frontend-react` 接真包与批次 1–3）

| 编号 | 缺口项 | 实查定位（`design-assets`） | 对 OHLAO C 端的影响 | 验收标准 |
|---|---|---|---|---|
| **P0-1** | **补齐 2 个 OHLAO 现役缺失导出：`UiSpotlight`、`SidebarIconMotion`** | `UiSpotlight` 仅在 Vue `packages/ui/src/effects/` 存在；`SidebarIconMotion` 未从 `packages/react/src/shell/shell.tsx` / `primitives-entry.ts` 导出 | `PearlAccountOverview.vue` 现役用 `UiSpotlight`；`theme/workspace-navigation.ts` 现役用 `SidebarIconMotion` | `@ai-design-system/react/effects` 导出 `UiSpotlight`；`./primitives` 导出 `type SidebarIconMotion` 并与 `UiSidebarNav` 对齐 |
| **P0-2** | **升级 `UiSelect` / `UiCombobox` 支持玻璃 Portal + 自定义富选项渲染** | `forms/forms.tsx:206` `UiSelect` 为原生 `<select>`；`navigation/navigation.tsx:219` `UiCombobox` 有 Portal+IME+搜索，但缺 `renderOption`/`renderValue`/`searchable={false}` | OHLAO C 端 `PearlSelect`、`/keys` 创建密钥分组选择（`GroupOptionItem` 含倍率/平台/配额徽标）、`/usage` 筛选器强依赖浮层自定项，原生 `<select>` 无法承载且样式割裂 | `UiCombobox`（及可选 `UiSelect` 弹层模式）支持 `renderOption`/`renderValue`/`searchable`、`useUiPortalThemeProps` 玻璃弹层、弹窗内不裁剪、键盘上下+IME 安全 |
| **P0-3** | **升级 `UiDateRangePicker` 为主题化双月/单月弹层日历** | `core/business.tsx:256` 当前仅渲染两个原生 `<input type="date">` | OHLAO `/usage`、`/key-usage`、`/orders` 使用 `PearlDateRangePicker.vue`（基于 `reka-ui` `RangeCalendar*`），原生 date 控件在 Windows/macOS 视觉与区间交互均不达标 | 基于 `UiPopover` 弹层实现主题化区间日历网格 + 快捷预设（今日/近 7 天/近 30 天）+ 键盘可访问 + 移动端 `390px` 适配 |
| **P0-4** | **修复 3 项已定位的 Vue→React 交互/视觉漂移** | ① `UiCommand`（`navigation/navigation.tsx:1075`）`Enter` 缺 `e.nativeEvent.isComposing` 保护；② `UiRollingNumber`（`core/kinetic-cards.tsx:22`）缺 `align?: 'start'\|'center'\|'end'` 与落定后占位宽回收；③ `UiBottomNav`（`navigation/navigation.tsx:745`）缺 `.ui-bottom-nav-scrim` 渐进羽化衬底 | ① 中文输入法在 `⌘K` 命令面板选词回车会误触发跳转；② 仪表盘「累计→今日」切换数字水平跳动（`OL.1.17` 曾专门修过 Vue 侧）；③ 移动端底栏内容穿透刺眼（`OL.1.18` Vue 侧已修） | 3 项均与 Vue `v1.44.3` 行为 1:1 对齐，并补对应单测 |
| **P0-5** | **补齐 React 19 客户端交互与 DOM 测试门禁** | `tests/react-components.test.mjs`（1,335 行）目前全为 `renderToStaticMarkup` SSR 静态检查，零真实 DOM/事件/Portal/Hook 交互测试 | React 19 严格模式、`createPortal`、IME、Esc 焦点恢复、`useToast` `⌘Z` 撤销计时器等客户端行为无回归兜底 | 在 `design-assets` 新增 Vitest + jsdom（或 Playwright）React 19 客户端交互测试集，覆盖 Core 30 + Portal 浮层 + P0-1~P0-4，纳入 CI |

##### P1 — 批次 2–4（用户工作台 / Auth）补齐项

| 编号 | 缺口项 | 现状与目标 |
|---|---|---|
| **P1-1** | `UiTabs` 补齐 `block` / `hidePanels` 与双弹簧滑块 | 现状 `overlay/overlays.tsx` 缺 `block`、`hidePanels`；对齐 Vue 侧分段条与弹簧滑块（`trackDualSpringIndicator`），用于 `/usage` 粒度切换与 `/dashboard` 视图切换 |
| **P1-2** | 补齐 4 个布局/动效原语 | `UiLayout`、`UiResizable`、`UiTransition`、`UiMotionSurface`（当前 Vue-only），用于工作台分栏与平滑过渡 |
| **P1-3** | `UiAppearancePicker` 显式对齐 `aurora` 与 `forceGlass` 受控项 | 补齐 `aurora` 装饰层开关、`data-ui-force-glass` 显式受控选项与重置行为对齐（对齐 `OL.1.22`/`OL.1.23` 连续 `0–100%` 液态玻璃曲线） |
| **P1-4** | `UiDataTable` 高密大表 SWR 态 & 虚拟滚动联调 | 验证 `core/table-model.ts` `computeVirtualWindow` 与 `loading` 保留旧行防闪屏（对齐 `OL.1.11` SWR 体验），覆盖 `/usage` 与 `/orders` |
| **P1-5** | `UiToastProvider` 显式展示 `⌘Z/Ctrl+Z` 提示 | 已接 `isUndoHotkeyEvent` 与悬停暂停计时，补齐与 Vue `PearlToast` 一致的可撤销快捷键角标渲染 |

##### P2 — 批次 7（门户首页 / 展示页）按需补齐项

- 其余 **7 个 Vue-only 营销/展示动效组件**：`UiMarquee`、`UiNumberTicker`、`UiTextReveal`、`UiTextScramble`、`UiWordSwitch`、`UiFoldedNote`、`UiViewportFrame`（仅首页 `/` 或活动展示页需要，不阻塞批次 0–5）。

##### C. OHLAO C 端第三方依赖迁出对照（实查）

| Vue 侧依赖（C 端+Pearl 实查引用数） | React 19 侧替代策略 |
|---|---|
| `reka-ui`（19 文件：`Dialog` 7、`Popover` 9、`DropdownMenu` 1、`Listbox` 1、`RangeCalendar` 1、`Switch` 2） | **统一由 `@ai-design-system/react` 原生组件承接**（补完 P0-2/P0-3 后清零业务侧无样式原语拼装） |
| `@lucide/vue`（95 文件） | `lucide-react`（图标名 1:1 对齐） |
| `@vueuse/core`（12 文件） | 轻量自定义 React hooks（`useMediaQuery` / `useDebounce` / `useLocalStorage`） |
| `@tanstack/vue-virtual`（2 文件） | `@tanstack/react-virtual` |
| `driver.js`（3 文件） | 框架无关，直接复用本地干净版 `driver-base.css`（继续杜绝全局 `:has()` 性能炸弹） |
| `marked` + `dompurify` + `qrcode` + `@stripe/stripe-js` + `@airwallex/components-sdk` | 框架无关，直接复用（Stripe/Airwallex 保持懒加载分包） |

---

## 4. API 薄封装设计（隔离上游变更）

### 4.1 三层结构，页面只见最上层

```text
features/* 页面组件
    │  只调用 domain 函数，拿到已适配的领域模型；禁止 import transport/axios/fetch
    ▼
api/domains/*.ts        ← 领域 API：路径拼接、DTO ↔ 领域模型映射、字段改名/默认值/兼容旧字段
    ▼
api/transport.ts        ← 唯一 HTTP 出口：baseURL、Bearer、locale/timezone、UI 标记头、
    │                      {code,message,data} 解包、错误归一化、401 单飞刷新重试、取消、Retry-After
    ▼
后端 /api/v1/* 与网关 /v1/*（上游 Wei-Shaw/sub2api + OHLao 扩展契约）
```

### 4.2 必须平移的现有语义（逐项配单测）

1. 信封：`code===0` 取 `data`；非 0 抛归一化错误并保留 `status/code/message/reason/metadata` 及 `response.data.detail`。
2. 鉴权：存储键（`auth_token`/`refresh_token`/`auth_user`/`token_expires_at`/`pending_auth_session`）与 Vue 完全一致；401 单飞刷新（同文档 Promise + Web Locks 跨标签）+ 会话变更保护 + auth/quota 端点不刷新；刷新失败清会话跳 `/login?redirect=`。
3. 请求头：`Accept-Language`、GET `timezone`、admin/user UI 标记头；网关请求（如 `/v1/usage`）走 `gatewayRequest`（无信封、无会话刷新）。
4. 特殊码：ops 禁用 404、admin compliance 423、Retry-After、取消请求不误报网络错误、30s 超时、`credentials: 'include'`。
5. 分站感知：遵循后端注入的 `is_subsite` / `subsite_id`，分站上下文自动隐藏主站遥测轮询与主站专属入口（对齐 `OL.1.16` 隔离约束）。

### 4.3 隔离上游变更的机制

- **DTO 与领域模型分离**：`api/contracts/` 照抄后端 DTO，`api/domains/` 做映射与兼容兜底。
- **宽松运行时校验 + 契约测试**：关键接口（auth/keys/usage/payment/model-plaza/subsite）配脱敏 fixture 与契约单测，上游同步 PR 必跑；`check-boundaries.mjs` + ESLint 禁止业务层绕过 `domains/`。
- **版本注记**：每个 domain 文件头标明对应上游版本（起步 `v0.2.33-OL.1.0`）与后端 handler 路径。

---

## 5. 双平面并存：后端路由分发与零风险灰度

### 5.1 核心机制：Go `FrontendServer` 按路径分发两套 `index.html`

- **产物隔离**：Vue 产物保留 `backend/internal/web/dist/`；React 产物独立输出 `backend/internal/web/dist/react/`（Vite `base: '/react/'` 或独立资产前缀 `/react/assets/*`），构建互不清空、浏览器缓存互不串版。
- **分发规则与热切换开关（已拍板：DB 配置 + Admin 可视化热切换，环境变量兜底；默认空 = 100% Vue 等价）**：
  - **配置来源（优先级由高到低）**：① DB `settings` 键 `frontend_react_routes`（JSON 数组，含短 TTL 内存/Redis 缓存并在保存时主动广播失效）→ ② 环境变量/YAML `FRONTEND_REACT_ROUTES`（兜底与应急回退）。
  - **Admin 可视化热切换入口**：在 Vue Admin 设置页（功能开关 / 网关运维区）提供按批次或按路径前缀勾选的开关面板 + 「一键全退 Vue」应急按钮，保存后无需重启容器即刻生效，同时记录管理员审计日志。
  - **分发逻辑**：`FrontendServer` 匹配到启用前缀时吐 `dist/react/index.html`（复用同一套主站/分站 `window.__APP_CONFIG__` 注入与 CSP nonce），未命中则吐 Vue `dist/index.html`。API、网关（`/v1/*`、`/models`）、`studio`、`game`、SEO（`robots.txt`/`sitemap.xml`）与 `data/public` 本地覆写逻辑零改动。
- **跨平面跳转**：将当前生效的 `react_routes` 随 `window.__APP_CONFIG__` 下发给两端前端；同平面内走各自 SPA Router，跨平面（例如用户工作台点「管理后台」`/admin/*`，或管理后台点「返回前台」`/dashboard`）自动执行整页跳转（`window.location.assign`），凭同源 localStorage 登录态与外观键实现无缝衔接。
- **秒级无重启回滚**：线上任何批次发现异常，在 Admin 面板取消对应批次勾选或点「一键全退 Vue」即可 0 重启秒退 Vue。

### 5.2 明确不采用的方案

- 不引入微前端（qiankun / Module Federation）、不同页混挂 Vue+React 双运行时、不拆子域名（`react.ohlaoai.com` 会破坏登录态与分站白标）。

---

## 6. CI / 发布流程（统一通道）

- **PR CI（扩展 `backend-ci.yml`）**：新增 `frontend-react` job（pnpm 10 / Node 24 → `--frozen-lockfile` → `check:i18n` → `check:boundaries` → `lint` → `typecheck` → `vitest` 含契约测试 → `build`），并新增轻量一致性校验（两端 `@ai-design-system/{tokens,styles,effects,stream}` 版本号一致、i18n diff 为空、敏感扫描通过）。
- **Release（扩展 `release.yml` 与 `Dockerfile`）**：`build-frontend` 顺序执行 Vue → studio/haolema → `frontend-react`（落入 `dist/react/`）→ 统一打入 `frontend-dist` artifact 与 Go embed 二进制；生产环境仍按现有蓝绿双槽流程发布与回滚。
- **上游同步纪律**：每次同步上游 `Wei-Shaw/sub2api` 时，Vue 侧照常合入 Admin 改动，同时必跑 `frontend-react` 契约测试以捕捉后端 DTO 变动。

---

## 7. 分批迁移路线（Phase A 为主计划，Phase B 可选）

### Phase A：C 端全量迁入 React 19（主计划）

| 批次 | 范围 / 路由 | 核心目标与准出条件 |
|---|---|---|
| **-1 前置门禁（先做）** | **`design-assets` 补齐 `@ai-design-system/react` P0-1 ~ P0-5 并发布真包 `v1.44.4` / `v1.45.0`** | `pack:all` 产出 6 包 tgz；Core 30 + Portal + P0 修复项客户端交互单测全绿 |
| **0 脚手架对齐（改造 PR `#2`）** | `frontend-react/` 接入真 `@ai-design-system/react` + `tokens/styles/effects/stream`；移除 `make-local-vendor-stubs.mjs` 与裸色值样式；接入后端 `FrontendServer` 分发开关（默认空） | 内部预览开关下验证主站+分站注入、4 套主题+液态玻璃、登录态共享、跨平面跳转与零报错 |
| **1 公开只读** | `/model-plaza`（`/catalog`）、`/key-usage`、`/legal/:documentId`、`/docs`、`/docs/:slug` | 复用并升级 PR `#2` 页面到 Craft UI 原生组件；文案 diff 为空、390px/1440px 与明暗 4 主题视觉对照通过、灰度稳定 1 个周期 |
| **2 用户只读/轻交互** | `/available-channels`、`/monitor`、`/monitor/cards`、`/usage`、`/subscriptions`（只读）、`/orders` | 验收 P0-2/P0-3/P1-1/P1-4（`UiCombobox` 富分组筛选、`UiDateRangePicker`、`UiDataTable` SWR 零闪屏、`UiTrendChart`/`UiKineticRing`） |
| **3 用户核心工作台** | `/dashboard`、`/keys`、`/keys/connect`、`/profile`、`/redeem`、`/affiliate`(+rebates)、`/tickets`、`/team`、`/activities/*`、`/batch-image`、`/settings/mcp`、`/subsite-apply`、`/custom/:id`、`/image`、`/video`、`/studio` 入口 | 高频日常页；重点验收密钥脱敏/复制/IP 白名单、`UiRollingNumber` 零位移、看板娘充值精准播报事件、分站白标隔离守卫 |
| **4 Auth 与 OAuth** | `/login`、`/register`、`/email-verify`、`/forgot-password`、`/reset-password`、全量 OAuth callbacks、`/oauth/mcp/authorize` | 验证码（Turnstile/腾讯/阿里云）、2FA/Passkey、分站域名注册归属与 `frontend_url_allowlist` 密码重置回归全通 |
| **5 支付全链路** | `/purchase`、`/payment/qrcode`、`/payment/result`、`/payment/stripe`、`/payment/airwallex`、`/payment/stripe-popup`、微信支付 callback | 真金白银最后切；Stripe/Airwallex 懒加载分包、`paymentFlow` 恢复快照、`PAID/RECHARGING → COMPLETED` 履约轮询与分站充值倍率全链路实测 |
| **6 门户收尾** | `/`（Home）、`/:pathMatch(.*)*` NotFound | 结合 P2 展示动效组件，核对 SEO meta/注入配置/首屏 LCP 后切换，完成 Phase A |

### Phase B：Admin 后台（默认保留 Vue 3，远期可选）

- `/admin/*`、`/subsite-admin/*`、`/setup` 继续留在 `frontend/`（Vue 3.5 + `@ai-design-system/ui`），直接承接上游 `Wei-Shaw/sub2api` 的后台迭代。
- 仅当未来上游长期冻结或 Admin 自研差异超过 70% 时，再单独评估是否启动 Phase B 迁移与删除 `frontend/`。

---

## 8. 风险与对策

| 风险 | 对策 |
|---|---|
| 双平面并存期构建与包体积增加 | 路径过滤 CI + pnpm store 缓存；产物目录严格隔离（`dist/` vs `dist/react/`），互不影响运行时加载体积 |
| 双 SPA 同时触发 401 刷新竞争 | 存储键 100% 对齐 + `tokenRefresh` single-flight + 跨标签 Web Locks + 会话变更保护；跨平面整页跳转绝不同页共存 |
| PR `#2` 现有手写样式与 Craft UI 脱节 | 先过 Batch -1 补完 `@ai-design-system/react` P0 并 vendored 真包，PR `#2` 改造完成后再进入评审合并 |
| 主站 / 分站白标与权限守卫漏平移 | 每批 PR 强制核对 `is_subsite` 隔离清单（分站遥测跳过、分站主题默认、分站路由屏蔽、主/分站 `/settings/public` 实测） |
| 支付/Auth 回归 | 排在批次 4–5 + 专项回归清单 + `FRONTEND_REACT_ROUTES` 开关秒级回滚 Vue |
| 文案被顺手改写 | `sync-i18n.mjs --check` CI 门禁保证词条 diff 为空 |

---

## 9. 落地步骤（按顺序推进，全部 Draft PR 审批后合并）

1. **PR-0（更新 Draft PR `#1`，本文件）**：锁定「先补 `@ai-design-system/react` + C 端 React 19 / Admin Vue 3 双平面共存」策略与 §3.4 缺口清单。
2. **前置工作（Craft UI 设计库仓，Batch -1）**：按 §3.4 完成 **P0-1 ~ P0-5 + P1-1 ~ P1-3 / P1-5** 补齐与 React 19 客户端交互单测，发布 `v1.45.0` 并通过 `npm run pack:all` 生成 6 个同版本 tgz。
3. **PR-1（改造 Draft PR `#2`）**：同步 6 个 `v1.45.0` 真 tgz 至仓库，移除 `make-local-vendor-stubs.mjs` 与临时词条快照，将 Batch 0–1 页面迁至 `@ai-design-system/react` 原生组件，补齐 CI `frontend-react` job（仍不接正式路由）。
4. **PR-2（后端分发开关 + Admin 可视化热切换）**：在 Go `FrontendServer` 与 `SettingService` 加入 `frontend_react_routes`（DB 热加载 + 环境变量兜底，默认空 = 100% Vue）与审计日志，在 Vue Admin 设置页接入可视化分批热切换开关及一键回退 Vue 按钮，接入 `release.yml` / `Dockerfile` 双产物构建。
5. **PR-3 ~ PR-7**：按 §7 Phase A 批次 1 → 6 逐批交付、灰度和验收。

---

## 10. 已拍板决策记录（2026-12-28）

1. **终态边界（已锁定）**：**Phase A 全量迁 C 端（公开页 + 门户 + 用户工作台 + Auth + 支付 + 分站用户面）到 React 19，Admin 后台（`/admin/*`、`/subsite-admin/*`、`/setup`）长期保留 Vue 3 共存**，保住上游增量低成本同步优势。
2. **立即启动项（已锁定）**：先在 Craft UI 设计库仓补齐 **§3.4 P0-1 ~ P0-5 + P1-1 ~ P1-3 / P1-5**（含 React 19 客户端交互测试门禁），打标 `v1.45.0` 并通过 `npm run pack:all` 产出 6 个同版本真包。
3. **路由灰度载体（已锁定）**：采用 **DB `frontend_react_routes` + Admin 设置页可视化热切换开关**（免重启容器生效 + 审计日志 + 一键全退 Vue），保留环境变量 `FRONTEND_REACT_ROUTES` 兜底。
