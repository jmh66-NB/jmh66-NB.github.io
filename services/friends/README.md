# 好友房独立站（gomoku-friends-jmh66）

本站点是**独立部署**的 Netlify 站点，为主站提供两类接口：

| 函数 | 路径 | 作用 | 存储 |
|---|---|---|---|
| `functions/arcade.mjs` | `/api/arcade` | 新增七榜（鸡你太美、五子棋三榜、星蚀三榜、华容道四榜）分数提交与查询 | Netlify Blobs |
| `functions/gomoku.mjs` | `/api/gomoku` | 五子棋好友房：建房、加入、落子、认输、再战；内联最小棋盘规则 | Netlify Blobs |
| `lib/gomoku-engine.mjs` | — | 好友房纯状态机，与主站 `server/lib/gomoku.mjs` 共用 | — |
| `lib/arcade-points.mjs` | — | 鸡米花积分表，与主站 `server/lib/games.mjs` 共用 | — |

主站前端通过 `site/js/config.js` 的 `arcadeBase` 访问本站点。七榜使用浏览器本地生成的"星客身份"（`arcade.player.v1`），不传主站账号令牌，不与账号积分合并；联机胜局校验房间、局号与席位。

## 目录

```text
services/friends/
├── functions/arcade.mjs          # /api/arcade
├── functions/gomoku.mjs          # /api/gomoku
├── lib/arcade-points.mjs         # 鸡米花积分表（与主站共用）
├── lib/gomoku-engine.mjs         # 五子棋好友房状态机（与主站共用；放在 functions/ 之外，避免被当成函数部署）
├── netlify.toml           # publish = "public", functions = "functions"
├── public/                # 占位目录（独立站点的静态壳不放在本仓库）
├── package.json           # 只依赖 @netlify/blobs，type: module
├── package-lock.json
└── test.mjs               # node --test，覆盖两个函数的纯逻辑
```

## 本地测试

```bash
cd services/friends
npm ci
npm test
```

## 部署步骤

1. 在 Netlify 准备站点 `gomoku-friends-jmh66`（不连接 Git 自动构建，手动部署）。
2. 在**本目录**部署，保留站点现有的 `public/` 静态壳（该目录在仓库里只是占位，不要用主站仓库根或 `site/` 去覆盖它）：

   ```bash
   cd services/friends
   npx netlify-cli deploy --prod --site gomoku-friends-jmh66 --dir public --functions functions --no-build
   ```

   如果使用旧版 Netlify CLI 参数不同，以 `npx netlify-cli deploy --help` 为准；核心是只替换 `functions/` 里的两个函数并保留原 `public/`。

3. 确认 `site/js/config.js` 的 `arcadeBase` 仍是 `https://gomoku-friends-jmh66.netlify.app/api`。
4. 冒烟：主页随机打开一个好友房游戏（如星蚀领域）提交一次成绩并查看榜单；两台设备测试建房、加入、落子、刷新、再战。

## 与主站后端的关系

- 主站 `server/lib/gomoku.mjs` + `server/lib/gomoku-store.mjs`（MySQL，`gomoku_rooms` 表）是**备用方案**（本地演示 `scripts/dev/gomoku-demo.mjs` 也复用它）；生产联机走本目录 `functions/gomoku.mjs`（Blobs）。房间状态机只有一份（`lib/gomoku-engine.mjs`），两边只在存储、鉴权与 HTTP 适配层不同；棋盘规则仍各自内联（这里是最小集，主站直接 import `site/gomoku/js/ai.js`），修改规则时要同时检查 `site/gomoku/js/ai.js`、`server/lib/gomoku.mjs`，并运行本目录 `npm test` 校验一致性。
- 不要把本目录合并进主站 `server/`：两者部署平台相同但站点、存储、发布节奏完全独立。
- 不要提交 `.netlify/`、`.env` 或任何本地密钥。
