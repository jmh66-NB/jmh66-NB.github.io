# 架构说明

本文只讲"东西放在哪、彼此怎么连"。部署步骤见 [deploy.md](deploy.md)，新增游戏见 [adding-a-game.md](adding-a-game.md)，游戏与目录对照见 [game-matrix.md](game-matrix.md)。

## 1. 三条边界

| 区域 | 位置 | 是否对外发布 | 说明 |
|---|---|---|---|
| 站点 | `site/` | 是 | GitHub Pages 的发布 artifact 根，直接映射到域名根；所有页面、游戏、PWA、共享资源都在这里 |
| 主站后端 | `server/` | 否 | Netlify Functions（`server/functions/api.mjs`）+ 公共模块（`server/lib/`）；Node 20 |
| 独立好友房站点 | `services/friends/` | 否（独立部署） | 自己的 `package.json`、`netlify.toml`、函数与测试，不进入主站 artifact |

其余目录都是工程设施：`src/starfall/` 源码工程、`scripts/` 运维与开发脚本、`db/` 表结构、`tests/` 测试、`docs/` 文档、`.github/` CI 与发布工作流。

## 2. 目录总览

```text
.
├── site/
│   ├── index.html 404.html leaderboard.html verify-email.html reset-password.html
│   ├── <15 个游戏目录>/             # 目录名 = URL，见 game-matrix.md
│   ├── weather/                    # 知天气 PWA 子应用（自带 manifest、sw.js、README）
│   ├── assets/arcade/              # 大厅封面、15 个图标、controller.svg、天空背景
│   ├── assets/scenes/              # 游戏通用场景图
│   ├── css/                        # 8 个跨页面共享样式
│   └── js/                         # 14 个跨页面共享脚本
├── server/
│   ├── functions/api.mjs           # 主站 API 唯一入口（约 1280 行，按路由分发）
│   └── lib/                        # auth db http mail validation games gomoku* sensitive-words
├── services/friends/               # functions/{arcade,gomoku}.mjs、public/、test.mjs
├── src/starfall/                   # main.ts battle.ts render.ts check.cjs
├── scripts/
│   ├── check-syntax.mjs            # npm run check
│   ├── db/{init,migrate-*}.mjs     # 数据库初始化与迁移
│   └── dev/gomoku-demo.mjs         # 本地联机演示服务（端口 8140）
├── db/schema.sql
├── tests/
│   ├── e2e/*.spec.js               # Playwright（端口 8139 静态站 + 8140 联机演示）
│   ├── api/api.test.mjs            # node:test 接口集成测试（MySQL）
│   └── support/{helpers,fixtures,auth-mock}.js
├── docs/
└── .github/workflows/{ci,deploy-pages}.yml
```

## 3. 前端（`site/`）

### 3.1 页面类型

- **大厅**：`index.html`，静态 HTML 卡片 + `js/home.js`（筛选、随机开玩）、`js/hall-weather.js`（天气背景）、`js/playroom.js`（侧栏）。
- **账号相关页**：`verify-email.html`、`reset-password.html`、`leaderboard.html`；登录/注册/我的账户弹窗都在大厅内由 `js/account.js` 驱动。
- **游戏页**：每个目录一个 `index.html`，经典游戏共用 `css/site.css`、`css/game.css`、`js/config.js`、`js/api.js`、`js/game-sdk.js`、`js/playroom.js`。
- **知天气**：`weather/` 独立子应用，`manifest.webmanifest` 与 `sw.js` 的 scope 都是 `./`（即 `/weather/`），所以整个目录必须整体移动，不能把 PWA 文件拆到别处。

### 3.2 共享脚本职责表

| 文件（`site/js/`） | 作用 | 主要使用方 |
|---|---|---|
| `config.js` | `window.WEATHER_CONFIG`：`apiBase` 指向主站 API，`arcadeBase` 指向好友房独立站 | 全站第一个加载 |
| `api.js` | 主站 API 客户端（账号、云端数据、游戏成绩） | 账号、`game-sdk`、天气页 |
| `game-sdk.js` | 经典游戏接入 SDK：`setup / boardKey / submitResult / saveProgress / loadProgress`、HTML 转义、榜单渲染 | 11 个经典游戏、`playroom.js` |
| `playroom.js` | 游戏页侧栏：榜单/好友房入口与"再来一局"等交互 | 11 个经典游戏页 |
| `arcade.js` | 新增七榜（鸡你太美、五子棋三榜、星蚀三榜、华容道四榜）配置，结果提交走 `arcadeBase`，不带站点账号令牌 | 好友房站 API、总榜 |
| `leaderboard.js` | 全站总榜页逻辑：经典榜配置、鸡米花分总榜、榜单渲染 | `leaderboard.html` |
| `home.js` | 大厅分类筛选、随机开玩 | `index.html` |
| `hall-weather.js` | 大厅背景天气（跟随天气页所选城市，15 分钟刷新，失败退回设备时间） | `index.html` |
| `account.js` | 登录、注册、邮箱验证、找回/修改密码、我的账户全部逻辑（约 1346 行，待拆分） | 大厅及账号页 |
| `feedback.js` | 意见箱弹窗与提交 | 大厅 |
| `sensitive-words.js` | 昵称敏感词前端校验；**与 `server/lib/sensitive-words.mjs` 是两份等价实现**，`tests/e2e/auth.spec.js` 有一致性断言 | 账号模块 |
| `password-toggle.js` | 密码输入框显示/隐藏切换 | 登录、注册、重置页 |
| `reset-password.js` | 重置密码页逻辑 | `reset-password.html` |
| `verify-email.js` | 邮箱验证页逻辑 | `verify-email.html` |

### 3.3 共享样式职责表

| 文件（`site/css/`） | 作用 |
|---|---|
| `site.css` | 变量、重置、通用按钮/链接 |
| `home.css` | 游戏大厅（卡片、瀑布流、分类、筛选） |
| `game.css` | 游戏页公共框架（顶部返回、侧栏、结算层） |
| `playroom.css` | 排行榜/好友房侧栏 |
| `account.css` | 登录注册与我的账户弹窗 |
| `arcade-account.css` | 好友房/新榜的账号提示样式 |
| `ranking.css` | 榜单表格与标签 |
| `feedback.css` | 意见箱弹窗 |

### 3.4 游戏目录模板与例外

新游戏统一使用：

```text
site/<game>/
├── index.html
├── css/<样式>.css
├── js/game.js            # 页面入口/渲染/状态
├── js/<logic>.js         # 可被 Node require 的纯逻辑（规则、AI、生成器）
├── assets/               # 仅本游戏使用的素材
└── README.md             # 入口 URL、玩法、文件说明、测试命令
```

- **联机增强型 `gomoku/`**：`css/style.css` + `css/shore.css`；`js/` 下 `ai.js`（规则与 AI，同时被后端复用）、`game.js`、`online.js`、`whale.js`、`qrcode.js`（含 `qrcode-license.txt`）。
- **构建产物型 `starfall/`**：`css/style.css`、`js/game.js`（由 `src/starfall` 用 esbuild 打包，勿手改）、`art/`（立绘、字体、音频与许可）。
- **第三方移植 `eatkun/`**：保持上游 `static/` 结构（bootstrap、createjs、图片、音乐），不按本站模板改造。
- **PWA 子应用 `weather/`**：自带 `README.md`、`manifest.webmanifest`、`sw.js`、`assets/icons/`、`docs/` 预览图。

### 3.5 素材归属规则

- 跨页面共用 → `site/assets/`（大厅封面 `arcade/<game>.webp`、图标 `arcade/icons/<game>.png`、场景 `scenes/`、404 图 `arcade/controller.svg`）。
- 只被单个游戏使用 → 该游戏自己的 `assets/`（或 `starfall/art/`）。
- 页面内相对引用保持不变；`404.html` 使用根绝对路径 `/assets/...`，因为发布 artifact 根就是域名根。

## 4. 后端

### 4.1 主站 API：`server/`

- 入口 `server/functions/api.mjs`：`export const config = { path: '/api/*' }`，内部用 `ROUTES` 表按 `METHOD + path` 分发；含 CORS、鉴权、错误映射。
- 模块职责：

| 文件（`server/lib/`） | 作用 |
|---|---|
| `http.mjs` | `ApiError`、CORS 头、`jsonResponse/emptyResponse/optionsResponse/readJson` |
| `db.mjs` | MySQL 连接池（应用账号只读写业务表；管理员账号仅本机迁移/测试用）、事务封装、数据库不可用识别 |
| `auth.mjs` | 密码哈希与校验、会话令牌、邮箱验证/重置/换绑令牌、Bearer 鉴权、过期会话清理 |
| `validation.mjs` | 邮箱、昵称、头像、密码、城市收藏字段校验与规范化 |
| `mail.mjs` | QQ 邮箱 SMTP 发信（验证、重置、换绑通知、意见箱）；测试时用 `MAIL_TRANSPORT=capture` 捕获 |
| `games.mjs` | 经典游戏榜单白名单与上限、成绩提交、单项榜、鸡米花总榜、进度快照（`SOKOBAN_LEVELS = 16`、`JIMIHUA_POINTS`） |
| `gomoku.mjs` | 五子棋好友房服务端规则：房间、席位、回合、胜负校验、版本冲突；`import rules from '../../site/gomoku/js/ai.js'` |
| `gomoku-store.mjs` | 五子棋房间的 MySQL 存储适配（`gomoku_rooms` 表，2 小时过期） |
| `sensitive-words.mjs` | 昵称敏感词后端实现（与 `site/js/sensitive-words.js` 等价） |

- 数据表（`db/schema.sql`）：`users`、`local_credentials`、`oauth_accounts`、`email_verifications`、`password_reset_tokens`、`email_change_tokens`、`sessions`、`favorites`、`city_history`、`game_stats`、`game_progress`、`gomoku_rooms`。
- 接口全集与字段说明见 `site/weather/README.md` 的接口表与 `server/functions/api.mjs`。

### 4.2 好友房独立站：`services/friends/`

- `functions/arcade.mjs`：`/api/arcade`，用 Netlify Blobs 存新增七榜的分数，浏览器生成的"星客身份"做校验，不接触主站账号令牌。
- `functions/gomoku.mjs`：`/api/gomoku`，用 Netlify Blobs 存好友房，内联一份完整的棋盘规则；与主站 `server/lib/gomoku.mjs`（MySQL 版备用方案）是两套实现。
- 独立部署、独立依赖（仅 `@netlify/blobs`）与 `npm test`（`node --test test.mjs`）。详见 `services/friends/README.md`。

## 5. 已知隐式耦合与同步点

改动这些位置时最容易出事：

1. **`server/lib/gomoku.mjs` → `site/gomoku/js/ai.js`**：后端直接 import 前端 UMD 规则文件，移动 `gomoku/` 或改名 `ai.js` 必须同步改这条相对路径（前端页面也直接加载它）。
2. **敏感词双份**：`site/js/sensitive-words.js` 与 `server/lib/sensitive-words.mjs`；`tests/e2e/auth.spec.js` 会对比两份导出的词表与提示语，改一忘一会被测试拦下。
3. **`scripts/dev/gomoku-demo.mjs` 静态白名单**：手写列出了本地联机演示允许提供的 15 个文件 URL，并固定从 `site/` 读取；五子棋、大厅共享脚本、跨游戏素材改名或移动时要更新 `files` 表，否则本地演示和 `npm test` 的 8140 端口用例会 404。
4. **三个榜单配置**：`site/js/leaderboard.js`（总榜分组）、`site/js/arcade.js`（新七榜）、`server/lib/games.mjs`（服务端经典榜白名单与上限）；新增游戏/榜单要三处一起看。
5. **`site/weather/sw.js` 与 `manifest.webmanifest`**：scope 为 `./`，随 `weather/` 整体移动有效，拆分文件会破坏 PWA 安装与离线缓存。
6. **缓存刷新参数**：页面用 `?v=2`、`?v=fish2` 等手写版本号刷新静态资源缓存，改共享 JS/CSS 后要记得同步提升引用处的版本号。
7. **部署路径**：`netlify.toml` 写死了 `publish = "site"`、`functions = "server/functions"`；`api/index.mjs`（Vercel）已移除，不要再从旧入口引用 `netlify/`。

## 6. 测试分层

| 层 | 位置 | 命令 | 依赖 |
|---|---|---|---|
| JS 语法扫描 | `scripts/check-syntax.mjs` | `npm run check` | 无 |
| 浏览器回归 | `tests/e2e/` | `npm test`（自动起 8139 静态站与 8140 联机演示） | Chromium |
| 接口集成 | `tests/api/api.test.mjs` | `npm run test:api` | MySQL 测试库（会清表） |
| 好友房函数单测 | `services/friends/test.mjs` | 在该目录 `npm test` | 无（Node 内置 test runner） |
| 星蚀源码检查 | `src/starfall/` | `npm test && npm run check` | 在 `src/starfall` 内 `npm ci` |
