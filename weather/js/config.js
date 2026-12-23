/* 公共运行配置
   apiBase 为后端 API 地址，例如 https://your-site.netlify.app/api。
   留空时天气应用以游客模式运行，不显示登录入口。
   这里只放可公开的信息，不要写数据库密码或其他密钥。 */
window.WEATHER_CONFIG = Object.freeze({
  apiBase: 'https://jmh66-weather.netlify.app/api',
});
