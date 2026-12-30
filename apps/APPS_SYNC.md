# Bundled Open-Source Applications (`apps/`)

本目录包含直接整合进 `ohlao-sub2api` 单二进制的两个同源 MIT 开源子应用，而其各自的独立上游仓库仍然保持独立演进：

1. **`apps/studio/`** — 源自 [`CraftStudio`](https://github.com/margetrp-hub/CraftStudio)（MIT）
   - 纯 Go 后端（`apps/studio/server-go`）直接通过 Go module replace 编译进 `ohlao-sub2api/backend`，在进程内通过 `/studio-api/*` 提供历史记录、素材库、分镜与任务队列服务；内置请求均通过进程内 `InProcessTransport` 与 Sub2API 网关对接，保留主站与自定义分站租户路由及积分/分润结算。
   - 嵌入构建始终排除独立站后台页面（`admin.html`）与本地未跟踪大体积样例数据。

2. **`apps/haolema/`** — OH! 薅乐马地下算力地堡（MIT，见 `apps/haolema/LICENSE` 与 `NOTICE.md`）
   - React 19 单页应用（`src/bunker/`，入口 `src/bunker/main.tsx`，手写 Canvas 2D 渲染，无 PixiJS/Three.js/cannon-es 依赖），base `/game/`，构建产物 embed 到后端 `/game/*`。
   - 直连 Sub2API 后端地堡接口（`/api/v1/game/bunker/*`：开挖/升级/招募/扭蛋/炼丹/远征/成就/奇观等，结算以后端 `game_bunker_catalog.go` 为准）与分站隔离排行榜（`/api/v1/game/ranking`）；无后端时有本地演示回退。
   - 前端经济数值是后端结算 catalog 的镜像，改数值须两边同改并跑 `npm --prefix apps/haolema run check:economy`（CI haolema job 会拦截漂移）。

## 上游同步说明

- 更新或同步上游资源时，独立仓库保持只读上游定位：
  ```bash
  node scripts/sync-embedded-apps.mjs --studio ../CraftStudio --haolema ../oh-haolema
  ```
  - 注：`--haolema` 仅同步 `public/assets/bunker-aaa/` 地堡美术资源，不会覆盖 `apps/haolema/src/`（`apps/haolema/src/bunker/` 为地堡 SPA 正本）。
  - 注：`--studio` 会同步前端源码（保留 `server-go/` 与嵌入侧样式）；`OL.1.23` 的嵌入式精简顶栏/侧栏、宿主主题 token 同步与同源 `auth_token` 免跳登录交换已同步回写 `image-agent-studio` 上游 `main`。
- 重新构建并打包进 `backend/internal/web/dist/{studio,game}`：
  ```bash
  cd frontend && pnpm run build
  cd .. && node scripts/build-embedded-apps.mjs
  ```
