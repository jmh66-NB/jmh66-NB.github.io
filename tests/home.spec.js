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

test('大厅跟随知天气的城市、温度单位及天气，预览期间保留实况并可直达推荐游戏', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addInitScript(() => {
    localStorage.setItem('weather-app:last-place', JSON.stringify({ name: '成都', latitude: 30.67, longitude: 104.07 }));
    localStorage.setItem('weather-app:unit', '"F"');
  });
  await page.route('https://api.open-meteo.com/**', route => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('latitude')).toBe('30.67');
    expect(params.get('longitude')).toBe('104.07');
    return route.fulfill({ json: { current: { weather_code: 61, is_day: 0, temperature_2m: 10 } } });
  });
  await page.goto('/');
  const status = page.locator('#conditions-text');
  await expect(status).toHaveText('成都 · 雨 50°F');
  await expect(page.locator('html')).toHaveAttribute('data-weather', 'rain');
  for (const style of ['snow', 'night', 'cloud', 'storm', 'sun', 'auto']) {
    await page.getByLabel('大厅天气风格').selectOption(style);
    await expect(page.locator('html')).toHaveAttribute('data-weather', style === 'auto' ? 'rain' : style);
    await page.locator('.hero-art').evaluate(img => img.decode());
    await expect(status).toHaveText('成都 · 雨 50°F');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
  const pick = page.getByRole('link', { name: '站长推荐，进入星蚀领域' });
  await expect(pick).toContainText('站长推荐');
  await pick.click();
  await expect(page).toHaveURL(/\/starfall\/$/);
  await expect(page.locator('#home h1')).toHaveText('星蚀领域');
});

test('大厅使用知天气的新鲜缓存，过期后断网仍可玩，恢复网络后重新取天气', async ({ page }) => {
  let available = false;
  let calls = 0;
  await page.route('https://api.open-meteo.com/**', route => {
    calls++;
    return available ? route.fulfill({ json: { current: { weather_code: 0, is_day: 0, temperature_2m: 8 } } }) : route.abort();
  });
  await page.goto('/404.html');
  await page.evaluate(() => localStorage.setItem('weather-app:forecast-cache', JSON.stringify({
    '北京|39.91|116.40': { savedAt: Date.now(), forecast: { current: { weather_code: 73, is_day: 1, temperature_2m: -1 } } },
  })));
  await page.goto('/');
  await expect(page.locator('#conditions-text')).toHaveText('北京 · 雪 -1°C');
  expect(calls).toBe(0);
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('weather-app:forecast-cache'));
    data['北京|39.91|116.40'].savedAt -= 3600000;
    localStorage.setItem('weather-app:forecast-cache', JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator('#conditions-text')).toContainText('天气暂不可用');
  await expect(page.locator('#surprise')).toBeEnabled();
  available = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('html')).toHaveAttribute('data-weather', 'night');
  await expect(page.locator('#conditions-text')).toHaveText('北京 · 晴 8°C');
});
