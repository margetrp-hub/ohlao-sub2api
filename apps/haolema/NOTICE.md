# 素材与依赖说明

`apps/haolema` 源代码与打包入内的 `public/assets/` 运行时素材遵循同目录 `LICENSE`（MIT 许可证）。`OH! 薅乐马` 为本项目组件名称；许可证不授予第三方商标权，亦不表示与场景中所致敬之软件或游戏存在合作关系。

## 运行时素材

- `public/assets/bunker-aaa/`：地下算力地堡的房间贴图（地表/M1/B1–B15）、居民与 AI 天团角色图、道具图（扭蛋机/炼丹炉/电梯/奇观阶段图），为本项目运行时资产。
- 屏幕画面与气泡对话属于场景视觉演绎，不代表真实账户金额、视频播放或交易状态；真实排行、积分与扭蛋奖池结算由 Sub2API 后端服务实时返回。

## 第三方依赖（与 package.json 一致）

- **React / React DOM**（MIT）：地堡 UI（`src/bunker/`，入口 `src/bunker/main.tsx`）
- **Vite**（MIT）/ **TypeScript**（Apache-2.0）/ **Vitest**（MIT）：构建、类型检查与单测（devDependencies）
- 图标为 `src/bunker/components/BunkerIcon.tsx` 内自绘的 SVG 几何（对齐 Lucide 24×24 规格，Lucide 为 ISC 许可），不依赖 lucide 包。
- 地堡场景由手写 Canvas 2D 渲染（`src/bunker/BunkerCanvas.ts`），不使用 PixiJS / Three.js / cannon-es。
