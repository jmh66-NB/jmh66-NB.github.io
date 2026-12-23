# 知天气 · 天气查询应用

一个以原生前端为主的城市天气查询应用。输入城市名即可查看实时天气、未来 24 小时逐小时预报和 7 日预报，配有原生 SVG 趋势图，支持离线使用、可安装为 PWA，界面背景会随天气与昼夜变化，适配手机端。

前端不依赖后端也能以游客模式完整使用；配置 Vercel Functions + MySQL 后，可额外启用**邮箱登录、收藏城市和最近查看的跨设备云端同步**。本项目适合作为 Web 前端／全栈课程期末作品：无需注册天气 API 密钥、无需前端构建工具。

## 界面预览

![知天气桌面端预览](docs/preview.png)

<p align="center">手机端效果：</p>

<p align="center"><img src="docs/preview-mobile.png" alt="知天气手机端预览" width="300"></p>

> 预览图为游客模式界面；配置后端并填写 API 地址后，顶栏会额外显示“登录”入口。

## 功能特性

- **城市搜索**：支持中文、英文城市名，输入时显示候选城市；常见国外城市可用中文名搜索（如“东京”“纽约”“伦敦”，内置别名表）。
- **当前天气**：温度、体感温度、天气现象、当日最高/最低温、降水概率。
- **天气指标**：相对湿度、风速与风向、气压、当前降水、紫外线指数、空气质量 AQI（含等级）。
- **未来 24 小时**：原生 SVG 趋势图（气温曲线 + 降水概率柱状图），加上逐小时天气图标与温度列表，横向滚动查看。
- **7 日预报**：天气图标、降水概率、最高/最低气温，用温度区间条对比冷暖。
- **收藏城市**：Hero 星标和“我的收藏”栏（最多 20 个）；游客收藏保存本地，登录后同步云端。
- **邮箱登录与云端同步（可选）**：邮箱 + 密码注册/登录；注册或登录时自动合并游客收藏与最近查看；支持退出、刷新保持登录与跨设备同步。
- **PWA 与离线模式**：可安装到桌面；断网后仍能打开应用外壳并显示上次缓存的天气，并提示缓存时间；恢复网络后自动刷新。
- **定位当前城市**：调用浏览器定位，再通过反向地理编码显示城市名；失败时给出提示。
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
- `fetch` + `Promise.allSettled`、`localStorage`、`Geolocation API`

### 后端（可选，启用登录时使用）

- **Vercel Functions**（Node.js 运行时，Web 标准 Request / Response；`api/index.mjs` 入口，`vercel.json` 路由 `/api/*`）
- **MySQL**（mysql2 连接池；可启用 TLS）
- Node 内置 `crypto.scrypt` 密码哈希、随机会话令牌（数据库只存 SHA-256 哈希）
- 无服务器鉴权依赖；`Authorization: Bearer` 令牌，不使用跨站 Cookie

## 目录结构

```
site/                                     # 站点仓库根目录
├─ index.html                             # 小项目基地首页
├─ weather/                               # 知天气前端
│  ├─ index.html                          # 页面结构（含登录弹窗、收藏栏）
│  ├─ manifest.webmanifest / sw.js        # PWA（缓存版本 v2，不缓存 /api）
│  ├─ css/style.css                       # 样式、主题、图表、弹窗
│  ├─ js/config.js                        # 公共配置：apiBase（默认留空=游客模式）
│  ├─ js/api.js                           # 云端 API 客户端
│  ├─ js/app.js                           # 天气、图表、登录、收藏、同步、PWA
│  ├─ assets/icons/                       # PWA 图标
│  └─ docs/                               # 预览图
├─ api/index.mjs                          # Vercel Function 入口（复用下方同一份业务逻辑）
├─ vercel.json                            # Vercel 配置：把 /api/* 重写到单一函数
├─ netlify/functions/api.mjs              # 共享 API 实现，同时也是 Netlify 入口（备选）
├─ netlify/lib/                           # db / auth / http / validation 模块
├─ db/schema.sql                          # MySQL 表结构
├─ scripts/db-init.mjs                    # 数据库初始化脚本（可读取 .env）
├─ api-tests/api.test.mjs                 # Node 测试运行器的 API 集成测试
├─ tests/                                 # Playwright 测试与模拟数据
├─ .env.example                           # 后端环境变量示例
├─ netlify.toml                           # Netlify 兼容配置（备选，不需要同时部署）
├─ package.json / playwright.config.js
└─ .github/workflows/ci.yml               # GitHub Actions（前端测试 + API 测试）
```

> 本机旧的 `weather-app/` 文件夹仅作历史备份，当前源码与线上部署都在 `site/weather/`。

## 运行方式

### 仅前端（游客模式）

```bash
npm install
npm run serve
```

浏览器访问 <http://127.0.0.1:8139/weather/>（站点首页为 <http://127.0.0.1:8139/>）。

`weather/js/config.js` 的 `apiBase` 留空时，登录入口自动隐藏，天气、收藏（本地）、PWA 等全部可用。

### 启用云端登录（Vercel + MySQL）

> 当前代码里的 `apiBase` 默认为空，所以线上站点暂时只显示游客功能。登录功能本身已经实现并通过本地真实 MySQL 联调；按下面步骤完成后才会启用。

1. **准备 MySQL**：推荐 [TiDB Cloud Starter](https://tidbcloud.com/)（免费额度，无需信用卡，MySQL 兼容）；创建实例时选 MySQL-compatible、Starter 方案，记下 Host、Port、用户名、密码、数据库名。用户名形如 `<前缀>.root`，端口通常是 4000，连接信息可在实例的 **Connect** 页面获取。
   - 也可以使用 Clever Cloud DEV MySQL（免费、共享资源、没有备份）；当前推荐 TiDB Cloud Starter。
   - TiDB 的 Host、用户名里的前缀和密码请直接从 Connect 页面复制，尤其注意字母 `O` 和数字 `0` 不一样。
2. **初始化数据库**：在 `site/` 下把 `.env.example` 复制为 `.env`（不要提交！），填入 MySQL 参数，然后执行：
   ```bash
   npm run db:init
   ```
   脚本会执行 `db/schema.sql`，创建 `users`、`local_credentials`、`oauth_accounts`、`sessions`、`favorites`、`city_history` 六张表。
3. **部署后端**：用 GitHub 登录 [Vercel](https://vercel.com/)，**Add New → Project → Import Git Repository**，选择仓库 `jmh66-NB/jmh66-NB.github.io`。项目根目录保持默认，不需要填写构建命令；`vercel.json` 已把 `/api/*` 重写到 `api/index.mjs`，该入口复用 `netlify/functions/api.mjs` 的同一套业务处理逻辑。
4. **配置环境变量**（Vercel → Project Settings → Environment Variables，Production / Preview / Development 都加上）：
   - `MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_USER`、`MYSQL_PASSWORD`、`MYSQL_DATABASE`
   - `MYSQL_SSL`（Clever Cloud/TiDB 生产环境填 `true`；本地/CI 临时测试为 `false`）
   - `MYSQL_SSL_CA`（可选，若数据库要求自定义 CA，可填 PEM 内容，用 `\n` 表示换行）
   - `ALLOWED_ORIGINS`（可选，默认已包含 `https://jmh66-nb.github.io` 与本地调试地址）
5. **填写 API 地址**：把 `weather/js/config.js` 的 `apiBase` 改为 Vercel 项目地址加 `/api`，例如：
   ```js
   window.WEATHER_CONFIG = Object.freeze({
     apiBase: 'https://your-project.vercel.app/api',
   });
   ```
   提交并推送后，GitHub Pages 前端即可调用 Vercel Functions；登录入口也会显示。部署后先访问 `https://your-project.vercel.app/api/health`，返回 `{"ok":true,"db":true}` 即表示后端与数据库连通。

> 仓库里保留了 Netlify 入口（`netlify.toml` 与 `netlify/functions/api.mjs`）作为备选；Vercel 与 Netlify 共用同一份业务逻辑，只需部署其中一个。

#### 环境变量示例

见仓库根目录 `.env.example`。任何真实密码、数据库账号和 `MYSQL_SSL_CA` 都只应放在本地 `.env` 或 Vercel 环境变量中，不要写进前端或提交到 GitHub。

#### 已实现的 API

| 方法/路径 | 鉴权 | 说明 |
| --- | --- | --- |
| `GET /api/health` | 否 | 健康检查（含数据库连通性） |
| `POST /api/auth/register` | 否 | 邮箱 + 密码注册并自动登录 |
| `POST /api/auth/login` | 否 | 邮箱 + 密码登录 |
| `POST /api/auth/logout` | Bearer | 退出并删除当前会话 |
| `GET /api/auth/me` | Bearer | 获取当前用户 |
| `GET /api/data` | Bearer | 获取收藏和最近查看 |
| `POST /api/favorites` | Bearer | 新增/更新收藏（最多 20 个） |
| `DELETE /api/favorites` | Bearer | 取消收藏 |
| `POST /api/history` | Bearer | 写入最近查看（服务端保留 20 条） |
| `DELETE /api/history` | Bearer | 清空最近查看 |
| `POST /api/sync` | Bearer | 合并游客收藏/历史并返回云端列表 |

安全设计：参数化 SQL、每个用户的数据查询都带 `user_id`、密码 scrypt 加盐哈希、会话令牌只存 SHA-256 哈希、会话 30 天过期、CORS 来源白名单、请求体大小限制、`Cache-Control: no-store`。当前版本**没有**做邮箱验证、找回密码、验证码和登录限流；生产环境需要补上这些安全措施。免费数据库也没有备份，重要数据应自行导出或升级套餐。

## 数据来源

天气数据来自公开、免费、无需密钥的接口：

| 用途 | 接口 |
| --- | --- |
| 城市搜索（地理编码） | `https://geocoding-api.open-meteo.com/v1/search` |
| 实时天气、逐小时、7 日预报 | `https://api.open-meteo.com/v1/forecast` |
| 空气质量（US AQI、PM2.5、PM10） | `https://air-quality-api.open-meteo.com/v1/air-quality` |
| 定位后的反向地理编码 | `https://api.bigdatacloud.net/data/reverse-geocode-client` |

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
  - `js/config.js` 使用 **network-first**：以后填入部署平台的 `apiBase` 时无需升级 Service Worker 版本即可生效；
  - 跨域天气接口不经过 Service Worker 缓存；
  - 同源 `/api/*` 请求直接放行，不缓存登录令牌和用户数据。
- 天气数据另外保存在 `localStorage` 的 `weather-app:forecast-cache` 中（最多 6 个城市）。请求失败时自动读取对应城市的缓存并展示“离线模式 / 更新失败”横幅。
- 登录用户的收藏和最近查看会按用户 ID 缓存在本地，用于刷新恢复和离线查看；离线状态下不执行云端写操作。
- 恢复网络后会监听 `online` 事件并自动刷新天气；也可以用横幅上的“重试”按钮手动刷新。
- 浏览器支持 `beforeinstallprompt` 时，顶栏会出现“安装到桌面”按钮；iOS Safari 可使用“分享 → 添加到主屏幕”。
- **发布新版本时**：修改静态资源后请递增 `sw.js` 中的 `CACHE_VERSION`（当前为 v2），这样浏览器才会更新缓存。需要重置本地数据时，可在浏览器开发者工具的 Application 面板清除站点数据。

## 测试与 CI

```bash
npm install
npx playwright install chromium   # 首次运行前安装浏览器
npm run check                     # 所有 JS / MJS 语法检查
npm test                          # Playwright 端到端测试（前端 + 模拟 API）

# API 集成测试需要一个 MySQL 数据库
npm run db:init                   # 读取 .env 或环境变量，初始化表结构
npm run test:api                  # Node 测试运行器，直接调用共享 API handler
```

本地用 Docker 启动测试 MySQL 的示例（与 `api-tests` 的默认值匹配）：

```bash
docker run -d --name weather-mysql-test \
  -e MYSQL_ROOT_PASSWORD=rootpass -e MYSQL_DATABASE=weather_test \
  -p 3309:3306 mysql:8.0
```

Playwright 测试用模拟数据替换 Open-Meteo 和 `/api`，不依赖真实网络，覆盖：

- 首页卡片跳转、首屏渲染、24 小时与 7 日列表、趋势图 SVG 与降水柱状图；
- 搜索联想、切换城市、最近查看持久化与刷新恢复；
- °C/°F 切换后天气与图表同步；
- 接口失败错误卡与重试恢复；
- 375px 移动端无横向溢出、图表宽度自适应；
- manifest 与图标可访问、Service Worker 注册成功；
- 断网后通过缓存展示天气、恢复网络自动刷新；无缓存断网时错误卡与重试；
- 未配置 API 时隐藏登录、游客收藏本地持久化；
- 注册后游客收藏/历史合并、刷新恢复登录、退出清理；
- 登录读取云端数据、收藏与清空历史同步、云端失败回滚。

API 集成测试直接调用共享 API handler 和真实 MySQL（CI 中使用 `mysql:8` 服务容器），包含模拟 Vercel `__weather_path` 重写，覆盖注册/登录/退出、重复邮箱、错误密码、过期会话、收藏上限与不同用户隔离、历史裁剪与清空、游客数据 sync 合并、CORS 预检和来源白名单。

推送到 `main` 分支后，GitHub Actions 会运行两个 job：`test`（语法检查 + Playwright）和 `api-test`（MySQL 服务 + schema 初始化 + API 测试），见 `.github/workflows/ci.yml`。

## 实现要点（答辩可讲的技术点）

1. **搜索防抖与联想**：输入后等待 300ms 再请求地理编码；点击列表项即可选中城市。
2. **并发请求与竞态处理**：`Promise.allSettled` 并行请求天气与空气质量；`requestId` 标记请求，只接受最后一次请求的结果，避免快速切换城市时旧数据覆盖新数据。
3. **完整的状态处理**：`loading`、错误卡 + 重试、无结果 Toast、离线提示、登录错误、同步失败回滚、定位失败提示；空气质量失败被单独降级。
4. **原生 SVG 趋势图**：按当前小时截取未来 24 小时数据，用 Catmull-Rom 转贝塞尔生成平滑曲线，并用 `ResizeObserver` 根据容器宽度重绘坐标；不依赖图表库，切换单位后统一渲染。
5. **PWA 缓存策略**：区分页面导航、同源静态资源、API 与跨域请求，分别采用 network-first、cache-first、直通策略；缓存名带版本号，激活时清理旧缓存。
6. **离线数据兜底**：天气数据单独缓存到 `localStorage`，断网或接口失败时展示缓存与时间戳；通过 `online`/`offline` 事件自动恢复刷新。
7. **登录认证**：Node `crypto.scrypt` 加盐哈希密码；登录生成 32 字节随机 token，数据库只保存 SHA-256 哈希；每个请求通过 `Authorization: Bearer` 校验会话。MySQL 没有 RLS，因此权限隔离由 API 的所有查询强制带上 `user_id` 实现，并用集成测试覆盖跨用户访问。
8. **游客数据合并**：游客收藏和历史先存本地，注册/登录后通过一次 `POST /api/sync` 事务合并；成功后才清理本地游客数据；使用 `city_key` 去重，收藏上限 20、服务端历史裁剪为 20 条。
9. **前后端分离与 CORS**：前端仍在 GitHub Pages，后端独立部署在 Vercel Functions（同一入口也兼容 Netlify Functions）；用令牌而不是 Cookie，避免跨站 Cookie 限制；CORS 只对白名单来源开放。
10. **天气主题与温度区间条**：`themeFor(code, isDay)` 切换 8 套渐变背景；7 日温度条按整体最低/最高温计算百分比位置，切换 °F 后图形不错位。
11. **安全细节**：接口文本经过 `escapeHtml` 或 `textContent` 输出；SQL 参数化；错误响应不暴露 SQL 或堆栈；密钥只在服务端环境变量。

## 常见问题

- **为什么首页/线上没有登录按钮？** 需要先完成 Vercel + MySQL 部署并把 `weather/js/config.js` 的 `apiBase` 填成后端地址；留空时自动进入游客模式并隐藏登录入口。
- **后端需要一直付费吗？** 目前设计为 Vercel 免费版 + TiDB Cloud Starter 免费 MySQL；免费层有额度、性能和备份限制，个人课程项目足够。
- **QQ 登录呢？** 本轮没有实现。QQ 互联网站应用需要自有域名、QQ 互联开发者与网站应用审核（标准流程还要求 ICP 备案），后续有资质时可在 `oauth_accounts` 基础上新增 OAuth 接口。
- **忘记密码怎么办？** 当前版本没有找回密码/邮箱验证；这是课程项目的简化点，正式上线前应补充。
- **搜索没有结果？** 尝试完整城市名，例如“成都”“London”“Tokyo”。
- **定位失败？** 需要浏览器允许位置权限；`file://` 页面可能无法定位，请改用本地服务器。
- **离线时显示的是旧数据？** 是的，离线模式下显示最近一次成功获取并缓存的数据；横幅上会标注缓存时间，恢复网络后自动刷新。
- **数据不更新？** 天气数据为实时获取，刷新页面或重新搜索即可。

## 可扩展方向

- 接入 OAuth 第三方登录（如 QQ、GitHub）与邮箱验证、找回密码、修改密码、账号注销。
- 增加登录限流/验证码、密码修改、账号数据导出等安全与隐私功能。
- 定时采集天气快照，展示历史趋势或预报准确率。
- 地图选城、未来 14 日预报、逐日切换。
- 增加搜索历史单条删除与离线写入队列。
- 增加拼音搜索、语音输入等交互方式。
