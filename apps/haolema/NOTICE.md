# 素材与依赖说明

`apps/haolema` 源代码与打包入内的 `public/assets/` 运行时素材遵循同目录 `LICENSE`（MIT 许可证）。`OH! 薅乐马` 为本项目组件名称；许可证不授予第三方商标权，亦不表示与场景中所致敬之软件或游戏存在合作关系。

## 开源素材来源
- `public/assets/` 包含网吧场景、工位分层贴图、像素人物动作帧与 CRT 屏幕贴图，源自独立开源项目 [`sub2api-horse-arena`](https://github.com/margetrp-hub/sub2api-horse-arena) 的开源运行时资产精简集合。
- 屏幕画面与气泡对话属于场景视觉演绎，不代表真实账户金额、视频播放或交易状态；真实排行、积分与扭蛋奖池结算由 Sub2API 后端服务实时返回。

## 第三方依赖
- **PixiJS**（MIT）：2D 像素网吧工位分层渲染
- **Three.js**（MIT）：3D 扭蛋机模型与光影展示
- **cannon-es**（MIT）：扭蛋球体物理碰撞模拟
- **Lucide**（ISC）：矢量界面图标
- **Vite**（MIT）/ **TypeScript**（Apache-2.0）/ **Vitest**（MIT）
