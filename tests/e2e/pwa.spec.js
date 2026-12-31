const { test, expect } = require('@playwright/test');
const fixtures = require('../support/fixtures');
const { mockWeatherApis, unrouteWeatherApis } = require('../support/helpers');

test.use({ serviceWorkers: 'allow' });

async function waitForServiceWorker(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

test('manifest 与 service worker 正常，断网可显示缓存天气', async ({ page, context }) => {
  await mockWeatherApis(page);
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#hourly-chart svg')).toBeVisible();

  // manifest 与图标
  const manifestResponse = await page.request.get('http://127.0.0.1:8139/weather/manifest.webmanifest');
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.name).toContain('知天气');
  expect(manifest.start_url).toBe('./');
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

  for (const icon of manifest.icons) {
    const iconUrl = new URL(icon.src, manifestResponse.url()).toString();
    const response = await page.request.get(iconUrl);
    expect(response.ok(), `icon ${icon.src}`).toBeTruthy();
  }

  // Service Worker 已激活并缓存应用外壳
  await waitForServiceWorker(page);
  const swState = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    return {
      scope: registration.scope,
      active: Boolean(registration.active),
      caches: keys,
    };
  });
  expect(swState.scope).toMatch(/\/weather\/$/);
  expect(swState.active).toBeTruthy();
  expect(swState.caches.some((name) => /^weather-shell-v\d+$/.test(name))).toBeTruthy();

  // 断网：接口请求全部失败，但应用外壳 + localStorage 缓存仍能渲染
  await unrouteWeatherApis(page);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#weather-content')).toBeVisible();
  await expect(page.locator('#offline-banner')).toBeVisible();
  await expect(page.locator('#offline-text')).toContainText('离线模式');
  await expect(page.locator('.hour-item')).toHaveCount(24);
  await expect(page.locator('#hourly-chart svg')).toBeVisible();

  // 恢复网络后自动刷新：用不同的模拟温度确认请求走的是测试 mock
  const refreshed = JSON.parse(JSON.stringify(fixtures.forecast));
  refreshed.current.temperature_2m = 30;
  refreshed.current.weather_code = 0;
  await mockWeatherApis(page, { forecast: refreshed });
  await context.setOffline(false);

  await expect(page.locator('#offline-banner')).toBeHidden({ timeout: 20000 });
  await expect(page.locator('.temp-value')).toHaveText('30');
  await expect(page.locator('.hero-desc')).toHaveText('晴');
});

test('无缓存时离线显示错误卡，恢复网络后可重试', async ({ page, context }) => {
  await mockWeatherApis(page);
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await waitForServiceWorker(page);

  await page.evaluate(() => {
    localStorage.removeItem('weather-app:forecast-cache');
    localStorage.removeItem('weather-app:last-place');
    localStorage.removeItem('weather-app:history');
  });

  await unrouteWeatherApis(page);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.locator('#error-card')).toBeVisible();
  await expect(page.locator('#weather-content')).toBeHidden();
  await expect(page.locator('#error-message')).toContainText('网络');

  const refreshed = JSON.parse(JSON.stringify(fixtures.forecast));
  refreshed.current.temperature_2m = 30;
  refreshed.current.weather_code = 0;
  await mockWeatherApis(page, { forecast: refreshed });
  await context.setOffline(false);

  await page.click('#retry-btn');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('.temp-value')).toHaveText('30');
  await expect(page.locator('#weather-content')).toBeVisible();
  await expect(page.locator('#offline-banner')).toBeHidden();
});
