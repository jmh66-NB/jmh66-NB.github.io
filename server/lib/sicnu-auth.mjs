// 川师大 Demo 后台鉴权：口令校验 + HMAC 令牌
// 单独成文件，是为了让 scripts/dev/sicnu-demo.mjs 这类本地演示服务也能复用，
// 而不必连带引入 MySQL 连接模块。
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ApiError } from './http.mjs';

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
const TOKEN_PREFIX = 'sicnu1';
const DEFAULT_DEMO_PASSWORD = 'sicnu2026';

function notConfigured() {
  return new ApiError(503, 'ADMIN_NOT_CONFIGURED', '后台未配置管理员口令（SICNU_ADMIN_PASSWORD）');
}

export function adminPassword() {
  const password = process.env.SICNU_ADMIN_PASSWORD || process.env.SICNU_DEMO_PASSWORD;
  if (!password) throw notConfigured();
  return password;
}

// 签名密钥：优先 SICNU_ADMIN_SECRET；没配置时由管理员口令派生，
// 换口令即可让旧令牌全部失效，也不必多一个必填环境变量。
function signingKey() {
  const secret = process.env.SICNU_ADMIN_SECRET;
  if (secret) return Buffer.from(secret, 'utf8');
  return createHash('sha256').update(`sicnu-admin:${adminPassword()}`).digest();
}

function digest(value) {
  return createHash('sha256').update(String(value)).digest();
}

function safeEqual(a, b) {
  return timingSafeEqual(digest(a), digest(b));
}

export function issueAdminToken() {
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  const payload = `${TOKEN_PREFIX}.${expiresAt}.${randomBytes(6).toString('hex')}`;
  const signature = createHmac('sha256', signingKey()).update(payload).digest('base64url');
  return { token: `${payload}.${signature}`, expiresAt };
}

export function verifyAdminToken(token) {
  if (typeof token !== 'string' || !token) {
    throw new ApiError(401, 'UNAUTHORIZED', '请先登录后台');
  }
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== TOKEN_PREFIX) {
    throw new ApiError(401, 'UNAUTHORIZED', '登录状态无效，请重新登录');
  }
  const payload = parts.slice(0, 3).join('.');
  const expected = createHmac('sha256', signingKey()).update(payload).digest('base64url');
  if (!safeEqual(parts[3], expected)) {
    throw new ApiError(401, 'UNAUTHORIZED', '登录状态无效，请重新登录');
  }
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    throw new ApiError(401, 'UNAUTHORIZED', '登录已过期，请重新登录');
  }
  return { expiresAt };
}

export function checkAdminPassword(input) {
  if (typeof input !== 'string' || !input) {
    throw new ApiError(400, 'INVALID_REQUEST', '请输入管理员口令');
  }
  // 未配置口令时，本地演示允许用默认口令进入，方便第一次跑起来
  const configured = process.env.SICNU_ADMIN_PASSWORD || process.env.SICNU_DEMO_PASSWORD;
  const expected = configured || DEFAULT_DEMO_PASSWORD;
  if (!safeEqual(input, expected)) {
    throw new ApiError(401, 'UNAUTHORIZED', '管理员口令不正确');
  }
}

export function requireAdmin(request) {
  const header = request.headers.get('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  return verifyAdminToken(token);
}
