# 知天气 · 天气查询应用

一个以原生前端为主的城市天气查询应用。输入城市名即可查看实时天气、未来 24 小时逐小时预报和 7 日预报，配有原生 SVG 趋势图，支持离线使用、可安装为 PWA，界面背景会随天气与昼夜变化，适配手机端。

前端不依赖后端也能以游客模式完整使用；站点账号与云同步由 **Netlify Functions + TiDB Cloud** 提供。登录入口已经移到站点首页，知天气页不再显示登录按钮；登录后天气页会静默读取同一份会话，继续同步收藏城市与最近查看。本项目适合作为 Web 前端／全栈课程期末作品：无需注册天气 API 密钥、无需前端构建工具。

## 界面预览

![知天气桌面端预览](docs/preview.png)

<p align="center">手机端效果：</p>

<p align="center"><img src="docs/preview-mobile.png" alt="知天气手机端预览" width="300"></p>

> 预览图为早期游客模式截图；登录入口已经移到站点首页，天气页顶栏不再显示登录按钮。

## 功能特性

- **城市搜索**：支持中文、英文城市名，输入时显示候选城市；常见国外城市可用中文名搜索（如“东京”“纽约”“伦敦”，内置别名表）。
- **当前天气**：温度、体感温度、天气现象、当日最高/最低温、降水概率。
- **天气指标**：相对湿度、风速与风向、气压、当前降水、紫外线指数、空气质量 AQI（含等级）。
- **未来 24 小时**：原生 SVG 趋势图（气温曲线 + 降水概率柱状图），加上逐小时天气图标与温度列表，横向滚动查看。
- **7 日预报**：天气图标、降水概率、最高/最低气温，用温度区间条对比冷暖。
- **收藏城市**：Hero 星标和“我的收藏”栏（最多 20 个）；游客收藏保存本地，站点账号登录后同步云端（登录入口在首页）。
- **邮箱验证与云端同步**：站点账号在首页注册/登录，注册需点击 QQ 邮箱验证链接后才能登录；天气页自动读取首页登录状态，在下次打开时合并游客收藏与最近查看，并继续跨设备同步。
- **账户安全与登录体验**：注册与修改密码要求 8–128 位且同时包含字母和数字；修改密码后其他设备会话失效；验证邮件 24 小时有效、可重发；登录页支持显示/隐藏密码与“记住我”（不勾选时只在当前浏览器会话保持登录）；忘记密码可通过邮箱重置，链接 30 分钟有效，成功后所有设备退出登录。
- **PWA 与离线模式**：可安装到桌面；断网后仍能打开应用外壳并显示上次缓存的天气，并提示缓存时间；恢复网络后自动刷新。
- **°C / °F 切换**：一键单位换算，全部显示与趋势图同步更新，并记住偏好。
- **最近查看**：游客保留最近 6 条；登录后云端保留最近 20 条、页面展示 6 条；可清空。
- **动态主题**：根据天气代码和昼夜切换 8 套渐变背景（晴/多云/雨/雪/雷/雾 × 白天/夜晚）。
- **完整状态**：加载中、加载失败（可重试）、搜索无结果、离线提示、登录错误、同步失败回滚等都有明确反馈。
- **响应式布局**：桌面端与手机端自适应，趋势图会随容器宽度重绘，无横向溢出。

## 技术栈

### 前端（始终运行）

- HTML5 + CSS3（Flex / Grid、CSS 变量、媒体查询、玻璃拟态 `backdrop-filter`）
- 原生 JavaScript（无框架、无前端构建工具）
- 原生 SVG 图表、`ResizeObserver`
- Service Worker + Web App Manifest：PWA 安装与离线缓存
- `fetch` + `Promise.allSettled`、`localStorage`

### 后端（登录与云同步）

- **Netlify Functions**（当前部署；`netlify/functions/api.mjs`，路径 `/api/*`）
- **Vercel Functions**（备用入口 `api/index.mjs` + `vercel.json`；`vercel.app` 默认域名在当前网络不可访问，当前未使用）
- **MySQL**（mysql2 连接池；可启用 TLS）
- Node 内置 `crypto.scrypt` 密码哈希、随机会话令牌、邮箱验证令牌和密码重置令牌（数据库只存 SHA-256 哈希）
- **邮箱发信**：`nodemailer` + QQ 邮箱 SMTP 发送验证/密码重置链接（`netlify/lib/mail.mjs`）；测试环境用捕获模式，不真实发信
- 无服务器鉴权依赖；`Authorization: Bearer` 令牌，不使用跨站 Cookie

## 目录结构

```
site/                                     # 站点仓库根目录
├─ index.html                             # 游戏主站（九宫格游戏位、账号入口、天气预报按钮）
├─ verify-email.html                      # 邮箱验证页（站点根目录）
├─ reset-password.html                     # 重置密码页（站点根目录）
├─ css/site.css / account.css             # 主站样式，以及账号弹窗/验证页样式
├─ js/config.js                           # 全站共享配置：apiBase（当前指向 Netlify 后端）
├─ js/api.js                              # 全站共享云端 API 客户端
├─ js/account.js                          # 首页登录、注册、邮箱验证、找回密码、修改密码、记住我、退出
├─ js/password-toggle.js                  # 显示/隐藏密码按钮增强
├─ js/reset-password.js                   # 重置密码页脚本
├─ js/verify-email.js                     # 邮箱验证页脚本
├─ weather/                               # 知天气前端（无登录入口）
│  ├─ index.html                          # 页面结构（搜索、天气、收藏栏）
│  ├─ manifest.webmanifest / sw.js        # PWA（缓存版本 v7，不缓存 /api）
│  ├─ css/style.css                       # 天气主题、图表等样式（无账号弹窗样式）
│  ├─ js/app.js                           # 天气、图表、收藏、静默会话恢复与同步、PWA
│  ├─ assets/icons/                       # PWA 图标
│  └─ docs/                               # 预览图
├─ api/index.mjs                          # Vercel 备用入口（复用同一份业务逻辑）
├─ vercel.json                            # Vercel 配置：把 /api/* 重写到单一函数
├─ netlify/functions/api.mjs              # 共享 API 实现，当前 Netlify 入口
├─ netlify/lib/                           # db / auth / http / validation / mail 模块
├─ db/schema.sql                          # MySQL 表结构
├─ scripts/db-init.mjs                    # 数据库初始化脚本（可读取 .env）
├─ scripts/migrate-email-verification.mjs # 邮箱验证结构迁移（幂等）
├─ scripts/migrate-password-reset.mjs     # 密码重置令牌表迁移（幂等）
├─ api-tests/api.test.mjs                 # Node 测试运行器的 API 集成测试
├─ tests/                                 # Playwright 测试与模拟数据
├─ .env.example                           # 后端环境变量示例
├─ netlify.toml                           # Netlify 配置（当前使用）
├─ package.json / playwright.config.js
└─ .github/workflows/ci.yml               # GitHub Actions（前端测试 + API 测试）
```

> 本机旧的 `weather-app/` 文件夹仅作历史备份，当前源码与线上部署都在 `site/weather/`。

## 运行方式

### 本地运行前端

```bash
npm install
npm run serve
```

浏览器访问 <http://127.0.0.1:8139/weather/>（站点首页为 <http://127.0.0.1:8139/>）。

当前根目录 `js/config.js` 已指向线上 Netlify 后端。登录和注册在站点首页完成；如果把 `apiBase` 留空，首页账号入口会自动隐藏，天气页仍以游客模式使用收藏（本地）、天气和 PWA。天气页本身在任何情况下都不显示登录入口。

### 云端登录部署（当前：Netlify Functions + TiDB Cloud）

当前线上已启用：

- API：<https://jmh66-weather.netlify.app/api>
- 健康检查：<https://jmh66-weather.netlify.app/api/health>（返回 `{"ok":true,"db":true}`）
- Netlify 站点名：`jmh66-weather`
- 根目录 `js/config.js` 的 `apiBase`：`https://jmh66-weather.netlify.app/api`
- 数据库：TiDB Cloud Starter（MySQL 兼容）；表结构在 `db/schema.sql`

后端是用 **Netlify CLI 从本机手动部署**的（站点没有连接 GitHub 自动构建）。在 `site/` 下修改后端后，执行下面的命令即可重新发布：

```bash
npx netlify-cli deploy --prod --site jmh66-weather --no-build
```

Netlify 站点环境变量中已配置 `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USER`（只有业务表读写权限的专用账号）、`MYSQL_PASSWORD`、`MYSQL_DATABASE`、`MYSQL_SSL`，以及发信用的 `SMTP_HOST`、`SMTP_PORT`、`SMTP_SECURE`、`SMTP_USER`、`SMTP_PASS`（QQ 邮箱授权码）、`PUBLIC_APP_URL`（站点根地址 `https://jmh66-nb.github.io`；验证页为 `/verify-email.html`，重置页为 `/reset-password.html`）。`MAIL_FROM` 可选，不配置时默认使用 `小项目基地 <SMTP_USER>` 作为发件人显示名。首页意见箱的收件邮箱可用 `FEEDBACK_TO` 指定，未配置时使用 `SMTP_USER`（即发给自己），都未配置时回落到 `3370206634@qq.com`。

本地 `.env` 用于初始化数据库、迁移和测试，除了应用账号外还保存仅本机使用的 `MYSQL_ADMIN_USER`、`MYSQL_ADMIN_PASSWORD`（迁移、测试清表需要 DDL；**不要配置到 Netlify**）和 `MAIL_TRANSPORT=capture` 等测试变量。**不要提交 `.env`**。

> 仓库同时保留了 Vercel 入口（`api/index.mjs` + `vercel.json`），并且重写逻辑有 API 测试覆盖；但 `vercel.app` 默认域名在当前网络不可访问，所以当前实际使用 Netlify。

#### 环境变量示例

见仓库根目录 `.env.example`。任何真实密码、数据库账号和 `MYSQL_SSL_CA` 都只应放在本地 `.env` 或 Netlify 环境变量中，不要写进前端或提交到 GitHub。

新环境执行 `npm run db:init` 建表；已有数据库升级时执行 `npm run db:migrate`。迁移会新增 `users.email_verified_at`、`email_verifications`、`password_reset_tokens`、`email_change_tokens` 与小游戏的 `game_stats`、`game_progress` 表，并只在首次加列时把已有账号标记为已验证，重复执行不会放行新注册的未验证账号。

#### 已实现的 API

| 方法/路径 | 鉴权 | 说明 |
| --- | --- | --- |
| `GET /api/health` | 否 | 健康检查（含数据库连通性） |
| `POST /api/auth/register` | 否 | 邮箱 + 密码注册（需 8–128 位且含字母和数字）；创建未验证账号并发送验证邮件，**不返回登录令牌** |
| `POST /api/auth/login` | 否 | 邮箱 + 密码登录；未验证邮箱返回 `403 EMAIL_NOT_VERIFIED` |
| `POST /api/auth/verify-email` | 否 | 提交邮件中的一次性令牌完成邮箱验证（由验证页以 POST 调用） |
| `POST /api/auth/verify-email-change` | 否 | 提交更换邮箱令牌；成功后把账号邮箱更换为新邮箱（链接 24 小时一次性，重复打开幂等），并向旧邮箱发送提醒 |
| `POST /api/auth/resend-verification` | 否 | 重发验证邮件；对未知/已验证邮箱返回相同通用响应，带发送频率限制 |
| `POST /api/auth/forgot-password` | 否 | 申请重置密码：对已注册邮箱发送 30 分钟有效的一次性链接；对未知/未注册邮箱返回相同通用响应，带发送频率限制 |
| `POST /api/auth/reset-password` | 否 | 用一次性令牌设置新密码；成功后撤销该账号全部会话，并把邮箱视为已验证 |
| `POST /api/auth/password` | Bearer | 校验当前密码后修改密码；保留当前会话并撤销其他会话 |
| `POST /api/auth/logout` | Bearer | 退出并删除当前会话 |
| `GET /api/auth/me` | Bearer | 获取当前用户 |
| `POST /api/account/profile` | Bearer | 修改昵称（1–30 个字符，不含控制字符）与头像（12 个 `preset:*` 预设头像或 https 图片链接，传 `null` 恢复默认） |
| `POST /api/account/email` | Bearer | 校验当前密码后向新邮箱发送 24 小时一次性更换链接；验证前邮箱不变；带 60 秒冷却与发送限流 |
| `DELETE /api/account` | Bearer | 校验当前密码后永久删除账号及密码、会话、令牌、收藏、历史等全部关联数据 |
| `GET /api/account/export` | Bearer | 导出当前账号资料、收藏、最近查看与会话时间（JSON，不含密码哈希与任何令牌） |
| `POST /api/feedback` | Bearer | 提交首页意见箱（分类 + 1–600 字内容）；服务端校验登录后通过 SMTP 把意见发送到站长邮箱（`FEEDBACK_TO`，未配置时用 `SMTP_USER`），同一账号 30 秒冷却 |
| `GET /api/data` | Bearer | 获取收藏和最近查看 |
| `POST /api/favorites` | Bearer | 新增/更新收藏（最多 20 个） |
| `DELETE /api/favorites` | Bearer | 取消收藏 |
| `POST /api/history` | Bearer | 写入最近查看（服务端保留 20 条） |
| `DELETE /api/history` | Bearer | 清空最近查看 |
| `POST /api/sync` | Bearer | 合并游客收藏/历史并返回云端列表 |
| `GET /api/games/me` | Bearer | 获取当前用户全部小游戏战绩与可续玩进度 |
| `POST /api/games/result` | Bearer | 提交一局成绩（得分取最高、用时取最短、胜场累加） |
| `GET/PUT/DELETE /api/games/progress` | Bearer | 读取、保存、清除单个游戏的进度快照 |
| `GET /api/games/leaderboard` | 否 | `?board=<key>` 查单项前十榜；`?scope=total` 查鸡米花分全站总榜 |

安全设计：参数化 SQL、每个用户的数据查询都带 `user_id`、密码 scrypt 加盐哈希、会话令牌与邮箱验证/重置/更换邮箱令牌只存 SHA-256 哈希、会话 30 天过期、验证令牌 24 小时一次性、重置令牌 30 分钟一次性、更换邮箱令牌 24 小时一次性、改密后撤销其他会话、重置密码后撤销全部会话、邮件发送限流、CORS 来源白名单、请求体大小限制、`Cache-Control: no-store`。登录会话根据“记住我”存放在 `localStorage`（30 天）或 `sessionStorage`（仅当前浏览器标签页）。当前版本**仍未实现**验证码、登录/改密的暴力破解限流和 OAuth/QQ 登录；生产环境需要按需继续补充。免费数据库也没有自动备份，重要数据应自行导出或升级套餐。

## 数据来源

天气数据来自公开、免费、无需密钥的接口：

| 用途 | 接口 |
| --- | --- |
| 城市搜索（地理编码） | `https://geocoding-api.open-meteo.com/v1/search` |
| 实时天气、逐小时、7 日预报 | `https://api.open-meteo.com/v1/forecast` |
| 空气质量（US AQI、PM2.5、PM10） | `https://air-quality-api.open-meteo.com/v1/air-quality` |

- 天气数据文档：<https://open-meteo.com/en/docs>
- 天气代码采用 WMO 标准代码，在 `js/app.js` 的 `WEATHER_CODES` 中映射为中文描述与图标。
- 空气质量接口为可选请求：即使它失败，主天气依然正常显示，AQI 一栏显示 `--`。
- Open-Meteo 中文地名检索对部分国外城市数据不完整，`js/app.js` 中的 `CITY_ALIASES` 为常用国外城市（东京、纽约、伦敦等）补充了英文搜索别名。
- `oauth_accounts` 表仅为未来 QQ 等第三方登录预留，本轮不提供 QQ 登录、不使用 QQ/ICP 域名。

## PWA 与离线模式

- `manifest.webmanifest` 声明了应用名称、启动地址、显示模式与图标；`index.html` 通过 `<link rel="manifest">` 引入。
- `sw.js` 在安装时预缓存应用外壳（页面、CSS、JS、manifest、图标）；同一版本内：
  - 页面导航请求使用 **network-first**，网络不可用时回退到缓存的 `index.html`；
  - 同源静态资源使用 **cache-first**；
  - 共享的 `../js/config.js` 使用 **network-first**：以后填入部署平台的 `apiBase` 时无需升级 Service Worker 版本即可生效；
  - 跨域天气接口不经过 Service Worker 缓存；
  - 同源 `/api/*` 请求直接放行，不缓存登录令牌和用户数据。
- 天气数据另外保存在 `localStorage` 的 `weather-app:forecast-cache` 中（最多 6 个城市）。请求失败时自动读取对应城市的缓存并展示“离线模式 / 更新失败”横幅。
- 登录用户的收藏和最近查看会按用户 ID 缓存在本地，用于刷新恢复和离线查看；离线状态下不执行云端写操作。
- 恢复网络后会监听 `online` 事件并自动刷新天气；也可以用横幅上的“重试”按钮手动刷新。
- 浏览器支持 `beforeinstallprompt` 时，顶栏会出现“安装到桌面”按钮；iOS Safari 可使用“分享 → 添加到主屏幕”。
- **发布新版本时**：修改静态资源后请递增 `sw.js` 中的 `CACHE_VERSION`（当前为 v7），这样浏览器才会更新缓存。需要重置本地数据时，可在浏览器开发者工具的 Application 面板清除站点数据。

## 测试与 CI

```bash
npm install
npx playwright install chromium   # 首次运行前安装浏览器
npm run check                     # 所有 JS / MJS 语法检查
npm test                          # Playwright 端到端测试（前端 + 模拟 API）

# API 集成测试需要一个 MySQL 数据库（建议用一次性测试库）
npm run db:init                   # 读取 .env 或环境变量，初始化表结构
npm run db:migrate                # 已有数据库升级结构（邮箱验证/密码重置，新库可跳过）
npm run test:api                  # Node 测试运行器，直接调用共享 API handler
```

本地用 Docker 启动测试 MySQL 的示例（与 `api-tests` 的默认值匹配）：

```bash
docker run -d --name weather-mysql-test \
  -e MYSQL_ROOT_PASSWORD=rootpass -e MYSQL_DATABASE=weather_test \
  -p 3309:3306 mysql:8.0
```

> `npm run test:api` 会清空全部业务表。测试代码对非 localhost 数据库默认拒绝执行，确需对远程**测试库**运行时才显式设置 `ALLOW_DESTRUCTIVE_API_TESTS=1`；不要指向生产库。测试固定使用 `MAIL_TRANSPORT=capture`，不会真实发邮件。

Playwright 测试用模拟数据替换 Open-Meteo 和 `/api`，不依赖真实网络，覆盖：

- 首页右上角天气按钮跳转、首屏渲染、24 小时与 7 日列表、趋势图 SVG 与降水柱状图；
- 首页九个游戏位（2 个可玩游戏 + 7 个占位）、右上角天气按钮和账号入口、手机宽度无横向溢出；
- 搜索联想、切换城市、最近查看持久化与刷新恢复；
- °C/°F 切换后天气与图表同步；
- 接口失败错误卡与重试恢复；
- 375px 移动端无横向溢出、图表宽度自适应；
- manifest 与图标可访问、Service Worker 注册成功；
- 断网后通过缓存展示天气、恢复网络自动刷新；无缓存断网时错误卡与重试；
- 未配置 API 时首页隐藏账号入口、天气页没有登录 UI、游客收藏本地持久化；
- 注册后进入待验证状态、验证页成功、未验证登录提示与重发、无效验证链接提示；
- 首页注册并验证邮箱后返回首页登录，打开天气页时自动合并游客收藏/历史、刷新恢复登录、首页退出后天气页回到游客状态；
- 前端密码规则校验、账户内修改密码（错误提示、成功、旧密码失效）；
- 登录显示/隐藏密码、“记住我”（勾选写入 localStorage，取消后只写当前标签页的 sessionStorage 并仍能在同标签页同步天气）、忘记密码申请、重置密码页设新密码与旧密码失效；
- 首页登录后天气页静默识别账号、读取云端数据、收藏与清空历史同步、云端失败回滚。

API 集成测试直接调用共享 API handler 和真实 MySQL（CI 中使用 `mysql:8` 服务容器），包含模拟 Vercel `__weather_path` 重写，覆盖健康检查与 CORS、注册需邮箱验证、令牌过期/重放/重发失效、验证邮件发送限流与失败回滚、注册密码规则、修改密码及多会话撤销、忘记密码通用响应与发送限流、重置令牌过期/伪造/重发失效、重置密码后旧密码与旧会话失效、未验证账号重置后直接登录、登录/退出、重复邮箱、错误密码、过期会话、收藏上限与不同用户隔离、历史裁剪与清空、游客数据 sync 合并。

推送到 `main` 分支后，GitHub Actions 会运行两个 job：`test`（语法检查 + Playwright）和 `api-test`（MySQL 服务 + schema 初始化 + API 测试），见 `.github/workflows/ci.yml`。

## 实现要点（答辩可讲的技术点）

1. **搜索防抖与联想**：输入后等待 300ms 再请求地理编码；点击列表项即可选中城市。
2. **并发请求与竞态处理**：`Promise.allSettled` 并行请求天气与空气质量；`requestId` 标记请求，只接受最后一次请求的结果，避免快速切换城市时旧数据覆盖新数据。
3. **完整的状态处理**：`loading`、错误卡 + 重试、无结果 Toast、离线提示、登录错误、同步失败回滚；空气质量失败被单独降级。
4. **原生 SVG 趋势图**：按当前小时截取未来 24 小时数据，用 Catmull-Rom 转贝塞尔生成平滑曲线，并用 `ResizeObserver` 根据容器宽度重绘坐标；不依赖图表库，切换单位后统一渲染。
5. **PWA 缓存策略**：区分页面导航、同源静态资源、API 与跨域请求，分别采用 network-first、cache-first、直通策略；缓存名带版本号，激活时清理旧缓存。
6. **离线数据兜底**：天气数据单独缓存到 `localStorage`，断网或接口失败时展示缓存与时间戳；通过 `online`/`offline` 事件自动恢复刷新。
7. **登录认证与账户安全**：Node `crypto.scrypt` 加盐哈希密码；登录生成 32 字节随机 token，数据库只保存 SHA-256 哈希；每个请求通过 `Authorization: Bearer` 校验会话，会话默认 30 天，“记住我”由前端选择 localStorage 或 sessionStorage。注册要求邮箱验证，验证令牌 24 小时有效且只存哈希；修改密码需要当前密码，并在同一事务中撤销其他会话；忘记密码使用 30 分钟一次性重置令牌，申请接口对未知邮箱返回相同响应，重置成功后撤销全部会话并把邮箱标为已验证；更换邮箱同样需要当前密码确认，新邮箱收到 24 小时一次性链接后才生效并通知旧邮箱；注销账号需要当前密码并在事务里删除全部关联数据；导出接口只返回资料、收藏、历史与会话时间，不含密码哈希与令牌。MySQL 没有 RLS，因此权限隔离由 API 的所有查询强制带上 `user_id` 实现，并用集成测试覆盖跨用户访问。
8. **游客数据合并**：游客收藏和历史先存本地；首页登录后，天气页在下次打开时检测到游客数据，通过一次 `POST /api/sync` 事务合并；成功后才清理本地游客数据；使用 `city_key` 去重，收藏上限 20、服务端历史裁剪为 20 条。
9. **前后端分离与 CORS**：前端仍在 GitHub Pages，后端独立部署在 Netlify Functions（仓库也保留了 Vercel 备用入口）；用令牌而不是 Cookie，避免跨站 Cookie 限制；CORS 只对白名单来源开放。
10. **天气主题与温度区间条**：`themeFor(code, isDay)` 切换 8 套渐变背景；7 日温度条按整体最低/最高温计算百分比位置，切换 °F 后图形不错位。
11. **安全细节**：接口文本经过 `escapeHtml` 或 `textContent` 输出；SQL 参数化；错误响应不暴露 SQL 或堆栈；数据库密码、QQ 邮箱授权码只在服务端环境变量；生产站点的数据库账号只有业务表读写权限。

## 常见问题

- **为什么天气页没有登录按钮？** 登录、注册、邮箱验证和修改密码都已经移到站点首页的账号入口；天气页只静默读取首页产生的登录状态。如果以后把根目录 `js/config.js` 的 `apiBase` 留空，首页账号入口会自动隐藏，天气页仍以游客模式使用。
- **后端需要一直付费吗？** 目前使用 Netlify 免费版 + TiDB Cloud Starter 免费 MySQL；免费层有额度、性能和备份限制，个人课程项目足够。
- **QQ 登录呢？** 本轮没有实现。QQ 互联网站应用需要自有域名、QQ 互联开发者与网站应用审核（标准流程还要求 ICP 备案），后续有资质时可在 `oauth_accounts` 基础上新增 OAuth 接口。
- **忘记密码怎么办？** 在首页登录窗口点击“忘记密码？”，输入注册邮箱，系统会通过 QQ 邮箱发送重置密码链接；链接 30 分钟内有效且只能使用一次。设置新密码后，原来的所有登录设备都会退出，需要用新密码重新登录。如果没有收到邮件，请检查垃圾邮件箱，或等待 60 秒后重新申请。
- **修改昵称、头像、邮箱或注销账号在哪里？** 全部在首页右上角的“我的账户”弹窗里：个人资料可改昵称和头像；登录邮箱可申请更换（需当前密码，新邮箱验证后生效）；数据与隐私里可导出 JSON，或输入当前密码与「注销」永久注销账号。
- **为什么注册后还不能登录？** 新账号需要先点击验证邮件中的链接（24 小时内有效）；如果没收到，可以在登录窗口重新发送，也请检查垃圾邮件箱。已有老账号在迁移时已标记为已验证，不会被锁住。
- **搜索没有结果？** 尝试完整城市名，例如“成都”“London”“Tokyo”。
- **离线时显示的是旧数据？** 是的，离线模式下显示最近一次成功获取并缓存的数据；横幅上会标注缓存时间，恢复网络后自动刷新。
- **数据不更新？** 天气数据为实时获取，刷新页面或重新搜索即可。

## 可扩展方向

- 接入 OAuth 第三方登录（如 QQ、GitHub），以及账号注销流程。
- 增加登录/改密限流与验证码、账号数据导出等安全与隐私功能。
- 定时采集天气快照，展示历史趋势或预报准确率。
- 地图选城、未来 14 日预报、逐日切换。
- 增加搜索历史单条删除与离线写入队列。
- 增加拼音搜索、语音输入等交互方式。
