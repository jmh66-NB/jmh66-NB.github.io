const { test, expect } = require('@playwright/test');

const GAMES = [
  ['snake', '贪吃蛇'], ['tetris', '俄罗斯方块'], ['2048', '2048'],
  ['memory', '数字记忆'], ['minesweeper', '扫雷'], ['tictactoe', '井字棋'],
  ['planes', '飞机大战'], ['sokoban', '推箱子'], ['chess', '中国象棋'],
];

test('首页展示 12 款游戏、12 个游戏位与鸡米花总榜入口', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#game-grid .game-slot')).toHaveCount(12);
  await expect(page.locator('#game-grid .game-placeholder')).toHaveCount(0);
  await expect(page.locator('#game-grid a[href="./starfall/"]')).toBeVisible();
  await expect(page.locator('.hero-stats')).toContainText('12');
  await expect(page.getByRole('link', { name: /鸡米花总榜/ })).toBeVisible();
  for (const [key] of GAMES) {
    await expect(page.locator(`#game-grid a[href="./${key}/"]`)).toBeVisible();
  }
});

for (const [key, title] of GAMES) {
  test(`${title}：页面可打开、共享栏正常、游客显示登录上榜标签`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/${key}/`);
    await expect(page.locator('#game-topbar h1')).toHaveText(title);
    const logo = page.locator('img.game-title-icon');
    await expect(logo).toHaveAttribute('src', `../assets/arcade/icons/${key}.png`);
    await logo.evaluate(image => image.decode());
    await expect(page.locator('#game-hud')).toContainText('鸡米花分');
    await expect(page.locator('#game-guest-tip')).toBeVisible();
    await expect(page.locator('#game-login-tag')).toBeVisible();
    await expect(page.locator('#game-stage')).not.toBeEmpty();
    await page.waitForTimeout(300);
    expect(errors, `页面错误：${errors.join('; ')}`).toEqual([]);
  });
}

test('2048：方向键可移动、可撤销，游客记录仅写入 sessionStorage', async ({ page }) => {
  const writes = [];
  await page.route('**/api/games/result', (route) => { writes.push(route.request().postData()); route.abort(); });
  await page.goto('/2048/');
  await expect(page.locator('#g-board .g2048-cell')).toHaveCount(16);
  await expect(page.locator('#g-board .g2048-tile')).toHaveCount(2);
  const firstTile = page.locator('#g-board .g2048-tile').first();
  expect(await firstTile.evaluate((el) => el.style.getPropertyValue('--r'))).not.toBe('');
  expect(await firstTile.evaluate((el) => getComputedStyle(el).transitionDuration)).not.toBe('0s');
  for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(180);
  }
  await expect(page.locator('#g-undo')).toBeEnabled();
  const beforeUndo = await page.locator('#g-tiles').innerHTML();
  await page.click('#g-undo');
  await expect(page.locator('#g-undo')).toBeDisabled();
  expect(await page.locator('#g-tiles').innerHTML()).not.toBe(beforeUndo);
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith('game-guest:')))).toBe(true);
});

test('2048：残局挑战有 3 关并显示步数目标', async ({ page }) => {
  await page.goto('/2048/');
  await page.click('#g-tab-puzzle');
  await expect(page.locator('.g2048-pz-item')).toHaveCount(3);
  await page.locator('.g2048-pz-item .g2048-btn').first().click();
  await expect(page.locator('#g-sub')).toContainText('目标 合成 256');
  await expect(page.locator('#g-board .g2048-tile')).toHaveCount(15);
  await expect(page.locator('#g-new')).toHaveText('重来');
});

test('井字棋：玩家落子后 AI 会应手', async ({ page }) => {
  await page.goto('/tictactoe/');
  await expect(page.locator('#g-board .game-cell')).toHaveCount(9);
  await page.locator('#g-board .game-cell').nth(4).click();
  await expect(page.locator('#g-board')).toContainText('O');
});

test('扫雷：可切换初中高三个难度并首次点击安全展开', async ({ page }) => {
  await page.goto('/minesweeper/');
  await expect(page.locator('.game-board-tab')).toHaveCount(3);
  await page.locator('#g-board .game-cell').first().click();
  await expect(page.locator('#g-msg')).not.toContainText('踩到雷');
  await page.locator('.game-board-tab[data-board="minesweeper:hard"]').click();
  await expect(page.locator('#g-diff')).toHaveText('高级');
});

test('推箱子：10 关可选，可移动与撤销且有滑动过渡', async ({ page }) => {
  await page.goto('/sokoban/');
  await expect(page.locator('.game-board-tab')).toHaveCount(10);
  await expect(page.locator('#g-levels [data-level]')).toHaveCount(10);
  await expect(page.locator('#g-board .sokoban-player')).toHaveCount(1);
  await expect(page.locator('#g-board .sokoban-box').first()).toHaveCSS('transition-property', 'transform');
  const player = page.locator('#g-board .sokoban-player');
  const beforeTransform = await player.evaluate((el) => el.style.transform);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#g-moves')).toHaveText('1');
  expect(await player.evaluate((el) => el.style.transform)).not.toBe(beforeTransform);
  await page.click('#g-undo');
  await expect(page.locator('#g-moves')).toHaveText('0');
  expect(await player.evaluate((el) => el.style.transform)).toBe(beforeTransform);
});

test('象棋：红方走子后 AI 应手，棋盘恢复轮到红方', async ({ page }) => {
  await page.goto('/chess/');
  await expect(page.locator('#g-board .game-cell')).toHaveCount(90);
  await page.locator('#g-board [data-r="6"][data-c="4"]').click();
  await page.locator('#g-board [data-r="5"][data-c="4"]').click();
  await expect(page.locator('#g-turn')).toContainText('轮到你', { timeout: 10000 });
});

test('鸡米花总榜：游客可查看并看到登录上榜标签', async ({ page }) => {
  await page.route('**/api/games/leaderboard*', (route) => {
    const url = new URL(route.request().url());
    const body = url.searchParams.get('scope') === 'total'
      ? { pointsTable: [100, 80], entries: [] }
      : { boardKey: 'snake', label: '贪吃蛇 · 经典', metric: 'score', entries: [] };
    void route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route('**/api/arcade',r=>r.fulfill({json:{boards:{},totals:[]}}));
  await page.goto('/leaderboard.html');
  await expect(page.locator('h1')).toHaveText('鸡米花总榜');
  await expect(page.locator('#lb-login-tag')).toBeVisible();
  await expect(page.locator('#lb-board-tabs [data-board]')).toHaveCount(29);
  await expect(page.locator('#lb-total-table')).toContainText('还没有人上榜');
});
