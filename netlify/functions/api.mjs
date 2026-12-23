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
  hashPassword,
  verifyPassword,
} from '../lib/auth.mjs';
import {
  cityKey,
  MAX_FAVORITES,
  MAX_HISTORY,
  normalizeEmail,
  normalizePlace,
  rowToPlace,
  validatePasswordForLogin,
  validatePasswordForRegister,
} from '../lib/validation.mjs';

const PLACE_COLUMNS = 'city_key, city_name, admin1, admin2, country, latitude, longitude, timezone';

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

async function register(request) {
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = validatePasswordForRegister(body.password);
  const passwordHash = await hashPassword(password);

  try {
    const result = await withTransaction(async (connection) => {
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
      const token = await createSession(connection, userId);
      return {
        token,
        user: { id: Number(userId), email, displayName, avatarUrl: null },
      };
    });

    void cleanupExpiredSessions();
    return jsonResponse(result, 201, request);
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      throw new ApiError(409, 'EMAIL_TAKEN', '这个邮箱已经注册过了');
    }
    throw error;
  }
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

  const [rows] = await getPool().execute(
    `SELECT u.id, u.email, u.display_name, u.avatar_url, c.password_hash
     FROM users u
     JOIN local_credentials c ON c.user_id = u.id
     WHERE u.email = ?
     LIMIT 1`,
    [email]
  );

  if (!rows.length) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误');
  }

  const row = rows[0];
  const passwordMatches = await verifyPassword(password, row.password_hash);
  if (!passwordMatches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误');
  }

  const token = await createSession(getPool(), row.id);
  void cleanupExpiredSessions();
  return jsonResponse({ token, user: toPublicUser(row) }, 200, request);
}

async function logout(request) {
  const auth = await authenticate(request);
  await getPool().execute('DELETE FROM sessions WHERE token_hash = ?', [auth.tokenHash]);
  return emptyResponse(204, request);
}

async function me(request) {
  const auth = await authenticate(request);
  return jsonResponse({ user: auth.user }, 200, request);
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
  'POST /auth/logout': logout,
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
