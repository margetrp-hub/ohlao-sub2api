<div align="center">

<img src="assets/logo.svg" alt="Sub2API" width="120" />

# OHLao Sub2API

[![Go](https://img.shields.io/badge/Go-1.27+-00ADD8.svg)](https://go.dev/)
[![Vue](https://img.shields.io/badge/Vue-3.5+-4FC08D.svg)](https://vuejs.org/)
[![Design: OHLao Craft UI v1.23](https://img.shields.io/badge/Design-OHLao_Craft_UI_v1.23-111827.svg)](#主な追加機能)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15+-336791.svg)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7+-DC382D.svg)](https://redis.io/)
[![License](https://img.shields.io/badge/License-LGPL--3.0-blue.svg)](LICENSE)

**Claude Code、Codex CLI、Gemini CLI、Grok、DeepSeek 向けの本番対応 AI API ゲートウェイおよび商用運用プラットフォーム。**

本リポジトリはアップストリーム **[Wei-Shaw/sub2api (`v0.2.29`)](https://github.com/Wei-Shaw/sub2api)** をベースにした保守フォークです。マルチテナント分站（リセラー）機能、エンタープライズチーム、三者間サポートチケット・請求書フロー、および **OHLao Craft UI** デザインシステムを追加しています。

[English](README.md) | [简体中文](README_CN.md) | 日本語 | [Changelog](CHANGELOG.md) | [Deploy Guide](deploy/README.md) | [Security Policy](.github/SECURITY.md)

</div>

---

## 主な追加機能

- **OHLao Craft UI デザインシステム (`AI-Design-System v1.23.0`)** — 構造的に異なる **4 つのテーマ**（`Paper Ink` / `Liquid Glass` / `Obsidian Gold` / `Minimal Grid`）と 6 色のアクセント、3 種のフォント、統一トップバー切替 `[🎨] + [Light | Dark | System]` を搭載。公開 SPA（`/catalog`・`/docs`・`/image`・`/video`）、4 タブ統合の **チャージ / 引換**（`/purchase`）、および **アクティビティセンター**（`/activities`：毎日チェックイン・Haolema Arena・紹介リベート・履歴）を提供します。
- **マルチテナント分站システム (M1–M4)** — セルフサービス申請、カスタム CNAME ドメインとオンデマンド ACME TLS（[Caddy](deploy/caddy/Caddyfile.subsite.example) / [Nginx Stream SNI](deploy/nginx/subsite-stream-sni-plan-b.conf.example)）、価格上限、コミッション台帳、分站発行コード、3 種のポータルモード（`flagship` / `classic` / カスタム HTTPS）。
- **三者間サポートチケット & 請求書プロフィール** — エンドユーザー・分站オーナー・管理者間のエスカレーション、スクリーンショット添付、内部メモ、SMTP 通知、重複請求防止。
- **エンタープライズチーム & 3 系統課金分離** — メンバー権限、日次/月次クォータ、共有ウォレット、チーム専用 API キー、使用量エクスポート。個人残高・サブスクリプション・チーム・紹介リベートを分離管理します。
- **内蔵 Pure-Go AI Studio & OH! Haolema Arena** — [`image-agent-studio`](https://github.com/margetrp-hub/image-agent-studio) および [`sub2api-horse-arena`](https://github.com/margetrp-hub/sub2api-horse-arena) を単一バイナリに統合。ホストの 4 テーマと CSS トークンを自動同期し、同一オリジンの `auth_token` 交換とホスト側タブ遷移に対応します。
- **ゲートウェイセキュリティ・キャッシュ・決済** — Base URL `/v1` 許容ミドルウェア、JSON 深度 DoS ガード、Anthropic usage サニタイザ、SSRF 検証、プロンプトキャッシュおよびストリーミング修正、`sticky_mode`（`session` / `turn` / `off`）、Alipay / WeChat Pay / Stripe / Airwallex / EasyPay（`EPUSDT` 対応）を内蔵。

> 詳細な変更履歴および最新仕様は [README.md](README.md) / [README_CN.md](README_CN.md) / [CHANGELOG.md](CHANGELOG.md) を参照してください。

---

## クイックスタート (Docker Compose)

```bash
cd deploy
cp .env.example .env
docker compose up -d
docker compose logs -f sub2api
```

起動後、`http://localhost:8080` にアクセスしてください（初期管理者パスワード未設定時はログに出力されます）。

---

## ソースからのビルド

前提条件: **Go 1.27+**、**Node.js 22+**、**pnpm 9+**。

```bash
# 1. メインフロントエンドを backend/internal/web/dist にビルド
cd frontend
pnpm install --frozen-lockfile
pnpm run build

# 2. 内蔵 AI Studio (/studio/) および Haolema (/game/) をビルド
cd ..
node scripts/build-embedded-apps.mjs

# 3. 静的単一 Go バイナリをビルド
cd backend
CGO_ENABLED=0 go build -tags embed -trimpath -o ../sub2api ./cmd/server
```

---

## 謝辞とライセンス

- アップストリーム **[`Wei-Shaw/sub2api`](https://github.com/Wei-Shaw/sub2api)** (`v0.2.29`) に基づいて構築されています。
- **[GNU Lesser General Public License v3.0 (LGPL-3.0)](LICENSE)** の下で配布されています。
