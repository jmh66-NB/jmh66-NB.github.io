import mysql from 'mysql2/promise';

const REQUIRED_ENV = ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE'];

let pool = null;

function parseBoolean(value, fallback) {
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

export function getConnectionOptions() {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
  if (missing.length) {
    const error = new Error(`缺少 MySQL 环境变量：${missing.join('、')}`);
    error.code = 'MISSING_ENV';
    throw error;
  }

  const options = {
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    charset: 'UTF8MB4_UNICODE_CI',
    timezone: 'Z',
    connectTimeout: 10000,
  };

  if (parseBoolean(process.env.MYSQL_SSL, true)) {
    options.ssl = { rejectUnauthorized: true };
    if (process.env.MYSQL_SSL_CA) {
      options.ssl.ca = process.env.MYSQL_SSL_CA.replace(/\\n/g, '\n');
    }
  } else {
    // 仅用于本地/CI 的无 TLS 测试 MySQL（MySQL 8 默认 caching_sha2_password）
    options.allowPublicKeyRetrieval = true;
  }

  return options;
}

// 仅本机迁移、测试清理等需要 DDL 的脚本使用；生产 Functions 只用 getConnectionOptions()
export function getAdminConnectionOptions() {
  const options = getConnectionOptions();
  if (process.env.MYSQL_ADMIN_USER && process.env.MYSQL_ADMIN_PASSWORD) {
    return {
      ...options,
      user: process.env.MYSQL_ADMIN_USER,
      password: process.env.MYSQL_ADMIN_PASSWORD,
    };
  }
  return options;
}

export function getPool() {
  if (pool) return pool;
  pool = mysql.createPool({
    ...getConnectionOptions(),
    waitForConnections: true,
    connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 3),
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
  });
  return pool;
}

export async function withTransaction(work) {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      // 忽略回滚错误，继续抛出原始错误
    }
    throw error;
  } finally {
    connection.release();
  }
}

export async function closePool() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

const UNAVAILABLE_CODES = new Set([
  'MISSING_ENV',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ETIMEDOUT',
  'ECONNRESET',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_SEQUENCE_TIMEOUT',
  'ER_ACCESS_DENIED_ERROR',
  'ER_CON_COUNT_ERROR',
  'ER_BAD_DB_ERROR',
]);

export function isDbUnavailableError(error) {
  return Boolean(error && UNAVAILABLE_CODES.has(error.code));
}
