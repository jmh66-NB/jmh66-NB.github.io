// Vercel Functions 入口：业务处理与 Netlify 共用同一份实现
// vercel.json 把 /api/* 重写到本函数，并把原始子路径放进 __weather_path 查询参数
export { default } from '../netlify/functions/api.mjs';
