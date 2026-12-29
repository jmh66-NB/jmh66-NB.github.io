import { existsSync, readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { getAdminConnectionOptions } from '../netlify/lib/db.mjs';

function loadDotEnvFile() {
  if (!existsSync('.env')) return;
  const content = readFileSync('.env', 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    value = value.replace(/\\n/g, '\n');
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function main() {
  loadDotEnvFile();
  const connection = await mysql.createConnection(getAdminConnectionOptions());
  try {
    await connection.query(
      `CREATE TABLE IF NOT EXISTS login_attempts (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        email VARCHAR(254) NOT NULL,
        user_id BIGINT UNSIGNED NULL,
        success TINYINT(1) NOT NULL DEFAULT 0,
        request_ip VARCHAR(64) NULL,
        user_agent VARCHAR(255) NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        KEY idx_login_attempts_email_success_created (email, success, created_at),
        KEY idx_login_attempts_ip_success_created (request_ip, success, created_at),
        KEY idx_login_attempts_user_success_created (user_id, success, created_at),
        KEY idx_login_attempts_success_created (success, created_at),
        CONSTRAINT fk_login_attempts_user
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    const [tables] = await connection.query(
      `SELECT COUNT(*) AS n
       FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name = 'login_attempts'`
    );
    console.log(`login_attempts_table=${Number(tables[0].n) > 0}`);
    console.log('登录记录结构迁移完成');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('登录记录结构迁移失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
