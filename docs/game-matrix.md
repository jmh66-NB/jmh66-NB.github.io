# 游戏矩阵（目录 ↔ 名称 ↔ 榜单 ↔ 例外）

目录名就是公开 URL：`https://jmh66-NB.github.io/<目录>/`。**不要重命名这些目录**；它们全部登记在 `scripts/public-urls.json`，`npm run check` 会核对清单与 `site/` 实际目录是否一致。

| 目录（`site/` 下） | 中文名 | 大厅分类 | 榜单 / 模式（board key） | 备注 |
|---|---|---|---|---|
| `starfall/` | 星蚀领域 | 动作街机 | `starfall:normal`、`starfall:hard`、`starfall:extreme`（比较单局击破数） | 构建产物型：源码在 `src/starfall/`，`js/game.js` 是 esbuild 产物勿手改；素材在 `art/`；构建与许可见 [games/starfall.md](games/starfall.md) |
| `gomoku/` | 与鱼对弈（五子棋） | 棋类对战 | `gomoku:easy`、`gomoku:normal`、`gomoku:online`（连五时己方用子数，越少越好） | 联机增强型：`js/ai.js` 同时被 `server/lib/gomoku.mjs` 复用；`css/style.css` + `css/shore.css` |
| `eatkun/` | 鸡你太美 | 动作街机 | `eatkun`（20 秒限时得分） | 第三方移植（上游 EatKano），保持 `static/` 结构，来源与许可见 [games/eatkun.md](games/eatkun.md) |
| `snake/` | 贪吃蛇 | 动作街机 | `snake` | 标准模板 |
| `tetris/` | 俄罗斯方块 | 动作街机 | `tetris` | 规则在 `js/rules.js`（单测直接 require） |
| `2048/` | 2048 | 休闲益智 | `2048` | 标准模板 |
| `memory/` | 数字记忆 | 休闲益智 | `memory` | 标准模板 |
| `minesweeper/` | 扫雷 | 休闲益智 | `minesweeper:easy`、`minesweeper:medium`、`minesweeper:hard`（用时榜） | 难度配置与 `server/lib/games.mjs` 的 `MINE_CONFIGS` 对应 |
| `tictactoe/` | 井字棋 | 棋类对战 | `tictactoe:easy`、`tictactoe:hard`（胜场榜） | 标准模板 |
| `planes/` | 飞机大战 | 动作街机 | `planes` | 逻辑在 `js/sortie.js`、`js/art.js` |
| `sokoban/` | 推箱子 | 休闲益智 | `sokoban:total`（闯关总榜，难度分×1000 + 通关关数） | 共 16 关（`SOKOBAN_LEVELS = 16`）；关卡/生成器在 `js/levels.js`、`js/generator.js`、`js/score.js`；两个 SVG 素材在目录根 |
| `chess/` | 中国象棋 | 棋类对战 | `chess:easy`、`chess:hard`（胜场榜） | 棋规引擎在 `js/engine.js` |
| `huangtuanzi/` | 奶龙干饭记 | 动作街机 | `huangtuanzi:easy`、`huangtuanzi:hard` | 标准模板 |
| `naiwa/` | 奶娃记牌 | 休闲益智 | `naiwa:classic`、`naiwa:timed`（90 秒挑战） | 标准模板 |
| `xixi/` | 大肥鱼数字华容道 | 休闲益智 | `xixi:3`、`xixi:4`、`xixi:5`、`xixi:daily`（用时榜） | 目录内部已规范为 `css/style.css` + `js/{game,companion,puzzle}.js` |

- 标注「标准模板」的游戏按 `docs/adding-a-game.md` 的统一模板组织（`index.html` + `css/` + `js/` + `assets/`），不单独写说明文档；入口即 `https://jmh66-NB.github.io/<目录>/`。
- 只有偏离模板或有额外说明价值的游戏才单写 `docs/games/<game>.md`（现为 `starfall`、`gomoku`、`eatkun` 三篇）；新增这样的游戏时同步在本表备注里补一条链接。
- 测试命令各游戏通用：根目录 `npm run check` 与 `npm test`，个别游戏的独立测试命令写在其 `docs/games/<game>.md` 里。

子应用：

| 目录 | 名称 | 说明 |
|---|---|---|
| `weather/` | 知天气 | 独立 PWA（`manifest.webmanifest`、`sw.js` scope 为 `./`），说明、接口表与界面预览图见 [weather/README.md](weather/README.md) |

## 榜单归属速查

- **经典榜（主站 API，需站点账号）**：`snake`、`tetris`、`2048`、`memory`、`planes`、`huangtuanzi:*`、`naiwa:*`、`minesweeper:*`、`tictactoe:*`、`chess:*`、`sokoban:total`。配置在 `server/lib/games.mjs`，总榜展示分组在 `site/js/leaderboard.js`。
- **好友房新增七榜（独立站 `arcadeBase`，浏览器星客身份）**：`eatkun`、`gomoku:online`、`gomoku:easy`、`gomoku:normal`、`starfall:*`、`xixi:*`。配置在 `site/js/arcade.js`，服务在 `services/friends/functions/arcade.mjs`。

## 非页面文件（`site/` 根目录）

| 文件 | 作用 |
|---|---|
| `index.html` | 游戏大厅（卡片、分类筛选、天气背景、账号入口） |
| `leaderboard.html` | 鸡米花总榜与各分榜 |
| `verify-email.html` | 注册/换绑邮箱验证页 |
| `reset-password.html` | 找回密码页 |
| `404.html` | 自定义 404，使用根绝对路径 `/assets/...` |
| `.nojekyll` | 通知 Pages 不做 Jekyll 处理（分支发布兜底，Actions 发布不依赖） |
