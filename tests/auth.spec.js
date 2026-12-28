const { test, expect } = require('@playwright/test');
const { mockWeatherApis } = require('./helpers');
const { mockConfig, makePlace, createFakeApi } = require('./auth-mock');

test('未配置 API 时首页隐藏登录，天气页没有登录入口，游客收藏保存在本地', async ({ page }) => {
  await mockConfig(page, '');
  await mockWeatherApis(page);

  await page.goto('/');
  await expect(page.locator('#account-btn')).toBeHidden();
  await expect(page.locator('#weather-btn')).toHaveAttribute('href', './weather/');

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#account-btn')).toHaveCount(0);
  await expect(page.locator('#auth-dialog')).toHaveCount(0);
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

test('游客收藏与历史在首页注册并验证邮箱后合并，刷新保持登录并可退出', async ({ page }) => {
  const fakeApi = createFakeApi();
  await mockConfig(page, '/__test_api');
  await mockWeatherApis(page);
  await fakeApi.install(page);

  // 先在天气页以游客身份收藏并产生最近查看
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await page.click('#favorite-btn');
  await expect(page.locator('#favorites-bar')).toContainText('北京');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:history') || '[]').length)).toBeGreaterThan(0);

  // 登录/注册入口在主站首页
  await page.goto('/');
  await expect(page.locator('#account-btn')).toBeVisible();
  await page.click('#account-btn');
  await expect(page.locator('#auth-dialog')).toBeVisible();
  await page.click('#auth-tab-register');
  await expect(page.locator('#auth-confirm-field')).toBeVisible();
  await expect(page.locator('#auth-password-hint')).toBeVisible();
  await page.fill('#auth-email', 'newuser@example.com');
  await page.fill('#auth-password', 'password123');
  await page.fill('#auth-confirm', 'password123');
  await page.click('#auth-submit');

  await expect(page.locator('#auth-verify-view')).toBeVisible();
  await expect(page.locator('#auth-verify-email')).toHaveText('newuser@example.com');
  await expect(page.locator('#auth-verify-message')).toContainText('验证邮件已发送');
  await expect(page.locator('#auth-dialog')).toBeVisible();
  await expect(page.locator('#account-label')).toHaveText('登录');

  const email = fakeApi.latestEmail('newuser@example.com');
  expect(email).toBeTruthy();
  const sessionBeforeVerify = await page.evaluate(() => localStorage.getItem('weather-app:session'));
  expect(sessionBeforeVerify).toBeNull();
  expect(
    fakeApi.state.calls.find((call) => call.method === 'POST' && call.path === '/sync')
  ).toBeUndefined();

  // 验证页在站点根目录
  await page.goto(`/verify-email.html?token=${encodeURIComponent(email.token)}`);
  await expect(page.locator('#verify-success')).toBeVisible();
  await expect(page.locator('#verify-success-text')).toContainText('返回首页登录');
  expect(new URL(page.url()).search).toBe('');

  await page.goto('/');
  await page.click('#account-btn');
  await expect(page.locator('#auth-dialog')).toBeVisible();
  await page.fill('#auth-email', 'newuser@example.com');
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');

  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('账户');
  // 首页登录自身不合并天气数据
  expect(
    fakeApi.state.calls.some((call) => call.method === 'POST' && call.path === '/sync')
  ).toBe(false);

  // 打开天气页时静默识别登录状态，并补做游客数据合并
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorites-bar')).toContainText('北京');
  await expect(page.locator('#account-btn')).toHaveCount(0);
  await expect(page.locator('#auth-dialog')).toHaveCount(0);
  await expect
    .poll(() => fakeApi.state.calls.filter((call) => call.method === 'POST' && call.path === '/sync').length)
    .toBeGreaterThan(0);

  const syncCall = fakeApi.state.calls.find((call) => call.method === 'POST' && call.path === '/sync');
  expect(syncCall.body.favorites.map((place) => place.name)).toContain('北京');
  expect(syncCall.body.history.map((place) => place.name)).toContain('北京');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('weather-app:favorites')))
    .toBe('[]');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('weather-app:history')))
    .toBe('[]');

  const session = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:session') || 'null'));
  expect(session.user.email).toBe('newuser@example.com');

  await page.reload();
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorites-bar')).toContainText('北京');

  // 回到首页仍保持登录，可在首页退出
  await page.goto('/');
  await expect(page.locator('#account-label')).toHaveText('账户');
  await page.click('#account-btn');
  await expect(page.locator('#auth-user-view')).toBeVisible();
  await expect(page.locator('#auth-user-email')).toHaveText('newuser@example.com');
  await page.click('#auth-logout');

  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('登录');
  const sessionAfterLogout = await page.evaluate(() => localStorage.getItem('weather-app:session'));
  expect(sessionAfterLogout).toBeNull();

  // 退出后天气页回到游客状态；之前合并掉的游客收藏不会重新出现
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorites-bar')).toBeHidden();
});

test('注册前端校验新密码规则，弱密码不会发送注册请求', async ({ page }) => {
  const fakeApi = createFakeApi();
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.click('#auth-tab-register');

  await page.fill('#auth-email', 'weak@example.com');
  await page.fill('#auth-password', 'abcdefgh');
  await page.fill('#auth-confirm', 'abcdefgh');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-error')).toContainText('至少包含一个字母和一个数字');
  await expect(page.locator('#auth-verify-view')).toBeHidden();
  expect(fakeApi.state.calls.some((call) => call.path === '/auth/register')).toBe(false);

  await page.fill('#auth-password', '12345678');
  await page.fill('#auth-confirm', '12345678');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-error')).toContainText('至少包含一个字母和一个数字');
  expect(fakeApi.state.calls.some((call) => call.path === '/auth/register')).toBe(false);
});

test('未验证账号登录后提示验证并可重发，无效验证链接有明确提示', async ({ page }) => {
  const fakeApi = createFakeApi();
  fakeApi.seedUser('pending@example.com', 'password123', { verified: false });
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', 'pending@example.com');
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');

  await expect(page.locator('#auth-verify-view')).toBeVisible();
  await expect(page.locator('#auth-verify-email')).toHaveText('pending@example.com');
  await expect(page.locator('#auth-verify-message')).toContainText('还没有完成验证');
  await expect(page.locator('#account-label')).toHaveText('登录');
  expect(fakeApi.latestEmail('pending@example.com')).toBeNull();

  await page.click('#auth-resend');
  await expect(page.locator('#auth-verify-message')).toContainText('如果该邮箱尚未验证');
  expect(fakeApi.latestEmail('pending@example.com')).toBeTruthy();
  await expect(page.locator('#auth-resend')).toBeDisabled();
  await expect(page.locator('#auth-resend')).toContainText('秒后可重发');

  await page.click('#auth-back-login');
  await expect(page.locator('#auth-form-view')).toBeVisible();
  await expect(page.locator('#auth-verify-view')).toBeHidden();
  await expect(page.locator('#auth-email')).toHaveValue('pending@example.com');

  await page.goto('/verify-email.html?token=not-a-real-token');
  await expect(page.locator('#verify-error')).toBeVisible();
  await expect(page.locator('#verify-error-text')).toContainText('验证链接无效或已过期');

  await page.goto('/verify-email.html');
  await expect(page.locator('#verify-error')).toBeVisible();
  await expect(page.locator('#verify-error-text')).toContainText('缺少必要参数');
});

test('账户内修改密码：错误提示在表单内显示，成功后旧密码无法登录', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('changepw@example.com', 'password123');
  fakeApi.state.sessions.set('other-device-token', user.id);
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();

  await page.click('#account-btn');
  await expect(page.locator('#auth-user-view')).toBeVisible();
  await page.click('#auth-password-toggle');
  await expect(page.locator('#auth-password-form')).toBeVisible();

  await page.fill('#auth-current-password', 'wrong-password');
  await page.fill('#auth-new-password', 'Weather2026!');
  await page.fill('#auth-new-password-confirm', 'Weather2026!');
  await page.click('#auth-password-submit');
  await expect(page.locator('#auth-password-error')).toHaveText('当前密码不正确');
  await expect(page.locator('#auth-password-form')).toBeVisible();

  await page.fill('#auth-current-password', 'password123');
  await page.fill('#auth-new-password', 'Weather2026!');
  await page.fill('#auth-new-password-confirm', 'Weather2026!');
  await page.click('#auth-password-submit');
  await expect(page.locator('#toast')).toContainText('密码已修改，其他设备已退出登录');
  await expect(page.locator('#auth-password-form')).toBeHidden();
  expect(fakeApi.state.users.get('changepw@example.com').password).toBe('Weather2026!');
  expect(fakeApi.state.sessions.has('other-device-token')).toBe(false);
  const session = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:session') || 'null'));
  expect(session).toBeTruthy();
  expect(fakeApi.state.sessions.has(session.token)).toBe(true);

  await page.click('#auth-logout');
  await expect(page.locator('#account-label')).toHaveText('登录');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-error')).toContainText('邮箱或密码错误');

  await page.fill('#auth-password', 'Weather2026!');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('账户');
});

test('首页登录后打开天气页会静默识别账号，收藏和清空历史同步到后端', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('alice@example.com', 'password123');
  fakeApi.seedFavorites(user, [makePlace('成都', 30.66667, 104.06667)]);
  fakeApi.seedHistory(user, [makePlace('成都', 30.66667, 104.06667)]);

  await mockConfig(page, '/__test_api');
  await mockWeatherApis(page);
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', 'alice@example.com');
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('账户');

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorites-bar')).toContainText('成都');
  await expect(page.locator('#history-bar')).toContainText('成都');
  await expect(page.locator('#favorite-btn')).toHaveAttribute('aria-pressed', 'false');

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
  // 种子收藏用于确认天气页已完成会话恢复，再测试收藏失败回滚
  fakeApi.seedFavorites(user, [makePlace('成都', 30.66667, 104.06667)]);
  await mockConfig(page, '/__test_api');
  await mockWeatherApis(page);
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#account-label')).toHaveText('账户');

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorites-bar')).toContainText('成都');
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
  await expect(page.locator('#favorites-bar')).not.toContainText('北京');
  await expect(page.locator('#toast')).toContainText('收藏同步失败');
});
