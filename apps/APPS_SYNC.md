# Bundled Open-Source Applications (`apps/`)

本目录包含直接整合进 `ohlao-sub2api` 单二进制的两个同源 MIT 开源子应用，而其各自的独立上游仓库仍然保持独立演进：

1. **`apps/studio/`** — 源自 [`image-agent-studio`](https://github.com/margetrp-hub/image-agent-studio)（MIT）
   - 纯 Go 后端（`apps/studio/server-go`）直接通过 Go module replace 编译进 `ohlao-sub2api/backend`，在进程内通过 `/studio-api/*` 提供历史记录、素材库、分镜与任务队列服务；内置请求均通过进程内 `InProcessTransport` 与 Sub2API 网关对接，保留主站与自定义分站租户路由及积分/分润结算。
   - 嵌入构建始终排除独立站后台页面（`admin.html`）与本地未跟踪大体积样例数据。

2. **`apps/haolema/`** — 源自 [`sub2api-horse-arena`](https://github.com/margetrp-hub/sub2api-horse-arena)（MIT）
   - 采用分层模块化单页应用重构（`core/` 状态与主题桥、`engine/netbar/` PixiJS 像素工位、`engine/gacha/` 动态懒加载 Three.js + cannon-es 3D 扭蛋、`views/` 独立视图与 `components/`）。
   - 直连 Sub2API 后端的分站隔离排行榜（`/api/v1/game/ranking`）、每日签到与 API/生图消费自动返积分账本（`/api/v1/game/points/*`）以及后台可控预算的真实扭蛋奖池（`/api/v1/game/lottery/*`）。

## 上游同步说明

- 更新或同步上游资源时，独立仓库保持只读上游定位：
  ```bash
  node scripts/sync-embedded-apps.mjs --studio ../image-sub2api-studio --haolema ../sub2api-horse-arena
  ```
  - 注：`--haolema` 仅同步 `public/assets/*` 美术资源，不会覆盖 `apps/haolema/src/`（`apps/haolema/src/` 为模块化 SPA 正本，`sub2api-horse-arena` 为独立旧版源码与素材源）。
  - 注：`--studio` 会同步前端源码（保留 `server-go/` 与嵌入侧样式）；`OL.1.23` 的嵌入式精简顶栏/侧栏、宿主主题 token 同步与同源 `auth_token` 免跳登录交换已同步回写 `image-agent-studio` 上游 `main`。
- 重新构建并打包进 `backend/internal/web/dist/{studio,game}`：
  ```bash
  cd frontend && pnpm run build
  cd .. && node scripts/build-embedded-apps.mjs
  ```
