<div align="center">

<img src="assets/logo.svg" alt="Sub2API" width="120" />

# OHLao Sub2API

[![Go](https://img.shields.io/badge/Go-1.27+-00ADD8.svg)](https://go.dev/)
[![React](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev/)
[![Vue](https://img.shields.io/badge/Vue-3.5+-4FC08D.svg)](https://vuejs.org/)
[![Design: OHLao Craft UI v27.101.1](https://img.shields.io/badge/Design-OHLao_Craft_UI_v27.101.1-111827.svg)](#what-this-fork-adds)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-336791.svg)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7+-DC382D.svg)](https://redis.io/)
[![License](https://img.shields.io/badge/License-LGPL--3.0-blue.svg)](LICENSE)
![Author: ohlao](https://img.shields.io/badge/Author-ohlao-111827.svg)
![QQ Group: 260789529](https://img.shields.io/badge/QQ%E4%BA%A4%E6%B5%81%E7%BE%A4-260789529-12B7F5.svg)

**Commercial production distribution of Sub2API — AI API gateway & multi-tenant operations platform for Claude Code, Codex CLI, Gemini CLI, Grok, and DeepSeek.**

Maintained commercial production fork currently merged through upstream **[Wei-Shaw/sub2api (`v0.2.33`)](https://github.com/Wei-Shaw/sub2api)** and published under **LGPL-3.0**. This repository serves OHLAO production deployments with a **rolling release cadence (`v<upstream>-OL.<seq>`)**; only the latest release is supported (no separate LTS backport branch or upstream drop-in compatibility guarantee).

[English](README.md) | [简体中文](README_CN.md) | [日本語](README_JA.md) | [Changelog](CHANGELOG.md) | [Deploy Guide](deploy/README.md) | [Security Policy](.github/SECURITY.md)

</div>

---

> [!IMPORTANT]
> **Project Positioning & Compliance Notice**
> - **Commercial Fork**: This is a self-operated commercial distribution built on `Wei-Shaw/sub2api`, not an independent community-governed project. Release tags track production rollouts and hotfixes.
> - **Operator Responsibility**: Optional commercial modules—including payment gateways (Alipay, WeChat Pay, Stripe, Airwallex, EasyPay, USDT), corporate invoicing, multi-tenant reseller subsites, and promotional activities—are controlled via runtime feature switches (`PaymentEnabled`, subsite/platform permissions). Deploying operators are solely responsible for upstream API resale terms, payment settlement, tax/invoicing, and regional regulatory compliance.
> - **Non-Financial Engagement**: Built-in daily check-in points and the optional lucky wheel (`oh-haolema`) are strictly in-site consumption-linked marketing activities, not financial, stored-value, or gambling products.

---

## Dual-Plane Frontend Architecture

To keep upstream sync cost manageable while delivering a differentiated customer experience, this fork intentionally maintains a **long-term dual-plane frontend architecture** (rather than a temporary rewrite in limbo; see [`docs/react-migration-plan.md`](docs/react-migration-plan.md)):

| Plane | Directory | Stack | Scope & Sync Strategy |
| --- | --- | --- | --- |
| **Customer Plane (C-Side)** | `frontend-react/` | React 19 + `@ai-design-system/react v27.101.1` | Public portal, auth, user workspace, recharge/billing, activity center, and subsite customer views — decoupled from upstream Vue churn. |
| **Admin Plane** | `frontend/` | Vue 3.5 + `@ai-design-system/ui v27.101.1` | `/admin/*`, `/subsite-admin/*`, `/setup` — intentionally kept close to upstream `Wei-Shaw/sub2api` to absorb upstream admin features and fixes at minimal conflict cost. |
| **Embedded Apps** | `apps/studio/`, `apps/haolema/` | Pure-Go / static SPA | Built into `dist/studio` and `dist/game` and embedded inside the single Go binary. |

---

## What This Fork Adds

- **OHLao Craft UI Design System (`@ai-design-system/* v27.101.1`)** — Pearl offers **4 genuinely distinct structural themes** (`Paper Ink`, `Liquid Glass`, `Obsidian Gold`, `Minimal Grid`) paired with **6 independent accent dots**, 3 font families, 4 size stops, 2 densities, and a unified topbar `[🎨] + [Light | Dark | System]` switcher (`Obsidian Gold` locks its miniature preview to obsidian/gold and activates dark mode on selection). Includes a persistent Quiet-Luxury Editorial public SPA shell (`/catalog` with official-vs-discount comparison table, `1680px` 3-column `/docs` with 8 category pills and sticky TOC, `/image`, `/video`), docked topbar page actions, unified 4-button **Recharge / Redeem** (`/purchase`), and unified single-page 4-tab **Activity Center** (`/activities`: Daily Check-In, Haolema Arena, Affiliate, Cashback History).
- **Multi-Tenant Subsite Reseller System (M1–M4)** — Self-service applications, custom CNAME domains with on-demand ACME TLS examples ([Caddy](deploy/caddy/Caddyfile.subsite.example) and [Nginx Stream SNI](deploy/nginx/subsite-stream-sni-plan-b.conf.example)), L1 distribution pricing caps, available/frozen commission ledger, subsite-issued redeem codes, scoped announcements, and three portal modes (`flagship`, `classic`, or a custom HTTPS destination). Owners have separate site, channel, finance, user, and support workspaces. Online payment refunds are reviewed through support tickets and processed by the main site using the original payment channel.
- **3-Party Support Tickets & Invoice Profiles** — Collaborative routing between end users, subsite owners, and platform admins with escalation, screenshot uploads, internal notes, SMTP email notifications, reusable corporate invoice profiles, and duplicate-invoice order guards.
- **Enterprise Teams & 3-Track Isolation** — Team owners and admins manage member roles, daily/monthly quotas, invite codes, shared wallet usage, team-scoped API keys, and usage exports. Personal balance, subscription plans, enterprise teams, and subsite rebates follow separate billing paths.
- **Commercial Operations Toolkit** — Six-tier cumulative spend membership discounts (snapshotted at request settlement), group-level `UltraFast` routing multiplier policy, Model Plaza price comparison, Channel Monitor V2, and built-in daily check-in points.
- **Bundled Pure-Go AI Studio & OH! Haolema Arena (Subsite-Aware & Theme-Synced)** — Single-binary integration of [`CraftStudio`](https://github.com/ohlao/CraftStudio) (pure-Go `/studio-api` over in-process gateway transport with optional external-provider lock) and [`oh-haolema`](https://github.com/ohlao/oh-haolema) (consumption-linked micro-points, budget-guarded lucky wheel, per-subsite platform authorization & owner toggles). Both shed duplicate chrome when embedded, live-sync computed CSS tokens across all 4 host structural themes, and integrate natively: Haolema routes points clicks directly to the host Daily Check-In tab, while Studio auto-exchanges the same-origin `auth_token` via `/studio-api/auth/embedded` to avoid login bounces on reload or fullscreen launch.
- **Gateway Security, Caching & Quick-Connect** — Base URL `/v1` alias tolerance middleware, P0 JSON depth DoS guard, P1 Anthropic usage sanitizer, strict `urlvalidator` SSRF checks and subsite `tls-ask` `EdgeSecret` gating, prompt-cache & streaming fixes, explicit `sticky_mode` (`session` / `turn` / `off`), higher-rate fallback confirmation, and `ohlao://connect` / `magpie://import` actions.
- **Pluggable Fiat & USDT (`EPUSDT`) Payments** — Built-in Alipay, WeChat Pay, Stripe, Airwallex, EasyPay (compatible with `alimpay-go`), and seamless USDT collection by mounting self-hosted [`GMWalletApp/epusdt`](https://github.com/GMWalletApp/epusdt) via EasyPay `customMethods` (`usdt.trc20`) without polluting the core gateway binary.

> **OHLao Twin-Star Ecosystem**: Pair **`OHLao Sub2API`** with our open-source ops & security radar **[`OHLao Ops`](https://github.com/ohlao/ohlao-ops)** (MIT) for cross-upstream RMB real-margin accounting, price-inversion alerts, and read-only DDoS / brute-force / payment-anomaly protection.

---

## Quick Start (Docker Compose)

1. Enter `deploy/`, copy `.env.example` to `.env`, and configure database passwords and ports:

   ```bash
   cd deploy
   cp .env.example .env
   ```

2. Pull or build images and start Sub2API + PostgreSQL + Redis:

   ```bash
   docker compose up -d
   docker compose logs -f sub2api
   ```

3. Open `http://localhost:8080` (check logs for generated initial admin credentials if `ADMIN_EMAIL` / `ADMIN_PASSWORD` were left empty).

For **Multi-Tenant Subsite CNAME & On-Demand TLS**, see [`deploy/nginx/subsite-stream-sni-plan-b.conf.example`](deploy/nginx/subsite-stream-sni-plan-b.conf.example) and [`deploy/caddy/Caddyfile.subsite.example`](deploy/caddy/Caddyfile.subsite.example).

> **Reverse Proxy / WAF Tip**: Never enforce browser JavaScript anti-bot shields (e.g., SafeLine JS challenge or Cloudflare Under-Attack JS challenge) on server-to-server EasyPay `/mapi.php` calls or `/api/v1/payment/webhook/*` callbacks; use IP allowlisting / loopback routing + signature verification instead.

---

## Build from Source

Prerequisites: **Go 1.27+**, **Node.js 22+**, **pnpm 9+**.

```bash
# 1. Build Vue admin/base frontend assets into backend/internal/web/dist
cd frontend
pnpm install --frozen-lockfile
pnpm run build

# 2. Build React 19 C-side frontend into backend/internal/web/dist/react
cd ../frontend-react
pnpm install --frozen-lockfile
pnpm run build:embed

# 3. Build embedded AI Studio (/studio/) & Haolema (/game/) assets
cd ..
node scripts/build-embedded-apps.mjs

# 4. Build static single Go binary (includes Studio pure-Go runtime + embedded UIs)
cd backend
CGO_ENABLED=0 go build -tags embed -trimpath -o ../sub2api ./cmd/server
```

---

## Acknowledgments & License

- Built upon upstream **[`Wei-Shaw/sub2api`](https://github.com/Wei-Shaw/sub2api)** (`v0.2.33`), retaining upstream commit history prior to customization.
- Distributed under the **[GNU Lesser General Public License v3.0 (LGPL-3.0)](LICENSE)**.
