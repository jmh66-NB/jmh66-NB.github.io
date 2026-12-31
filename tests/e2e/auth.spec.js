const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { mockWeatherApis } = require('../support/helpers');
const { mockConfig, makePlace, createFakeApi } = require('../support/auth-mock');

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
  await expect(page.locator('#account-label')).not.toHaveText('登录');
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
  await expect(page.locator('#account-label')).not.toHaveText('登录');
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
  await expect(page.locator('#account-label')).not.toHaveText('登录');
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
  await expect(page.locator('#account-label')).not.toHaveText('登录');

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
  await expect(page.locator('#account-label')).not.toHaveText('登录');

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

test('密码显示切换；取消记住我后只在当前标签页保持登录并继续同步天气', async ({ page, context }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('remember@example.com', 'password123');
  fakeApi.seedFavorites(user, [makePlace('成都', 30.66667, 104.06667)]);
  await mockConfig(page, '/__test_api');
  await mockWeatherApis(page);
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');

  // 显示 / 隐藏密码
  await expect(page.locator('#auth-password')).toHaveAttribute('type', 'password');
  await page.fill('#auth-password', 'password123');
  await expect(page.locator('#toggle-auth-password')).toHaveText('显示');
  await page.click('#toggle-auth-password');
  await expect(page.locator('#auth-password')).toHaveAttribute('type', 'text');
  await expect(page.locator('#auth-password')).toHaveValue('password123');
  await expect(page.locator('#toggle-auth-password')).toHaveText('隐藏');
  await expect(page.locator('#toggle-auth-password')).toHaveAttribute('aria-label', '隐藏密码');
  await page.click('#toggle-auth-password');
  await expect(page.locator('#auth-password')).toHaveAttribute('type', 'password');
  await expect(page.locator('#toggle-auth-password')).toHaveAttribute('aria-label', '显示密码');

  // 记住我只在登录模式显示，默认勾选
  await expect(page.locator('#auth-remember-field')).toBeVisible();
  await expect(page.locator('#auth-remember')).toBeChecked();
  await expect(page.locator('#auth-forgot')).toBeVisible();
  await page.click('#auth-tab-register');
  await expect(page.locator('#auth-remember-field')).toBeHidden();
  await expect(page.locator('#auth-forgot')).toBeHidden();
  await page.click('#auth-tab-login');
  await expect(page.locator('#auth-remember-field')).toBeVisible();
  await expect(page.locator('#auth-forgot')).toBeVisible();

  // 取消记住我后登录
  await page.fill('#auth-email', user.email);
  await page.uncheck('#auth-remember');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).not.toHaveText('登录');
  expect(await page.evaluate(() => localStorage.getItem('weather-app:session'))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('weather-app:session'))).not.toBeNull();

  // 同一标签页刷新仍然登录
  await page.reload();
  await expect(page.locator('#account-label')).not.toHaveText('登录');

  // 同一标签页打开天气页：读取 sessionStorage 并继续云同步
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#favorites-bar')).toContainText('成都');
  expect(await page.evaluate(() => localStorage.getItem('weather-app:session'))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('weather-app:session'))).not.toBeNull();

  // 新标签页没有这次标签页专属的登录状态
  const secondPage = await context.newPage();
  await mockConfig(secondPage, '/__test_api');
  await secondPage.goto('/');
  await expect(secondPage.locator('#account-label')).toHaveText('登录');
  expect(await secondPage.evaluate(() => sessionStorage.getItem('weather-app:session'))).toBeNull();
  expect(await secondPage.evaluate(() => localStorage.getItem('weather-app:session'))).toBeNull();
  await secondPage.close();
});

test('忘记密码：从登录弹窗申请，重置页设置新密码后旧密码失效', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('forgot@example.com', 'password123');
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.click('#auth-forgot');

  await expect(page.locator('#auth-reset-view')).toBeVisible();
  await expect(page.locator('#auth-reset-email')).toHaveValue(user.email);
  await page.click('#auth-reset-submit');
  await expect(page.locator('#auth-reset-message')).toContainText('如果该邮箱已注册');
  await expect(page.locator('#auth-reset-submit')).toBeDisabled();
  await expect(page.locator('#auth-reset-submit')).toContainText('秒后可重发');

  const resetEmail = fakeApi.latestEmail(user.email, 'reset');
  expect(resetEmail).toBeTruthy();
  await page.click('#auth-reset-back');
  await expect(page.locator('#auth-form-view')).toBeVisible();
  await expect(page.locator('#auth-email')).toHaveValue(user.email);

  await page.goto(`/reset-password.html?token=${encodeURIComponent(resetEmail.token)}`);
  await expect(page.locator('#reset-form-view')).toBeVisible();

  // 重置页同样可以显示/隐藏密码
  await expect(page.locator('#reset-password')).toHaveAttribute('type', 'password');
  await page.click('#toggle-reset-password');
  await expect(page.locator('#reset-password')).toHaveAttribute('type', 'text');
  await page.click('#toggle-reset-password');
  await expect(page.locator('#reset-password')).toHaveAttribute('type', 'password');

  // 前端先拦下弱密码
  await page.fill('#reset-password', 'abcdefgh');
  await page.fill('#reset-password-confirm', 'abcdefgh');
  await page.click('#reset-submit');
  await expect(page.locator('#reset-error')).toContainText('至少包含一个字母和一个数字');

  await page.fill('#reset-password', 'ResetUi2026!');
  await page.fill('#reset-password-confirm', 'ResetUi2026!');
  await page.click('#reset-submit');
  await expect(page.locator('#reset-success')).toBeVisible();
  await expect(page.locator('#reset-success')).toContainText('密码已重置');
  expect(new URL(page.url()).search).toBe('');
  expect(fakeApi.state.users.get(user.email).password).toBe('ResetUi2026!');

  // 首页用旧密码失败、用新密码成功
  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-error')).toContainText('邮箱或密码错误');
  await page.fill('#auth-password', 'ResetUi2026!');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).not.toHaveText('登录');
});

test('重置密码页：无效或缺失令牌显示明确提示', async ({ page }) => {
  const fakeApi = createFakeApi();
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/reset-password.html?token=not-a-real-token');
  await page.fill('#reset-password', 'ResetUi2026!');
  await page.fill('#reset-password-confirm', 'ResetUi2026!');
  await page.click('#reset-submit');
  await expect(page.locator('#reset-token-error')).toBeVisible();
  await expect(page.locator('#reset-token-error-text')).toContainText('无效或已过期');
  await expect(page.locator('#reset-form-view')).toBeHidden();

  await page.goto('/reset-password.html');
  await expect(page.locator('#reset-token-error')).toBeVisible();
  await expect(page.locator('#reset-token-error-text')).toContainText('缺少必要参数');
});

test('我的账户可以修改昵称和池内头像，右上角同步展示，刷新后保持', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('profile@example.com', 'password123');
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();

  // 右上角显示头像与昵称，游客图标隐藏
  await expect(page.locator('#account-label')).toHaveText('profile');
  await expect(page.locator('#account-chip-avatar')).toBeVisible();
  await expect(page.locator('#account-chip-emoji')).toHaveText('p');
  await expect(page.locator('.account-guest-icon')).toBeHidden();

  await page.click('#account-btn');
  await expect(page.locator('#auth-user-view')).toBeVisible();
  await expect(page.locator('#auth-user-email')).toHaveText(user.email);
  await expect(page.locator('#account-avatar-emoji')).toHaveText('p');

  await page.click('#profile-toggle');
  await expect(page.locator('#profile-form')).toBeVisible();
  await expect(page.locator('#profile-display-name')).toHaveValue('profile');
  await expect(page.locator('#profile-avatar-url')).toHaveCount(0);
  await expect(page.locator('.avatar-pool-hint')).toContainText('不支持自定义图片');
  await page.fill('#profile-display-name', '深海小鱼');
  await page.locator('.avatar-preset[data-avatar="preset:fish"]').click();
  await expect(page.locator('.avatar-preset[data-avatar="preset:fish"]')).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await page.click('#profile-submit');

  await expect(page.locator('#toast')).toContainText('资料已保存');
  await expect(page.locator('#profile-form')).toBeHidden();
  await expect(page.locator('#auth-user-name')).toHaveText('深海小鱼');
  await expect(page.locator('#account-avatar-emoji')).toHaveText('🐟');
  await expect(page.locator('#account-label')).toHaveText('深海小鱼');
  await expect(page.locator('#account-chip-emoji')).toHaveText('🐟');
  expect(fakeApi.state.users.get('profile@example.com').displayName).toBe('深海小鱼');
  expect(fakeApi.state.users.get('profile@example.com').avatarUrl).toBe('preset:fish');

  // 刷新后通过 /auth/me 恢复昵称和头像，右上角同步
  await page.reload();
  await expect(page.locator('#account-label')).toHaveText('深海小鱼');
  await expect(page.locator('#account-chip-emoji')).toHaveText('🐟');
  await page.click('#account-btn');
  await expect(page.locator('#auth-user-name')).toHaveText('深海小鱼');
  await expect(page.locator('#account-avatar-emoji')).toHaveText('🐟');

  // 恢复默认头像
  await page.click('#profile-toggle');
  await page.click('#profile-avatar-clear');
  await expect(page.locator('.avatar-preset.is-selected')).toHaveCount(0);
  await page.click('#profile-submit');
  await expect(page.locator('#profile-form')).toBeHidden();
  expect(fakeApi.state.users.get('profile@example.com').avatarUrl).toBeNull();
  await expect(page.locator('#account-avatar-emoji')).toHaveText('深');
  await expect(page.locator('#account-chip-emoji')).toHaveText('深');
});

test('昵称敏感词命中时不发请求并给出提醒，正常昵称可保存', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('words@example.com', 'password123');
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();
  await page.click('#account-btn');
  await page.click('#profile-toggle');

  const profileCalls = () => fakeApi.state.calls.filter((call) => call.path === '/account/profile').length;
  const before = profileCalls();

  const blocked = ['傻逼', '傻*逼', 'ＦＵＣＫ', '色情', '杀人', '赌博', '僵尸'];
  for (const name of blocked) {
    await page.fill('#profile-display-name', name);
    await page.click('#profile-submit');
    await expect(page.locator('#profile-error')).toContainText('不适宜的词语');
    await expect(page.locator('#profile-form')).toBeVisible();
  }
  expect(profileCalls()).toBe(before);

  // 放宽后常见游戏昵称与英文词不再误伤
  const allowed = ['不死鸟', '鬼影', '秒杀', '血月', '刀塔', 'avatar', 'sbird', '德州', '麻将', '扑克', '爆头'];
  const falsePositives = await page.evaluate(
    (list) => list.filter((value) => window.SensitiveWords.findSensitiveWord(value)),
    allowed
  );
  expect(falsePositives).toEqual([]);

  await page.fill('#profile-display-name', '晴天玩家');
  await page.click('#profile-submit');
  await expect(page.locator('#profile-form')).toBeHidden();
  expect(profileCalls()).toBe(before + 1);
  expect(fakeApi.state.users.get('words@example.com').displayName).toBe('晴天玩家');
});

test('前后端敏感词规则与头像池白名单保持一致', async ({ page }) => {
  const backend = await import('../../server/lib/sensitive-words.mjs');
  const validation = await import('../../server/lib/validation.mjs');
  await mockConfig(page, '/__test_api');
  await page.goto('/');

  const samples = [
    '傻逼', '傻*逼', 'ＦＵＣＫ', '晴天玩家', '色情', '杀人', '赌博', '僵尸', '2024player',
    '不死鸟', '鬼影', '秒杀', '血月', '刀塔', 'avatar', 'sbird', '德州', '麻将', '扑克', '爆头',
  ];
  const front = await page.evaluate((list) => ({
    words: window.SensitiveWords.SENSITIVE_WORDS,
    keys: [...document.querySelectorAll('.avatar-preset')].map(
      (button) => button.dataset.avatar.slice('preset:'.length)
    ),
    checks: list.map((value) => [value, window.SensitiveWords.findSensitiveWord(value)]),
  }), samples);

  expect(front.words).toEqual(backend.SENSITIVE_WORDS);
  expect(front.keys).toEqual(validation.AVATAR_PRESETS);
  expect(front.checks).toEqual(samples.map((value) => [value, backend.findSensitiveWord(value)]));
});

test('我的账户可以申请更换邮箱，验证链接确认后新旧邮箱登录切换', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('oldbox@example.com', 'password123');
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();

  await page.click('#account-btn');
  await page.click('#email-toggle');
  await expect(page.locator('#email-form')).toBeVisible();

  // 新邮箱与当前邮箱相同，前端直接提示
  await page.fill('#email-new', 'oldbox@example.com');
  await page.fill('#email-current-password', 'password123');
  await page.click('#email-submit');
  await expect(page.locator('#email-error')).toContainText('不能与当前邮箱相同');
  expect(fakeApi.state.calls.some((call) => call.path === '/account/email')).toBe(false);

  // 密码错误由服务端拒绝
  await page.fill('#email-new', 'newbox@example.com');
  await page.fill('#email-current-password', 'wrong-password');
  await page.click('#email-submit');
  await expect(page.locator('#email-error')).toHaveText('当前密码不正确');

  await page.fill('#email-current-password', 'password123');
  await page.click('#email-submit');
  await expect(page.locator('#email-message')).toContainText('newbox@example.com');
  const changeEmail = fakeApi.latestEmail('newbox@example.com', 'email-change');
  expect(changeEmail).toBeTruthy();
  // 验证前旧邮箱仍可用、账号邮箱未变
  expect(fakeApi.state.users.has('oldbox@example.com')).toBe(true);

  // 无效的更换链接有明确提示
  await page.goto('/verify-email.html?type=email-change&token=not-a-real-token');
  await expect(page.locator('#verify-error-title')).toHaveText('更换邮箱失败');
  await expect(page.locator('#verify-error-text')).toContainText('无效或已过期');

  await page.goto(
    `/verify-email.html?type=email-change&token=${encodeURIComponent(changeEmail.token)}`
  );
  await expect(page.locator('#verify-success')).toBeVisible();
  await expect(page.locator('#verify-success-title')).toHaveText('邮箱更换成功');
  await expect(page.locator('#verify-success-text')).toContainText('newbox@example.com');
  expect(new URL(page.url()).search).toBe('');
  expect(fakeApi.state.users.has('oldbox@example.com')).toBe(false);
  expect(fakeApi.state.users.has('newbox@example.com')).toBe(true);
  expect(
    fakeApi.state.emails.some(
      (mail) => mail.type === 'email-changed' && mail.to === 'oldbox@example.com'
    )
  ).toBe(true);

  // 返回首页后会话仍有效，并刷新为新邮箱
  await page.goto('/');
  await expect(page.locator('#account-label')).not.toHaveText('登录');
  await page.click('#account-btn');
  await expect(page.locator('#auth-user-email')).toHaveText('newbox@example.com');
  await page.click('#auth-logout');
  await expect(page.locator('#account-label')).toHaveText('登录');

  // 旧邮箱无法登录，新邮箱 + 原密码可以登录
  await page.click('#account-btn');
  await page.fill('#auth-email', 'oldbox@example.com');
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-error')).toContainText('邮箱或密码错误');
  await page.fill('#auth-email', 'newbox@example.com');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).not.toHaveText('登录');
});

test('我的账户可以导出账号数据 JSON', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('export@example.com', 'password123', {
    displayName: '导出测试',
  });
  fakeApi.seedFavorites(user, [makePlace('成都', 30.66667, 104.06667)]);
  fakeApi.seedHistory(user, [makePlace('北京', 39.9042, 116.4074)]);
  await mockConfig(page, '/__test_api');
  await fakeApi.install(page);

  await page.goto('/');
  await page.click('#account-btn');
  await page.fill('#auth-email', user.email);
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();

  await page.click('#account-btn');
  const downloadPromise = page.waitForEvent('download');
  await page.click('#export-data');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^account-data-\d{8}\.json$/);
  const filePath = await download.path();
  const exported = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  expect(exported.exportedAt).toBeTruthy();
  expect(exported.account.email).toBe('export@example.com');
  expect(exported.account.displayName).toBe('导出测试');
  expect(exported.favorites.map((place) => place.name)).toEqual(['成都']);
  expect(exported.history.map((place) => place.name)).toEqual(['北京']);
  await expect(page.locator('#toast')).toContainText('数据已导出');
  await expect(page.locator('#export-data')).toBeEnabled();
});

test('注销账号需要密码和确认文字，成功后清除会话与数据且无法再登录', async ({ page }) => {
  const fakeApi = createFakeApi();
  const user = fakeApi.seedUser('goodbye@example.com', 'password123');
  fakeApi.seedFavorites(user, [makePlace('成都', 30.66667, 104.06667)]);
  fakeApi.seedHistory(user, [makePlace('成都', 30.66667, 104.06667)]);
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
  await page.click('#delete-toggle');
  await expect(page.locator('#delete-form')).toBeVisible();

  // 确认文字不对，前端拦截
  await page.fill('#delete-password', 'password123');
  await page.fill('#delete-confirm', '取消');
  await page.click('#delete-submit');
  await expect(page.locator('#delete-error')).toContainText('请输入「注销」');
  expect(
    fakeApi.state.calls.some((call) => call.method === 'DELETE' && call.path === '/account')
  ).toBe(false);

  // 密码错误，服务端拒绝
  await page.fill('#delete-confirm', '注销');
  await page.fill('#delete-password', 'wrong-password');
  await page.click('#delete-submit');
  await expect(page.locator('#delete-error')).toHaveText('密码不正确，无法注销账号');
  expect(fakeApi.state.users.has('goodbye@example.com')).toBe(true);

  // 正确填写后注销成功
  await page.fill('#delete-password', 'password123');
  await page.click('#delete-submit');
  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#account-label')).toHaveText('登录');
  await expect(page.locator('#toast')).toContainText('账号已注销');
  expect(await page.evaluate(() => localStorage.getItem('weather-app:session'))).toBeNull();
  expect(fakeApi.state.users.has('goodbye@example.com')).toBe(false);
  expect(fakeApi.state.sessions.size).toBe(0);
  expect(fakeApi.state.favorites.has(user.id)).toBe(false);
  expect(fakeApi.state.history.has(user.id)).toBe(false);

  // 旧账号无法再登录
  await page.click('#account-btn');
  await page.fill('#auth-email', 'goodbye@example.com');
  await page.fill('#auth-password', 'password123');
  await page.click('#auth-submit');
  await expect(page.locator('#auth-error')).toContainText('邮箱或密码错误');
});
