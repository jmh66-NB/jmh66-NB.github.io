const { test, expect } = require('@playwright/test');
const { mockWeatherApis } = require('./helpers');
const { mockConfig, makePlace, createFakeApi } = require('./auth-mock');

test('未配置 API 时隐藏登录，游客收藏保存在本地', async ({ page }) => {
  await mockConfig(page, '');
  await mockWeatherApis(page);

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#account-btn')).toBeHidden();
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'false');

  await page.click('#favorite-btn');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#favorites-bar')).toBeVisible();
  await expect(page.locator('#favorites-bar')).toContainText('北京');

  const favorites = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:favorites') || '[]'));
  expect(favorites.map((item) => item.name)).toEqual(['北京']);

  await page.reload();
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#favorites-bar')).toContainText('北京');

  await page.click('#favorite-btn');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#favorites-bar')).toBeHidden();
});

test('游客收藏与历史在注册后合并，刷新保持登录并可退出', async ({ page }) => {
  const fakeApi = createFakeApi();
  await mockConfig(page, '/__test_api');
  await mockWeatherApis(page);
  await fakeApi.install(page);

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');

  await page.click('#favorite-btn');
  await expect(page.locator('#favorites-bar')).toContainText('北京');
  await expect(page.locator('#account-btn')).toBeVisible();

  await page.click('#account-btn');
  await expect(page.locator('#auth-dialog')).toBeVisible();
  await page.click('#auth-tab-register');
  await expect(page.locator('#auth-confirm-field')).toBeVisible();
  await page.fill('#auth-email', 'newuser@example.com');
  await page.fill('#auth-password', 'password123');
  await page.fill('#auth-confirm', 'password123');
  await page.click('#auth-submit');

  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('账户');
  await expect(page.locator('#favorites-bar')).toContainText('北京');

  const syncCall = fakeApi.state.calls.find((call) => call.method === 'POST' && call.path === '/sync');
  expect(syncCall).toBeTruthy();
  expect(syncCall.body.favorites.map((place) => place.name)).toContain('北京');
  expect(syncCall.body.history.map((place) => place.name)).toContain('北京');

  const session = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:session') || 'null'));
  expect(session.user.email).toBe('newuser@example.com');

  const guestFavorites = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:favorites') || '[]'));
  const guestHistory = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:history') || '[]'));
  expect(guestFavorites).toEqual([]);
  expect(guestHistory).toEqual([]);

  await page.reload();
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#account-label')).toHaveText('账户');
  await expect(page.locator('#favorites-bar')).toContainText('北京');

  await page.click('#account-btn');
  await expect(page.locator('#auth-user-view')).toBeVisible();
  await expect(page.locator('#auth-user-email')).toHaveText('newuser@example.com');
  await page.click('#auth-logout');

  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('登录');
  await expect(page.locator('#favorites-bar')).toBeHidden();
  const sessionAfterLogout = await page.evaluate(() => localStorage.getItem('weather-app:session'));
  expect(sessionAfterLogout).toBeNull();
});

test('登录已有账号读取云端数据，收藏和清空历史同步到后端', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('alice@example.com', 'password123');
  fakeApi.seedFavorites(user, [makePlace('成都', 30.66667, 104.06667)]);
  fakeApi.seedHistory(user, [makePlace('成都', 30.66667, 104.06667)]);

  await mockConfig(page, '/__test_api');
  await mockWeatherApis(page);
  await fakeApi.install(page);

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'false');

  await page.click('#account-btn');
  await expect(page.locator('#auth-dialog')).toBeVisible();
  await page.fill('#auth-email', 'alice@example.com');
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');

  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('账户');
  await expect(page.locator('#favorites-bar')).toContainText('成都');
  await expect(page.locator('#history-bar')).toContainText('成都');

  await page.click('#favorite-btn');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#favorites-bar')).toContainText('北京');

  const addCall = fakeApi.state.calls.find((call) => call.method === 'POST' && call.path === '/favorites');
  expect(addCall).toBeTruthy();
  expect(addCall.body.place.name).toBe('北京');

  const cityIndex = await page.locator('#favorites-bar .history-chip').evaluateAll((els) => {
    return els.findIndex((el) => el.textContent.trim() === '成都');
  });
  expect(cityIndex).toBeGreaterThanOrEqual(0);
  await page.locator('#favorites-bar .favorite-remove').nth(cityIndex).click();
  await expect(page.locator('#favorites-bar')).not.toContainText('成都');

  const deleteCall = fakeApi.state.calls.find((call) => call.method === 'DELETE' && call.path === '/favorites');
  expect(deleteCall).toBeTruthy();
  expect(deleteCall.body.cityKey).toContain('成都');

  await expect(page.locator('#history-bar [data-action="clear"]')).toBeVisible();
  await page.click('#history-bar [data-action="clear"]');
  await expect(page.locator('#history-bar')).toBeHidden();

  const clearHistoryCall = fakeApi.state.calls.find((call) => call.method === 'DELETE' && call.path === '/history');
  expect(clearHistoryCall).toBeTruthy();
});

test('云端收藏失败时回滚并提示', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('failure@example.com', 'password123');
  await mockConfig(page, '/__test_api');
  await mockWeatherApis(page);
  await fakeApi.install(page);

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');

  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#account-label')).toHaveText('账户');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'false');

  fakeApi.state.failNext = {
    method: 'POST',
    path: '/favorites',
    status: 500,
    code: 'TEST_FAILURE',
    message: '收藏同步失败',
  };

  await page.click('#favorite-btn');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#favorites-bar')).toBeHidden();
  await expect(page.locator('#toast')).toContainText('收藏同步失败');
});
