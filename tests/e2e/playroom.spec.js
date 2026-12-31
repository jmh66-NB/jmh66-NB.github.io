const {test,expect} = require('@playwright/test');

test('小屏游戏页无横向溢出，主要游戏区在单项榜前面', async ({page}) => {
  await page.route('**/api/games/leaderboard*', r => r.fulfill({json:{entries:[]}}));
  await page.setViewportSize({width:320,height:640});
  for (const game of ['snake','sokoban','tictactoe','chess','minesweeper','2048','memory','planes','gomoku']) {
    await page.goto('/'+game+'/');
    const field = page.locator(game === 'gomoku' ? '#board' : '.play-field');
    await expect(field).toBeVisible();
    const rect = await field.boundingBox();
    expect(rect.x,game).toBeGreaterThanOrEqual(0);
    expect(rect.x+rect.width,game).toBeLessThanOrEqual(321);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth),game).toBeLessThanOrEqual(321);
    if (game !== 'gomoku') {
      expect((await page.locator('#game-hud').boundingBox()).y).toBeGreaterThan(rect.y+rect.height);
    }
  }
});

test('扫雷切换插旗、拔旗和翻开，高级棋盘可滚动到两端', async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  await page.goto('/minesweeper/');
  await page.click('#g-flag');
  const corner = page.locator('#g-board .game-cell').first();
  await corner.click();
  await expect(page.locator('#g-mines')).toHaveText('9');
  await corner.click();
  await expect(page.locator('#g-mines')).toHaveText('10');
  await page.click('#g-flag');
  await corner.click();
  await expect(corner).toHaveClass(/is-open/);
  await page.click('[data-board="minesweeper:hard"]');
  await expect(page.locator('#g-diff')).toHaveText('高级');
  await expect(corner).toBeInViewport();
  const last = page.locator('#g-board .game-cell').nth(29);
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
});

test('单项榜保留直达链接、难度和关卡，账号榜不可用时仍可查看星客积分', async ({page}) => {
  await page.route('**/api/games/leaderboard*', r => {
    const query = new URL(r.request().url()).searchParams;
    if (query.get('scope') === 'total') return r.abort();
    const sokoban = query.get('board') === 'sokoban:total';
    return r.fulfill({json:{
      metric: sokoban ? 'score' : 'time',
      entries:[{rank:1,displayName:'玩家',value:sokoban?211016:2105,jimihuaPoints:100}],
    }});
  });
  await page.route('**/api/arcade', r => r.fulfill({json:{
    totals:[{userId:'device-2',displayName:'星客测试',totalPoints:80,boardCount:1}],
    boards:{'gomoku:easy':{metric:'moves',entries:[]}},
  }}));
  await page.setViewportSize({width:360,height:780});
  await page.goto('/leaderboard.html?board=huangtuanzi:hard#boards');
  await expect(page.locator('#lb-warning')).toContainText('账号榜暂不可用');
  await expect(page.locator('#lb-total-table')).toContainText('星客测试');
  await expect(page.locator('#selection')).toContainText('奶龙干饭记 · 困难');
  await page.click('[data-game="sokoban"]');
  await page.click('[data-board="sokoban:total"]');
  await expect(page.locator('#selection')).toHaveText('推箱子');
  await expect(page.locator('#lb-board-table')).toContainText('16 关 · 211 分');
  await expect(page.locator('#play')).toHaveAttribute('href','./sokoban/');
  await page.reload();
  await expect(page.locator('[data-board="sokoban:total"]')).toHaveAttribute('aria-pressed','true');
  await page.click('[data-game="gomoku"]');
  await expect(page.locator('[data-board="gomoku:online"]')).toHaveCount(0);
  await expect(page.locator('#play')).toHaveAttribute('href','./gomoku/');
  await expect(page.locator('#lb-board-table')).toContainText('还没有人上榜');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
});
