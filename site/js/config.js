/* 公共运行配置
   apiBase 为后端 API 地址，例如 https://your-site.netlify.app/api。
   留空时全站隐藏登录入口，天气应用以游客模式运行。
   这里只放可公开的信息，不要写数据库密码或其他密钥。 */
window.WEATHER_CONFIG = Object.freeze({
  arcadeBase: 'https://gomoku-friends-jmh66.netlify.app/api',
  apiBase: 'https://jmh66-weather.netlify.app/api',
  // 川师大官网 Demo 的独立接口（server/functions/sicnu.mjs），刻意与主站 /api 分开
  sicnuApiBase: 'https://jmh66-weather.netlify.app/sicnu-api',
  // 五子棋双人联机开关：false 时隐藏全部联机入口、旧邀请链接也不进房间（联机代码保留，改回 true 即恢复）。
  // 联机轮询很耗 Netlify 函数调用额度，额度紧张时保持 false。
  gomokuOnline: false,
});
