import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withAdminConnection } from './shared.mjs';

async function main() {
  const schemaPath = fileURLToPath(new URL('../../db/schema.sql', import.meta.url));
  const schema = readFileSync(schemaPath, 'utf8');

  await withAdminConnection(async (connection) => {
    await connection.query(schema);
    console.log('数据库初始化完成：schema.sql 已执行');
  }, { multipleStatements: true });
}

main().catch((error) => {
  console.error('数据库初始化失败：', error && error.message ? error.message : error);
  process.exitCode = 1;
});
