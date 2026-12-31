import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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

  const schemaPath = fileURLToPath(new URL('../../db/schema.sql', import.meta.url));
  const schema = readFileSync(schemaPath, 'utf8');

  const connection = await mysql.createConnection({
    ...getAdminConnectionOptions(),
    multipleStatements: true,
  });

  try {
    await connection.query(schema);
    console.log('数据库初始化完成：schema.sql 已执行');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('数据库初始化失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
