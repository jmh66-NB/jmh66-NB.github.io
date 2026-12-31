# 鸡你太美（EatKun）

这是从 [fangkuai767/EatKun](https://github.com/fangkuai767/EatKun) 搬进本站的 20 秒反应点击小游戏，放在首页第三个项目位置。

- 在线地址：`https://jmh66-NB.github.io/eatkun/`
- 玩法：从最底下的「鸡你太美」开始，20 秒内不断点击出现的目标块；点错或超时结束，结算显示得分和最佳成绩
- 支持：鼠标、触屏，以及 `1`–`4` 按键；按键可以在「坤坤按键自定义」里修改

## 来源与授权

- 改版仓库：[fangkuai767/EatKun](https://github.com/fangkuai767/EatKun)
- 原版仓库：[arcxingye/EatKano](https://github.com/arcxingye/EatKano)，MIT License，Copyright © 2022-present Seiya
- 本项目中的 `LICENSE` 来自原版仓库。改版仓库本身没有单独的 LICENSE 文件；游戏内保留了「开源」和「开源（改）」两个仓库链接。
- 图片、音乐等素材来自上述改版仓库，若用于公开或商业用途，建议进一步确认素材授权。

## 本次搬家时做的调整

- 把页面用到的 Bootstrap 4.3.1 CSS 和 CreateJS 1.0.0 改成 `static/` 下的本地文件，不依赖外部 CDN。
- 移除了原页面引用的搜狐 IP 获取脚本和 cnblogs 的 JSEncrypt 脚本。
- 删除了无用的排行榜提交逻辑和名字/留言字段，保留按键自定义与最佳成绩 cookie。
- 添加了左上角「返回小项目基地」链接和浏览器标签页图标。
- 保留了原版页面布局、图片、音乐和核心玩法。

## 文件

```
eatkun/
├── index.html
├── LICENSE
├── README.md
└── static/
    ├── index.css
    ├── index.js
    ├── bootstrap.min.css
    ├── createjs.min.js
    ├── image/
    └── music/
```
