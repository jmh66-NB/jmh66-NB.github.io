# 部署说明

当前只有三条真实在用的部署线。历史上存在过 Vercel 入口（`vercel.json` + `api/index.mjs`），因 `vercel.app` 在当前网络不可访问且早已停用，已从仓库移除；不要再从 Git 历史里把它加回来。

## 0. 生产拓扑

| 部署线 | 平台 / 站点名 | 入口 | 触发方式 |
|---|---|---|---|
| 主站页面 | GitHub Pages，`jmh66-NB.github.io` | `site/` | 推送到 `main` 自动触发 `deploy-pages.yml` |
| 主站 API | Netlify，站点 `jmh66-weather` | `https://jmh66-weather.netlify.app/api` | 本机 Netlify CLI 手动部署（未连接 Git 自动构建） |
| 好友房与新增七榜 | Netlify，独立站点 `gomoku-friends-jmh66` | `/api/arcade`、`/api/gomoku` | 在 `services/friends/` 下手动部署 |
| 数据库 | TiDB Cloud Starter（MySQL 协议） | 应用账号只读写业务表 | 本机管理员账号执行迁移 |

前端通过 `site/js/config.js` 的两个地址找到后端：`apiBase` → 主站 API，`arcadeBase` → 好友房站点。

## 1. 主站页面（GitHub Pages）

**切换状态：已于 2026-12-31 完成**（新布局首次上线时，先切 Source 再推 `main`，旧站点一直在线到 `Deploy Pages` 成功，没有 404 空窗）。仓库 Settings → Pages 的 Source 现在是 **GitHub Actions**，**不需要再操作**。以下是留档步骤，仅在重建仓库或更换 Pages 配置时参考：

1. 打开仓库 Settings → Pages，把 Build and deployment 的 Source 从 "Deploy from a branch" 改为 **GitHub Actions**。
2. 合并/推送包含 `.github/workflows/deploy-pages.yml` 的 `main`，等待 Actions 中的 `Deploy Pages` 运行成功。

工作流做的事：检出代码 → 上传 `site/` 目录为 Pages artifact → `actions/deploy-pages` 发布。artifact 根映射到域名根，因此 `/`、`/gomoku/`、`/weather/`、`/starfall/` 等所有公开 URL 与目录迁移前完全一致。

**日常发布**：直接推 `main`，或在 Actions 页面手动 `workflow_dispatch` 触发。

**切换后冒烟检查：**

```bash
curl -s -o /dev/null -w "/ -> %{http_code}\n" https://jmh66-nb.github.io/
curl -s -o /dev/null -w "/gomoku/ -> %{http_code}\n" https://jmh66-nb.github.io/gomoku/
curl -s -o /dev/null -w "/weather/ -> %{http_code}\n" https://jmh66-nb.github.io/weather/
curl -s -o /dev/null -w "/starfall/ -> %{http_code}\n" https://jmh66-nb.github.io/starfall/
curl -s -o /dev/null -w "/db/schema.sql -> %{http_code}\n" https://jmh66-nb.github.io/db/schema.sql   # 应为 404
```

**回滚**：若新发布有页面问题，可在 GitHub Actions 里重新运行上一个成功版本的 `Deploy Pages`，或 revert 合并提交后再次推送。注意回滚到旧提交不代表 Pages Source 会变回分支模式。

## 2. 主站 API（Netlify 手动部署）

根目录 `netlify.toml` 把发布目录与函数目录指向新位置：

```toml
[build]
  publish = "site"
  functions = "server/functions"

[build.environment]
  NODE_VERSION = "20"
```

改动 `server/` 后，**在仓库根**执行：

```bash
npx netlify-cli deploy --prod --site jmh66-weather --no-build
```

- 函数入口：`server/functions/api.mjs`（`export const config = { path: '/api/*' }`）。
- 依赖：`mysql2`、`nodemailer` 由根目录 `package.json` 提供，Netlify 打包函数时会从根 `node_modules` 解析。
- 不要从旧的 `site/` 本地目录或 `netlify/` 旧路径部署；旧路径已不存在。
- 验证：

```bash
curl -s https://jmh66-weather.netlify.app/api/health
# 期望：{"ok":true,"db":true}
```

- Netlify 站点环境变量（在 Netlify 后台配置，不入库）：`MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USER`（只有业务表读写权限的专用账号）、`MYSQL_PASSWORD`、`MYSQL_DATABASE`、`MYSQL_SSL`，发信 `SMTP_HOST`、`SMTP_PORT`、`SMTP_SECURE`、`SMTP_USER`、`SMTP_PASS`（QQ 邮箱授权码）、可选 `MAIL_FROM`、`PUBLIC_APP_URL`、`FEEDBACK_TO`，以及 CORS `ALLOWED_ORIGINS`（包含线上域名与本地 `http://127.0.0.1:8139`）。完整说明见 `.env.example` 与 `docs/weather/README.md`。
- 如果 `server/lib/gomoku.mjs` 的跨层导入（`../../site/gomoku/js/ai.js`）或 `server/` 目录位置发生变更，必须先重新部署并跑一次两台设备的好友房冒烟（建房、加入、落子、刷新、再战）。

**额度限制（2026-12-31 记录）**：团队 `jmh66-nb` 为 Free 套餐，每月 300 credits（一次生产部署 15 credits，约 20 次），Free 不能买额度包也不能开自动充值。改后端前先确认还有额度；额度用尽时 CLI 会返回 `403 Forbidden: Account credit usage exceeded - new deploys are blocked until credits are added`，此时线上旧部署继续服务、**前端不受影响**（Pages 会自动发布），只有后端发不出去。恢复方式：升级到 Personal/Pro、等下个账单周期重置，或把后端迁到自有服务器（见工作区文档《B方案-后端迁到VPS.md》）。额度状态在 Netlify 后台 Usage & billing 查看。

## 3. 好友房独立站（`services/friends/`）

见 [../services/friends/README.md](../services/friends/README.md)。要点：

- 它是独立站点、独立 Netlify Blobs 存储、独立 `package.json`，**不要**用主站仓库根或 `site/` 去覆盖它原有的 `public/` 目录。
- 函数为 `functions/arcade.mjs`（`/api/arcade`）与 `functions/gomoku.mjs`（`/api/gomoku`）；`services/friends/public/` 只是仓库里的占位目录，不承载产线页面。
- 五子棋双人联机入口由 `site/js/config.js` 的 `gomokuOnline` 开关控制（2026-12-31 起为 `false`，先下架给用户玩：隐藏五子棋页「双人联机」按钮与大厅、旧 `?room=`/`?mode=online` 链接按人机模式打开、首页不露出联机入口、榜单不显示「好友联机」分榜；联机代码与后端接口原样保留）。改回 `true` 并发布 Pages 即恢复；本地 `npm run demo:gomoku` 的演示配置会强制开启该开关，联机用例仍可本地跑。
- 部署完成后确认 `site/js/config.js` 的 `arcadeBase` 仍指向该站点 `/api`。

## 4. 数据库

- 表结构总览在 `db/schema.sql`；生产库为 TiDB Cloud Starter。
- 新库初始化：`npm run db:init`（读取根 `.env` 的 `MYSQL_*` 与 `MYSQL_ADMIN_*`，执行 `db/schema.sql`）。
- 增量升级：`npm run db:migrate`（依次运行 `scripts/db/migrate-*.mjs`；已执行过的迁移不会重复修改）。新增迁移时把文件放进 `scripts/db/` 并追加到 `package.json` 的 `db:migrate`。
- 管理员凭据只放本机 `.env`，**不要**配置到 Netlify；应用账号只授予业务表 `SELECT/INSERT/UPDATE/DELETE`。
- `tests/api/api.test.mjs` 会清空业务表，只能对独立测试库运行；CI 用一次性 MySQL 服务执行。

## 5. 本地开发与测试

```bash
npm ci
npm run check        # 自动扫描全部 JS
npm run serve        # http://127.0.0.1:8139/
npm test             # Playwright；自动启动 8139 静态站与 8140 联机演示
npm run test:api     # 需要 MySQL 测试库
```

- 本地 `serve` 必须把 `site/` 作为静态根（`package.json` 已写好），不要直接 `http-server .`，否则 `/` 会变成目录列表。
- `npm test` 会占用本机 8139 与 8140 端口；`tests/e2e/gomoku-online.spec.js` 依赖 `scripts/dev/gomoku-demo.mjs` 起的内存房间服务。
- 星蚀领域改源码时：`cd src/starfall && npm ci && npm test && npm run check && npm run build`，产物写到 `site/starfall/js/game.js`，把源码与产物一起提交。

## 6. CI

`.github/workflows/ci.yml` 在 push 到 `main` 与所有 PR 上运行两个 job：

1. `test`：`npm ci` → `npm run check` → 安装 Chromium → `npm test`。
2. `api-test`：起 MySQL 8 服务 → `npm ci` → 建表 → `npm run test:api`。

CI 只读仓库，不执行任何部署；部署只由 `deploy-pages.yml`（主站）和手动 Netlify CLI（两套 API）负责。
