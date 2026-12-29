import {
  getPool,
  isDbUnavailableError,
  withTransaction,
} from '../lib/db.mjs';
import {
  ApiError,
  emptyResponse,
  jsonResponse,
  optionsResponse,
  readJson,
} from '../lib/http.mjs';
import {
  authenticate,
  cleanupExpiredSessions,
  createSession,
  formatUtcDateTime,
  generateEmailVerificationToken,
  generatePasswordResetToken,
  hashToken,
  hashPassword,
  verifyPassword,
} from '../lib/auth.mjs';
import { sendPasswordResetEmail, sendVerificationEmail } from '../lib/mail.mjs';
import {
  cityKey,
  MAX_FAVORITES,
  MAX_HISTORY,
  normalizeEmail,
  normalizePlace,
  rowToPlace,
  validatePasswordForLogin,
  validateNewPassword,
} from '../lib/validation.mjs';

const PLACE_COLUMNS = 'city_key, city_name, admin1, admin2, country, latitude, longitude, timezone';
const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const EMAIL_SEND_COOLDOWN_MS = 60 * 1000;
const EMAIL_SENDS_PER_HOUR = 5;
const IP_SENDS_PER_HOUR = 20;
const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_EMAIL_FAILURES = 5;
const LOGIN_MAX_IP_FAILURES = 20;
const LOGIN_RECORD_LIMIT = 10;
const DEFAULT_PUBLIC_APP_URL = 'https://jmh66-nb.github.io';

function toPublicUser(row) {
  return {
    id: Number(row.id),
    email: row.email || null,
    displayName: row.display_name || row.displayName || '',
    avatarUrl: row.avatar_url || row.avatarUrl || null,
  };
}

async function getUserData(executor, userId) {
  const [favoriteRows] = await executor.execute(
    `SELECT ${PLACE_COLUMNS} FROM favorites WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
    [userId]
  );
  const [historyRows] = await executor.execute(
    `SELECT ${PLACE_COLUMNS} FROM city_history WHERE user_id = ? ORDER BY viewed_at DESC, id DESC LIMIT ${MAX_HISTORY}`,
    [userId]
  );

  return {
    favorites: favoriteRows.map(rowToPlace),
    history: historyRows.map(rowToPlace),
  };
}

async function upsertFavorite(executor, userId, place, { enforceLimit = true } = {}) {
  const key = cityKey(place);
  const values = [
    place.name,
    place.admin1,
    place.admin2,
    place.country,
    place.latitude,
    place.longitude,
    place.timezone,
  ];

  const [existing] = await executor.execute(
    'SELECT id FROM favorites WHERE user_id = ? AND city_key = ? LIMIT 1',
    [userId, key]
  );

  if (existing.length) {
    await executor.execute(
      `UPDATE favorites
       SET city_name = ?, admin1 = ?, admin2 = ?, country = ?, latitude = ?, longitude = ?, timezone = ?
       WHERE user_id = ? AND city_key = ?`,
      [...values, userId, key]
    );
    return { cityKey: key, added: false };
  }

  const [countRows] = await executor.execute(
    'SELECT COUNT(*) AS total FROM favorites WHERE user_id = ?',
    [userId]
  );
  if (Number(countRows[0].total) >= MAX_FAVORITES) {
    if (enforceLimit) {
      throw new ApiError(409, 'FAVORITES_LIMIT', `最多只能收藏 ${MAX_FAVORITES} 个城市`);
    }
    return { cityKey: key, added: false, limitReached: true };
  }

  await executor.execute(
    `INSERT INTO favorites
       (user_id, city_key, city_name, admin1, admin2, country, latitude, longitude, timezone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, key, ...values]
  );
  return { cityKey: key, added: true };
}

async function upsertHistory(executor, userId, place, viewedAt) {
  const key = cityKey(place);
  const values = [
    place.name,
    place.admin1,
    place.admin2,
    place.country,
    place.latitude,
    place.longitude,
    place.timezone,
  ];

  await executor.execute(
    `INSERT INTO city_history
       (user_id, city_key, city_name, admin1, admin2, country, latitude, longitude, timezone, viewed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       city_name = ?, admin1 = ?, admin2 = ?, country = ?, latitude = ?, longitude = ?,
       timezone = ?, viewed_at = ?`,
    [
      userId,
      key,
      ...values,
      viewedAt,
      ...values,
      viewedAt,
    ]
  );
}

async function pruneHistory(executor, userId) {
  const [rows] = await executor.execute(
    'SELECT id FROM city_history WHERE user_id = ? ORDER BY viewed_at DESC, id DESC',
    [userId]
  );
  const extraIds = rows.slice(MAX_HISTORY).map((row) => row.id);
  if (!extraIds.length) return;

  const placeholders = extraIds.map(() => '?').join(', ');
  await executor.execute(
    `DELETE FROM city_history WHERE user_id = ? AND id IN (${placeholders})`,
    [userId, ...extraIds]
  );
}

async function health(request) {
  try {
    await getPool().query('SELECT 1');
  } catch (error) {
    throw new ApiError(503, 'SERVICE_UNAVAILABLE', '数据库暂时不可用，请稍后重试');
  }
  return jsonResponse({ ok: true, db: true }, 200, request);
}

function getRequestIp(request) {
  const direct = (request.headers.get('x-nf-client-connection-ip') || '').trim();
  if (direct) return direct.slice(0, 64);
  const forwarded = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return (forwarded || 'unknown').slice(0, 64);
}

function getLoginUserAgent(request) {
  return String(request.headers.get('user-agent') || '').slice(0, 255);
}

async function countLoginFailures(executor, column, value, windowMs) {
  if (column !== 'email' && column !== 'request_ip') {
    throw new Error('invalid login rate-limit column');
  }
  const cutoff = formatUtcDateTime(new Date(Date.now() - windowMs));
  const [rows] = await executor.execute(
    `SELECT COUNT(*) AS n FROM login_attempts
     WHERE success = 0 AND ${column} = ? AND created_at > ?`,
    [value, cutoff]
  );
  return Number(rows[0].n);
}

async function cleanupOldLoginAttempts() {
  try {
    await getPool().execute(
      `DELETE FROM login_attempts
       WHERE (success = 0 AND created_at < UTC_TIMESTAMP(3) - INTERVAL 1 DAY)
          OR (success = 1 AND created_at < UTC_TIMESTAMP(3) - INTERVAL 90 DAY)`
    );
  } catch (error) {
    // 清理失败不影响登录流程
  }
}

async function recordLoginFailure(email, userId, requestIp, userAgent) {
  await getPool().execute(
    `INSERT INTO login_attempts (email, user_id, success, request_ip, user_agent)
     VALUES (?, ?, 0, ?, ?)`,
    [email, userId == null ? null : userId, requestIp, userAgent]
  );
  void cleanupOldLoginAttempts();
}

function getPublicAppUrl() {
  return String(process.env.PUBLIC_APP_URL || DEFAULT_PUBLIC_APP_URL).trim().replace(/\/+$/, '');
}

function getVerificationUrl(token) {
  return `${getPublicAppUrl()}/verify-email.html?token=${encodeURIComponent(token)}`;
}

function getPasswordResetUrl(token) {
  return `${getPublicAppUrl()}/reset-password.html?token=${encodeURIComponent(token)}`;
}

async function countRecentTokenEmails(executor, table, column, value, windowMs) {
  const allowedTables = new Set(['email_verifications', 'password_reset_tokens']);
  if (!allowedTables.has(table) || (column !== 'email' && column !== 'request_ip')) {
    throw new Error('invalid email rate-limit target');
  }
  const cutoff = formatUtcDateTime(new Date(Date.now() - windowMs));
  const [rows] = await executor.execute(
    `SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ? AND created_at > ?`,
    [value, cutoff]
  );
  return Number(rows[0].n);
}

function countVerificationEmails(executor, column, value, windowMs) {
  return countRecentTokenEmails(executor, 'email_verifications', column, value, windowMs);
}

function countPasswordResetEmails(executor, column, value, windowMs) {
  return countRecentTokenEmails(executor, 'password_reset_tokens', column, value, windowMs);
}

async function register(request) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = validateNewPassword(body.password);
  const passwordHash = await hashPassword(password);
  const requestIp = getRequestIp(request);
  const { token, tokenHash } = generateEmailVerificationToken();
  const expiresAt = formatUtcDateTime(new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS));

  try {
    await withTransaction(async (connection) => {
      const recentFromIp = await countVerificationEmails(
        connection,
        'request_ip',
        requestIp,
        60 * 60 * 1000
      );
      if (recentFromIp >= IP_SENDS_PER_HOUR) {
        throw new ApiError(429, 'RATE_LIMITED', '请求过于频繁，请稍后再试');
      }

      const [existing] = await connection.execute(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [email]
      );
      if (existing.length) {
        throw new ApiError(409, 'EMAIL_TAKEN', '这个邮箱已经注册过了');
      }

      const displayName = email.split('@')[0].slice(0, 100) || '用户';
      const [inserted] = await connection.execute(
        'INSERT INTO users (email, display_name) VALUES (?, ?)',
        [email, displayName]
      );
      const userId = inserted.insertId;
      await connection.execute(
        'INSERT INTO local_credentials (user_id, password_hash) VALUES (?, ?)',
        [userId, passwordHash]
      );
      await connection.execute(
        `INSERT INTO email_verifications (user_id, email, token_hash, expires_at, request_ip)
         VALUES (?, ?, ?, ?, ?)`,
        [userId, email, tokenHash, expiresAt, requestIp]
      );
      return userId;
    });
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'EMAIL_TAKEN', '这个邮箱已经注册过了');
    }
    throw error;
  }

  try {
    await sendVerificationEmail({ to: email, verifyUrl: getVerificationUrl(token) });
  } catch (error) {
    // 没发出邮件时删掉刚创建的令牌，避免 60 秒冷却阻止用户立即重发
    await getPool()
      .execute('DELETE FROM email_verifications WHERE token_hash = ?', [tokenHash])
      .catch(() => {});
    console.error(
      '[weather-api] verification email send failed:',
      error && error.code ? error.code : '',
      error && error.message ? String(error.message).slice(0, 200) : ''
    );
    throw new ApiError(503, 'EMAIL_SEND_FAILED', '验证邮件发送失败，请稍后重试，可在登录窗口重新发送');
  }

  return jsonResponse({ verificationRequired: true, email }, 201, request);
}

async function login(request) {
  const body = await readJson(request);
  let email;
  try {
    email = normalizeEmail(body.email);
  } catch (error) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误');
  }
  const password = validatePasswordForLogin(body.password);
  const requestIp = getRequestIp(request);
  const userAgent = getLoginUserAgent(request);

  const emailFailures = await countLoginFailures(
    getPool(),
    'email',
    email,
    LOGIN_FAILURE_WINDOW_MS
  );
  const ipFailures = await countLoginFailures(
    getPool(),
    'request_ip',
    requestIp,
    LOGIN_FAILURE_WINDOW_MS
  );
  if (emailFailures >= LOGIN_MAX_EMAIL_FAILURES || ipFailures >= LOGIN_MAX_IP_FAILURES) {
    throw new ApiError(429, 'TOO_MANY_ATTEMPTS', '登录尝试次数过多，请 15 分钟后再试');
  }

  const [rows] = await getPool().execute(
    `SELECT u.id, u.email, u.display_name, u.avatar_url, u.email_verified_at, c.password_hash
     FROM users u
     JOIN local_credentials c ON c.user_id = u.id
     WHERE u.email = ?
     LIMIT 1`,
    [email]
  );

  if (!rows.length) {
    await recordLoginFailure(email, null, requestIp, userAgent);
    throw new ApiError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误');
  }

  const row = rows[0];
  const passwordMatches = await verifyPassword(password, row.password_hash);
  if (!passwordMatches) {
    await recordLoginFailure(email, row.id, requestIp, userAgent);
    throw new ApiError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误');
  }

  if (row.email_verified_at == null) {
    throw new ApiError(403, 'EMAIL_NOT_VERIFIED', '邮箱尚未验证，请先查收验证邮件，或重新发送验证邮件');
  }

  let token;
  await withTransaction(async (connection) => {
    token = await createSession(connection, row.id);
    await connection.execute(
      `INSERT INTO login_attempts (email, user_id, success, request_ip, user_agent)
       VALUES (?, ?, 1, ?, ?)`,
      [email, row.id, requestIp, userAgent]
    );
    await connection.execute(
      'DELETE FROM login_attempts WHERE email = ? AND success = 0',
      [email]
    );
  });
  void cleanupExpiredSessions();
  void cleanupOldLoginAttempts();
  return jsonResponse({ token, user: toPublicUser(row) }, 200, request);
}

async function verifyEmail(request) {
  const body = await readJson(request);
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token || token.length > 256) {
    throw new ApiError(400, 'INVALID_VERIFICATION_TOKEN', '验证链接无效或已过期');
  }

  const tokenHash = hashToken(token);
  let alreadyVerified = false;

  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT id, user_id, used_at, (expires_at <= UTC_TIMESTAMP(3)) AS expired
       FROM email_verifications
       WHERE token_hash = ?
       LIMIT 1 FOR UPDATE`,
      [tokenHash]
    );
    if (!rows.length) {
      throw new ApiError(400, 'INVALID_VERIFICATION_TOKEN', '验证链接无效或已过期');
    }
    const row = rows[0];

    const [users] = await connection.execute(
      'SELECT id, email_verified_at FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
      [row.user_id]
    );
    if (!users.length) {
      throw new ApiError(400, 'INVALID_VERIFICATION_TOKEN', '验证链接无效或已过期');
    }

    if (users[0].email_verified_at != null) {
      if (row.used_at == null) {
        await connection.execute(
          'UPDATE email_verifications SET used_at = COALESCE(used_at, UTC_TIMESTAMP(3)) WHERE user_id = ? AND used_at IS NULL',
          [row.user_id]
        );
      }
      alreadyVerified = true;
      return;
    }

    if (row.used_at != null) {
      throw new ApiError(400, 'INVALID_VERIFICATION_TOKEN', '验证链接无效或已过期');
    }
    if (Number(row.expired)) {
      throw new ApiError(400, 'INVALID_VERIFICATION_TOKEN', '验证链接已过期，请重新发送验证邮件');
    }

    await connection.execute(
      'UPDATE users SET email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP(3)) WHERE id = ?',
      [row.user_id]
    );
    await connection.execute(
      'UPDATE email_verifications SET used_at = COALESCE(used_at, UTC_TIMESTAMP(3)) WHERE user_id = ? AND used_at IS NULL',
      [row.user_id]
    );
  });

  return jsonResponse({ ok: true, verified: true, alreadyVerified }, 200, request);
}

async function resendVerification(request) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const requestIp = getRequestIp(request);

  const [users] = await getPool().execute(
    'SELECT id FROM users WHERE email = ? AND email_verified_at IS NULL LIMIT 1',
    [email]
  );

  if (users.length) {
    const userId = users[0].id;
    const recentMinute = await countVerificationEmails(
      getPool(),
      'email',
      email,
      EMAIL_SEND_COOLDOWN_MS
    );
    const recentHour = await countVerificationEmails(
      getPool(),
      'email',
      email,
      60 * 60 * 1000
    );
    const recentFromIp = await countVerificationEmails(
      getPool(),
      'request_ip',
      requestIp,
      60 * 60 * 1000
    );

    if (
      recentMinute === 0 &&
      recentHour < EMAIL_SENDS_PER_HOUR &&
      recentFromIp < IP_SENDS_PER_HOUR
    ) {
      const { token, tokenHash } = generateEmailVerificationToken();
      const expiresAt = formatUtcDateTime(new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS));
      try {
        // 先发信成功再写库：发信失败时保留旧链接仍可使用
        await sendVerificationEmail({ to: email, verifyUrl: getVerificationUrl(token) });
        await withTransaction(async (connection) => {
          await connection.execute(
            'UPDATE email_verifications SET used_at = COALESCE(used_at, UTC_TIMESTAMP(3)) WHERE user_id = ? AND used_at IS NULL',
            [userId]
          );
          await connection.execute(
            `INSERT INTO email_verifications (user_id, email, token_hash, expires_at, request_ip)
             VALUES (?, ?, ?, ?, ?)`,
            [userId, email, tokenHash, expiresAt, requestIp]
          );
        });
      } catch (error) {
        console.error(
          '[weather-api] resend verification email failed:',
          error && error.code ? error.code : '',
          error && error.message ? String(error.message).slice(0, 200) : ''
        );
      }
    }
  }

  return jsonResponse(
    { ok: true, message: '如果该邮箱尚未验证，我们已发送验证邮件，请查收' },
    200,
    request
  );
}

async function forgotPassword(request) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const requestIp = getRequestIp(request);

  const [users] = await getPool().execute(
    `SELECT u.id
     FROM users u
     JOIN local_credentials c ON c.user_id = u.id
     WHERE u.email = ?
     LIMIT 1`,
    [email]
  );

  if (users.length) {
    const userId = users[0].id;
    const recentMinute = await countPasswordResetEmails(
      getPool(),
      'email',
      email,
      EMAIL_SEND_COOLDOWN_MS
    );
    const recentHour = await countPasswordResetEmails(
      getPool(),
      'email',
      email,
      60 * 60 * 1000
    );
    const recentFromIp = await countPasswordResetEmails(
      getPool(),
      'request_ip',
      requestIp,
      60 * 60 * 1000
    );

    if (
      recentMinute === 0 &&
      recentHour < EMAIL_SENDS_PER_HOUR &&
      recentFromIp < IP_SENDS_PER_HOUR
    ) {
      const { token, tokenHash } = generatePasswordResetToken();
      const expiresAt = formatUtcDateTime(new Date(Date.now() + PASSWORD_RESET_TTL_MS));
      try {
        // 先发信成功再写库：发信失败时旧的未使用链接仍保持有效
        await sendPasswordResetEmail({ to: email, resetUrl: getPasswordResetUrl(token) });
        await withTransaction(async (connection) => {
          await connection.execute(
            'UPDATE password_reset_tokens SET used_at = COALESCE(used_at, UTC_TIMESTAMP(3)) WHERE user_id = ? AND used_at IS NULL',
            [userId]
          );
          await connection.execute(
            `INSERT INTO password_reset_tokens (user_id, email, token_hash, expires_at, request_ip)
             VALUES (?, ?, ?, ?, ?)`,
            [userId, email, tokenHash, expiresAt, requestIp]
          );
        });
      } catch (error) {
        console.error(
          '[weather-api] password reset email failed:',
          error && error.code ? error.code : '',
          error && error.message ? String(error.message).slice(0, 200) : ''
        );
      }
    }
  }

  return jsonResponse(
    { ok: true, message: '如果该邮箱已注册，我们已发送重置密码邮件，请查收' },
    200,
    request
  );
}

async function resetPassword(request) {
  const body = await readJson(request);
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token || token.length > 256) {
    throw new ApiError(400, 'INVALID_RESET_TOKEN', '重置链接无效或已过期');
  }
  const newPassword = validateNewPassword(body.newPassword);
  const tokenHash = hashToken(token);
  const newPasswordHash = await hashPassword(newPassword);

  await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT id, user_id, used_at, (expires_at <= UTC_TIMESTAMP(3)) AS expired
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1 FOR UPDATE`,
      [tokenHash]
    );
    if (!rows.length) {
      throw new ApiError(400, 'INVALID_RESET_TOKEN', '重置链接无效或已过期');
    }
    const row = rows[0];
    if (row.used_at != null) {
      throw new ApiError(400, 'INVALID_RESET_TOKEN', '重置链接无效或已过期');
    }
    if (Number(row.expired)) {
      throw new ApiError(400, 'INVALID_RESET_TOKEN', '重置链接已过期，请重新申请');
    }

    const [users] = await connection.execute(
      'SELECT id FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
      [row.user_id]
    );
    const [credentials] = await connection.execute(
      'SELECT password_hash FROM local_credentials WHERE user_id = ? LIMIT 1 FOR UPDATE',
      [row.user_id]
    );
    if (!users.length || !credentials.length) {
      throw new ApiError(400, 'INVALID_RESET_TOKEN', '重置链接无效或已过期');
    }
    if (await verifyPassword(newPassword, credentials[0].password_hash)) {
      throw new ApiError(400, 'INVALID_PASSWORD', '新密码不能与当前密码相同');
    }

    await connection.execute(
      'UPDATE local_credentials SET password_hash = ? WHERE user_id = ?',
      [newPasswordHash, row.user_id]
    );
    await connection.execute(
      'UPDATE users SET email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP(3)) WHERE id = ?',
      [row.user_id]
    );
    await connection.execute('DELETE FROM sessions WHERE user_id = ?', [row.user_id]);
    await connection.execute(
      'UPDATE password_reset_tokens SET used_at = COALESCE(used_at, UTC_TIMESTAMP(3)) WHERE user_id = ? AND used_at IS NULL',
      [row.user_id]
    );
  });

  return jsonResponse({ ok: true }, 200, request);
}

async function logout(request) {
  const auth = await authenticate(request);
  await getPool().execute('DELETE FROM sessions WHERE token_hash = ?', [auth.tokenHash]);
  return emptyResponse(204, request);
}

async function logoutAll(request) {
  const auth = await authenticate(request);
  await getPool().execute('DELETE FROM sessions WHERE user_id = ?', [auth.user.id]);
  return emptyResponse(204, request);
}

async function loginRecords(request) {
  const auth = await authenticate(request);
  const [rows] = await getPool().execute(
    `SELECT id, request_ip, user_agent, created_at
     FROM login_attempts
     WHERE user_id = ? AND success = 1
     ORDER BY created_at DESC, id DESC
     LIMIT ${LOGIN_RECORD_LIMIT}`,
    [auth.user.id]
  );
  const records = rows.map((row) => {
    const createdAt = row.created_at instanceof Date
      ? row.created_at
      : new Date(`${String(row.created_at).replace(' ', 'T')}Z`);
    return {
      id: Number(row.id),
      ip: row.request_ip || null,
      userAgent: row.user_agent || '',
      createdAt: createdAt.toISOString(),
    };
  });
  return jsonResponse({ records }, 200, request);
}

async function me(request) {
  const auth = await authenticate(request);
  return jsonResponse({ user: auth.user }, 200, request);
}

async function changePassword(request) {
  const auth = await authenticate(request);
  const body = await readJson(request);
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';

  if (!currentPassword || currentPassword.length > 128) {
    throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', '当前密码不正确');
  }

  const [credentials] = await getPool().execute(
    'SELECT password_hash FROM local_credentials WHERE user_id = ? LIMIT 1',
    [auth.user.id]
  );
  if (!credentials.length) {
    throw new ApiError(400, 'PASSWORD_NOT_SET', '该账户尚未设置密码');
  }
  const currentMatches = await verifyPassword(currentPassword, credentials[0].password_hash);
  if (!currentMatches) {
    throw new ApiError(400, 'INVALID_CURRENT_PASSWORD', '当前密码不正确');
  }

  const newPassword = validateNewPassword(body.newPassword);
  if (newPassword === currentPassword) {
    throw new ApiError(400, 'INVALID_PASSWORD', '新密码不能与当前密码相同');
  }

  const newPasswordHash = await hashPassword(newPassword);
  const revokedSessions = await withTransaction(async (connection) => {
    await connection.execute(
      'UPDATE local_credentials SET password_hash = ? WHERE user_id = ?',
      [newPasswordHash, auth.user.id]
    );
    const [result] = await connection.execute(
      'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?',
      [auth.user.id, auth.tokenHash]
    );
    return Number(result.affectedRows || 0);
  });

  return jsonResponse({ ok: true, revokedSessions }, 200, request);
}

async function data(request) {
  const auth = await authenticate(request);
  const result = await getUserData(getPool(), auth.user.id);
  return jsonResponse(result, 200, request);
}

async function addFavorite(request) {
  const auth = await authenticate(request);
  const body = await readJson(request);
  const place = normalizePlace(body.place);

  await withTransaction(async (connection) => {
    await upsertFavorite(connection, auth.user.id, place);
  });

  return jsonResponse({ favorite: place }, 200, request);
}

async function deleteFavorite(request) {
  const auth = await authenticate(request);
  const body = await readJson(request);
  const key = typeof body.cityKey === 'string' ? body.cityKey.trim() : '';
  if (!key || key.length > 255) {
    throw new ApiError(400, 'INVALID_REQUEST', '缺少城市标识');
  }

  await getPool().execute(
    'DELETE FROM favorites WHERE user_id = ? AND city_key = ?',
    [auth.user.id, key]
  );
  return emptyResponse(204, request);
}

async function addHistory(request) {
  const auth = await authenticate(request);
  const body = await readJson(request);
  const place = normalizePlace(body.place);

  await withTransaction(async (connection) => {
    await upsertHistory(connection, auth.user.id, place, formatUtcDateTime(new Date()));
    await pruneHistory(connection, auth.user.id);
  });

  return emptyResponse(204, request);
}

async function clearHistory(request) {
  const auth = await authenticate(request);
  await getPool().execute('DELETE FROM city_history WHERE user_id = ?', [auth.user.id]);
  return emptyResponse(204, request);
}

async function sync(request) {
  const auth = await authenticate(request);
  const body = await readJson(request);

  const favoritesInput = body.favorites === undefined ? [] : body.favorites;
  const historyInput = body.history === undefined ? [] : body.history;
  if (!Array.isArray(favoritesInput) || !Array.isArray(historyInput)) {
    throw new ApiError(400, 'INVALID_REQUEST', '同步数据格式不正确');
  }

  const favorites = favoritesInput.slice(0, MAX_FAVORITES).map(normalizePlace);
  const history = historyInput.slice(0, MAX_HISTORY).map(normalizePlace);

  const result = await withTransaction(async (connection) => {
    for (const place of favorites) {
      await upsertFavorite(connection, auth.user.id, place, { enforceLimit: false });
    }

    const baseTime = Date.now();
    for (let index = 0; index < history.length; index += 1) {
      await upsertHistory(
        connection,
        auth.user.id,
        history[index],
        formatUtcDateTime(new Date(baseTime - index * 1000))
      );
    }
    await pruneHistory(connection, auth.user.id);

    return getUserData(connection, auth.user.id);
  });

  return jsonResponse(result, 200, request);
}

const ROUTES = {
  'GET /health': health,
  'POST /auth/register': register,
  'POST /auth/login': login,
  'POST /auth/verify-email': verifyEmail,
  'POST /auth/resend-verification': resendVerification,
  'POST /auth/forgot-password': forgotPassword,
  'POST /auth/reset-password': resetPassword,
  'POST /auth/password': changePassword,
  'POST /auth/logout': logout,
  'POST /auth/logout-all': logoutAll,
  'GET /auth/login-records': loginRecords,
  'GET /auth/me': me,
  'GET /data': data,
  'POST /favorites': addFavorite,
  'DELETE /favorites': deleteFavorite,
  'POST /history': addHistory,
  'DELETE /history': clearHistory,
  'POST /sync': sync,
};

const VERCEL_PATH_PARAM = '__weather_path';

function routePath(url) {
  let path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/api' || path === '/.netlify/functions/api') {
    // Vercel：/api/* 通过 vercel.json 重写到单一入口，原始子路径放在查询参数里
    const internalPath = url.searchParams.get(VERCEL_PATH_PARAM);
    if (internalPath) {
      path = `/api/${internalPath.replace(/^\/+/, '')}`;
    } else {
      return '/';
    }
  }
  if (path.startsWith('/api/')) return path.slice('/api'.length);
  if (path.startsWith('/.netlify/functions/api/')) {
    return path.slice('/.netlify/functions/api'.length);
  }
  return path;
}

export default async function handler(request) {
  try {
    if (request.method === 'OPTIONS') {
      return optionsResponse(request);
    }

    const url = new URL(request.url);
    const path = routePath(url);
    const route = ROUTES[`${request.method.toUpperCase()} ${path}`];
    if (!route) {
      throw new ApiError(404, 'NOT_FOUND', '接口不存在');
    }

    return await route(request);
  } catch (error) {
    if (error instanceof ApiError) {
      return jsonResponse(
        { error: { code: error.code, message: error.message } },
        error.status,
        request
      );
    }

    if (isDbUnavailableError(error)) {
      return jsonResponse(
        { error: { code: 'SERVICE_UNAVAILABLE', message: '数据库暂时不可用，请稍后重试' } },
        503,
        request
      );
    }

    console.error(
      '[weather-api] unexpected error:',
      error && error.code ? error.code : '',
      error && error.message ? error.message : ''
    );
    return jsonResponse(
      { error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后重试' } },
      500,
      request
    );
  }
}

export const config = { path: '/api/*' };
