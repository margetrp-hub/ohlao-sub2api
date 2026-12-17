<div align="center">

<img src="assets/logo.svg" alt="Sub2API" width="120" />

# OHLao Sub2API

[![Go](https://img.shields.io/badge/Go-1.27+-00ADD8.svg)](https://go.dev/)
[![Vue](https://img.shields.io/badge/Vue-3.5+-4FC08D.svg)](https://vuejs.org/)
[![Design: OHLao Craft UI v1.23](https://img.shields.io/badge/Design-OHLao_Craft_UI_v1.23-111827.svg)](#what-this-fork-adds)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-336791.svg)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7+-DC382D.svg)](https://redis.io/)
[![License](https://img.shields.io/badge/License-LGPL--3.0-blue.svg)](LICENSE)
![Author: ohlao](https://img.shields.io/badge/Author-ohlao-111827.svg)
![QQ Group: 260789529](https://img.shields.io/badge/QQ%E4%BA%A4%E6%B5%81%E7%BE%A4-260789529-12B7F5.svg)

**Production-ready AI API gateway & commercial operations platform for Claude Code, Codex CLI, Gemini CLI, Grok, and DeepSeek.**

Maintained fork currently rebased through upstream **[Wei-Shaw/sub2api (`v0.2.29`)](https://github.com/Wei-Shaw/sub2api)**. This repository adds commercial multi-tenant subsites, enterprise teams, 3-party support and invoice workflows, and the **OHLao Craft UI** design system.

English | [简体中文](README_CN.md) | [Changelog](CHANGELOG.md) | [Deploy Guide](deploy/README.md) | [Security Policy](.github/SECURITY.md)

</div>

---

## What This Fork Adds

- **OHLao Craft UI Design System (`AI-Design-System v1.23.0`)** — Pearl offers **4 genuinely distinct structural themes** (`Paper Ink`, `Liquid Glass`, `Obsidian Gold`, `Minimal Grid`) paired with **6 independent accent dots**, 3 font families, 4 size stops, 2 densities, and a unified topbar `[🎨] + [Light | Dark | System]` switcher (`Obsidian Gold` locks its miniature preview to obsidian/gold and activates dark mode on selection). Includes a persistent Quiet-Luxury Editorial public SPA shell (`/catalog` with official-vs-discount comparison table, `1680px` 3-column `/docs` with 8 category pills and sticky TOC, `/image`, `/video`), docked topbar page actions, unified 4-button **Recharge / Redeem** (`/purchase`), and unified single-page 4-tab **Activity Center** (`/activities`: Daily Check-In, Haolema Arena, Affiliate, Cashback History).
- **Multi-Tenant Subsite Reseller System (M1–M4)** — Self-service applications, custom CNAME domains with on-demand ACME TLS examples ([Caddy](deploy/caddy/Caddyfile.subsite.example) and [Nginx Stream SNI](deploy/nginx/subsite-stream-sni-plan-b.conf.example)), L1 distribution pricing caps, available/frozen commission ledger, subsite-issued redeem codes, scoped announcements, and three portal modes (`flagship`, `classic`, or a custom HTTPS destination). Owners have separate site, channel, finance, user, and support workspaces. Online payment refunds are reviewed through support tickets and processed by the main site using the original payment channel.
- **3-Party Support Tickets & Invoice Profiles** — Collaborative routing between end users, subsite owners, and platform admins with escalation, screenshot uploads, internal notes, SMTP email notifications, reusable corporate invoice profiles, and duplicate-invoice order guards.
- **Enterprise Teams & 3-Track Isolation** — Team owners and admins manage member roles, daily/monthly quotas, invite codes, shared wallet usage, team-scoped API keys, and usage exports. Personal balance, subscription plans, enterprise teams, and subsite rebates follow separate billing paths.
- **Commercial Operations Toolkit** — Six-tier cumulative spend membership discounts (snapshotted at request settlement), group-level `UltraFast` routing multiplier policy, Model Plaza price comparison, Channel Monitor V2, and built-in daily check-in points.
- **Bundled Pure-Go AI Studio & OH! Haolema Arena (Subsite-Aware & Theme-Synced)** — Single-binary integration of [`image-agent-studio`](https://github.com/margetrp-hub/image-agent-studio) (pure-Go `/studio-api` over in-process gateway transport with optional external-provider lock) and [`sub2api-horse-arena`](https://github.com/margetrp-hub/sub2api-horse-arena) (consumption-linked micro-points, budget-guarded lucky wheel, per-subsite platform authorization & owner toggles). Both shed duplicate chrome when embedded, live-sync computed CSS tokens across all 4 host structural themes, and integrate natively: Haolema routes points clicks directly to the host Daily Check-In tab, while Studio auto-exchanges the same-origin `auth_token` via `/studio-api/auth/embedded` to avoid login bounces on reload or fullscreen launch.
- **Gateway Security, Caching & Quick-Connect** — Base URL `/v1` alias tolerance middleware, P0 JSON depth DoS guard, P1 Anthropic usage sanitizer, strict `urlvalidator` SSRF checks and subsite `tls-ask` `EdgeSecret` gating, prompt-cache & streaming fixes, explicit `sticky_mode` (`session` / `turn` / `off`), higher-rate fallback confirmation, and `ohlao://connect` / `magpie://import` actions.
- **Pluggable Fiat & USDT (`EPUSDT`) Payments** — Built-in Alipay, WeChat Pay, Stripe, Airwallex, EasyPay (compatible with `alimpay-go`), and seamless USDT collection by mounting self-hosted [`GMWalletApp/epusdt`](https://github.com/GMWalletApp/epusdt) via EasyPay `customMethods` (`usdt.trc20`) without polluting the core gateway binary.

> **OHLao Twin-Star Ecosystem**: Pair **`OHLao Sub2API`** with our open-source ops & security radar **[`OHLao Ops`](https://github.com/margetrp-hub/ohlao-ops)** (MIT) for cross-upstream RMB real-margin accounting, price-inversion alerts, and read-only DDoS / brute-force / payment-anomaly protection.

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
# 1. Build main frontend assets into backend/internal/web/dist
cd frontend
pnpm install --frozen-lockfile
pnpm run build

# 2. Build embedded AI Studio (/studio/) & Haolema (/game/) assets
cd ..
node scripts/build-embedded-apps.mjs

# 3. Build static single Go binary (includes Studio pure-Go runtime + embedded UIs)
cd backend
CGO_ENABLED=0 go build -tags embed -trimpath -o ../sub2api ./cmd/server
```

---

## Acknowledgments & License

- Built upon upstream **[`Wei-Shaw/sub2api`](https://github.com/Wei-Shaw/sub2api)** (`v0.2.29`), retaining upstream commit history prior to customization.
- Distributed under the **[GNU Lesser General Public License v3.0 (LGPL-3.0)](LICENSE)**.
