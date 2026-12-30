const { test, expect } = require('@playwright/test');

test('首页可以进入鸡你太美，欢迎层和资源正常', async ({ page }) => {
  const externalRequests = [];
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  page.on('request', (request) => {
    if (request.url().startsWith('https://api.open-meteo.com/v1/forecast?') && new URL(page.url()).pathname === '/') return;
    if (!request.url().startsWith('http://127.0.0.1:8139/')) {
      externalRequests.push(request.url());
    }
  });

  await page.goto('/');
  const link = page.locator('a.card-link[href="./eatkun/"]');
  await expect(link).toContainText('进入游戏');
  await link.click();

  await expect(page).toHaveURL(/\/eatkun\/$/);
  await expect(page).toHaveTitle('鸡你太美');
  await expect(page.locator('#welcome')).toBeVisible();
  await expect(page.locator('#ready-btn')).toHaveText('开始鸡你太美');
  await expect(page.locator('.site-home')).toHaveAttribute('href', '../');
  await expect(page.locator('#GameLayerBG')).toBeVisible();

  await page.locator('#ready-btn').click();
  await expect(page.locator('#welcome')).toBeHidden();
  await expect(page.locator('#GameTimeLayer')).toContainText('TIME:20');
  expect(externalRequests).toEqual([]);
});

test('按下正确目标键可以得分并开始计时', async ({ page }) => {
  await page.goto('/eatkun/');
  await page.locator('#ready-btn').click();

  const firstCell = await page.evaluate(() => _gameBBList[0].cell + 1);
  await page.keyboard.press(String(firstCell));

  await expect.poll(async () => page.evaluate(() => _gameScore)).toBe(1);
  await expect.poll(async () => page.evaluate(() => _gameStart)).toBe(true);
});

test('20 秒时间到后展示结算层', async ({ page }) => {
  await page.goto('/eatkun/');
  await page.locator('#ready-btn').click();

  const firstCell = await page.evaluate(() => _gameBBList[0].cell + 1);
  await page.keyboard.press(String(firstCell));
  await expect.poll(async () => page.evaluate(() => _gameScore)).toBe(1);

  await page.evaluate(() => {
    _gameTimeNum = 1;
  });

  await expect(page.locator('#GameScoreLayer')).toBeVisible({ timeout: 6000 });
  await expect(page.locator('#GameScoreLayer-score')).toContainText('得分');
  await expect(page.locator('#GameScoreLayer')).toContainText('重来');
});
