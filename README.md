# 鸡米花游戏网 · jmh66-NB.github.io

个人静态小游戏站点：大厅、15 款小游戏、知天气 PWA，以及账号、排行榜、五子棋好友房三套后端能力。

- 线上地址：<https://jmh66-NB.github.io/>
- 主站托管：GitHub Pages（发布目录为 `site/`，由 GitHub Actions 部署）
- 主站 API：Netlify Functions 手动部署（业务数据在 TiDB Cloud Starter）
- 好友房与新增七榜：独立站点 `gomoku-friends-jmh66`，代码在 `services/friends/`

## 快速开始

```bash
npm ci                        # 安装依赖（package.json 在仓库根）
npm run serve                 # 本地静态服务：http://127.0.0.1:8139/
npm run check                 # 语法扫描 + 发布目录 / 公开 URL 清单 / 游戏登记表一致性检查
npm run test:unit             # 游戏规则单元测试（tests/logic，秒级）
npm test                      # Playwright 浏览器回归测试
npm run demo:gomoku           # 本地五子棋联机演示：http://127.0.0.1:8140/gomoku/
npm run test:api              # API 集成测试（需要 MySQL 测试库，会清空业务表）
```

首次跑浏览器测试如果提示缺少浏览器，执行 `npx playwright install chromium`。PWA 的 Service Worker 只在 HTTPS 或 localhost 生效，直接双击 `index.html` 无法离线安装。

数据库初始化与迁移（需要本机 `.env` 中的管理员凭据）：

```bash
npm run db:init               # 建全部表（读取 db/schema.sql）
npm run db:migrate            # 依次执行 scripts/db/ 下的增量迁移
```

环境变量模板见 `.env.example`。**不要提交 `.env`，也不要把数据库密码或邮箱授权码写进前端文件。**

## 目录导航

| 路径 | 放什么 | 从这里看起 |
|---|---|---|
| `site/` | 唯一对外发布目录：5 个根页面、15 个游戏、`weather/`、共享 `assets/` `css/` `js/` | [docs/architecture.md](docs/architecture.md) |
| `server/` | 主站后端：Netlify Function 入口 `functions/api.mjs` + `lib/` 业务模块 | [docs/architecture.md](docs/architecture.md) |
| `services/friends/` | 独立好友房站点：`/api/arcade` 与 `/api/gomoku` 两个函数 | [services/friends/README.md](services/friends/README.md) |
| `src/starfall/` | 星蚀领域 TypeScript 源码工程；`npm run build` 输出到 `site/starfall/js/game.js` | `src/starfall/package.json` |
| `scripts/` | `db/` 数据库初始化与迁移、`dev/` 本地演示服务、`check-syntax.mjs` 语法检查、`check-publish.mjs` 发布与登记检查、`games.json` 游戏登记表、`public-urls.json` 公开 URL 清单 | — |
| `db/schema.sql` | 全部数据库表结构 | `db/schema.sql` |
| `tests/` | `e2e/` Playwright 回归、`logic/` 游戏规则单测、`api/` 接口集成测试、`support/` 公共夹具 | [docs/architecture.md](docs/architecture.md) |
| `docs/` | 架构、部署、新增游戏、游戏矩阵；`docs/weather/`、`docs/games/` 放子应用与游戏的模块说明和预览图 | [docs/deploy.md](docs/deploy.md) |
| `.github/workflows/` | `ci.yml` 检查；`deploy-pages.yml` 发布 `site/` 到 GitHub Pages | [docs/deploy.md](docs/deploy.md) |

## 游戏与子应用

15 个游戏目录名即公开 URL（`/gomoku/`、`/starfall/` 等），全部自包含在 `site/<目录>/`；`site/weather/` 是带 PWA 的知天气子应用。目录、中文名、分类、榜单与例外说明见 [docs/game-matrix.md](docs/game-matrix.md)。

## 三条部署线（互不混用）

1. **主站页面**：推送到 `main` 后由 `.github/workflows/deploy-pages.yml` 上传 `site/` 并发布到 GitHub Pages；仓库 Settings → Pages 的 Source 必须是 **GitHub Actions**。
2. **主站 API**（`jmh66-weather`）：在仓库根执行 `npx netlify-cli deploy --prod --site jmh66-weather --no-build`，函数目录由根 `netlify.toml` 指定为 `server/functions`。
3. **好友房站点**（`gomoku-friends-jmh66`）：独立目录、独立依赖与部署，步骤见 `services/friends/README.md`。

部署前检查、环境变量、数据库迁移与回滚见 [docs/deploy.md](docs/deploy.md)。

## 开发约定

- 新游戏按 [docs/adding-a-game.md](docs/adding-a-game.md) 的模板与同步点清单接入，不再新增口口相传的约定。
- 不重命名游戏目录；目录名就是 URL，也是线上链接和 PWA scope 的一部分。公开 URL 清单在 `scripts/public-urls.json`，游戏名称/分类/榜单的唯一数据源在 `scripts/games.json`；`npm run check` 会核对清单、大厅卡片、封面、图标与榜单是否一致。
- 后端代码在 `server/`，不要在 `site/` 里放服务端逻辑；`server/lib/gomoku.mjs` 复用 `site/gomoku/js/ai.js`、并复用 `services/friends/lib/gomoku-engine.mjs` 的房间状态机，是仅有的跨层引用，见架构文档。
- `site/` 只放对外文件：说明文档写到 `docs/`，测试、脚本、配置、预览图都不要留在 `site/` 里（`npm run check` 会拦截）。
- 仓库根目录有白名单（`scripts/check-publish.mjs` 的 `ROOT_ALLOWED`）：新东西归到已有目录，不要在根目录另开文件夹；公开目录名只允许英文小写、数字和连字符。
- 提交前必须跑通 `npm run check && npm run test:unit`（CI 也会跑，但本地先跑能早发现），再跑 `npm test`；改动 `server/` 或 `db/` 时在独立测试库跑 `npm run test:api`。
