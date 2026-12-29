const { test, expect } = require('@playwright/test');
const { mockConfig } = require('./auth-mock');

test('首页是十二个游戏位的游戏站，右上角有天气入口和账号入口', async ({ page }) => {
  await mockConfig(page, '/__test_api');
  await page.goto('/');

  await expect(page.locator('h1')).toHaveText('我的小项目基地');
  await expect(page.locator('.game-slot')).toHaveCount(12);
  await expect(page.locator('.game-slot:not(.game-placeholder)')).toHaveCount(11);
  await expect(page.locator('.game-placeholder')).toHaveCount(1);
  await expect(page.locator('#game-grid a.card-link[href="./gomoku/"]')).toBeVisible();
  await expect(page.locator('#game-grid a.card-link[href="./eatkun/"]')).toBeVisible();
  await expect(page.locator('#game-grid a.card-link')).toHaveCount(11);
  await expect(page.locator('#game-grid a.card-link[href="./weather/"]')).toHaveCount(0);
  await expect(page.locator('#game-grid')).not.toContainText('知天气');
  await expect(page.locator('.game-placeholder a')).toHaveCount(0);
  await expect(page.locator('.game-placeholder').first()).toHaveAttribute('aria-disabled', 'true');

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
