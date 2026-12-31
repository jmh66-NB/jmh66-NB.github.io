import { existsSync, readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { getAdminConnectionOptions } from '../../server/lib/db.mjs';

// 供 scripts/db/ 下的初始化与迁移脚本复用：读取仓库根 .env 并建立管理员连接。
export function loadDotEnvFile() {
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

export async function withAdminConnection(run, { multipleStatements = false } = {}) {
  loadDotEnvFile();
  const connection = await mysql.createConnection({
    ...getAdminConnectionOptions(),
    ...(multipleStatements ? { multipleStatements: true } : {}),
  });
  try {
    return await run(connection);
  } finally {
    await connection.end();
  }
}
