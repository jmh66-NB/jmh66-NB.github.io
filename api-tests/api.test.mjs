import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import handler, { config } from '../netlify/functions/api.mjs';
import { closePool, getConnectionOptions } from '../netlify/lib/db.mjs';
import { formatUtcDateTime } from '../netlify/lib/auth.mjs';

// 本地测试默认值（Docker MySQL）；CI 会通过环境变量覆盖
process.env.MYSQL_HOST ||= '127.0.0.1';
process.env.MYSQL_PORT ||= '3309';
process.env.MYSQL_USER ||= 'root';
process.env.MYSQL_PASSWORD ||= 'rootpass';
process.env.MYSQL_DATABASE ||= 'weather_test';
if (!process.env.MYSQL_SSL) process.env.MYSQL_SSL = 'false';

const API_BASE = 'https://api.example.test/api';
const ALLOWED_ORIGIN = 'https://jmh66-nb.github.io';
let admin;

function mysqlEnv() {
  // 与管理 API 使用同一份连接配置（包括 SSL），因此也能直接对 TiDB Cloud 跑测试
  return getConnectionOptions();
}

async function call(path, { method = 'GET', body, token, origin = ALLOWED_ORIGIN } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (origin) headers.origin = origin;

  const response = await handler(
    new Request(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  );

  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch (error) {
      json = null;
    }
  }
  return { response, status: response.status, headers: response.headers, json, text };
}

function place(name, latitude, longitude) {
  return {
    name,
    admin1: '测试省',
    admin2: '测试市',
    country: '中国',
    latitude,
    longitude,
    timezone: 'Asia/Shanghai',
  };
}

function keyOf(value) {
  return `${value.name}|${Number(value.latitude).toFixed(2)}|${Number(value.longitude).toFixed(2)}`;
}

async function register(email, password = 'password123') {
  const result = await call('/auth/register', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(result.status, 201, result.text);
  assert.ok(result.json.token);
  return result.json;
}

before(async () => {
  admin = await mysql.createConnection(mysqlEnv());
});

beforeEach(async () => {
  await admin.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of [
    'sessions',
    'favorites',
    'city_history',
    'local_credentials',
    'oauth_accounts',
    'users',
  ]) {
    await admin.query(`TRUNCATE TABLE ${table}`);
  }
  await admin.query('SET FOREIGN_KEY_CHECKS = 1');
});

after(async () => {
  if (admin) await admin.end();
  await closePool();
});

test('健康检查、CORS 预检和来源白名单', async () => {
  assert.equal(config.path, '/api/*');

  const health = await call('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.json, { ok: true, db: true });
  assert.equal(health.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  assert.equal(health.headers.get('cache-control'), 'no-store');

  // 模拟 Vercel 的重写：/api/health -> /api?__weather_path=health
  const vercelHealth = await handler(
    new Request('https://api.example.test/api?__weather_path=health', {
      headers: { origin: ALLOWED_ORIGIN },
    })
  );
  assert.equal(vercelHealth.status, 200);
  assert.deepEqual(await vercelHealth.json(), { ok: true, db: true });

  const preflight = await call('/auth/login', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  assert.match(preflight.headers.get('access-control-allow-methods') || '', /POST/);
  assert.match(preflight.headers.get('access-control-allow-headers') || '', /Authorization/);

  const blocked = await call('/health', { origin: 'https://evil.example' });
  assert.equal(blocked.status, 200);
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);

  const noOrigin = await call('/health', { origin: null });
  assert.equal(noOrigin.status, 200);
});

test('注册、登录、会话保持、退出和密码哈希', async () => {
  const registration = await call('/auth/register', {
    method: 'POST',
    body: { email: 'Alice@Example.com', password: 'password123' },
  });
  assert.equal(registration.status, 201, registration.text);
  assert.equal(registration.json.user.email, 'alice@example.com');
  assert.equal(registration.json.user.displayName, 'alice');
  const firstToken = registration.json.token;
  assert.equal(typeof firstToken, 'string');
  assert.ok(firstToken.length > 30);

  const [credentialRows] = await admin.query(
    'SELECT password_hash FROM local_credentials WHERE user_id = ?',
    [registration.json.user.id]
  );
  assert.match(credentialRows[0].password_hash, /^scrypt\$/);
  assert.notEqual(credentialRows[0].password_hash, 'password123');

  const duplicate = await call('/auth/register', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.json.error.code, 'EMAIL_TAKEN');

  const shortPassword = await call('/auth/register', {
    method: 'POST',
    body: { email: 'short@example.com', password: 'short' },
  });
  assert.equal(shortPassword.status, 400);
  assert.equal(shortPassword.json.error.code, 'INVALID_PASSWORD');

  const me = await call('/auth/me', { token: firstToken });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, 'alice@example.com');

  const unauthorized = await call('/auth/me');
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.json.error.code, 'UNAUTHORIZED');

  const wrongPassword = await call('/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'not-the-password' },
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(wrongPassword.json.error.code, 'INVALID_CREDENTIALS');

  const unknownEmail = await call('/auth/login', {
    method: 'POST',
    body: { email: 'nobody@example.com', password: 'password123' },
  });
  assert.equal(unknownEmail.status, 401);
  assert.equal(unknownEmail.json.error.code, 'INVALID_CREDENTIALS');

  const login = await call('/auth/login', {
    method: 'POST',
    body: { email: 'ALICE@example.com', password: 'password123' },
  });
  assert.equal(login.status, 200, login.text);
  assert.equal(login.json.user.email, 'alice@example.com');
  assert.notEqual(login.json.token, firstToken);

  const logout = await call('/auth/logout', { method: 'POST', token: login.json.token });
  assert.equal(logout.status, 204);

  const afterLogout = await call('/auth/me', { token: login.json.token });
  assert.equal(afterLogout.status, 401);

  const otherSessionStillValid = await call('/auth/me', { token: firstToken });
  assert.equal(otherSessionStillValid.status, 200);
});

test('收藏接口、上限和不同用户之间的数据隔离', async () => {
  const alice = await register('alice@example.com');
  const bob = await register('bob@example.com');
  const beijing = place('北京', 39.91, 116.4);

  const added = await call('/favorites', {
    method: 'POST',
    token: alice.token,
    body: { place: beijing },
  });
  assert.equal(added.status, 200, added.text);
  assert.equal(added.json.favorite.name, '北京');

  const addedAgain = await call('/favorites', {
    method: 'POST',
    token: alice.token,
    body: { place: beijing },
  });
  assert.equal(addedAgain.status, 200);

  let aliceData = await call('/data', { token: alice.token });
  assert.equal(aliceData.status, 200);
  assert.equal(aliceData.json.favorites.length, 1);

  const bobData = await call('/data', { token: bob.token });
  assert.equal(bobData.status, 200);
  assert.equal(bobData.json.favorites.length, 0);

  const bobDelete = await call('/favorites', {
    method: 'DELETE',
    token: bob.token,
    body: { cityKey: keyOf(beijing) },
  });
  assert.equal(bobDelete.status, 204);
  aliceData = await call('/data', { token: alice.token });
  assert.equal(aliceData.json.favorites.length, 1);

  const aliceDelete = await call('/favorites', {
    method: 'DELETE',
    token: alice.token,
    body: { cityKey: keyOf(beijing) },
  });
  assert.equal(aliceDelete.status, 204);
  aliceData = await call('/data', { token: alice.token });
  assert.equal(aliceData.json.favorites.length, 0);

  for (let i = 1; i <= 20; i += 1) {
    const response = await call('/favorites', {
      method: 'POST',
      token: alice.token,
      body: { place: place(`城市${i}`, 20 + i * 0.1, 100 + i * 0.1) },
    });
    assert.equal(response.status, 200, `favorite ${i}: ${response.text}`);
  }

  const overflow = await call('/favorites', {
    method: 'POST',
    token: alice.token,
    body: { place: place('第二十一个城市', 40.5, 110.5) },
  });
  assert.equal(overflow.status, 409);
  assert.equal(overflow.json.error.code, 'FAVORITES_LIMIT');

  aliceData = await call('/data', { token: alice.token });
  assert.equal(aliceData.json.favorites.length, 20);

  const invalidPlace = await call('/favorites', {
    method: 'POST',
    token: alice.token,
    body: { place: { name: '坏数据', latitude: 200, longitude: 100 } },
  });
  assert.equal(invalidPlace.status, 400);
  assert.equal(invalidPlace.json.error.code, 'INVALID_PLACE');

  const unauthorized = await call('/favorites', {
    method: 'POST',
    body: { place: beijing },
  });
  assert.equal(unauthorized.status, 401);
});

test('最近查看、裁剪与游客数据合并', async () => {
  const alice = await register('alice@example.com');

  for (let i = 1; i <= 25; i += 1) {
    const response = await call('/history', {
      method: 'POST',
      token: alice.token,
      body: { place: place(`历史${i}`, 20 + i * 0.1, 100 + i * 0.1) },
    });
    assert.equal(response.status, 204, `history ${i}: ${response.text}`);
  }

  let aliceData = await call('/data', { token: alice.token });
  assert.equal(aliceData.json.history.length, 20);
  assert.equal(aliceData.json.history[0].name, '历史25');

  const cleared = await call('/history', { method: 'DELETE', token: alice.token });
  assert.equal(cleared.status, 204);
  aliceData = await call('/data', { token: alice.token });
  assert.equal(aliceData.json.history.length, 0);

  const bob = await register('bob@example.com');
  const favorites = [
    place('同步收藏1', 30.1, 104.1),
    place('同步收藏2', 30.2, 104.2),
  ];
  const history = [
    place('同步历史1', 31.1, 105.1),
    place('同步历史2', 31.2, 105.2),
  ];

  const synced = await call('/sync', {
    method: 'POST',
    token: bob.token,
    body: { favorites, history },
  });
  assert.equal(synced.status, 200, synced.text);
  assert.equal(synced.json.favorites.length, 2);
  assert.equal(synced.json.history.length, 2);
  assert.equal(synced.json.history[0].name, '同步历史1');

  const syncedAgain = await call('/sync', {
    method: 'POST',
    token: bob.token,
    body: { favorites, history },
  });
  assert.equal(syncedAgain.status, 200);
  assert.equal(syncedAgain.json.favorites.length, 2);
  assert.equal(syncedAgain.json.history.length, 2);

  const unauthorized = await call('/sync', {
    method: 'POST',
    body: { favorites, history },
  });
  assert.equal(unauthorized.status, 401);
});

test('过期会话和非法令牌返回 401', async () => {
  const user = await register('expire@example.com');

  const invalid = await call('/auth/me', { token: 'not-a-real-token' });
  assert.equal(invalid.status, 401);

  await admin.execute('UPDATE sessions SET expires_at = ?', [
    formatUtcDateTime(new Date(Date.now() - 60 * 1000)),
  ]);

  const expired = await call('/auth/me', { token: user.token });
  assert.equal(expired.status, 401);
  assert.equal(expired.json.error.code, 'UNAUTHORIZED');

  const malformed = await handler(
    new Request(`${API_BASE}/auth/me`, {
      headers: { authorization: 'Basic abc' },
    })
  );
  assert.equal(malformed.status, 401);
});
