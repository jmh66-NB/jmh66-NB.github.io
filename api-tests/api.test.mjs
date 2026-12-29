import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import handler, { config } from '../netlify/functions/api.mjs';
import { closePool, getAdminConnectionOptions } from '../netlify/lib/db.mjs';
import { formatUtcDateTime, hashPassword, hashToken } from '../netlify/lib/auth.mjs';
import { getCapturedEmails, resetCapturedEmails } from '../netlify/lib/mail.mjs';

// 本地测试默认值（Docker MySQL）；CI 会通过环境变量覆盖
process.env.MYSQL_HOST ||= '127.0.0.1';
process.env.MYSQL_PORT ||= '3309';
process.env.MYSQL_USER ||= 'root';
process.env.MYSQL_PASSWORD ||= 'rootpass';
process.env.MYSQL_DATABASE ||= 'weather_test';
if (!process.env.MYSQL_SSL) process.env.MYSQL_SSL = 'false';
process.env.MAIL_TRANSPORT = 'capture';

const LOCAL_TEST_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
if (
  !LOCAL_TEST_HOSTS.has(String(process.env.MYSQL_HOST || '').toLowerCase()) &&
  process.env.ALLOW_DESTRUCTIVE_API_TESTS !== '1'
) {
  throw new Error(
    'API 测试会清空所有业务表，已拒绝在远程数据库上运行。请使用本地 MySQL 或 CI；' +
      '确需对远程测试库运行时，显式设置 ALLOW_DESTRUCTIVE_API_TESTS=1。'
  );
}

const API_BASE = 'https://api.example.test/api';
const ALLOWED_ORIGIN = 'https://jmh66-nb.github.io';
let admin;

function mysqlEnv() {
  // 测试清理与建表使用管理员连接；网站请求本身仍由 handler 使用应用账号连接
  return getAdminConnectionOptions();
}

let ipSequence = 1;
function nextTestIp() {
  return `198.51.100.${(ipSequence++ % 250) + 1}`;
}

async function call(path, {
  method = 'GET',
  body,
  token,
  origin = ALLOWED_ORIGIN,
  ip = nextTestIp(),
  userAgent,
} = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (origin) headers.origin = origin;
  if (ip) headers['x-nf-client-connection-ip'] = ip;
  if (userAgent) headers['user-agent'] = userAgent;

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

function latestVerificationEmail(email) {
  const normalized = String(email).trim().toLowerCase();
  return [...getCapturedEmails()]
    .reverse()
    .find((mail) => mail.to === normalized && typeof mail.verifyUrl === 'string') || null;
}

function latestPasswordResetEmail(email) {
  const normalized = String(email).trim().toLowerCase();
  return [...getCapturedEmails()]
    .reverse()
    .find((mail) => mail.to === normalized && typeof mail.resetUrl === 'string') || null;
}

function tokenFromEmail(mail) {
  if (!mail) return null;
  try {
    return new URL(mail.verifyUrl).searchParams.get('token');
  } catch (error) {
    return null;
  }
}

function tokenFromResetEmail(mail) {
  if (!mail) return null;
  try {
    return new URL(mail.resetUrl).searchParams.get('token');
  } catch (error) {
    return null;
  }
}

async function registerUnverified(email, password = 'password123', { ip } = {}) {
  const result = await call('/auth/register', {
    method: 'POST',
    body: { email, password },
    ...(ip ? { ip } : {}),
  });
  assert.equal(result.status, 201, result.text);
  assert.equal(result.json.verificationRequired, true);
  assert.equal(result.json.token, undefined);
  const mail = latestVerificationEmail(email);
  return { result, mail, token: tokenFromEmail(mail) };
}

async function verifyEmailToken(token, { ip } = {}) {
  return call('/auth/verify-email', {
    method: 'POST',
    body: { token },
    ...(ip ? { ip } : {}),
  });
}

async function register(email, password = 'password123') {
  const { mail, token } = await registerUnverified(email, password);
  assert.ok(mail, '应捕获到验证邮件');
  assert.ok(token, '验证邮件中应包含令牌');
  const verified = await verifyEmailToken(token);
  assert.equal(verified.status, 200, verified.text);
  const login = await call('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(login.status, 200, login.text);
  return { ...login.json, verifyToken: token, mail };
}

before(async () => {
  admin = await mysql.createConnection(mysqlEnv());
});

beforeEach(async () => {
  await admin.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of [
    'login_attempts',
    'password_reset_tokens',
    'email_verifications',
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
  resetCapturedEmails();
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

test('注册需要邮箱验证，验证后可登录、保持会话并退出', async () => {
  const registration = await call('/auth/register', {
    method: 'POST',
    body: { email: 'Alice@Example.com', password: 'password123' },
    ip: '203.0.113.10',
  });
  assert.equal(registration.status, 201, registration.text);
  assert.equal(registration.json.verificationRequired, true);
  assert.equal(registration.json.email, 'alice@example.com');
  assert.equal(registration.json.token, undefined);
  assert.equal(registration.json.user, undefined);

  const [users] = await admin.query(
    'SELECT id, email, email_verified_at FROM users WHERE email = ?',
    ['alice@example.com']
  );
  assert.equal(users.length, 1);
  assert.equal(users[0].email_verified_at, null);
  const [sessionsAfterRegister] = await admin.query('SELECT COUNT(*) AS n FROM sessions');
  assert.equal(Number(sessionsAfterRegister[0].n), 0);

  const [credentialRows] = await admin.query(
    'SELECT password_hash FROM local_credentials WHERE user_id = ?',
    [users[0].id]
  );
  assert.match(credentialRows[0].password_hash, /^scrypt\$/);
  assert.notEqual(credentialRows[0].password_hash, 'password123');

  const mail = latestVerificationEmail('alice@example.com');
  assert.ok(mail);
  assert.match(mail.subject, /验证/);
  assert.match(mail.verifyUrl, /^https:\/\/jmh66-nb\.github\.io\/verify-email\.html\?token=/);
  const token = tokenFromEmail(mail);
  assert.ok(token && token.length > 30);
  const [tokenRows] = await admin.query(
    'SELECT token_hash FROM email_verifications WHERE email = ?',
    ['alice@example.com']
  );
  assert.equal(tokenRows.length, 1);
  assert.equal(tokenRows[0].token_hash, hashToken(token));
  assert.notEqual(tokenRows[0].token_hash, token);

  const duplicate = await call('/auth/register', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.json.error.code, 'EMAIL_TAKEN');

  const unverifiedLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(unverifiedLogin.status, 403);
  assert.equal(unverifiedLogin.json.error.code, 'EMAIL_NOT_VERIFIED');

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

  const verified = await verifyEmailToken(token);
  assert.equal(verified.status, 200, verified.text);
  assert.equal(verified.json.verified, true);
  assert.equal(verified.json.alreadyVerified, false);

  const [verifiedUsers] = await admin.query(
    'SELECT email_verified_at FROM users WHERE email = ?',
    ['alice@example.com']
  );
  assert.ok(verifiedUsers[0].email_verified_at);
  const [usedTokens] = await admin.query(
    'SELECT used_at FROM email_verifications WHERE token_hash = ?',
    [hashToken(token)]
  );
  assert.ok(usedTokens[0].used_at);

  const verifiedAgain = await verifyEmailToken(token);
  assert.equal(verifiedAgain.status, 200);
  assert.equal(verifiedAgain.json.alreadyVerified, true);

  const meAnon = await call('/auth/me');
  assert.equal(meAnon.status, 401);
  assert.equal(meAnon.json.error.code, 'UNAUTHORIZED');

  const login = await call('/auth/login', {
    method: 'POST',
    body: { email: 'ALICE@example.com', password: 'password123' },
  });
  assert.equal(login.status, 200, login.text);
  assert.equal(login.json.user.email, 'alice@example.com');
  assert.equal(typeof login.json.token, 'string');
  assert.ok(login.json.token.length > 30);

  const me = await call('/auth/me', { token: login.json.token });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, 'alice@example.com');

  const secondLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(secondLogin.status, 200);
  assert.notEqual(secondLogin.json.token, login.json.token);

  const logout = await call('/auth/logout', { method: 'POST', token: secondLogin.json.token });
  assert.equal(logout.status, 204);
  const afterLogout = await call('/auth/me', { token: secondLogin.json.token });
  assert.equal(afterLogout.status, 401);
  const otherSessionStillValid = await call('/auth/me', { token: login.json.token });
  assert.equal(otherSessionStillValid.status, 200);
});

test('注册密码规则：需 8–128 位且含字母和数字，老账号仍可用旧密码登录', async () => {
  const weakPasswords = [
    'abcdefgh',
    '12345678',
    'Ab1',
    `${'a'.repeat(128)}1`,
  ];
  for (let i = 0; i < weakPasswords.length; i += 1) {
    const email = `weak${i + 1}@example.com`;
    const result = await call('/auth/register', {
      method: 'POST',
      body: { email, password: weakPasswords[i] },
    });
    assert.equal(result.status, 400, `${weakPasswords[i]}: ${result.text}`);
    assert.equal(result.json.error.code, 'INVALID_PASSWORD');
    const [countRows] = await admin.query('SELECT COUNT(*) AS n FROM users WHERE email = ?', [email]);
    assert.equal(Number(countRows[0].n), 0);
  }

  const valid = await call('/auth/register', {
    method: 'POST',
    body: { email: 'strong@example.com', password: 'Weather 2026!' },
  });
  assert.equal(valid.status, 201, valid.text);

  // 验证前就存在的账号：当时允许更弱的密码，迁移后标记为已验证
  const legacyPassword = 'abcdefgh';
  const legacyHash = await hashPassword(legacyPassword);
  const [inserted] = await admin.execute(
    'INSERT INTO users (email, email_verified_at, display_name) VALUES (?, UTC_TIMESTAMP(3), ?)',
    ['legacy@example.com', 'legacy']
  );
  await admin.execute(
    'INSERT INTO local_credentials (user_id, password_hash) VALUES (?, ?)',
    [inserted.insertId, legacyHash]
  );
  const legacyLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'legacy@example.com', password: legacyPassword },
  });
  assert.equal(legacyLogin.status, 200, legacyLogin.text);
});

test('邮箱验证令牌过期、伪造、重发后旧令牌失效与发送限流', async () => {
  const first = await registerUnverified('verify@example.com', 'password123', {
    ip: '203.0.113.20',
  });
  assert.ok(first.token);
  const capturedBefore = getCapturedEmails().length;

  const immediateResend = await call('/auth/resend-verification', {
    method: 'POST',
    body: { email: 'verify@example.com' },
    ip: '203.0.113.20',
  });
  assert.equal(immediateResend.status, 200);
  assert.equal(getCapturedEmails().length, capturedBefore, '60 秒冷却内不应再发邮件');

  const twoMinutesAgo = formatUtcDateTime(new Date(Date.now() - 2 * 60 * 1000));
  await admin.execute(
    'UPDATE email_verifications SET created_at = ? WHERE email = ?',
    [twoMinutesAgo, 'verify@example.com']
  );
  const resend = await call('/auth/resend-verification', {
    method: 'POST',
    body: { email: 'verify@example.com' },
    ip: '203.0.113.20',
  });
  assert.equal(resend.status, 200);
  assert.equal(resend.json.ok, true);
  assert.equal(getCapturedEmails().length, capturedBefore + 1);
  const secondToken = tokenFromEmail(latestVerificationEmail('verify@example.com'));
  assert.notEqual(secondToken, first.token);

  const oldTokenResult = await verifyEmailToken(first.token);
  assert.equal(oldTokenResult.status, 400);
  assert.equal(oldTokenResult.json.error.code, 'INVALID_VERIFICATION_TOKEN');

  const unknownResend = await call('/auth/resend-verification', {
    method: 'POST',
    body: { email: 'ghost@example.com' },
    ip: '203.0.113.21',
  });
  assert.equal(unknownResend.status, 200);
  assert.deepEqual(unknownResend.json, resend.json);
  assert.equal(latestVerificationEmail('ghost@example.com'), null);

  const forged = await verifyEmailToken('not-a-real-token');
  assert.equal(forged.status, 400);
  assert.equal(forged.json.error.code, 'INVALID_VERIFICATION_TOKEN');

  await admin.execute(
    'UPDATE email_verifications SET expires_at = ? WHERE token_hash = ?',
    [formatUtcDateTime(new Date(Date.now() - 60 * 1000)), hashToken(secondToken)]
  );
  const expired = await verifyEmailToken(secondToken);
  assert.equal(expired.status, 400);
  assert.equal(expired.json.error.code, 'INVALID_VERIFICATION_TOKEN');
  assert.match(expired.json.error.message, /过期/);

  const fresh = await registerUnverified('fresh@example.com', 'password123', {
    ip: '203.0.113.22',
  });
  assert.ok(fresh.token);
  const verified = await verifyEmailToken(fresh.token);
  assert.equal(verified.status, 200);
  const countAfterVerify = getCapturedEmails().length;
  const resendVerified = await call('/auth/resend-verification', {
    method: 'POST',
    body: { email: 'fresh@example.com' },
    ip: '203.0.113.23',
  });
  assert.equal(resendVerified.status, 200);
  assert.equal(getCapturedEmails().length, countAfterVerify);
  assert.deepEqual(resendVerified.json, resend.json);

  // 同一邮箱每小时最多 5 封
  const limited = await registerUnverified('limit@example.com', 'password123', {
    ip: '203.0.113.24',
  });
  assert.ok(limited.token);
  const [limitedUserRows] = await admin.query('SELECT id FROM users WHERE email = ?', [
    'limit@example.com',
  ]);
  const limitedUserId = limitedUserRows[0].id;
  await admin.execute(
    'UPDATE email_verifications SET created_at = ? WHERE email = ?',
    [twoMinutesAgo, 'limit@example.com']
  );
  const inOneDay = formatUtcDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000));
  for (let i = 0; i < 4; i += 1) {
    await admin.execute(
      `INSERT INTO email_verifications
         (user_id, email, token_hash, expires_at, request_ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        limitedUserId,
        'limit@example.com',
        `${'a'.repeat(62)}${i.toString(16).padStart(2, '0')}`,
        inOneDay,
        '203.0.113.24',
        twoMinutesAgo,
      ]
    );
  }
  const countBeforeLimitedResend = getCapturedEmails().length;
  const limitedResend = await call('/auth/resend-verification', {
    method: 'POST',
    body: { email: 'limit@example.com' },
    ip: '203.0.113.25',
  });
  assert.equal(limitedResend.status, 200);
  assert.equal(getCapturedEmails().length, countBeforeLimitedResend);

  // 同一来源 IP 每小时最多 20 封：达到上限后注册返回 429
  for (let i = 0; i < 20; i += 1) {
    await admin.execute(
      `INSERT INTO email_verifications
         (user_id, email, token_hash, expires_at, request_ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        limitedUserId,
        'limit@example.com',
        `${'c'.repeat(62)}${i.toString(16).padStart(2, '0')}`,
        inOneDay,
        '203.0.113.99',
        twoMinutesAgo,
      ]
    );
  }
  const blocked = await call('/auth/register', {
    method: 'POST',
    body: { email: 'blocked@example.com', password: 'password123' },
    ip: '203.0.113.99',
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.error.code, 'RATE_LIMITED');
});

test('注册邮件发送失败时返回 503，账号保留未验证且可立即重发', async () => {
  const previous = {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  };
  process.env.MAIL_TRANSPORT = 'smtp';
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  let failed;
  try {
    failed = await call('/auth/register', {
      method: 'POST',
      body: { email: 'mailfail@example.com', password: 'password123' },
      ip: '203.0.113.30',
    });
  } finally {
    process.env.MAIL_TRANSPORT = 'capture';
    if (previous.user === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = previous.user;
    if (previous.pass === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = previous.pass;
  }
  assert.equal(failed.status, 503, failed.text);
  assert.equal(failed.json.error.code, 'EMAIL_SEND_FAILED');

  const [users] = await admin.query(
    'SELECT id, email_verified_at FROM users WHERE email = ?',
    ['mailfail@example.com']
  );
  assert.equal(users.length, 1);
  assert.equal(users[0].email_verified_at, null);
  const [tokenRows] = await admin.query(
    'SELECT COUNT(*) AS n FROM email_verifications WHERE email = ?',
    ['mailfail@example.com']
  );
  assert.equal(Number(tokenRows[0].n), 0);
  assert.equal(latestVerificationEmail('mailfail@example.com'), null);

  const resent = await call('/auth/resend-verification', {
    method: 'POST',
    body: { email: 'mailfail@example.com' },
    ip: '203.0.113.31',
  });
  assert.equal(resent.status, 200);
  const mail = latestVerificationEmail('mailfail@example.com');
  assert.ok(mail);
  const verified = await verifyEmailToken(tokenFromEmail(mail));
  assert.equal(verified.status, 200, verified.text);
});

test('修改密码：校验当前密码与新规则，改密后旧密码失效且其他会话退出', async () => {
  const account = await register('change@example.com', 'password123');
  const firstToken = account.token;
  const secondLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'change@example.com', password: 'password123' },
  });
  assert.equal(secondLogin.status, 200);
  const secondToken = secondLogin.json.token;
  const thirdLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'change@example.com', password: 'password123' },
  });
  assert.equal(thirdLogin.status, 200);
  const thirdToken = thirdLogin.json.token;

  const noAuth = await call('/auth/password', {
    method: 'POST',
    body: { currentPassword: 'password123', newPassword: 'Weather2026!' },
  });
  assert.equal(noAuth.status, 401);

  const wrongCurrent = await call('/auth/password', {
    method: 'POST',
    token: firstToken,
    body: { currentPassword: 'wrong-password', newPassword: 'Weather2026!' },
  });
  assert.equal(wrongCurrent.status, 400);
  assert.equal(wrongCurrent.json.error.code, 'INVALID_CURRENT_PASSWORD');
  const stillValid = await call('/auth/me', { token: firstToken });
  assert.equal(stillValid.status, 200);

  const weakNew = await call('/auth/password', {
    method: 'POST',
    token: firstToken,
    body: { currentPassword: 'password123', newPassword: 'abcdefgh' },
  });
  assert.equal(weakNew.status, 400);
  assert.equal(weakNew.json.error.code, 'INVALID_PASSWORD');

  const samePassword = await call('/auth/password', {
    method: 'POST',
    token: firstToken,
    body: { currentPassword: 'password123', newPassword: 'password123' },
  });
  assert.equal(samePassword.status, 400);
  assert.equal(samePassword.json.error.code, 'INVALID_PASSWORD');

  const oldLoginStillWorks = await call('/auth/login', {
    method: 'POST',
    body: { email: 'change@example.com', password: 'password123' },
  });
  assert.equal(oldLoginStillWorks.status, 200);

  const changed = await call('/auth/password', {
    method: 'POST',
    token: firstToken,
    body: { currentPassword: 'password123', newPassword: 'Weather2026!' },
  });
  assert.equal(changed.status, 200, changed.text);
  assert.equal(changed.json.ok, true);
  assert.ok(changed.json.revokedSessions >= 3);

  const currentStillValid = await call('/auth/me', { token: firstToken });
  assert.equal(currentStillValid.status, 200);
  const secondRevoked = await call('/auth/me', { token: secondToken });
  assert.equal(secondRevoked.status, 401);
  const thirdRevoked = await call('/auth/me', { token: thirdToken });
  assert.equal(thirdRevoked.status, 401);
  const fourthRevoked = await call('/auth/me', { token: oldLoginStillWorks.json.token });
  assert.equal(fourthRevoked.status, 401);

  const oldPassword = await call('/auth/login', {
    method: 'POST',
    body: { email: 'change@example.com', password: 'password123' },
  });
  assert.equal(oldPassword.status, 401);
  assert.equal(oldPassword.json.error.code, 'INVALID_CREDENTIALS');

  const newPassword = await call('/auth/login', {
    method: 'POST',
    body: { email: 'change@example.com', password: 'Weather2026!' },
  });
  assert.equal(newPassword.status, 200, newPassword.text);
  assert.equal(newPassword.json.user.email, 'change@example.com');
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

test('忘记密码：通用响应、重置后新密码生效且旧会话全部失效', async () => {
  const alice = await register('reset@example.com', 'password123');
  const firstToken = alice.token;
  const secondLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'reset@example.com', password: 'password123' },
  });
  assert.equal(secondLogin.status, 200);
  const secondToken = secondLogin.json.token;

  const forgot = await call('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'reset@example.com' },
    ip: '203.0.113.40',
  });
  assert.equal(forgot.status, 200, forgot.text);
  assert.equal(forgot.json.ok, true);

  const mail = latestPasswordResetEmail('reset@example.com');
  assert.ok(mail, '应捕获到重置密码邮件');
  assert.match(mail.subject, /重置/);
  assert.match(mail.resetUrl, /^https:\/\/jmh66-nb\.github\.io\/reset-password\.html\?token=/);
  const resetToken = tokenFromResetEmail(mail);
  assert.ok(resetToken && resetToken.length > 30);
  const [resetRows] = await admin.query(
    'SELECT token_hash FROM password_reset_tokens WHERE email = ?',
    ['reset@example.com']
  );
  assert.equal(resetRows.length, 1);
  assert.equal(resetRows[0].token_hash, hashToken(resetToken));
  assert.notEqual(resetRows[0].token_hash, resetToken);

  const unknownForgot = await call('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'ghost@example.com' },
    ip: '203.0.113.41',
  });
  assert.equal(unknownForgot.status, 200);
  assert.deepEqual(unknownForgot.json, forgot.json);
  assert.equal(latestPasswordResetEmail('ghost@example.com'), null);

  const capturedBefore = getCapturedEmails().length;
  const immediate = await call('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'reset@example.com' },
    ip: '203.0.113.40',
  });
  assert.equal(immediate.status, 200);
  assert.equal(getCapturedEmails().length, capturedBefore, '60 秒冷却内不应再发邮件');

  const weak = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: resetToken, newPassword: 'abcdefgh' },
  });
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error.code, 'INVALID_PASSWORD');

  const same = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: resetToken, newPassword: 'password123' },
  });
  assert.equal(same.status, 400);
  assert.equal(same.json.error.code, 'INVALID_PASSWORD');

  const reset = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: resetToken, newPassword: 'ResetPass2026!' },
  });
  assert.equal(reset.status, 200, reset.text);
  assert.equal(reset.json.ok, true);

  const oldLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'reset@example.com', password: 'password123' },
  });
  assert.equal(oldLogin.status, 401);
  assert.equal(oldLogin.json.error.code, 'INVALID_CREDENTIALS');

  const newLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'reset@example.com', password: 'ResetPass2026!' },
  });
  assert.equal(newLogin.status, 200, newLogin.text);

  const firstMe = await call('/auth/me', { token: firstToken });
  assert.equal(firstMe.status, 401);
  const secondMe = await call('/auth/me', { token: secondToken });
  assert.equal(secondMe.status, 401);

  const reused = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: resetToken, newPassword: 'ResetPass2027!' },
  });
  assert.equal(reused.status, 400);
  assert.equal(reused.json.error.code, 'INVALID_RESET_TOKEN');
});

test('重置令牌过期/伪造/重发失效，未验证账号重置后可直接登录', async () => {
  await registerUnverified('unverified-reset@example.com', 'password123', {
    ip: '203.0.113.42',
  });
  const forgot = await call('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'unverified-reset@example.com' },
    ip: '203.0.113.42',
  });
  assert.equal(forgot.status, 200, forgot.text);

  const firstMail = latestPasswordResetEmail('unverified-reset@example.com');
  const firstToken = tokenFromResetEmail(firstMail);
  assert.ok(firstToken);

  const forged = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: 'not-a-real-token', newPassword: 'ResetPass2026!' },
  });
  assert.equal(forged.status, 400);
  assert.equal(forged.json.error.code, 'INVALID_RESET_TOKEN');

  const twoMinutesAgo = formatUtcDateTime(new Date(Date.now() - 2 * 60 * 1000));
  await admin.execute(
    'UPDATE password_reset_tokens SET created_at = ? WHERE email = ?',
    [twoMinutesAgo, 'unverified-reset@example.com']
  );
  const capturedBefore = getCapturedEmails().length;
  const resend = await call('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'unverified-reset@example.com' },
    ip: '203.0.113.43',
  });
  assert.equal(resend.status, 200);
  assert.equal(getCapturedEmails().length, capturedBefore + 1);
  const secondToken = tokenFromResetEmail(latestPasswordResetEmail('unverified-reset@example.com'));
  assert.ok(secondToken);
  assert.notEqual(secondToken, firstToken);

  const oldToken = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: firstToken, newPassword: 'ResetPass2026!' },
  });
  assert.equal(oldToken.status, 400);
  assert.equal(oldToken.json.error.code, 'INVALID_RESET_TOKEN');

  await admin.execute(
    'UPDATE password_reset_tokens SET expires_at = ? WHERE token_hash = ?',
    [formatUtcDateTime(new Date(Date.now() - 60 * 1000)), hashToken(secondToken)]
  );
  const expired = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: secondToken, newPassword: 'ResetPass2026!' },
  });
  assert.equal(expired.status, 400);
  assert.equal(expired.json.error.code, 'INVALID_RESET_TOKEN');
  assert.match(expired.json.error.message, /过期/);

  // 清掉冷却/过期记录后申请一个全新的令牌
  await admin.execute('DELETE FROM password_reset_tokens WHERE email = ?', [
    'unverified-reset@example.com',
  ]);
  const freshForgot = await call('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'unverified-reset@example.com' },
    ip: '203.0.113.44',
  });
  assert.equal(freshForgot.status, 200);
  const freshToken = tokenFromResetEmail(latestPasswordResetEmail('unverified-reset@example.com'));
  assert.ok(freshToken);

  const reset = await call('/auth/reset-password', {
    method: 'POST',
    body: { token: freshToken, newPassword: 'ResetPass2026!' },
  });
  assert.equal(reset.status, 200, reset.text);
  assert.equal(reset.json.ok, true);

  const login = await call('/auth/login', {
    method: 'POST',
    body: { email: 'unverified-reset@example.com', password: 'ResetPass2026!' },
  });
  assert.equal(login.status, 200, login.text);
  const [userRows] = await admin.query(
    'SELECT email_verified_at FROM users WHERE email = ?',
    ['unverified-reset@example.com']
  );
  assert.ok(userRows[0].email_verified_at);
});

test('登录失败限流：同一邮箱连续失败 5 次后暂时拒绝，成功登录会清除失败计数', async () => {
  await register('login-limit@example.com', 'password123');

  for (let i = 0; i < 5; i += 1) {
    const failed = await call('/auth/login', {
      method: 'POST',
      body: { email: 'login-limit@example.com', password: `wrong-password-${i}` },
    });
    assert.equal(failed.status, 401, failed.text);
    assert.equal(failed.json.error.code, 'INVALID_CREDENTIALS');
  }

  const blocked = await call('/auth/login', {
    method: 'POST',
    body: { email: 'login-limit@example.com', password: 'password123' },
  });
  assert.equal(blocked.status, 429, blocked.text);
  assert.equal(blocked.json.error.code, 'TOO_MANY_ATTEMPTS');

  // 使 5 次失败移出 15 分钟窗口后，正确密码可以重新登录
  await admin.execute(
    'UPDATE login_attempts SET created_at = ? WHERE email = ? AND success = 0',
    [formatUtcDateTime(new Date(Date.now() - 20 * 60 * 1000)), 'login-limit@example.com']
  );
  const recovered = await call('/auth/login', {
    method: 'POST',
    body: { email: 'login-limit@example.com', password: 'password123' },
  });
  assert.equal(recovered.status, 200, recovered.text);

  const [failureRows] = await admin.query(
    'SELECT COUNT(*) AS n FROM login_attempts WHERE email = ? AND success = 0',
    ['login-limit@example.com']
  );
  assert.equal(Number(failureRows[0].n), 0, '成功登录后应清除该邮箱的失败计数');
});

test('登录失败限流：同一来源 IP 连续失败 20 次后拒绝该 IP 登录', async () => {
  await register('ip-limit@example.com', 'password123');
  const blockedIp = '203.0.113.70';

  for (let i = 0; i < 20; i += 1) {
    const failed = await call('/auth/login', {
      method: 'POST',
      body: { email: `ip-probe-${i}@example.com`, password: 'wrong-password' },
      ip: blockedIp,
    });
    assert.equal(failed.status, 401, failed.text);
  }

  const blocked = await call('/auth/login', {
    method: 'POST',
    body: { email: 'ip-limit@example.com', password: 'password123' },
    ip: blockedIp,
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.error.code, 'TOO_MANY_ATTEMPTS');

  const otherIp = await call('/auth/login', {
    method: 'POST',
    body: { email: 'ip-limit@example.com', password: 'password123' },
    ip: '203.0.113.71',
  });
  assert.equal(otherIp.status, 200, otherIp.text);
});

test('登录记录包含成功登录的设备信息，退出所有设备会撤销全部会话', async () => {
  const account = await register('records@example.com', 'password123');
  const secondLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'records@example.com', password: 'password123' },
    ip: '203.0.113.80',
    userAgent: 'TestBrowser/1.0 (TestOS)',
  });
  assert.equal(secondLogin.status, 200, secondLogin.text);

  const records = await call('/auth/login-records', { token: account.token });
  assert.equal(records.status, 200, records.text);
  assert.ok(Array.isArray(records.json.records));
  assert.ok(records.json.records.length >= 2);
  assert.ok(records.json.records.length <= 10);

  const matched = records.json.records.find(
    (record) => record.userAgent === 'TestBrowser/1.0 (TestOS)'
  );
  assert.ok(matched, '应返回带自定义 User-Agent 的登录记录');
  assert.equal(matched.ip, '203.0.113.80');
  assert.ok(matched.createdAt);
  assert.ok(!Number.isNaN(Date.parse(matched.createdAt)));
  const timestamps = records.json.records.map((record) => Date.parse(record.createdAt));
  for (let i = 1; i < timestamps.length; i += 1) {
    assert.ok(timestamps[i - 1] >= timestamps[i], '登录记录应按时间倒序');
  }

  // 失败尝试不进入登录记录
  const wrong = await call('/auth/login', {
    method: 'POST',
    body: { email: 'records@example.com', password: 'wrong-password' },
  });
  assert.equal(wrong.status, 401);
  const recordsAfterFailure = await call('/auth/login-records', { token: account.token });
  assert.equal(recordsAfterFailure.json.records.length, records.json.records.length);

  const anonymous = await call('/auth/login-records');
  assert.equal(anonymous.status, 401);

  const logoutAll = await call('/auth/logout-all', { method: 'POST', token: account.token });
  assert.equal(logoutAll.status, 204);
  const firstMe = await call('/auth/me', { token: account.token });
  assert.equal(firstMe.status, 401);
  const secondMe = await call('/auth/me', { token: secondLogin.json.token });
  assert.equal(secondMe.status, 401);

  const relogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'records@example.com', password: 'password123' },
  });
  assert.equal(relogin.status, 200, relogin.text);
});
