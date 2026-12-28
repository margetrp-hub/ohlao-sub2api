# frontend-react — ohlao-sub2api React 19 前端（第 0–1 批）

渐进替换 Vue 3 前端的 React 19 SPA，与 `frontend/` 长期并存、按路由灰度切换。
方案见 `docs/react-migration-plan.md`（§3 目录 / §4 API 薄封装 / §7 批次）。
**本批不接任何正式路由、不改线上文案、不动 Vue 代码与后端。**

## 本批交付（批次 0 脚手架 + 批次 1 公开只读页）

| 路由 | 页面 | 数据来源（实查 Vue 源码） |
|---|---|---|
| `/model-plaza`、`/catalog`（`/models`→`/catalog`） | 模型广场：搜索、平台筛选、分组卡、模型价表（输入/输出/缓存读/缓存写/官方价/倍率、高峰与订阅/专属徽标） | `GET /api/v1/model-plaza`（Vue `api/modelPlaza.ts`，公开，带 token 返回专属分组/倍率；开关关时 404） |
| `/key-usage` | API Key 用量查询：key 输入（清洗规则同 Vue）、今日/7天/30天/自定义、按日天数、详情/Token 统计/按日明细/模型统计 | 网关 `GET /v1/usage?start_date&end_date&days&timezone`，`Authorization: Bearer <用户 API Key>`（Vue `KeyUsageView.vue`，key 不存储） |
| `/legal/:documentId` | 法律文档：标题/更新日期/Markdown 正文（marked+DOMPurify，同 Vue 栈）、不存在/加载失败/空正文状态 | 公开设置 `login_agreement_documents`（无独立接口）；`admin-compliance` 见下方阻塞 |
| `/docs`、`/docs/:slug` | 开发文档：分组目录、搜索、桌面/CLI 切换、代码块复制、表格/下载/链接/资源、上下篇、旧 `?page=` 链接升级 | 无后端接口：Vue `ui/public/docs.ts`+`docGuides.ts` 纯 TS 内容构建器**逐字移植**到 `src/features/docs/content/` |

## 结构

```
frontend-react/
  package.json / vite.config.ts / tsconfig.json / index.html
    index.html 注入点与 Vue 对齐：标题/branding、window.__APP_CONFIG__ 公开设置、
    CSP nonce 占位 __CSP_NONCE_VALUE__、主题预置脚本（同 Vue 逻辑）
  scripts/
    sync-i18n.mjs              词条只读同步 + sha256 diff 校验（--check 为 CI 门）
    check-boundaries.mjs       API 边界 lint（见下）
    make-local-vendor-stubs.mjs 本地缺 vendor tgz 时的 stub（见下）
  src/
    main.tsx                   注入配置 → i18n → router → mount（同 Vue 顺序）
    app/                       Shell 布局壳、router 路由表、guards 守卫骨架、useLocale
    api/
      url.ts                   平移 Vue api/url.ts（/api/v1、VITE_API_BASE_URL、gateway URL）
      transport.ts             唯一 HTTP 出口（见下）
      tokenRefresh.ts          401 单飞刷新（同文档共享 Promise + Web Locks 跨标签、
                               会话变更保护、存储键与 Vue 完全一致）
      adminUIRequest.ts        平移 admin/user UI 标记头判定
      contracts/               上游 DTO 类型（catalog/keyUsage/legal/docs/auth/publicSettings）
      domains/                 catalog/keyUsage/legal/docs/auth —— 页面只调这一层
    stores/                    zustand：auth（localStorage 登录态的响应式视图）、app（公开设置）
    i18n/                      运行时 t()（key 查找 + {param} 插值、en 回退）、
                               locale 持久化键 sub2api_locale（+ Vue 的 ohlao-language 等副键）、
                               messages.generated.ts 词条快照（见下）
    features/                  model-plaza / key-usage / legal / docs（含 content 逐字移植）
    components/                StateViews（loading/error/empty）、Markdown
    styles/global.css          Craft 液态玻璃：真透明 + backdrop-filter、柔影、无硬线白边；
                               色板锚点取自 Vue index.html（#f4efe4/#271f1a、暗色 #16120f/#f2eadc）
    lib/format.ts
```

### API 三层纪律（lint 约定）

`features/`、`components/`、`app/` **只能** import `api/domains/*`；
禁止 import `api/transport` / `api/tokenRefresh`、禁止裸 `fetch(`、
禁止硬编码 `'/api/'` 字符串、禁止 axios。`npm run check:boundaries` 强制执行
（ESLint 落地后迁为规则，脚本保留为 CI 兜底）。

transport 平移的 Vue `api/client.ts` 语义：信封 `{code,message,data}`（`code===0`
取 data）、错误归一化 `{status,code,message,reason,metadata,response:{data:{detail}}}`、
`auth_token` Bearer、`Accept-Language`、GET `timezone` 参数、admin/user 标记头、
30s 超时、`credentials:'include'`（withCredentials）、401 单飞刷新重试一次
（auth 端点与 quota 上游失败不刷新、刷新失败清会话跳 `/login?redirect=`）、
ops 禁用 404、admin compliance 423、Retry-After、取消不误报网络错误。
网关请求（`/v1/usage`）走 transport 的 `gatewayRequest`（无信封、无会话刷新）。

存储键与 Vue 完全一致（灰度期共享登录态的前提）：
`auth_token` / `refresh_token` / `auth_user` / `token_expires_at` / `sub2api_locale`。

### i18n / 文案零改动

- 单一事实源是 `../frontend/src/i18n/locales/{zh,en}`（common/user/admin-extra 等模块）。
  `npm run sync:i18n` 只读拷贝到 `src/i18n/locales-synced/` 并写 sha256 manifest；
  `npm run check:i18n` 校验 diff 为空（CI 门）。**禁止手改拷贝。**
- 本地独立检出拿不到词条全文时，运行时用 `src/i18n/messages.generated.ts`：
  2026-12-28 从 Vue 词条源**逐字抽取**的第 1 批子树快照
  （common/home/keyUsage/legal/adminCompliance/nav/modelPlaza，zh+en），
  文件头标注 GENERATED、禁止手改；入仓后由同步脚本的完整词条树取代。
- 页面文案全部复用现有 i18n key；docs 正文逐字移植；未新造任何线上文案。

### 设计库依赖与本地 stub

`package.json` 锁定 `@ai-design-system/{effects,styles,tokens,ui}` 为
`file:../frontend/vendor/ai-design-system-*-1.44.2.tgz`（与 Vue 侧同版本）。
React 代码暂不 import 这些包（方案 §3.2：只共享框架无关的 tokens/styles，
Vue 组件包不复用；tokens CSS 入口待入仓后核实再接，见 `styles/global.css` TODO）。
独立检出缺 tgz 时先跑 `npm run vendor:stubs` 生成最小 stub（只补缺失、绝不覆盖
真实文件），`npm install` 即可通过；stub 位于 `../frontend/vendor/`，**不是交付物，
不要提交**。本地 `package-lock.json` 是对 stub 生成的，已 gitignore；
入仓后按方案用 pnpm 9 重新生成 lockfile。

## 本地验证（2026-12-28）

```bash
npm run vendor:stubs   # 仅独立检出需要
npm install
npm run build          # tsc --noEmit && vite build —— 通过
npm run check:boundaries  # 通过
node scripts/sync-i18n.mjs  # 独立检出：提示源缺失、走快照，exit 0
npm run preview        # http://localhost:4174
```

- build 产物：入口 gzip ≈129 kB，DocsPage ≈34 kB、Markdown ≈29 kB（懒加载分包）。
- sync 脚本另在临时假源上验证：拷贝 → `--check` 通过 → 篡改拷贝 → `--check` exit 1。
- 无头 Chromium 截图逐页自查（桌面 1440 + 移动 390），7 张存于仓库外
  `shots/`（01 模型广场 / 02 key-usage / 03 legal / 04 docs / 05 docs-codex /
  06 模型广场移动 / 07 docs 移动），0 pageerror。截图时用浏览器层 fixture
  拦截 `/model-plaza` 与 `/settings/public` 以验证有数据布局——fixture 只在
  截图脚本里，**应用代码内无任何假数据**；无后端时广场/legal 显示真实错误/空状态。
- 未验证：真实后端联调（无可用实例）、真实 vendor tgz 下的 install、
  Go 分发开关（方案 §5，独立 PR）、暗色主题截图（CSS 已含 dark 变量）。

## 阻塞 / TODO

1. **legal `admin-compliance` 正文**：Vue 构建期 import 仓库根
   `docs/legal/admin-compliance.{zh,en}.md?raw`；本目录入仓后按同样方式接
   `../../../docs/legal/`。此前该文档显示 `legal.empty` 空状态，不造假文本
   （`src/api/domains/legal.ts` 头注释）。
2. **设计 token 接入**：核实 vendored `@ai-design-system/tokens` 1.44.2 的 CSS
   入口后，把 `styles/global.css` 的字面量换成共享 token（方案 §3.3）。
3. **词条全量同步**：入仓后跑 `sync:i18n` 并把运行时切到同步树，删快照。
4. **守卫等价**：setup 重定向、simple mode、feature flags、admin compliance、
   batch-image/subsite 访问检查随对应批次补（`src/app/guards.tsx`）。
5. **构建产物进 Go embed**（`dist/react/` + 路由切换表）是方案 §5 的独立 PR，
   本批 `vite.config.ts` 只做独立构建，`emptyOutDir` 未触碰 Vue 产物。
6. 路由标题/meta、SEO 注入与 Vue `titleKey` 的等价处理随灰度批次补。
