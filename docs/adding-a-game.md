# 新增游戏接入清单

新增一个游戏不是只放一个目录：大厅卡片、封面图标、榜单配置、服务端白名单、测试、文档各有同步点。按下面的顺序做，全部打勾即可。

## 1. 建目录（统一模板）

```text
site/<game>/
├── index.html            # 唯一入口；不要引用其他游戏目录里的文件
├── css/<样式>.css        # 建议 game-<game>.css；多主题再拆
├── js/game.js            # 入口/渲染/状态
├── js/<logic>.js         # 纯规则/AI/生成器，用 UMD 或 CommonJS 包装，便于 Node 直接 require 做单测
└── assets/               # 仅本游戏使用的图片/音频/字体

docs/games/<game>.md     # 说明文档：入口 URL、玩法一句话、文件说明、测试命令
```

- 目录名只用小写英文/数字/连字符（它就是公开 URL `/game/`），**上线后不要改名**；不合规的名字会被 `npm run check` 拦下。
- 目录建好后，在 `scripts/public-urls.json` 的 `games` 里登记目录名；没登记的目录、或清单里有但目录不存在的，`npm run check` 都会报错。
- 新文件全部放进 `site/<game>/` 里，不要在仓库根或 `site/` 下另起新的顶层目录：根目录有白名单，`site/` 顶层只认公开 URL 清单。
- 页面内引用共享资源用相对路径：`../css/site.css`、`../js/config.js`、`../js/game-sdk.js` 等；改完共享 JS/CSS 记得同步提升页面里的 `?v=N` 版本号。
- 服务器只发布 `site/`；不要把脚本、测试、源码或说明文档放进 `site/`——`site/` 里的每个文件都会被公开访问，`npm run check` 会拦截 `.md`、`.env*`、`.map` 和测试文件。

## 2. 接入经典玩法（有云端成绩/排行榜）

1. 页面引入公共脚本（顺序：`config.js` → `api.js` → `game-sdk.js` → `playroom.js` → 游戏逻辑）。
2. 调用 `GameSdk.setup(...)`，为榜单定义唯一 `boardKey`；提交成绩走 `GameSdk.submitResult`，断点续玩走 `saveProgress/loadProgress`。
3. 在 `site/js/leaderboard.js` 的 `BOARD_GROUPS` 里登记榜单 key 与中文名（决定 `leaderboard.html` 是否展示）。
4. 在 `server/lib/games.mjs` 里登记服务端白名单：`SCORE_BOARDS` / `TIME_BOARDS` 的 key、game、label、metric、max（服务端会拒绝未登记或超过上限的成绩）。
5. 若游戏需要分难度/分模式榜单，每个 key 都要在上述两处同时出现。

> 仅走好友房"新增七榜"（浏览器星客身份、`arcadeBase`）的游戏，不需要改 `server/`：在 `site/js/arcade.js` 的 `groups` 里加 board，并在页面用 `arcade.js` 提交；如果进的是已上线的好友房站函数，还要同步 `services/friends/functions/arcade.mjs` 的白名单并在该目录跑 `npm test`。

## 3. 大厅入口

- `site/index.html`：新增一张 `<article class="game-slot" data-category="arcade|puzzle|board">` 卡片，链接 `./<game>/`，奖杯按钮链接 `./leaderboard.html?board=<key>#boards`。
- `site/assets/arcade/<game>.webp`：大厅封面（建议 478×268）。
- `site/assets/arcade/icons/<game>.png`：128×128 图标；页面 `<link rel="icon">` 引用 `../assets/arcade/icons/<game>.png`。
- 如需要首页专题位（spotlight），图片放 `site/assets/arcade/`，不要直接引用其他游戏目录里的文件，除非该文件明确是公共素材。

## 4. 测试

- `tests/e2e/games.spec.js`：确认大厅卡片链接与图标 `src` 正确，必要时把新游戏加入遍历数组。
- 新增 `tests/e2e/<game>.spec.js`：至少覆盖首屏无横向溢出、核心操作、结算/重开；纯逻辑放到 `js/<logic>.js` 后可像 `tests/e2e/chess.spec.js` 一样直接 `require('../../site/<game>/js/...')` 做单测。
- `npm run check` 会自动扫描新 JS，无需登记。
- 涉及后端榜单时在独立测试库补 `tests/api/api.test.mjs` 断言并运行 `npm run test:api`。

## 5. 文档

- 更新 `docs/game-matrix.md`：目录、中文名、分类、榜单 key、备注/例外。
- 需要单独说明的游戏写 `docs/games/<game>.md`（入口 URL、玩法、文件说明、测试命令），不要放进 `site/<game>/`。
- 若游戏目录结构偏离模板（第三方移植、带构建步骤、PWA 等），在 `docs/architecture.md` 的"游戏目录模板与例外"里补一条，并写清原因。
- 如有构建步骤：源码工程放 `src/<game>/`，产物输出到 `site/<game>/js/...`，并在这里写明构建命令。

## 6. 提交前检查

```bash
npm run check
npm test
# 改动 server/ 时另跑（独立测试库）：
npm run test:api
```

- [ ] 新目录只依赖 `site/` 内路径，删除整个游戏目录不会让其他页面 404
- [ ] 大厅卡片、封面、图标、榜单 key、服务端白名单五处一致
- [ ] 新 JS 已被 `npm run check` 覆盖，新逻辑有对应测试
- [ ] 文档已更新
