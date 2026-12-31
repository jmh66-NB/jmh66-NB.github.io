// 发布目录守卫：site/ 是唯一对外目录，里面的每个文件都会被公开访问。
// 没有构建步骤帮忙过滤，所以这里拦截误放进来的文档、配置、测试和 source map。
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const publishDir = join(root, 'site');

// 目录黑名单：这些目录属于工程设施，整棵子树都不该出现在 site/ 里。
const FORBIDDEN_DIRS = new Set([
  '.git',
  '.github',
  'node_modules',
  'docs',
  'tests',
  'test',
  '__tests__',
  'scripts',
  'server',
  'db',
  'src',
  'coverage',
]);

// 文件名黑名单：文档、环境变量、source map、测试文件。
const FORBIDDEN_NAME = /\.(md|map)$/i;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]s$/i;
const FORBIDDEN_FILES = new Set([
  'package.json',
  'package-lock.json',
  'netlify.toml',
  'playwright.config.js',
  'tsconfig.json',
]);
// 允许的隐藏文件（GitHub Pages 用）。
const ALLOWED_DOTFILES = new Set(['.nojekyll']);

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = relative(root, full).split(sep).join('/');
    if (entry.isDirectory()) {
      if (FORBIDDEN_DIRS.has(entry.name)) {
        out.push({ rel, reason: `目录 ${entry.name}/ 不属于对外内容` });
        continue;
      }
      walk(full, out);
    } else if (entry.isFile()) {
      if (entry.name.startsWith('.') && !ALLOWED_DOTFILES.has(entry.name)) {
        out.push({ rel, reason: '隐藏文件不该发布' });
      } else if (entry.name.startsWith('.env')) {
        out.push({ rel, reason: '环境变量文件不该发布' });
      } else if (FORBIDDEN_NAME.test(entry.name)) {
        out.push({ rel, reason: '文档或 source map 不该发布' });
      } else if (TEST_FILE.test(entry.name)) {
        out.push({ rel, reason: '测试文件不该发布' });
      } else if (FORBIDDEN_FILES.has(entry.name)) {
        out.push({ rel, reason: '工程配置文件不该发布' });
      }
    }
  }
}

const violations = [];
walk(publishDir, violations);
violations.sort((a, b) => a.rel.localeCompare(b.rel));

if (violations.length) {
  console.error(`发布目录检查失败：site/ 里发现 ${violations.length} 个非对外文件`);
  for (const { rel, reason } of violations) console.error(`  ${rel}  ——  ${reason}`);
  console.error('\n处理方式：文档移到 docs/（游戏说明放 docs/games/，子应用说明放 docs/weather/），');
  console.error('测试、脚本、配置移到 site/ 外面，不要留在发布目录。');
  process.exit(1);
}

console.log('发布目录检查通过：site/ 里没有文档、配置或测试文件');
