<div align="center">

<img src="assets/logo.svg" alt="Sub2API" width="120" />

# OHLao Sub2API

[![Go](https://img.shields.io/badge/Go-1.25+-00ADD8.svg)](https://go.dev/)
[![Vue](https://img.shields.io/badge/Vue-3.5+-4FC08D.svg)](https://vuejs.org/)
[![Design: OHLao Craft UI](https://img.shields.io/badge/Design-OHLao_Craft_UI-111827.svg)](#这个分支新增了什么)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-336791.svg)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7+-DC382D.svg)](https://redis.io/)
[![License](https://img.shields.io/badge/License-LGPL--3.0-blue.svg)](LICENSE)
![Author: ohlao](https://img.shields.io/badge/Author-ohlao-111827.svg)
![QQ交流群: 260789529](https://img.shields.io/badge/QQ%E4%BA%A4%E6%B5%81%E7%BE%A4-260789529-12B7F5.svg)

**面向企业、商业分销与多模型聚合站长打造的开源 AI API 分发网关（对接 Claude Code、Codex CLI、Gemini CLI、Grok 与 DeepSeek）。**

本仓库当前已合并上游 **[`Wei-Shaw/sub2api`（`v0.2.29`）](https://github.com/Wei-Shaw/sub2api)**，并持续维护二开功能：**多租户分站白标、三方工单与发票抬头簿、企业团队共享池、独立计费隔离和 OHLao Craft UI**。

[English](README.md) | 简体中文 | [部署手册](deploy/README.md) | [安全策略](.github/SECURITY.md)

</div>

---

## 这个分支新增了什么

1. **OHLao Craft UI 设计系统**
   - Pearl 是共用的界面框架与外壳，当前提供 **8 种配色、明暗模式、装饰样式、字体与字号、紧凑/舒适密度**等外观选项。配色是同一界面框架中的选项，不代表独立应用壳。
   - 管理端和账户工作台使用响应式布局，长列表按需加载；白标门户首页（`PaperGrid`）和交互式 API 文档（`/docs`）可读取站点设置。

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
   - **六档累计消费会员折扣**（在请求受理与异步结算阶段完整保留折扣快照）、**分组级 UltraFast 倍率策略**、**模型广场实时比价**、**渠道健康监控 V2** 与站内每日签到积分账户。

6. **法币与 USDT（`EPUSDT`）零侵入支付对接**
   - 原生支持支付宝、微信支付、Stripe、Airwallex 与 EasyPay V1 协议（可搭配轻量 Go 支付宝经营码引擎如 `alimpay-go`）。
   - 通过后台 EasyPay 实例 `customMethods`（例如映射 `usdt_trc20` → `usdt.trc20`），即可零改动挂载独立容器部署的 **[`GMWalletApp/epusdt`](https://github.com/GMWalletApp/epusdt)**（AGPL-3.0 协议与本仓物理隔离，不污染主站进程与重启周期）。

> **OHLao 开源生态双子星**：建议将 **`OHLao Sub2API`**（网关商业分发）搭配开源运维台 **[`OHLao Ops`](https://github.com/margetrp-hub/ohlao-ops)**（MIT 协议）联合使用，获得 **跨 10+ 种开源上游号池总览、真实人民币毛利自动对账、倍率掺水预警、DDoS/爆破/掉单实时雷达**。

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

环境要求：**Go 1.25+**、**Node.js 22+**、**pnpm 9+**。

```bash
# 1. 构建前端静态资源（产出至 backend/internal/web/dist）
cd frontend
pnpm install --frozen-lockfile
pnpm run build

# 2. 编译包含内嵌前端的单文件纯 Go 二进制
cd ../backend
CGO_ENABLED=0 go build -tags embed -trimpath -o ../sub2api ./cmd/server
```

---

## 致谢与开源协议

- 感谢上游项目 **[`Wei-Shaw/sub2api`](https://github.com/Wei-Shaw/sub2api)** 提供的稳定网关与账本底座（本仓基于 `v0.2.26` 继承上游提交历史演进）。
- 本项目遵循 **[GNU Lesser General Public License v3.0 (LGPL-3.0)](LICENSE)** 开源协议。
