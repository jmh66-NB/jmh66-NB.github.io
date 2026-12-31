// 自动扫描仓库内全部项目 JS，并逐个执行 node --check。
// 新增文件无需登记；第三方压缩库、依赖目录、测试产物和构建产物不检查。
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const EXTENSIONS = new Set(['.js', '.mjs', '.cjs']);
const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '.github',
  '.netlify',
  '.vercel',
  'test-results',
  'playwright-report',
  'blob-report',
  'coverage',
  'dist',
]);
// 构建产物与第三方压缩库：前者由源工程的 tsc/测试覆盖，后者不是本站代码。
const EXCLUDED_FILES = new Set([
  'site/starfall/js/game.js', // esbuild 打包产物，源码在 src/starfall，由 npm run check/build 验证
]);

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(root, full).split(sep).join('/');
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name) || rel.startsWith('.workbuddy')) continue;
      walk(full, out);
    } else if (entry.isFile()) {
      if (EXCLUDED_FILES.has(rel) || entry.name.endsWith('.min.js')) continue;
      if (EXTENSIONS.has(entry.name.slice(entry.name.lastIndexOf('.')))) out.push(rel);
    }
  }
}

const files = [];
walk(root, files);
files.sort();

const failures = [];
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', join(root, file)], { encoding: 'utf8' });
  if (result.status !== 0) {
    failures.push({ file, detail: (result.stderr || result.stdout || '').trim() });
  }
}

if (failures.length) {
  console.error(`语法检查失败 ${failures.length} 个文件（共检查 ${files.length} 个）：`);
  for (const { file, detail } of failures) console.error(`\n${file}\n${detail}`);
  process.exit(1);
}

console.log(`语法检查通过：${files.length} 个 JS 文件`);
