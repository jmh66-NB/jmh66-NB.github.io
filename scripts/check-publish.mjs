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

// 4. 游戏登记表：新增一个游戏要同步大厅卡片、图标、封面、榜单，靠记忆容易漏，这里逐项对齐。
const catalogPath = join(root, 'scripts', 'games.json');
const catalogProblems = [];
let catalog = { games: [] };
if (!existsSync(catalogPath)) {
  catalogProblems.push('缺少游戏登记表 scripts/games.json');
} else {
  try {
    catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  } catch (error) {
    catalogProblems.push(`scripts/games.json 不是合法 JSON：${error.message}`);
  }
}

if (catalogProblems.length === 0) {
  const catalogGames = catalog.games ?? [];
  const catalogDirs = catalogGames.map((g) => g.dir);
  const manifestGames = manifest.games ?? [];
  const catalogSet = new Set(catalogDirs);
  const manifestSet = new Set(manifestGames);

  const seenDirs = new Set();
  for (const dir of catalogDirs) {
    if (!PUBLIC_DIR_NAME.test(dir)) {
      catalogProblems.push(`games.json 里的目录名 "${dir}" 不合规：只能用英文小写、数字和连字符`);
    }
    if (seenDirs.has(dir)) {
      catalogProblems.push(`games.json 里目录名 "${dir}" 重复登记`);
    }
    seenDirs.add(dir);
    if (!manifestSet.has(dir)) {
      catalogProblems.push(`games.json 登记了 ${dir}，但 scripts/public-urls.json 的 games 里没有它`);
    }
  }
  for (const dir of manifestGames) {
    if (!catalogSet.has(dir)) {
      catalogProblems.push(`scripts/public-urls.json 登记了 ${dir}，但 scripts/games.json 里没有它的名称/分类/榜单`);
    }
  }

  // 4.1 大厅卡片：目录、分类、名称、封面、图标、榜单快捷入口
  const homeHtml = readFileSync(join(publishDir, 'index.html'), 'utf8');
  const cardPattern = /<article class="game-slot" data-category="([a-z]+)">([\s\S]*?)<\/article>/g;
  const cards = new Map();
  for (const match of homeHtml.matchAll(cardPattern)) {
    const [, category, body] = match;
    const dir = body.match(/class="card-link" href="\.\/([a-z0-9-]+)\/"/)?.[1];
    if (!dir) continue;
    cards.set(dir, {
      category,
      name: body.match(/<h3>([^<]+)<\/h3>/)?.[1] ?? '',
      cover: body.match(/class="game-cover" src="([^"]+)"/)?.[1] ?? '',
      board: body.match(/leaderboard\.html\?board=([a-z0-9:]+)/)?.[1] ?? '',
    });
  }
  for (const game of catalogGames) {
    const { dir, name, category, boards = [] } = game;
    const card = cards.get(dir);
    if (!card) {
      catalogProblems.push(`大厅 site/index.html 缺少卡片 ./${dir}/（在 game-grid 里加一条 game-slot）`);
      continue;
    }
    if (card.name !== name) {
      catalogProblems.push(`大厅卡片 ./${dir}/ 的标题是「${card.name}」，games.json 记的是「${name}」`);
    }
    if (card.category !== category) {
      catalogProblems.push(`大厅卡片 ./${dir}/ 的分类是 ${card.category}，games.json 记的是 ${category}`);
    }
    const coverRel = `assets/arcade/${dir}.webp`;
    if (card.cover !== `./${coverRel}` || !existsSync(join(publishDir, coverRel))) {
      catalogProblems.push(`游戏 ${dir} 缺少封面 site/${coverRel}，或卡片里的 src 不是它`);
    }
    const iconRel = `assets/arcade/icons/${dir}.png`;
    if (!existsSync(join(publishDir, iconRel))) {
      catalogProblems.push(`游戏 ${dir} 缺少图标 site/${iconRel}`);
    }
    if (boards.length > 0 && !card.board) {
      catalogProblems.push(`游戏 ${dir} 有榜单，但大厅卡片没放榜单快捷入口（board-link）`);
    }
    if (card.board && !boards.includes(card.board)) {
      catalogProblems.push(`大厅卡片 ./${dir}/ 的榜单入口指向 ${card.board}，但 games.json 里登记的榜单是 ${boards.join('、')}`);
    }
  }
  for (const dir of cards.keys()) {
    if (!catalogSet.has(dir)) {
      catalogProblems.push(`大厅卡片 ./${dir}/ 不在 scripts/games.json 里（新增游戏要登记，或删掉多余卡片）`);
    }
  }

  // 4.2 榜单：arcade.js 的动态分组 + leaderboard.js 的静态分组，全部键必须和 games.json 对得上
  const boardPair = /\[\s*'([a-z0-9]+(?::[a-z0-9]+)?)'\s*,\s*'[^']+'\s*\]/g;
  const listedBoards = new Set();
  for (const file of ['arcade.js', 'leaderboard.js']) {
    const source = readFileSync(join(publishDir, 'js', file), 'utf8');
    for (const match of source.matchAll(boardPair)) listedBoards.add(match[1]);
  }
  const declaredBoards = new Set(catalogGames.flatMap((g) => g.boards ?? []));
  for (const game of catalogGames) {
    for (const key of game.boards ?? []) {
      if (!listedBoards.has(key)) {
        catalogProblems.push(`游戏 ${game.dir} 的榜单键 ${key} 没在 arcade.js / leaderboard.js 里注册`);
      }
    }
  }
  for (const key of listedBoards) {
    if (!declaredBoards.has(key)) {
      const dir = key.split(':')[0];
      catalogProblems.push(`榜单键 ${key} 出现在 arcade.js / leaderboard.js，但 games.json 里${catalogSet.has(dir) ? `游戏 ${dir} 没登记它` : `没有对应的游戏 ${dir}`}`);
    }
  }
  // 4.3 leaderboard.js 的 titles 键：每个游戏要有中文名，否则榜单标签是 undefined
  const lbSource = readFileSync(join(publishDir, 'js', 'leaderboard.js'), 'utf8');
  const titlesBlock = lbSource.match(/const titles = \{([\s\S]*?)\};/)?.[1] ?? '';
  const titleKeys = new Set([...titlesBlock.matchAll(/'?([a-z0-9]+)'?\s*:/g)].map((m) => m[1]));
  for (const dir of catalogDirs) {
    if (!titleKeys.has(dir)) {
      catalogProblems.push(`leaderboard.js 的 titles 缺少 ${dir}（榜单页会显示 undefined）`);
    }
  }
  for (const dir of titleKeys) {
    if (!catalogSet.has(dir)) {
      catalogProblems.push(`leaderboard.js 的 titles 里多了 ${dir}，它不在 games.json 里`);
    }
  }
}

if (catalogProblems.length) {
  failed = true;
  console.error(`\n游戏登记表检查失败：scripts/games.json 与实际登记有 ${catalogProblems.length} 处不一致`);
  for (const line of catalogProblems) console.error(`  ${line}`);
  console.error('\n处理方式：新增/改名/删游戏时，按 scripts/games.json 里的游戏条目一次同步');
  console.error('大厅卡片（site/index.html）、封面与图标（site/assets/arcade/）、榜单键（arcade.js、leaderboard.js）和 scripts/public-urls.json。');
}

if (failed) process.exit(1);

console.log(
  `发布目录检查通过：根目录无未登记条目；site/ 只有对外文件；公开 URL 清单一致（${manifest.games.length} 个游戏 + ${manifest.apps.length} 个子应用），目录命名合规；游戏登记表一致（${(catalog.games ?? []).length} 个游戏的卡片、封面、图标、榜单）`,
);
