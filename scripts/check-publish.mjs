// 发布目录守卫：site/ 是唯一对外目录，里面的每个文件都会被公开访问。
// 没有构建步骤帮忙过滤，所以这里拦截误放进来的文档、配置、测试和 source map，
// 同时核对公开 URL 清单：目录名就是网址，改名或挪动游戏目录会被当场拦下。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const publishDir = join(root, 'site');
const urlManifestPath = join(root, 'scripts', 'public-urls.json');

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

// 仓库根目录白名单：顶层只允许这些条目。想新增顶层目录/文件，先在这里登记并写明用途。
const ROOT_ALLOWED = new Set([
  // 工程目录
  '.github',
  'db',
  'docs',
  'scripts',
  'server',
  'services',
  'site',
  'src',
  'tests',
  // 根文件
  '.env.example',
  '.gitignore',
  'README.md',
  'netlify.toml',
  'package-lock.json',
  'package.json',
  'playwright.config.js',
  // 本地工具产物（已在 .gitignore 里，不进仓库）
  '.git',
  'node_modules',
  'test-results',
  'playwright-report',
  'blob-report',
  'playwright',
  '.netlify',
  '.vercel',
  'coverage',
  '.DS_Store',
  'Thumbs.db',
]);

// 公开 URL 目录的命名规则：小写英文、数字、连字符；目录名就是网址，不能有大写/中文/空格。
const PUBLIC_DIR_NAME = /^[a-z0-9][a-z0-9-]*$/;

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

let failed = false;

// 1. 仓库根目录只允许白名单里的条目
const rootProblems = [];
for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (ROOT_ALLOWED.has(entry.name)) continue;
  const kind = entry.isDirectory() ? '目录' : '文件';
  rootProblems.push(`${entry.name}（${kind}）不在根目录白名单里`);
}
if (rootProblems.length) {
  failed = true;
  console.error(`仓库顶层检查失败：根目录出现 ${rootProblems.length} 个未登记条目`);
  for (const line of rootProblems) console.error(`  ${line}`);
  console.error('\n处理方式：新东西归到已有目录——游戏放 site/<名字>/，脚本放 scripts/，文档放 docs/，');
  console.error('测试放 tests/，临时产物加进 .gitignore；确实需要新的顶层目录，再到 scripts/check-publish.mjs 的 ROOT_ALLOWED 登记用途。');
}

// 2. 发布目录里不放非对外文件
const violations = [];
walk(publishDir, violations);
violations.sort((a, b) => a.rel.localeCompare(b.rel));

if (violations.length) {
  failed = true;
  console.error(`发布目录检查失败：site/ 里发现 ${violations.length} 个非对外文件`);
  for (const { rel, reason } of violations) console.error(`  ${rel}  ——  ${reason}`);
  console.error('\n处理方式：文档移到 docs/（游戏说明放 docs/games/，子应用说明放 docs/weather/），');
  console.error('测试、脚本、配置移到 site/ 外面，不要留在发布目录。');
}

// 3. 公开 URL 清单：目录名就是网址，改名/移动必须显式同步清单
if (!existsSync(urlManifestPath)) {
  console.error('缺少公开 URL 清单：scripts/public-urls.json');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(urlManifestPath, 'utf8'));
const groups = [
  ['games', '游戏'],
  ['apps', '子应用'],
  ['shared', '共享资源'],
];
const declaredDirs = new Map();
const dirProblems = [];
const seenIn = new Map();

for (const [key, label] of groups) {
  for (const name of manifest[key] ?? []) {
    if (!PUBLIC_DIR_NAME.test(name)) {
      dirProblems.push(`目录名 "${name}" 不合规：只能用英文小写、数字和连字符（它是公开网址，不能有大写、中文或空格）`);
    }
    if (seenIn.has(name)) {
      dirProblems.push(`清单里 ${name} 同时登记为${seenIn.get(name)}和${label}，只能留一处`);
    } else {
      seenIn.set(name, label);
      declaredDirs.set(name, label);
    }
  }
}

const entries = readdirSync(publishDir, { withFileTypes: true });
const actualDirs = new Set(entries.filter((e) => e.isDirectory()).map((e) => e.name));
const actualFiles = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
const declaredFiles = new Set(manifest.pages ?? []);

for (const [name, label] of declaredDirs) {
  if (!actualDirs.has(name)) {
    dirProblems.push(`site/${name}/ 在清单里登记为${label}，但目录不存在（被改名或挪走了？）`);
  } else if (label !== '共享资源' && !existsSync(join(publishDir, name, 'index.html'))) {
    dirProblems.push(`site/${name}/ 缺少 index.html（公开地址 /${name}/ 会打不开）`);
  }
}
for (const name of actualDirs) {
  if (!declaredDirs.has(name)) {
    dirProblems.push(`site/${name}/ 不在公开 URL 清单里（新增/改名后要登记到 scripts/public-urls.json）`);
  }
}
for (const name of actualFiles) {
  if (!declaredFiles.has(name)) {
    dirProblems.push(`site/${name} 不在公开 URL 清单的 pages 里`);
  }
}
for (const name of declaredFiles) {
  if (!actualFiles.has(name)) {
    dirProblems.push(`清单里的根文件 site/${name} 不存在`);
  }
}

if (dirProblems.length) {
  failed = true;
  console.error(`\n公开 URL 清单检查失败：site/ 与 scripts/public-urls.json 有 ${dirProblems.length} 处不一致`);
  for (const line of dirProblems) console.error(`  ${line}`);
  console.error('\n处理方式：目录名就是线上网址，改名/移动会让旧链接 404、PWA scope 失效。');
  console.error('如果确实要搬，按清单里的 renameSyncPoints 逐项同步；否则把目录名改回来。');
}

if (failed) process.exit(1);

console.log(
  `发布目录检查通过：根目录无未登记条目；site/ 只有对外文件；公开 URL 清单一致（${manifest.games.length} 个游戏 + ${manifest.apps.length} 个子应用），目录命名合规`,
);
