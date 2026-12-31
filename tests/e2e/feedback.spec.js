const { test, expect } = require('@playwright/test');
const { mockConfig, createFakeApi } = require('../support/auth-mock');

const PLAYER = {
  id: 1,
  email: 'player@example.com',
  displayName: '玩家甲',
  avatarUrl: null,
};

test('意见箱：未登录时提示登录，并可跳转到登录弹窗', async ({ page }) => {
  await mockConfig(page, '/__test_api');
  await page.goto('/');

  const openBtn = page.getByRole('button', { name: '意见箱' });
  await expect(openBtn).toBeVisible();
  await openBtn.click();

  const dialog = page.locator('#feedback-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#fb-guest')).toBeVisible();
  await expect(page.locator('#fb-guest-text')).toContainText('登录后才能投递意见');
  await expect(page.locator('#fb-form')).toBeHidden();
  await expect(page.locator('#fb-submit')).toBeHidden();

  await page.locator('#fb-login').click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#auth-dialog')).toBeVisible();
});

test('意见箱：登录后可选择类型并提交，成功后展示回执并可再写一条', async ({ page }) => {
  await mockConfig(page, '/__test_api');
  const calls = [];
  await page.route('**/__test_api/auth/me', (route) => route.fulfill({ json: { user: PLAYER } }));
  await page.route('**/__test_api/feedback', async (route) => {
    calls.push({
      authorization: route.request().headers().authorization,
      body: route.request().postDataJSON(),
    });
    await route.fulfill({ json: { ok: true } });
  });
  await page.addInitScript((player) => {
    localStorage.setItem('weather-app:session', JSON.stringify({ token: 'mock-token-1', user: player }));
  }, PLAYER);
  await page.goto('/');

  await expect(page.locator('#account-label')).toHaveText('玩家甲');
  await page.getByRole('button', { name: '意见箱' }).click();
  await expect(page.locator('#fb-form')).toBeVisible();
  await expect(page.locator('#fb-guest')).toBeHidden();
  await expect(page.locator('#fb-who')).toHaveText('玩家甲');

  // 空内容不会发出请求
  await page.locator('#fb-submit').click();
  await expect(page.locator('#fb-error')).toBeVisible();
  await expect(page.locator('#fb-error')).toContainText('请先写下你的意见内容');
  expect(calls.length).toBe(0);

  await page.selectOption('#fb-category', '体验问题');
  await page.fill('#fb-content', '希望增加更多双人小游戏，排行榜也可以按好友筛选。');
  await expect(page.locator('#fb-count')).toHaveText('24 / 600');
  await page.locator('#fb-submit').click();

  await expect(page.locator('#fb-done')).toBeVisible();
  await expect(page.locator('#fb-done')).toContainText('意见已送到站长邮箱');
  await expect(page.locator('#fb-form')).toBeHidden();
  expect(calls.length).toBe(1);
  expect(calls[0].authorization).toBe('Bearer mock-token-1');
  expect(calls[0].body).toEqual({
    category: '体验问题',
    content: '希望增加更多双人小游戏，排行榜也可以按好友筛选。',
  });

  await page.locator('#fb-again').click();
  await expect(page.locator('#fb-form')).toBeVisible();
  await expect(page.locator('#fb-content')).toHaveValue('');
  await expect(page.locator('#fb-count')).toHaveText('0 / 600');
});

test('意见箱：未登录时点“登录后投递”，登录成功会自动回到意见箱表单', async ({ page }) => {
  const fakeApi = createFakeApi();
  await mockConfig(page, '/__test_api');
  fakeApi.seedUser('player@example.com', 'password123', { displayName: '玩家甲' });
  await fakeApi.install(page);
  await page.route('**/__test_api/feedback', (route) => route.fulfill({ json: { ok: true } }));
  await page.goto('/');

  await page.getByRole('button', { name: '意见箱' }).click();
  await page.locator('#fb-login').click();
  await expect(page.locator('#auth-dialog')).toBeVisible();

  await page.fill('#auth-email', 'player@example.com');
  await page.fill('#auth-password', 'password123');
  await page.locator('#auth-submit').click();

  await expect(page.locator('#auth-dialog')).toBeHidden();
  await expect(page.locator('#feedback-dialog')).toBeVisible();
  await expect(page.locator('#fb-form')).toBeVisible();
  await expect(page.locator('#fb-who')).toHaveText('玩家甲');
});

test('意见箱：发送失败时提示错误并保留已填写内容', async ({ page }) => {
  await mockConfig(page, '/__test_api');
  await page.route('**/__test_api/auth/me', (route) => route.fulfill({ json: { user: PLAYER } }));
  await page.route('**/__test_api/feedback', (route) => route.fulfill({
    status: 503,
    json: { error: { code: 'FEEDBACK_SEND_FAILED', message: '意见发送失败，请稍后再试' } },
  }));
  await page.addInitScript((player) => {
    localStorage.setItem('weather-app:session', JSON.stringify({ token: 'mock-token-2', user: player }));
  }, PLAYER);
  await page.goto('/');

  await page.getByRole('button', { name: '意见箱' }).click();
  await page.fill('#fb-content', '这是一条会发送失败的意见');
  await page.locator('#fb-submit').click();

  await expect(page.locator('#fb-error')).toBeVisible();
  await expect(page.locator('#fb-error')).toContainText('意见发送失败，请稍后再试');
  await expect(page.locator('#fb-form')).toBeVisible();
  await expect(page.locator('#fb-content')).toHaveValue('这是一条会发送失败的意见');
  await expect(page.locator('#fb-submit')).toBeEnabled();
  await expect(page.locator('#fb-submit')).toHaveText('发送给站长');
});
