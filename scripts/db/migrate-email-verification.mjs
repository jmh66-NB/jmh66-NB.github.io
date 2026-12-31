import { existsSync, readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { getAdminConnectionOptions } from '../../netlify/lib/db.mjs';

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
    const [columns] = await connection.query(
      `SELECT COUNT(*) AS n
       FROM information_schema.columns
       WHERE table_schema = DATABASE()
         AND table_name = 'users'
         AND column_name = 'email_verified_at'`
    );
    const hadColumn = Number(columns[0].n) > 0;

    if (!hadColumn) {
      await connection.query(
        'ALTER TABLE users ADD COLUMN email_verified_at DATETIME(3) NULL AFTER email'
      );
      // 只在首次加列时把已有账号标为已验证，避免以后重跑迁移时误放行新注册用户
      const [updated] = await connection.query(
        `UPDATE users
         SET email_verified_at = created_at
         WHERE email_verified_at IS NULL AND email IS NOT NULL`
      );
      console.log(`grandfathered_existing_users=${updated.affectedRows}`);
    }

    await connection.query(
      `CREATE TABLE IF NOT EXISTS email_verifications (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id BIGINT UNSIGNED NOT NULL,
        email VARCHAR(254) NOT NULL,
        token_hash CHAR(64) NOT NULL,
        expires_at DATETIME(3) NOT NULL,
        used_at DATETIME(3) NULL,
        request_ip VARCHAR(64) NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_email_verifications_token (token_hash),
        KEY idx_email_verifications_user (user_id),
        KEY idx_email_verifications_email_created (email, created_at),
        KEY idx_email_verifications_ip_created (request_ip, created_at),
        CONSTRAINT fk_email_verifications_user
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    const [tables] = await connection.query(
      `SELECT COUNT(*) AS n
       FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name = 'email_verifications'`
    );
    const [totals] = await connection.query(
      `SELECT
         COUNT(*) AS users,
         SUM(email IS NOT NULL AND email_verified_at IS NOT NULL) AS verified
       FROM users`
    );
    console.log(`email_verifications_table=${Number(tables[0].n) > 0}`);
    console.log(`users=${totals[0].users} verified=${totals[0].verified}`);
    console.log('邮箱验证结构迁移完成');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('邮箱验证结构迁移失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
