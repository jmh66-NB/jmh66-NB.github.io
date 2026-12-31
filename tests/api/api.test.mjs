import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import handler, { config } from '../../server/functions/api.mjs';
import { closePool, getAdminConnectionOptions } from '../../server/lib/db.mjs';
import { formatUtcDateTime, hashPassword, hashToken } from '../../server/lib/auth.mjs';
import { getCapturedEmails, resetCapturedEmails } from '../../server/lib/mail.mjs';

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
} = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  if (origin) headers.origin = origin;
  if (ip) headers['x-nf-client-connection-ip'] = ip;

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

function latestEmailChangeEmail(email) {
  const normalized = String(email).trim().toLowerCase();
  return [...getCapturedEmails()]
    .reverse()
    .find((mail) => mail.to === normalized && mail.purpose === 'email-change') || null;
}

function latestEmailChangeNotice(email) {
  const normalized = String(email).trim().toLowerCase();
  return [...getCapturedEmails()]
    .reverse()
    .find((mail) => mail.to === normalized && mail.purpose === 'email-changed') || null;
}

function tokenFromEmailChangeEmail(mail) {
  if (!mail) return null;
  try {
    return new URL(mail.verifyUrl).searchParams.get('token');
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
    'game_stats',
    'game_progress',
    'gomoku_rooms',
    'password_reset_tokens',
    'email_change_tokens',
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

test('修改昵称与头像：校验格式、持久化并在 /auth/me 中返回', async () => {
  const account = await register('profile@example.com');
  const token = account.token;
  assert.equal(account.user.displayName, 'profile');
  assert.equal(account.user.avatarUrl, null);

  const noAuth = await call('/account/profile', {
    method: 'POST',
    body: { displayName: '小鱼' },
  });
  assert.equal(noAuth.status, 401);

  const emptyBody = await call('/account/profile', { method: 'POST', token, body: {} });
  assert.equal(emptyBody.status, 400);
  assert.equal(emptyBody.json.error.code, 'INVALID_REQUEST');

  for (const displayName of ['', '   ', 'a'.repeat(31), 'bad\nname']) {
    const badName = await call('/account/profile', {
      method: 'POST',
      token,
      body: { displayName },
    });
    assert.equal(badName.status, 400, `displayName=${JSON.stringify(displayName)}`);
    assert.equal(badName.json.error.code, 'INVALID_DISPLAY_NAME');
  }

  for (const displayName of ['傻逼', '傻*逼', 'ＦＵＣＫ', '色情', '杀人', '赌博', '僵尸']) {
    const blocked = await call('/account/profile', {
      method: 'POST',
      token,
      body: { displayName },
    });
    assert.equal(blocked.status, 400, `displayName=${JSON.stringify(displayName)}`);
    assert.equal(blocked.json.error.code, 'INVALID_DISPLAY_NAME');
    assert.match(blocked.json.error.message, /不适宜的词语/);
  }

  for (const displayName of ['不死鸟', '鬼影', '秒杀', 'avatar', '麻将']) {
    const allowed = await call('/account/profile', {
      method: 'POST',
      token,
      body: { displayName },
    });
    assert.equal(allowed.status, 200, `displayName=${JSON.stringify(displayName)} ${allowed.text}`);
    assert.equal(allowed.json.user.displayName, displayName);
  }

  for (const avatarUrl of [
    'preset:unknown',
    'javascript:alert(1)',
    'http://example.com/avatar.png',
    'https://example.com/avatar.png',
    'data:image/png;base64,AAAA',
    `https://example.com/${'a'.repeat(512)}.png`,
  ]) {
    const badAvatar = await call('/account/profile', {
      method: 'POST',
      token,
      body: { avatarUrl },
    });
    assert.equal(badAvatar.status, 400, `avatarUrl=${avatarUrl.slice(0, 40)}`);
    assert.equal(badAvatar.json.error.code, 'INVALID_AVATAR');
  }

  const updated = await call('/account/profile', {
    method: 'POST',
    token,
    body: { displayName: '深海小鱼', avatarUrl: 'preset:fish' },
  });
  assert.equal(updated.status, 200, updated.text);
  assert.equal(updated.json.user.displayName, '深海小鱼');
  assert.equal(updated.json.user.avatarUrl, 'preset:fish');
  assert.equal(updated.json.user.email, 'profile@example.com');

  const [rows] = await admin.query(
    'SELECT display_name, avatar_url FROM users WHERE email = ?',
    ['profile@example.com']
  );
  assert.equal(rows[0].display_name, '深海小鱼');
  assert.equal(rows[0].avatar_url, 'preset:fish');

  const meAfter = await call('/auth/me', { token });
  assert.equal(meAfter.json.user.displayName, '深海小鱼');
  assert.equal(meAfter.json.user.avatarUrl, 'preset:fish');

  const avatarOnly = await call('/account/profile', {
    method: 'POST',
    token,
    body: { avatarUrl: 'preset:owl' },
  });
  assert.equal(avatarOnly.status, 200, avatarOnly.text);
  assert.equal(avatarOnly.json.user.displayName, '深海小鱼');
  assert.equal(avatarOnly.json.user.avatarUrl, 'preset:owl');

  const nameOnly = await call('/account/profile', {
    method: 'POST',
    token,
    body: { displayName: '  新昵称  ' },
  });
  assert.equal(nameOnly.status, 200, nameOnly.text);
  assert.equal(nameOnly.json.user.displayName, '新昵称');
  assert.equal(nameOnly.json.user.avatarUrl, 'preset:owl');

  const resetAvatar = await call('/account/profile', {
    method: 'POST',
    token,
    body: { avatarUrl: null },
  });
  assert.equal(resetAvatar.status, 200, resetAvatar.text);
  assert.equal(resetAvatar.json.user.avatarUrl, null);
});

test('更换邮箱：校验密码与占用、发信验证、旧邮箱通知与登录切换', async () => {
  const account = await register('oldbox@example.com', 'password123');
  await register('takenbox@example.com', 'password123');
  const token = account.token;

  const noAuth = await call('/account/email', {
    method: 'POST',
    body: { newEmail: 'newbox@example.com', currentPassword: 'password123' },
  });
  assert.equal(noAuth.status, 401);

  const invalidEmail = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'not-an-email', currentPassword: 'password123' },
  });
  assert.equal(invalidEmail.status, 400);
  assert.equal(invalidEmail.json.error.code, 'INVALID_EMAIL');

  const sameEmail = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'OldBox@Example.com', currentPassword: 'password123' },
  });
  assert.equal(sameEmail.status, 400);
  assert.equal(sameEmail.json.error.code, 'EMAIL_UNCHANGED');

  const wrongPassword = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'newbox@example.com', currentPassword: 'wrong-password' },
  });
  assert.equal(wrongPassword.status, 400);
  assert.equal(wrongPassword.json.error.code, 'INVALID_CURRENT_PASSWORD');

  const taken = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'takenbox@example.com', currentPassword: 'password123' },
  });
  assert.equal(taken.status, 409);
  assert.equal(taken.json.error.code, 'EMAIL_TAKEN');

  const requested = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'NewBox@Example.com', currentPassword: 'password123' },
  });
  assert.equal(requested.status, 200, requested.text);
  assert.equal(requested.json.ok, true);
  assert.equal(requested.json.pendingEmail, 'newbox@example.com');
  assert.match(requested.json.message, /验证邮件/);

  const mail = latestEmailChangeEmail('newbox@example.com');
  assert.ok(mail);
  assert.equal(mail.purpose, 'email-change');
  assert.match(mail.subject, /更换邮箱/);
  assert.match(mail.text, /oldbox@example\.com/);
  assert.match(
    mail.verifyUrl,
    /^https:\/\/jmh66-nb\.github\.io\/verify-email\.html\?type=email-change&token=/
  );
  const changeToken = tokenFromEmailChangeEmail(mail);
  assert.ok(changeToken && changeToken.length > 30);

  const [tokenRows] = await admin.query(
    'SELECT user_id, old_email, new_email, token_hash, used_at FROM email_change_tokens WHERE new_email = ?',
    ['newbox@example.com']
  );
  assert.equal(tokenRows.length, 1);
  assert.equal(tokenRows[0].old_email, 'oldbox@example.com');
  assert.equal(tokenRows[0].token_hash, hashToken(changeToken));
  assert.notEqual(tokenRows[0].token_hash, changeToken);
  assert.equal(tokenRows[0].used_at, null);

  // 验证前旧邮箱仍然有效
  const beforeVerifyLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'oldbox@example.com', password: 'password123' },
  });
  assert.equal(beforeVerifyLogin.status, 200, beforeVerifyLogin.text);

  // 同一用户 60 秒内重复申请会被限流
  const tooSoon = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'anotherbox@example.com', currentPassword: 'password123' },
  });
  assert.equal(tooSoon.status, 429);
  assert.equal(tooSoon.json.error.code, 'RATE_LIMITED');

  const forged = await call('/auth/verify-email-change', {
    method: 'POST',
    body: { token: 'not-a-real-token' },
  });
  assert.equal(forged.status, 400);
  assert.equal(forged.json.error.code, 'INVALID_EMAIL_CHANGE_TOKEN');

  const verified = await call('/auth/verify-email-change', {
    method: 'POST',
    body: { token: changeToken },
  });
  assert.equal(verified.status, 200, verified.text);
  assert.equal(verified.json.changed, true);
  assert.equal(verified.json.alreadyChanged, false);
  assert.equal(verified.json.email, 'newbox@example.com');

  const [usersAfter] = await admin.query(
    'SELECT email, email_verified_at FROM users WHERE id = ?',
    [account.user.id]
  );
  assert.equal(usersAfter[0].email, 'newbox@example.com');
  assert.ok(usersAfter[0].email_verified_at);

  const notice = latestEmailChangeNotice('oldbox@example.com');
  assert.ok(notice);
  assert.equal(notice.purpose, 'email-changed');
  assert.match(notice.subject, /已被更换/);
  assert.equal(notice.newEmail, 'newbox@example.com');

  // 链接重复打开是幂等的
  const reused = await call('/auth/verify-email-change', {
    method: 'POST',
    body: { token: changeToken },
  });
  assert.equal(reused.status, 200);
  assert.equal(reused.json.alreadyChanged, true);
  assert.equal(reused.json.email, 'newbox@example.com');

  // 旧会话仍然有效且返回新邮箱
  const meAfter = await call('/auth/me', { token });
  assert.equal(meAfter.status, 200, meAfter.text);
  assert.equal(meAfter.json.user.email, 'newbox@example.com');

  // 旧邮箱无法登录，新邮箱加原密码可登录
  const oldLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'oldbox@example.com', password: 'password123' },
  });
  assert.equal(oldLogin.status, 401);
  assert.equal(oldLogin.json.error.code, 'INVALID_CREDENTIALS');
  const newLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'newbox@example.com', password: 'password123' },
  });
  assert.equal(newLogin.status, 200, newLogin.text);
  assert.equal(newLogin.json.user.id, account.user.id);
});

test('更换邮箱令牌过期、重发后旧令牌失效与验证时邮箱被占用', async () => {
  const account = await register('exp@example.com', 'password123');
  const token = account.token;

  const first = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'fresh1@example.com', currentPassword: 'password123' },
  });
  assert.equal(first.status, 200, first.text);
  const firstToken = tokenFromEmailChangeEmail(latestEmailChangeEmail('fresh1@example.com'));
  assert.ok(firstToken);

  // 把申请时间拨到 2 分钟前，绕过 60 秒冷却
  await admin.execute(
    'UPDATE email_change_tokens SET created_at = ? WHERE new_email = ?',
    [formatUtcDateTime(new Date(Date.now() - 2 * 60 * 1000)), 'fresh1@example.com']
  );

  const second = await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'fresh2@example.com', currentPassword: 'password123' },
  });
  assert.equal(second.status, 200, second.text);
  const secondToken = tokenFromEmailChangeEmail(latestEmailChangeEmail('fresh2@example.com'));
  assert.ok(secondToken);
  assert.notEqual(secondToken, firstToken);

  const oldLink = await call('/auth/verify-email-change', {
    method: 'POST',
    body: { token: firstToken },
  });
  assert.equal(oldLink.status, 400);
  assert.equal(oldLink.json.error.code, 'INVALID_EMAIL_CHANGE_TOKEN');

  // 过期令牌
  await admin.execute(
    'UPDATE email_change_tokens SET expires_at = ? WHERE token_hash = ?',
    [formatUtcDateTime(new Date(Date.now() - 60 * 1000)), hashToken(secondToken)]
  );
  const expired = await call('/auth/verify-email-change', {
    method: 'POST',
    body: { token: secondToken },
  });
  assert.equal(expired.status, 400);
  assert.equal(expired.json.error.code, 'INVALID_EMAIL_CHANGE_TOKEN');
  assert.match(expired.json.error.message, /过期/);

  // 申请时邮箱可用，验证前被他人注册占用
  const racer = await register('race@example.com', 'password123');
  const raceRequest = await call('/account/email', {
    method: 'POST',
    token: racer.token,
    body: { newEmail: 'race-target@example.com', currentPassword: 'password123' },
  });
  assert.equal(raceRequest.status, 200, raceRequest.text);
  const raceToken = tokenFromEmailChangeEmail(latestEmailChangeEmail('race-target@example.com'));
  assert.ok(raceToken);

  const occupied = await call('/auth/register', {
    method: 'POST',
    body: { email: 'race-target@example.com', password: 'password456' },
  });
  assert.equal(occupied.status, 201, occupied.text);

  const raceVerify = await call('/auth/verify-email-change', {
    method: 'POST',
    body: { token: raceToken },
  });
  assert.equal(raceVerify.status, 409);
  assert.equal(raceVerify.json.error.code, 'EMAIL_TAKEN');
});

test('注销账号：需要密码，删除账号与全部关联数据且不影响其他用户', async () => {
  const account = await register('delete@example.com', 'password123');
  const keep = await register('keep@example.com', 'password123');
  const token = account.token;

  const beijing = place('北京', 39.91, 116.4);
  await call('/favorites', { method: 'POST', token, body: { place: beijing } });
  await call('/history', { method: 'POST', token, body: { place: beijing } });
  await call('/favorites', {
    method: 'POST',
    token: keep.token,
    body: { place: beijing },
  });
  await call('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'delete@example.com' },
  });
  await call('/account/email', {
    method: 'POST',
    token,
    body: { newEmail: 'delete-new@example.com', currentPassword: 'password123' },
  });
  const otherLogin = await call('/auth/login', {
    method: 'POST',
    body: { email: 'delete@example.com', password: 'password123' },
  });
  assert.equal(otherLogin.status, 200, otherLogin.text);

  const noAuth = await call('/account', {
    method: 'DELETE',
    body: { password: 'password123' },
  });
  assert.equal(noAuth.status, 401);

  const wrongPassword = await call('/account', {
    method: 'DELETE',
    token,
    body: { password: 'wrong-password' },
  });
  assert.equal(wrongPassword.status, 400);
  assert.equal(wrongPassword.json.error.code, 'INVALID_CURRENT_PASSWORD');
  const [stillThere] = await admin.query('SELECT id FROM users WHERE id = ?', [account.user.id]);
  assert.equal(stillThere.length, 1);

  const deleted = await call('/account', {
    method: 'DELETE',
    token,
    body: { password: 'password123' },
  });
  assert.equal(deleted.status, 200, deleted.text);
  assert.equal(deleted.json.ok, true);

  for (const table of [
    'users',
    'local_credentials',
    'sessions',
    'email_verifications',
    'password_reset_tokens',
    'email_change_tokens',
    'favorites',
    'city_history',
  ]) {
    const column = table === 'users' ? 'id' : 'user_id';
    const [rows] = await admin.query(
      `SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`,
      [account.user.id]
    );
    assert.equal(Number(rows[0].n), 0, `${table} 应已清空`);
  }

  // 另一个用户的数据不受影响
  const keepData = await call('/data', { token: keep.token });
  assert.equal(keepData.status, 200);
  assert.equal(keepData.json.favorites.length, 1);

  const meAfter = await call('/auth/me', { token });
  assert.equal(meAfter.status, 401);
  const otherAfter = await call('/auth/me', { token: otherLogin.json.token });
  assert.equal(otherAfter.status, 401);
  const loginAfter = await call('/auth/login', {
    method: 'POST',
    body: { email: 'delete@example.com', password: 'password123' },
  });
  assert.equal(loginAfter.status, 401);
  assert.equal(loginAfter.json.error.code, 'INVALID_CREDENTIALS');
});

test('导出账号数据：需要登录，包含资料、收藏与历史且不泄露密码和令牌', async () => {
  const account = await register('export@example.com', 'password123');
  const token = account.token;

  await call('/account/profile', {
    method: 'POST',
    token,
    body: { displayName: '导出测试', avatarUrl: 'preset:owl' },
  });
  const chengdu = place('成都', 30.67, 104.07);
  const beijing = place('北京', 39.91, 116.4);
  await call('/favorites', { method: 'POST', token, body: { place: chengdu } });
  await call('/favorites', { method: 'POST', token, body: { place: beijing } });
  await call('/history', { method: 'POST', token, body: { place: beijing } });

  const noAuth = await call('/account/export');
  assert.equal(noAuth.status, 401);

  const exported = await call('/account/export', { token });
  assert.equal(exported.status, 200, exported.text);
  assert.ok(!Number.isNaN(Date.parse(exported.json.exportedAt)));
  assert.equal(exported.json.account.id, account.user.id);
  assert.equal(exported.json.account.email, 'export@example.com');
  assert.equal(exported.json.account.displayName, '导出测试');
  assert.equal(exported.json.account.avatarUrl, 'preset:owl');
  assert.ok(exported.json.account.emailVerifiedAt);
  assert.ok(exported.json.account.createdAt);
  assert.deepEqual(
    exported.json.favorites.map((item) => item.name).sort(),
    ['北京', '成都']
  );
  assert.deepEqual(exported.json.history.map((item) => item.name), ['北京']);
  assert.ok(Math.abs(exported.json.history[0].latitude - beijing.latitude) < 1e-9);
  assert.ok(Array.isArray(exported.json.sessions));
  assert.ok(exported.json.sessions.length >= 1);
  assert.ok(exported.json.sessions[0].createdAt);
  assert.equal(exported.json.sessions[0].tokenHash, undefined);
  assert.equal(exported.json.sessions[0].token, undefined);

  // 不应包含密码哈希或任何会话/验证令牌
  assert.doesNotMatch(exported.text, /scrypt\$/);
  assert.doesNotMatch(exported.text, /password_hash|token_hash|passwordHash|tokenHash/);
  assert.equal(exported.text.includes(token), false);
});

test('小游戏战绩：得分取最高、用时取最短、胜场累加与榜单鸡米花分', async () => {
  const a = await register('gamer-a@example.com', 'password123');
  const b = await register('gamer-b@example.com', 'password123');
  const c = await register('gamer-c@example.com', 'password123');

  const noAuth = await call('/games/result', { method: 'POST', body: { boardKey: 'snake', value: 100 } });
  assert.equal(noAuth.status, 401);

  const invalidBoard = await call('/games/result', {
    method: 'POST', token: a.token, body: { gameKey: 'snake', boardKey: 'unknown', value: 100 },
  });
  assert.equal(invalidBoard.status, 400);
  assert.equal(invalidBoard.json.error.code, 'INVALID_GAME_BOARD');

  const invalidValue = await call('/games/result', {
    method: 'POST', token: a.token, body: { gameKey: 'snake', boardKey: 'snake', value: -10 },
  });
  assert.equal(invalidValue.status, 400);

  const first = await call('/games/result', {
    method: 'POST', token: a.token, body: { gameKey: 'snake', boardKey: 'snake', metric: 'score', value: 120 },
  });
  assert.equal(first.status, 200, first.text);
  assert.equal(first.json.stat.bestValue, 120);

  const lower = await call('/games/result', {
    method: 'POST', token: a.token, body: { gameKey: 'snake', boardKey: 'snake', metric: 'score', value: 80 },
  });
  assert.equal(lower.status, 200);
  assert.equal(lower.json.stat.bestValue, 120);

  const higher = await call('/games/result', {
    method: 'POST', token: a.token, body: { gameKey: 'snake', boardKey: 'snake', metric: 'score', value: 260 },
  });
  assert.equal(higher.json.stat.bestValue, 260);

  await call('/games/result', {
    method: 'POST', token: b.token, body: { gameKey: 'snake', boardKey: 'snake', metric: 'score', value: 400 },
  });
  await call('/games/result', {
    method: 'POST', token: c.token, body: { gameKey: 'snake', boardKey: 'snake', metric: 'score', value: 90 },
  });

  const snakeBoard = await call('/games/leaderboard?board=snake');
  assert.equal(snakeBoard.status, 200, snakeBoard.text);
  assert.deepEqual(snakeBoard.json.entries.map((e) => e.bestValue || e.value), [400, 260, 90]);
  assert.deepEqual(snakeBoard.json.entries.map((e) => e.jimihuaPoints), [100, 80, 65]);

  // 推箱子总榜：难度分越大越好，分关榜已合并
  await call('/games/result', {
    method: 'POST', token: a.token,
    body: { gameKey: 'sokoban', boardKey: 'sokoban:total', metric: 'score', value: 15016 },
  });
  await call('/games/result', {
    method: 'POST', token: a.token,
    body: { gameKey: 'sokoban', boardKey: 'sokoban:total', metric: 'score', value: 211016 },
  });
  const sokoban = await call('/games/leaderboard?board=sokoban%3Atotal');
  assert.equal(sokoban.status, 200, sokoban.text);
  assert.equal(sokoban.json.entries[0].value, 211016);
  const oldSokobanBoard = await call('/games/leaderboard?board=sokoban%3A01');
  assert.equal(oldSokobanBoard.status, 400);

  // 胜场累加，简单与困难分别记录
  for (let i = 0; i < 2; i += 1) {
    const win = await call('/games/result', {
      method: 'POST', token: a.token,
      body: { gameKey: 'tictactoe', boardKey: 'tictactoe:easy', metric: 'wins', delta: 1 },
    });
    assert.equal(win.status, 200, win.text);
  }
  const easyWins = await call('/games/leaderboard?board=tictactoe%3Aeasy');
  assert.equal(easyWins.json.entries[0].value, 2);
  const hardWins = await call('/games/leaderboard?board=tictactoe%3Ahard');
  assert.equal(hardWins.json.entries.length, 0);

  // 鸡米花总榜：按所有榜单前十积分汇总
  const total = await call('/games/leaderboard?scope=total');
  assert.equal(total.status, 200, total.text);
  assert.deepEqual(total.json.pointsTable, [100, 80, 65, 55, 45, 35, 25, 20, 15, 10]);
  // a：贪吃蛇第2(80) + 推箱子总榜第1(100) + 井字棋简单第1(100) = 280
  // b：贪吃蛇第1(100)，c：贪吃蛇第3(65)
  assert.equal(total.json.entries[0].userId, a.user.id);
  assert.equal(total.json.entries[0].totalPoints, 280);
  const bTotal = total.json.entries.find((e) => e.userId === b.user.id);
  assert.equal(bTotal.totalPoints, 100);
});

test('小游戏战绩：奶龙简单与困难分别记录得分，gameKey 不匹配时拒绝', async () => {
  const player = await register('huangtuanzi@example.com', 'password123');
  const easy = await call('/games/result', {
    method: 'POST', token: player.token,
    body: { gameKey: 'huangtuanzi', boardKey: 'huangtuanzi:easy', metric: 'score', value: 42 },
  });
  assert.equal(easy.status, 200, easy.text);
  assert.equal(easy.json.stat.bestValue, 42);

  const hard = await call('/games/result', {
    method: 'POST', token: player.token,
    body: { gameKey: 'huangtuanzi', boardKey: 'huangtuanzi:hard', metric: 'score', value: 99 },
  });
  assert.equal(hard.status, 200, hard.text);
  assert.equal(hard.json.stat.bestValue, 99);

  const easyBoard = await call('/games/leaderboard?board=huangtuanzi%3Aeasy');
  assert.equal(easyBoard.status, 200, easyBoard.text);
  assert.equal(easyBoard.json.entries[0].value, 42);
  const hardBoard = await call('/games/leaderboard?board=huangtuanzi%3Ahard');
  assert.equal(hardBoard.status, 200, hardBoard.text);
  assert.equal(hardBoard.json.entries[0].value, 99);

  const wrongGame = await call('/games/result', {
    method: 'POST', token: player.token,
    body: { gameKey: 'snake', boardKey: 'huangtuanzi:easy', metric: 'score', value: 1 },
  });
  assert.equal(wrongGame.status, 400);
  assert.equal(wrongGame.json.error.code, 'INVALID_GAME_BOARD');
});

test('小游戏进度可保存、恢复与清除，并随账号导出与注销清理', async () => {
  const account = await register('progress@example.com', 'password123');
  const token = account.token;

  const unauth = await call('/games/progress?game=2048', { token });
  assert.equal(unauth.status, 200);
  assert.equal(unauth.json.state, null);

  const badGame = await call('/games/progress', {
    method: 'PUT', token, body: { gameKey: 'unknown', state: { score: 1 } },
  });
  assert.equal(badGame.status, 400);

  const saved = await call('/games/progress', {
    method: 'PUT', token, body: { gameKey: '2048', state: { score: 128, grid: [[2, 0], [0, 4]] } },
  });
  assert.equal(saved.status, 200, saved.text);

  const restored = await call('/games/progress?game=2048', { token });
  assert.equal(restored.json.state.score, 128);

  await call('/games/result', {
    method: 'POST', token, body: { gameKey: '2048', boardKey: '2048', metric: 'score', value: 128 },
  });
  const exported = await call('/account/export', { token });
  assert.equal(exported.status, 200);
  assert.equal(exported.json.games.stats[0].bestValue, 128);
  assert.equal(exported.json.games.progress['2048'].score, 128);

  const cleared = await call('/games/progress?game=2048', { method: 'DELETE', token });
  assert.equal(cleared.status, 200);
  const afterClear = await call('/games/progress?game=2048', { token });
  assert.equal(afterClear.json.state, null);

  const deleted = await call('/account', {
    method: 'DELETE', token, body: { password: 'password123' },
  });
  assert.equal(deleted.status, 200, deleted.text);
  const [stats] = await admin.query('SELECT COUNT(*) AS n FROM game_stats WHERE user_id = ?', [account.user.id]);
  const [progress] = await admin.query('SELECT COUNT(*) AS n FROM game_progress WHERE user_id = ?', [account.user.id]);
  assert.equal(Number(stats[0].n), 0);
  assert.equal(Number(progress[0].n), 0);
});

test('意见箱：需登录，校验内容并把意见邮件发送到站长邮箱', async () => {
  const anonymous = await call('/feedback', {
    method: 'POST',
    body: { category: '游戏建议', content: '希望增加更多双人小游戏' },
  });
  assert.equal(anonymous.status, 401);

  const account = await register('feedback@example.com');
  const before = getCapturedEmails().length;

  const empty = await call('/feedback', {
    method: 'POST',
    token: account.token,
    body: { category: '游戏建议', content: '   ' },
  });
  assert.equal(empty.status, 400);
  assert.equal(empty.json.error.code, 'INVALID_FEEDBACK');

  const tooLong = await call('/feedback', {
    method: 'POST',
    token: account.token,
    body: { category: '游戏建议', content: '字'.repeat(601) },
  });
  assert.equal(tooLong.status, 400);
  assert.equal(tooLong.json.error.code, 'INVALID_FEEDBACK');

  const badCategory = await call('/feedback', {
    method: 'POST',
    token: account.token,
    body: { category: '广告', content: '测试内容' },
  });
  assert.equal(badCategory.status, 400);
  assert.equal(badCategory.json.error.code, 'INVALID_FEEDBACK_CATEGORY');
  assert.equal(getCapturedEmails().length, before);

  const ok = await call('/feedback', {
    method: 'POST',
    token: account.token,
    body: { category: '游戏建议', content: '希望增加更多双人小游戏！' },
  });
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual(ok.json, { ok: true });
  const feedbackMails = getCapturedEmails().filter((mail) => mail.purpose === 'feedback');
  assert.equal(feedbackMails.length, 1);
  const mail = feedbackMails[0];
  assert.equal(mail.to, '3370206634@qq.com');
  assert.match(mail.subject, /鸡米花游戏网.*新意见.*游戏建议/);
  assert.match(mail.text, /feedback@example\.com/);
  assert.match(mail.text, /希望增加更多双人小游戏！/);
  assert.match(mail.html, /希望增加更多双人小游戏！/);

  // 同一账号 30 秒冷却
  const again = await call('/feedback', {
    method: 'POST',
    token: account.token,
    body: { category: '其他', content: '再发一条' },
  });
  assert.equal(again.status, 429);
  assert.equal(again.json.error.code, 'FEEDBACK_TOO_FREQUENT');

  // 可用 FEEDBACK_TO 指定收件邮箱，且内容在 HTML 邮件里会转义
  const second = await register('feedback2@example.com');
  const previousTo = process.env.FEEDBACK_TO;
  process.env.FEEDBACK_TO = 'admin-test@example.com';
  let xss;
  try {
    xss = await call('/feedback', {
      method: 'POST',
      token: second.token,
      body: { category: '其他', content: '<img src=x onerror=alert(1)>' },
    });
  } finally {
    if (previousTo === undefined) delete process.env.FEEDBACK_TO;
    else process.env.FEEDBACK_TO = previousTo;
  }
  assert.equal(xss.status, 200, xss.text);
  const last = getCapturedEmails().filter((item) => item.purpose === 'feedback').at(-1);
  assert.equal(last.to, 'admin-test@example.com');
  assert.ok(!last.html.includes('<img src=x'));
  assert.ok(last.html.includes('&lt;img src=x onerror=alert(1)&gt;'));

  // 邮件发送失败返回 503
  const third = await register('feedback3@example.com');
  const previousTransport = process.env.MAIL_TRANSPORT;
  const previousUser = process.env.SMTP_USER;
  process.env.MAIL_TRANSPORT = 'smtp';
  delete process.env.SMTP_USER;
  let failed;
  try {
    failed = await call('/feedback', {
      method: 'POST',
      token: third.token,
      body: { category: '其他', content: '邮件失败测试' },
    });
  } finally {
    process.env.MAIL_TRANSPORT = previousTransport || 'capture';
    if (previousUser === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = previousUser;
  }
  assert.equal(failed.status, 503, failed.text);
  assert.equal(failed.json.error.code, 'FEEDBACK_SEND_FAILED');
});

test('gomoku: seats, competing joins and moves, win, rematch, resignation and expiry', async () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  const c = 'c'.repeat(64);
  let code;
  function act(token, action, version, data = {}) {
    return call('/gomoku', { method: 'POST', token, body: { action, version, code, ...data } });
  }

  assert.equal((await act(null, 'create')).status, 401);
  const created = await act(a, 'create');
  assert.equal(created.status, 201);
  code = created.json.code;
  assert.match(code, /^[1-9]\d{5}$/);
  assert.equal(created.json.color, 1);
  assert.equal(created.json.waiting, true);
  assert.ok(!created.text.includes(hashToken('gomoku:' + a)));
  assert.equal((await act(a, 'move', 1, { row: 0, col: 0 })).status, 409);
  const joined = await Promise.all([act(b, 'join'), act(c, 'join')]);
  assert.deepEqual(joined.map(x => x.status).sort(), [200, 409]);
  const [white, outsider] = joined[0].status === 200 ? [b, c] : [c, b];
  assert.equal((await act(white, 'join')).json.color, 2);
  assert.equal((await act(outsider, 'state')).status, 403);
  assert.equal((await act(outsider, 'move', 2, { row: 0, col: 0 })).status, 403);
  assert.equal((await act(a, 'close', 2)).status, 409);
  assert.equal((await act(white, 'move', 2, { row: 0, col: 0 })).status, 409);
  assert.equal((await act(a, 'move', 2, { row: 15, col: 1 })).status, 400);
  const move = () => act(a, 'move', 2, { row: 0, col: 0, player: 2 });
  const duplicate = await Promise.all([move(), move()]);
  assert.deepEqual(duplicate.map(x => x.status).sort(), [200, 409]);
  assert.equal((await act(white, 'move', 3, { row: 0, col: 0 })).status, 409);
  for (let i = 1; i < 9; i++) {
    const response = await act(i % 2 ? white : a, 'move', 2 + i,
      { row: i % 2, col: Math.floor(i / 2) });
    assert.equal(response.status, 200);
  }
  const end = (await act(white, 'state')).json;
  assert.equal(end.winner, 1);
  assert.equal(end.moves.length, 9);
  assert.equal(end.reason, 'five');
  assert.equal((await act(white, 'move', 11, { row: 1, col: 4 })).status, 409);
  assert.equal((await act(a, 'again', 11)).json.again, 1);
  const next = (await act(white, 'again', 12)).json;
  assert.equal(next.color, 1);
  assert.equal(next.round, 2);
  assert.equal(next.moves.length, 0);
  assert.equal((await act(white, 'resign', 13)).json.winner, 2);
  assert.equal((await act(a, 'close', 14)).status, 200);
  assert.equal((await act(white, 'state')).status, 404);
  code = (await act(a, 'create')).json.code;
  await admin.execute('UPDATE gomoku_rooms SET expires_ms = 0 WHERE code = ?', [code]);
  assert.equal((await act(a, 'state')).status, 404);
  assert.equal((await act(b, 'join')).status, 404);
});
