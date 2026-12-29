import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';
import { getPool } from './db.mjs';
import { ApiError } from './http.mjs';

const scrypt = promisify(scryptCallback);

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SESSION_TTL_DAYS = 30;

export function formatUtcDateTime(date) {
  return date.toISOString().slice(0, 23).replace('T', ' ');
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });

  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string') return false;

  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const [, nRaw, rRaw, pRaw, salt, hashHex] = parts;
  const N = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

  let expected;
  try {
    expected = Buffer.from(hashHex, 'hex');
  } catch (error) {
    return false;
  }
  if (!expected.length) return false;

  try {
    const derived = await scrypt(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: 64 * 1024 * 1024,
    });
    const actual = Buffer.from(derived);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch (error) {
    return false;
  }
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function generateSessionToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function generateEmailVerificationToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function generatePasswordResetToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function generateEmailChangeToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export async function createSession(executor, userId) {
  const { token, tokenHash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await executor.execute(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    [tokenHash, userId, formatUtcDateTime(expiresAt)]
  );
  return token;
}

export function getBearerToken(request) {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export async function authenticate(request) {
  const token = getBearerToken(request);
  if (!token) {
    throw new ApiError(401, 'UNAUTHORIZED', '请先登录');
  }

  const tokenHash = hashToken(token);
  const [rows] = await getPool().execute(
    `SELECT u.id, u.email, u.display_name, u.avatar_url
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3)
     LIMIT 1`,
    [tokenHash]
  );

  if (!rows.length) {
    throw new ApiError(401, 'UNAUTHORIZED', '登录已过期，请重新登录');
  }

  const row = rows[0];
  return {
    tokenHash,
    user: {
      id: Number(row.id),
      email: row.email || null,
      displayName: row.display_name || '',
      avatarUrl: row.avatar_url || null,
    },
  };
}

export async function cleanupExpiredSessions() {
  try {
    await getPool().execute('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP(3)');
  } catch (error) {
    // 清理失败不影响登录主流程
  }
}
