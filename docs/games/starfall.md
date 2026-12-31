# 星蚀领域（STARFALL）

[游戏入口](https://jmh66-nb.github.io/starfall/)

俯视角动作射击。在星落湖与 16 名对手争夺榜首，坚持 3 分钟，按等级、击破数、经验排名。WASD / 方向键移动、鼠标瞄准自动连射，空格冲刺、E 或右键施放技能；触屏拖动左半屏移动并自动瞄准。分普通 / 困难 / 星蚀三档，按单局击破数比较成绩。

## 目录与构建（例外）

这是全站唯一走构建步骤的游戏，目录结构不同于标准模板：

```text
src/starfall/          # TypeScript 源码工程，不对外发布
├── main.ts            # 页面流程、菜单、选角、输入与界面
├── battle.ts          # 战斗规则与数值（可无头运行，供 check.cjs 测试）
├── render.ts          # PixiJS 渲染
├── check.cjs          # 无头逻辑测试（固定随机种子）
└── package.json       # esbuild / pixi.js / typescript

site/starfall/         # 发布目录
├── index.html
├── css/style.css
├── js/game.js         # esbuild 打包产物，勿手改
├── art/               # 立绘、场景、音效与字体
├── Licenses.txt       # pixi.js 的 MIT 许可
└── OFL.txt            # 标题字体 Ma Shan Zheng 的 SIL OFL 1.1
```

- 构建命令：在 `src/starfall/` 里执行 `npm run build`，esbuild 以 IIFE / es2020 / 压缩并保留许可注释的方式输出到 `site/starfall/js/game.js`。
- 改游戏请改 `src/starfall/*.ts` 后重新构建，把源码与产物一起提交；`npm run build` 会覆盖 `site/starfall/js/game.js`。
- 依赖不进发布目录：`site/` 里没有 `node_modules`，只发布打包后的单文件。

## 运行与测试

```bash
cd src/starfall
npm ci
npm test            # node check.cjs：无头跑战斗逻辑断言
npm run check       # tsc --noEmit 类型检查
npm run build       # 重新生成 site/starfall/js/game.js
```

根目录 `npm run check` 检查语法与发布边界，`npm test` 覆盖大厅卡片等页面（见 `tests/e2e/games.spec.js`）。

## 榜单

`starfall:normal`、`starfall:hard`、`starfall:extreme` 属于好友房新增七榜，按单局击破数比较。配置在 `site/js/arcade.js`，服务在 `services/friends/functions/arcade.mjs`。
