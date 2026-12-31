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
    await connection.query(
      `CREATE TABLE IF NOT EXISTS email_change_tokens (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        user_id BIGINT UNSIGNED NOT NULL,
        old_email VARCHAR(254) NOT NULL,
        new_email VARCHAR(254) NOT NULL,
        token_hash CHAR(64) NOT NULL,
        expires_at DATETIME(3) NOT NULL,
        used_at DATETIME(3) NULL,
        request_ip VARCHAR(64) NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (id),
        UNIQUE KEY uq_email_change_tokens_token (token_hash),
        KEY idx_email_change_tokens_user (user_id),
        KEY idx_email_change_tokens_new_email_created (new_email, created_at),
        KEY idx_email_change_tokens_ip_created (request_ip, created_at),
        CONSTRAINT fk_email_change_tokens_user
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );

    const [tables] = await connection.query(
      `SELECT COUNT(*) AS n
       FROM information_schema.tables
       WHERE table_schema = DATABASE() AND table_name = 'email_change_tokens'`
    );
    console.log(`email_change_tokens_table=${Number(tables[0].n) > 0}`);
    console.log('账号中心结构迁移完成');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('账号中心结构迁移失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
