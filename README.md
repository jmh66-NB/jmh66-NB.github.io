# 我的小项目基地

大厅按「知天气」上次选择的城市显示天气，首次默认北京。每 15 分钟更新一次，优先使用近期的本地预报。天气不可用时暂按设备时间显示日景或夜景，3 分钟后重试。可在首页预览晴天、云雾、雨天、雪天、雷雨、星夜，选择「自动跟随」恢复。站长推荐的《星蚀领域》使用固定封面。

首页「鸡米花游戏网」按动作街机、休闲益智和棋类对战筛选。随机开玩从当前分类中选择游戏，双人五子棋直达联机大厅。卡片点击进入游戏，奖杯按钮打开对应榜单。首页样式和交互位于 css/home.css 与 js/home.js，游戏封面和图标分别位于 assets/arcade 和 assets/arcade/icons。

主站由 GitHub Pages 托管，入口为 [小游戏大厅](https://jmh66-nb.github.io/)。12 款游戏均有排行榜，共 29 个分榜。

- 九款经典游戏保留原来的账号、22 个分榜和知天气后端。新增七个分榜与好友房由独立的 gomoku-friends-jmh66 Netlify 站点提供，接口为 /api/arcade 和 /api/gomoku。两套服务的配置在 js/config.js。
- 星蚀领域分普通、困难、星蚀，比较单局击破数，主动离场不计。鸡你太美比较限时得分。五子棋分简单、普通、好友联机，比较连五获胜时自己所用棋子数，越少越好。认输、离场、和局均不上榜。
- 七个分榜用本浏览器随机生成的星客身份，不传站点账号令牌，不与账号积分合并。每榜保留前十名，与原榜一起计算鸡米花总榜。联机胜局校验房间、局号和席位，单机成绩来自浏览器，适合休闲竞争。
- 星蚀领域源码见 scripts/starfall，在该目录运行 npm ci、npm test、npm run check、npm run build 更新 starfall/game.js。网页目录与原版离线包独立。
- services/friends 保存联机服务函数及测试，在该目录执行 npm ci 和 npm test。独立站点手动部署时保留其原有 public 目录，替换 functions 中的两个函数。不要用本站仓库根覆盖独立站点，也不要把本地密钥或 .netlify 目录提交到 Git。

目前包含的内容：

- **游戏主站**（首页 `index.html`）：12 个游戏位，已上线 12 款游戏（五子棋、鸡你太美、贪吃蛇、俄罗斯方块、2048、数字记忆、扫雷、井字棋、飞机大战、推箱子 10 关、中国象棋、星蚀领域）；右上角有“天气预报”和“鸡米花总榜”入口。登录、注册、邮箱验证、找回密码、修改密码，以及“我的账户”里的修改昵称/头像、更换邮箱、导出数据、注销账号都在首页完成。
- **经典小游戏与鸡米花分**：各游戏在 `snake/`、`tetris/`、`2048/`、`memory/`、`minesweeper/`、`tictactoe/`、`planes/`、`sokoban/`、`chess/` 目录下；登录用户的最高分 / 累计胜场 / 每关最快用时与可续玩进度保存在云端，游客记录仅在当前标签页会话有效（关闭即清空）。每个榜单前十名获得鸡米花分 `100/80/65/55/45/35/25/20/15/10`，汇总为 `leaderboard.html` 的全站总榜；游客可查看榜单，登录后成绩才计入。
- **知天气**（`weather/`）：天气查询应用，带 24 小时趋势图、PWA 离线、本地收藏；页面不再显示登录入口，但会自动读取首页的登录状态并同步收藏/历史。访问地址 `https://jmh66-NB.github.io/weather/`。页面源文件就在本机的 `site/weather/` 文件夹（旧的 `weather-app/` 仅作历史备份）。
- **与鱼对弈**（`gomoku/`）：五子棋支持与 AI「大肥鱼」对弈，也可以邀请好友双人联机；访问地址 `https://jmh66-NB.github.io/gomoku/`。
- **鸡你太美**（`eatkun/`）：EatKun 反应点击挑战小游戏，20 秒内点击出现的「鸡你太美」；访问地址 `https://jmh66-NB.github.io/eatkun/`。玩法和素材来自开源项目，来源与授权说明见 `eatkun/README.md`。

## 本地开发与测试

`site/` 已经初始化并关联远程 `main` 分支，后续修改直接提交推送即可：

```bash
cd site
git add .
git commit -m "描述这次改动"
git push
```

本地运行和测试：

```bash
npm install
npm run check   # JS 语法检查
npm run serve   # 本地服务：http://127.0.0.1:8139/
npm test        # Playwright 无头浏览器测试
npm run test:api  # API 集成测试（需要 MySQL，见下方“站点账号与知天气云端登录”）
```

首次运行测试前如果提示缺少浏览器，执行 `npx playwright install chromium`。推送到 GitHub 后，GitHub Actions 会自动执行同一套检查。PWA 的 Service Worker 只在 HTTPS（线上）或 localhost 下生效；直接双击 `index.html` 仍能查看页面，但不能离线安装。

### 五子棋双人联机的本地演示与备用 MySQL 方案

生产使用上述独立站的 Blobs 房间，以下数据库步骤仅适用于切换为备用方案时。

在项目根目录运行 `npm ci` 和 `npm run demo:gomoku`，用普通窗口和隐私窗口分别打开 [本机试玩页](http://127.0.0.1:8140/gomoku/)。选择「双人联机」，一方建房，另一方打开邀请链接后点「加入房间」，也可以输入六位房间号。试玩服务仅监听回环地址，共用正式版规则。房间保存在内存，停止进程后清空。

- 默认人机对战，保留难度、悔棋和重开。进入联机时暂停人机局，切回可继续。刷新后只恢复联机局。
- 无需站点账号。第一个加入的好友获得空位，请私下分享房号。席位凭据保存在当前标签页的 sessionStorage，邀请链接只含房号。关闭标签、清除存储或更换浏览器后可能无法恢复席位。
- 房主先执黑。联机无悔棋，双方同意再战后换色。对局中确认离开视为认输。断网自动重试，关闭窗口不会立刻判负。连续两小时没有改变房间状态则过期，后续建房时批量清理。
- 页面通过 `POST /api/gomoku` 提交操作，服务端校验玩家、回合、落点与胜负，按版本号更新。等待好友或对方落子时约每 1.2 秒查询一次，己方回合和结算时约每 4 秒查询一次，页面隐藏时暂停。大规模使用前需评估云函数和数据库用量。

#### 部署联机功能

1. 在目标测试库执行 `db/schema.sql` 末尾的 `CREATE TABLE IF NOT EXISTS gomoku_rooms`。新建数据库可用 `npm run db:init` 初始化全部表。给应用账号授予该表的 SELECT、INSERT、UPDATE、DELETE 权限。
2. 部署包含 `netlify/functions/api.mjs`、`netlify/lib/gomoku*.mjs` 与 `gomoku/js/ai.js` 的同一版后端。确认 `ALLOWED_ORIGINS` 包含所用的前端来源，添加预览域名时保留原有来源。
3. 确认前端 `js/config.js` 的 `apiBase` 指向该后端的 `/api`，再发布静态站。上线前请用两台设备验证入房、落子、刷新及再战。
4. 浏览器回归测试使用 `npm test`，请留出本机 8139 和 8140 端口。数据库集成测试 `npm run test:api` 会清空业务表，只能对独立测试库运行。

### 站点账号与知天气云端登录

知天气的登录后端业务逻辑在 `netlify/functions/api.mjs`，数据库表结构在 `db/schema.sql`，生产数据库为 **TiDB Cloud Starter**。

- 线上 API 地址：`https://jmh66-weather.netlify.app/api`
- 健康检查：<https://jmh66-weather.netlify.app/api/health>（应返回 `{"ok":true,"db":true}`）
- `js/config.js` 的 `apiBase` 已指向该地址；首页右上角的账号按钮和“我的账户”弹窗负责登录、注册、邮箱验证、找回密码、修改密码、“记住我”以及账号中心（修改昵称/头像、更换邮箱、导出数据、注销账号），天气页不再显示登录入口
- 后端由 **Netlify CLI 从本机手动部署**（站点名 `jmh66-weather`），没有连接 GitHub 自动构建。以后修改 `netlify/functions` 或 `netlify/lib` 后，在 `site/` 下执行：
  ```bash
  npx netlify-cli deploy --prod --site jmh66-weather --no-build
  ```
- 注册采用 **邮箱验证**：通过 QQ 邮箱 SMTP 发送验证链接，验证后才能登录；验证页在站点根目录 `/verify-email.html`。忘记密码可通过 `/reset-password.html` 重设，登录页支持显示/隐藏密码和“记住我”
- 登录后可在首页“我的账户”修改密码或退出；修改密码和重置密码都会撤销其他（重置时为全部）会话
- “我的账户”还支持：修改昵称（1–30 个字符）与头像（12 个预设头像或 https 图片链接）；更换邮箱（需当前密码确认，向新邮箱发送 24 小时一次性验证链接，验证成功后才生效并通知旧邮箱）；导出账号数据 JSON（资料、收藏、最近查看、会话时间，不含密码与令牌）；注销账号（需当前密码并输入「注销」确认，永久删除账号及全部关联数据）
- 登录默认保持 30 天；取消勾选“记住我”后登录状态只放在当前浏览器标签页的 `sessionStorage`，关闭浏览器后需要重新登录
- 登录后，天气页会自动读取同一份登录状态继续云同步收藏与最近查看；游客数据在下次打开天气页时自动合并
- 生产数据库使用只有读写权限的专用账号 `weather_app`；Netlify 只配置应用账号和 `SMTP_*` 等发信变量。管理员数据库凭据只保存在本机 `.env` 的 `MYSQL_ADMIN_*` 中，用于 `npm run db:init`、`npm run db:migrate` 和测试清理
- 数据库结构升级时执行 `npm run db:migrate`（包含邮箱验证、密码重置与更换邮箱令牌表 `email_change_tokens`；已执行过则不会重复修改既有账号）
- 仓库同时保留 Vercel 入口（`api/index.mjs` + `vercel.json`）；但 `vercel.app` 默认域名在当前网络不可访问，所以当前实际部署在 Netlify

完整说明、接口列表、环境变量与安全注意事项见 [weather/README.md](weather/README.md)。**不要提交 `.env`，也不要把数据库密码写进前端文件。**

## 一、部署（第一次，大约 5 分钟）

> 站点已经部署完成；以下内容仅作初次部署参考，日常更新直接用上面的 Git 推送流程或 GitHub 网页上传即可。

你已经有 GitHub 账号，按下面做：

1. 登录 GitHub，右上角 **+ → New repository**。
2. 仓库名必须精确写成：`jmh66-NB.github.io`（仓库名和你的用户名一致；写错的话 Pages 不会按个人主页规则生效）。
3. 可见性选 **Public**，其他选项保持默认，点击 **Create repository**。
4. 先把本文件夹里的这些文件传到仓库根目录：
   - `index.html`
   - `404.html`
   - `README.md`
   - `verify-email.html`（邮箱验证页）
   - `reset-password.html`（重置密码页）
   - `css/`（主站与账号弹窗样式，需要整个上传）
   - `js/`（全站账号脚本与共享 API 客户端，需要整个上传）
   - `weather/`（知天气小项目文件夹，需要整个上传）
   - `gomoku/`（与鱼对弈小游戏文件夹，需要整个上传）
   - `eatkun/`（鸡你太美小游戏文件夹，需要整个上传）
   - `.nojekyll`（隐藏文件，可选；如果网页上传看不到它，可以先忽略，之后在 GitHub 网页上 **Add file → Create new file**，文件名填 `.nojekyll`，内容留空提交即可）
5. 进入仓库的 **Settings → Pages**：
   - Source 选 `Deploy from a branch`
   - Branch 选 `main`，目录选 `/ (root)`
   - 点击 **Save**
6. 等 1–5 分钟，访问：`https://jmh66-NB.github.io`
7. 证书就绪后，回到 **Settings → Pages**，勾选 **Enforce HTTPS**。

> 注意：仓库必须是 Public；私有仓库使用 Pages 需要 GitHub Pro。

### 用 Git 推送（可选，比网页上传省事）

初次部署时可以用 Git 推送：

```bash
cd 到本文件夹
git init
git branch -M main
git add .
git commit -m "init site"
git remote add origin https://github.com/jmh66-NB/jmh66-NB.github.io.git
git push -u origin main
```

> 现在 `site/` 已经初始化并关联好远程仓库，**不要重复执行上面的 `git init` 和 `git remote add`**，直接 `git add`、`git commit`、`git push` 即可。

## 二、以后加小项目

### 方式 A：在同一个仓库里加子目录（最简单）

```
jmh66-NB.github.io/
├── index.html          # 首页
├── 404.html
├── .nojekyll
└── 小项目A/
    └── index.html      # 访问 https://jmh66-NB.github.io/小项目A/
```

然后回到首页 `index.html`，把 `#game-grid` 里的任意一个占位卡片改成：

```html
<article class="card game-slot">
  <div><span class="tag">小项目</span></div>
  <h3>小项目A</h3>
  <p>一句话介绍。</p>
  <a class="card-link" href="./小项目A/">进入游戏 →</a>
</article>
```

### 方式 B：每个项目单独一个仓库

新建仓库（例如 `小项目A`），把网页文件放进去，再在仓库的 **Settings → Pages** 里开启 Pages。  
访问地址是：`https://jmh66-NB.github.io/小项目A/`。

### 什么时候需要自己的域名？

目前 `jmh66-NB.github.io` 这个地址足够用来占坑。  
但如果你以后要做**主要面向中国大陆用户**的项目，建议：

1. 买一个自己的域名（常见后缀一年几十元）。
2. 托管换成 **Cloudflare Pages**（免费，不要求备案，跨境访问）或 **腾讯 EdgeOne Pages**（免费，面向大陆需 ICP 备案）。
3. 把自己的域名解析过去，网址就固定成 `https://你的域名`，以后换托管平台也不用换网址。

平台子域名（`*.github.io`）不是你的资产，换平台后不能带走；免费域名（`eu.org`、`pp.ua`、`is-a.dev` 等）同样不是你的，也无法备案，不建议当长期主域名。

## 三、给 GitHub Pages 绑自己的域名（以后再做）

1. 在仓库 **Settings → Pages → Custom domain** 填入你的域名并保存。
2. 到域名注册商处配置 DNS：
   - 根域名 `example.com` 添加 4 条 A 记录：`185.199.108.153`、`185.199.109.153`、`185.199.110.153`、`185.199.111.153`
   - `www` 添加 CNAME 记录：`jmh66-NB.github.io`
3. 等 DNS 生效、GitHub 自动签发证书后，勾选 **Enforce HTTPS**。

如果改用 EdgeOne Pages 或 Cloudflare Pages，按平台提示添加自定义域名和 CNAME 即可，通常平台会自动签发证书。

## 四、注意事项

- GitHub Pages 只支持静态文件，不能直接跑后端、数据库或登录；知天气的账号与同步功能由独立的 Netlify Functions + 外部 MySQL（TiDB Cloud）提供。
- 免费额度：站点约 1 GB、带宽约 100 GB/月，个人小项目够用。
- GitHub Pages 不允许用于商业交易类网站，个人项目、作品集、文档没有问题。
- 中国大陆访问 `*.github.io` 可能较慢或不稳定；如果项目要认真面向大陆用户，按上面的升级路线处理。
- 证书由平台自动签发和续期，不用自己申请；「Enforce HTTPS」是在证书就绪之后才可勾选的。
- 首页里的「站点已上线，HTTPS 已开启」等文字部署后可按需修改。

## 五、验收清单

- [ ] 仓库名为 `jmh66-NB.github.io`，且是 Public
- [ ] 仓库根目录有 `index.html`
- [ ] Settings → Pages 已启用，Source 为 main / root
- [ ] 打开 `https://jmh66-NB.github.io` 没有证书警告
- [ ] 勾选了 Enforce HTTPS
- [x] 首页显示 9 个游戏位（五子棋、鸡你太美 + 7 个空位），没有天气卡片
- [x] 首页右上角“天气预报”按钮可以跳转到 `https://jmh66-NB.github.io/weather/`
- [x] 首页右上角账号按钮可以登录/注册，天气页没有登录按钮和登录弹窗
- [ ] 天气页面可以正常搜索城市并显示天气
- [ ] 天气页面的 24 小时趋势图正常显示，手机端无横向溢出
- [ ] 天气页面可安装为 PWA，断网时仍能显示上次缓存的天气
- [x] 已完成 Netlify + TiDB Cloud 配置，注册/登录、刷新保持、收藏同步与退出正常
- [x] 首页注册需邮箱验证，验证后才能登录；首页“我的账户”可以修改密码
- [x] “我的账户”可以修改昵称/头像、更换邮箱（新邮箱验证后生效）、导出数据 JSON、注销账号（密码确认后删除全部关联数据）
- [ ] 登录支持显示/隐藏密码，可选“记住我”（不勾选时关闭浏览器后失效）；忘记密码可通过邮箱重置
- [x] 首页登录后打开天气页会自动合并游客收藏/历史并继续云同步
- [x] `https://jmh66-weather.netlify.app/api/health` 返回数据库正常，且未登录用户无法读写他人数据
- [ ] 首页“与鱼对弈”卡片可以跳转到 `https://jmh66-NB.github.io/gomoku/`
- [ ] 五子棋页面可以落子、悔棋、重开，并能看到大肥鱼回应
- [ ] 五子棋页面在手机端无横向溢出，胜利时高亮连珠
- [ ] 首页“鸡你太美”卡片可以跳转到 `https://jmh66-NB.github.io/eatkun/`
- [ ] 鸡你太美页面可以开始游戏、点击得分，并在 20 秒后显示结算
