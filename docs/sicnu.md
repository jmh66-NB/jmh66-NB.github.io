# 川师大官网 Demo（/sicnu/）

一个可以真实演示“后台改新闻 → 首页即时生效”的官网 Demo，嵌在本仓库里：

- 前台首页：https://jmh66-nb.github.io/sicnu/
- 管理后台：https://jmh66-nb.github.io/sicnu/admin.html
- 后端接口：`https://jmh66-weather.netlify.app/sicnu-api/*`（Netlify 函数 `server/functions/sicnu.mjs`）

声明：学习用演示站点，非四川师范大学官方页面。

## 三种运行形态（自动切换，无需手改代码）

1. **后端模式**：`/sicnu-api/news` 可访问时，读、写全部走后端（MySQL 表 `sicnu_news`），需管理员口令。
2. **本地演示**：`scripts/dev/sicnu-demo.mjs` 在同源起 `/sicnu-api`，数据写临时 JSON 文件，不动数据库。
3. **纯静态演示**：GitHub Pages 没函数时，`store.js` 自动落回 `localStorage`，用 `js/demo-data.js` 的示例数据初始化。
   此模式下后台仍可登录、新建、编辑、置顶、删除，但改动只在当前浏览器生效。演示口令固定为 `sicnu2026`。

页面右上角与后台顶栏会标明当前处于哪种模式。

## 文件分工

```
site/sicnu/
  index.html        首页（首屏、快捷服务、焦点新闻、通知公告、校园新闻、专题）
  admin.html        管理后台（登录、列表、指标、编辑抽屉）
  css/sicnu.css     前台样式（师大绿 #0e5136 + 金线 #c8a96a）
  css/admin.css     后台样式
  js/demo-data.js   示例新闻（window.SICNU_DEMO_NEWS，驼峰字段）
  js/store.js       数据层：后端优先，localStorage 兑底
  js/home.js        首页渲染
  js/admin.js       后台渲染
server/
  functions/sicnu.mjs   独立函数，config.path = /sicnu-api/*
  lib/sicnu-news.mjs    字段校验 + MySQL CRUD
  lib/sicnu-auth.mjs    口令校验 + HMAC 令牌（8 小时）
scripts/db/migrate-sicnu-news.mjs   建表迁移
scripts/dev/sicnu-demo.mjs          本地演示服务（端口 8142）
```

接口与主站 `/api/*` 完全隔离（独立函数 + 独立前缀），不影响首页、天气、五子棋等既有功能。

## 接口一览（前缀 `/sicnu-api`）

| 方法 | 路径 | 说明 | 鉴权 |
| --- | --- | --- | --- |
| GET | `/news?limit=&offset=&category=` | 已发布新闻列表 | — |
| GET | `/news?id=` | 新闻详情（含正文） | — |
| POST | `/admin/login` | 口令换令牌 | — |
| GET | `/admin/news?status=&keyword=` | 后台全部新闻 | Bearer |
| POST | `/admin/news` | 新建 | Bearer |
| PUT | `/admin/news?id=` | 修改（id 也可放 body） | Bearer |
| DELETE | `/admin/news?id=` | 删除 | Bearer |

分类白名单：焦点新闻 / 校园新闻 / 通知公告 / 学术活动 / 媒体师大。
排序：`pinned DESC, published_at DESC, id DESC`。`status` 为 `published` 或 `draft`。

## 本地预览

```bash
node scripts/dev/sicnu-demo.mjs          # http://127.0.0.1:8142/sicnu/
node scripts/dev/sicnu-demo.mjs --reset  # 恢复演示种子数据
```

后台口令：`sicnu2026`。

## 上线三步（启用真实后端）

1. 在 Netlify 站点（`jmh66-weather.netlify.app` 所在项目）的环境变量里加：
   - `SICNU_ADMIN_PASSWORD`：后台登录口令（必填）
   - `SICNU_ADMIN_SECRET`：令牌签名密钥（可选）
   - 不要在生产配 `SICNU_DEMO_PASSWORD`。
2. 本地或 CI 跑 `npm run db:migrate`，建出 `sicnu_news` 表（需要 `MYSQL_*` 环境变量）。
3. 重新部署函数。之后打开 `/sicnu/`，页面会自己探测到后端，右上角变成“内容来自后端接口”，后台改动对所有人生效。

未配置 `SICNU_ADMIN_PASSWORD` 时，接口返回 503 `ADMIN_NOT_CONFIGURED`，前台自动落回静态演示模式，不会报错。

## 边界

- `site/` 入发布目录，新增顶级目录必须登记到 `scripts/public-urls.json`（已登记 `sicnu`），否则 `npm run check` 失败。
- 封面图可选：留空时首页用主题渐变做占位，不依赖外部图床。
- 正文不写 HTML，按空行分段，前端会做转义。
