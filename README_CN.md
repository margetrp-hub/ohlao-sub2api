<div align="center">

<img src="assets/logo.svg" alt="Sub2API" width="120" />

# OHLao Sub2API

[![Go](https://img.shields.io/badge/Go-1.27+-00ADD8.svg)](https://go.dev/)
[![React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev/)
[![Vue](https://img.shields.io/badge/Vue-3.5+-4FC08D.svg)](https://vuejs.org/)
[![Design: OHLao Craft UI v27.101.1](https://img.shields.io/badge/Design-OHLao_Craft_UI_v27.101.1-111827.svg)](#这个分支新增了什么)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-336791.svg)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7+-DC382D.svg)](https://redis.io/)
[![License](https://img.shields.io/badge/License-LGPL--3.0-blue.svg)](LICENSE)
![Author: ohlao](https://img.shields.io/badge/Author-ohlao-111827.svg)
![QQ交流群: 260789529](https://img.shields.io/badge/QQ%E4%BA%A4%E6%B5%81%E7%BE%A4-260789529-12B7F5.svg)

**OHLAO 商业生产发行版 —— 面向企业、商业分销与多模型聚合站长打造的 AI API 分发网关（对接 Claude Code、Codex CLI、Gemini CLI、Grok 与 DeepSeek）。**

本仓库是 **[`Wei-Shaw/sub2api`（已同步至 `v0.2.35`）](https://github.com/Wei-Shaw/sub2api)** 的商业自营生产发行分支，遵循 **LGPL-3.0** 协议公开源码。发版采用面向生产线的**滚动节奏（`v<上游>-OL.<序号>`）**，仅维护最新 Release，不提供独立 LTS 长期支持分支或无损兼容承诺。

[English](README.md) | 简体中文 | [日本語](README_JA.md) | [更新日志](CHANGELOG.md) | [部署手册](deploy/README.md) | [安全策略](.github/SECURITY.md)

</div>

---

> [!IMPORTANT]
> **项目定位与合规声明**
> - **商业发行分支定位**：本仓库服务于 OHLAO 自营商业生产环境（并非社区治理型开源项目），版本号与发版频率与线上持续交付保持一致。
> - **运营方合规责任**：内置的支付通道（支付宝、微信、Stripe、Airwallex、EasyPay、USDT）、企业开票抬头、多租户分站白标与抽成、以及消费营销活动均为可开关的技术能力模块（通过 `PaymentEnabled`、分站/平台权限开关控制）。任何部署或二次运营本项目的组织/个人，须自行承担上游 API 转售条款、支付清算、税务开票及所在地法律法规的合规责任。
> - **非金融属性说明**：内置的每日签到积分与可选幸运转盘（`oh-haolema`）仅作为站内消费附带的营销互动玩法，不构成金融产品、储值凭证或博彩服务。

---

## 双平面前端架构

为兼顾上游低冲突同步与 C 端商业体验，本仓库有意识采用**长期共存的双平面前端架构**（而非遗留过渡态，详见 [`docs/react-migration-plan.md`](docs/react-migration-plan.md)）：

| 平面 | 目录 | 技术栈 | 职责与同步策略 |
| --- | --- | --- | --- |
| **C 端客户平面** | `frontend-react/` | React 19 + `@ai-design-system/react v27.101.1` | 公开门户、登录认证、用户工作台、充值账单、活动中心与分站用户面 —— 彻底脱离上游 Vue 变动冲突面。 |
| **Admin 管理平面** | `frontend/` | Vue 3.5 + `@ai-design-system/ui v27.101.1` | `/admin/*`、`/subsite-admin/*`、`/setup` —— 刻意贴近上游 `Wei-Shaw/sub2api`，低成本吸收上游管理端新功能与修复。 |
| **内嵌子应用** | `apps/studio/`、`apps/haolema/` | 纯 Go / 静态 SPA | 构建后分别产出至 `dist/studio` 与 `dist/game`，随单一 Go 二进制嵌入分发。 |

---

## 这个分支新增了什么

1. **OHLao Craft UI 设计系统（`@ai-design-system/* v27.101.1`）**
   - Pearl 控制台提供 **4 套结构与材质真正差异化的精选主题**（`温润纸墨`、`液态玻璃`、`黑金奢曜`、`极简工程`）+ **6 颗独立点缀色** + **3 种字体 / 4 档字号 / 2 档密度**，顶栏统一 `[🎨] + [浅色 | 深色 | 跟随系统]` 三态切换。其中「黑金奢曜」在浅色模式下预览仍锁定曜石黑金并支持一键切入深色模式。
   - **统一公共门户与交互文档**：`/catalog`（模型广场，含官方价 vs 折扣价对比表）、`/docs`（`1680px` 三栏宽屏文档 + 顶部 8 分类栏 + 右侧吸顶 TOC）、`/image`、`/video` 共用持久化 `PublicSiteLayout`（分段胶囊顶栏 + 当前页朱砂红点 + 实心 `控制台 ↗`），支持无刷新 SPA 切页与 Pinia 缓存。
   - **单页业务中心与顶栏收口**：用户侧栏前五项收敛为 `充值/兑换 → 个人总览 → API 密钥 → 使用记录 → 模型中心`；新增 4 按钮统一切换的 **充值/兑换（`/purchase`）** 与 4 Tab **活动中心（`/activities`：每日签到 / 薅乐马大厅 / 邀请返利 / 返现记录）**；全站用户端与管理端页面操作按钮统一收拢至顶栏。

2. **多租户分站白标系统（Subsite M1–M4）**
   - 支持普通用户在线申请开通分站、绑定独立自定义域名（附带 [`Caddyfile.subsite.example`](deploy/caddy/Caddyfile.subsite.example) 与 [`subsite-stream-sni-plan-b.conf.example`](deploy/nginx/subsite-stream-sni-plan-b.conf.example) 按需签发 TLS 证书）。
   - 分站站长工作台按站点、渠道、财务、用户、工单分区管理，支持 L1 分组加价、可用/冻结佣金、分站兑换码与独立公告，以及三种白标首页模式（旗舰网格 / 极简经典 / 自定义 HTTPS 外链）。
   - 客户在线充值退款由主站按原支付渠道办理。分站长可在工作台初审，客户退款咨询和订单信息通过工单核实。

3. **三方协同工单 & 企业开票抬头簿**
   - 支持 **普通用户 ↔ 分站站长 ↔ 总站管理员** 三方工单流转与一键升级，内置工单截图附件、管理员内部备注与 SMTP 邮件通知。
   - 内置企业发票抬头自动记忆与历史订单勾选防重开票，杜绝同一充值订单重复申领发票。

4. **企业团队版（Enterprise Teams）与三轨互斥结算隔离**
   - 支持申请或加入企业团队；团队工作台集中管理成员角色、日/月配额、邀请码、共享资金使用、团队专属 API Key 和用量导出。
   - **个人余额 / 订阅套餐 / 企业团队 / 分站返佣**按各自规则独立结算，不跨轨叠加。

5. **商业化运营增强**
   - **六档累计消费会员折扣**（在请求受理与异步结算阶段完整保留折扣快照，侧栏直接展示专属等级徽章）、**分组级 UltraFast 倍率策略**、**模型广场实时比价**、**渠道健康监控 V2**，以及收编进「活动中心」的每日签到、积分兑换与外部账号绑定。

6. **内置纯 Go `AI 创作台` 与 `OH! 薅乐马`（分站感知 & 主题联动）**
   - 单文件二进制内嵌 **[`CraftStudio`](https://github.com/ohlao/CraftStudio)**（纯 Go `/studio-api` 进程内网关传输，可选锁定个人供应商）与 **[`oh-haolema`](https://github.com/ohlao/oh-haolema)**（消费返积分、预算守门幸运转盘、分站级平台授权与站长开关）。
   - 嵌入态均已去除重复品牌头、主题/语言开关与退出按钮，首帧即实时同步宿主 4 套结构主题的计算 CSS 变量；「AI 创作台」支持同源 `auth_token` 自动换取 `/studio-api/auth/embedded` 会话（刷新与全屏 `↗` 不回跳登录页），「薅乐马」积分入口直跳宿主「每日签到」Tab。

7. **网关安全、缓存与快捷接入增强**
   - 内置 **Base URL `/v1` 路径别名容错中间件**、**JSON 深度 DoS 防护**、**Anthropic usage 净化**、**SSRF `urlvalidator` 校验**与分站 `tls-ask` `EdgeSecret` 严格校验，并强化 OPS 观测与在途缓存上限。
   - 集成 Prompt 缓存与流式修复、显式 `sticky_mode`（`session` / `turn` / `off`）、高倍率回退确认，以及 API 密钥页 `ohlao://connect` 与 `magpie://import` 快捷导入。

8. **法币与 USDT（`EPUSDT`）零侵入支付对接**
   - 原生支持支付宝、微信支付、Stripe、Airwallex 与 EasyPay V1 协议（可搭配轻量 Go 支付宝经营码引擎如 `alimpay-go`）。
   - 通过后台 EasyPay 实例 `customMethods`（例如映射 `usdt_trc20` → `usdt.trc20`），即可零改动挂载独立容器部署的 **[`GMWalletApp/epusdt`](https://github.com/GMWalletApp/epusdt)**（AGPL-3.0 协议与本仓物理隔离，不污染主站进程与重启周期）。

> **OHLao 开源生态双子星**：建议将 **`OHLao Sub2API`**（网关商业分发）搭配开源运维台 **[`OHLao Ops`](https://github.com/ohlao/ohlao-ops)**（MIT 协议）联合使用，获得 **跨 10+ 种开源上游号池总览、真实人民币毛利自动对账、倍率掺水预警、DDoS/爆破/掉单实时雷达**。

---

## 3 分钟快速部署（Docker Compose）

1. 进入 `deploy/` 目录并准备环境变量：

   ```bash
   cd deploy
   cp .env.example .env
   ```

2. 拉起服务（PostgreSQL + Redis + Sub2API）：

   ```bash
   docker compose up -d
   docker compose logs -f sub2api
   ```

3. 访问 `http://localhost:8080`；若 `.env` 未预设管理员账密，请从容器启动日志查看初始生成凭据。

### 生产与支付网关避坑提示

- **分站独立域名 CNAME**：请参考 [`deploy/nginx/subsite-stream-sni-plan-b.conf.example`](deploy/nginx/subsite-stream-sni-plan-b.conf.example)（公网 443 按 SNI 分流主站与 Caddy 动态签发容器）与 [`deploy/caddy/Caddyfile.subsite.example`](deploy/caddy/Caddyfile.subsite.example)。
- **支付防绕过与 WAF 配置**：服务端 `http.Client` 不执行浏览器 JavaScript。**切勿对 EasyPay 创单接口（`/mapi.php`）或异步回调路径（`/api/v1/payment/webhook/*`）开启雷池 WAF / Cloudflare 浏览器 JS 动态人机挑战**，否则会导致创单超时或付款不到账；支付接口应通过内网直连 / 回源白名单 + HMAC/MD5 签名验签防护。

---

## 本地源码构建

环境要求：**Go 1.27+**、**Node.js 22+**、**pnpm 9+**。

```bash
# 1. 构建 Vue 管理端/基础前端静态资源（产出至 backend/internal/web/dist）
cd frontend
pnpm install --frozen-lockfile
pnpm run build

# 2. 构建 React 19 C 端前端静态资源（产出至 backend/internal/web/dist/react）
cd ../frontend-react
pnpm install --frozen-lockfile
pnpm run build:embed

# 3. 构建并嵌入 AI 创作台（/studio/）与 薅乐马（/game/）（必须在主前端构建之后执行）
cd ..
node scripts/build-embedded-apps.mjs

# 4. 编译包含纯 Go Studio 运行时与内嵌前端的单文件二进制
cd backend
CGO_ENABLED=0 go build -tags embed -trimpath -o ../sub2api ./cmd/server
```

---

## 致谢与开源协议

- 感谢上游项目 **[`Wei-Shaw/sub2api`](https://github.com/Wei-Shaw/sub2api)** 提供的稳定网关与账本底座（本仓基于上游 `v0.2.35` 持续演进）。
- 本项目遵循 **[GNU Lesser General Public License v3.0 (LGPL-3.0)](LICENSE)** 开源协议。
