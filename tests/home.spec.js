const { test, expect } = require('@playwright/test');
const { mockConfig } = require('./auth-mock');

test('首页是十二个游戏位的游戏站，右上角有天气入口和账号入口', async ({ page }) => {
  await mockConfig(page, '/__test_api');
  await page.goto('/');

  await expect(page.locator('h1')).toHaveText('我的小项目基地');
  await expect(page.locator('.game-slot')).toHaveCount(12);
  await expect(page.locator('.game-slot:not(.game-placeholder)')).toHaveCount(12);
  await expect(page.locator('.game-placeholder')).toHaveCount(0);
  await expect(page.locator('#game-grid a.card-link[href="./gomoku/"]')).toBeVisible();
  await expect(page.locator('#game-grid a.card-link[href="./eatkun/"]')).toBeVisible();
  await expect(page.locator('#game-grid a.card-link')).toHaveCount(12);
  await expect(page.locator('#game-grid a.card-link[href="./weather/"]')).toHaveCount(0);
  await expect(page.locator('#game-grid')).not.toContainText('知天气');
  await expect(page.locator('.game-placeholder a')).toHaveCount(0);

  await expect(page.locator('#weather-btn')).toBeVisible();
  await expect(page.locator('#weather-btn')).toHaveAttribute('href', './weather/');
  await expect(page.locator('#account-btn')).toBeVisible();
  await expect(page.locator('.header-actions > :last-child')).toHaveAttribute('id', 'weather-btn');
});

test('首页十二宫格在手机宽度下不横向溢出', async ({ page }) => {
  await mockConfig(page, '/__test_api');
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');

  await expect(page.locator('.game-slot')).toHaveCount(12);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
});

test('封面正确加载，分类和随机开玩使用同一个游戏集合', async ({ page }) => {
  await page.goto('/');
  const covers = page.locator('.game-cover');
  await expect(covers).toHaveCount(12);
  await covers.evaluateAll(images => Promise.all(images.map(image => {
    image.loading = 'eager';
    return image.decode();
  })));

  const visible = page.locator('.game-slot:visible');
  for (const [name, count] of [['动作街机', 5], ['休闲益智', 4], ['全部', 12], ['棋类对战', 3]]) {
    const button = page.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(visible).toHaveCount(count);
    await expect(visible.locator('.board-link')).toHaveCount(count);
  }
  await page.getByRole('button', { name: '随机开玩' }).click();
  await expect(page).toHaveURL(/\/(gomoku|tictactoe|chess)\/$/);
});

test('手机上从主图直达双人五子棋大厅，仍能切回人机', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/');
  await page.getByRole('link', { name: '双人五子棋' }).click();
  await expect(page.locator('#lobby')).toBeVisible();
  await page.locator('#local-mode').click();
  await expect(page.locator('#board')).toBeVisible();
});
