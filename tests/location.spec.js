const { test, expect } = require('@playwright/test');
const { mockWeatherApis } = require('./helpers');

const reverseLocation = {
  latitude: 30.67,
  longitude: 104.07,
  city: '成都市',
  locality: '青羊区',
  principalSubdivision: '四川省',
  countryName: '中华人民共和国',
  lookupSource: 'ip geolocation',
};

test('浏览器定位成功时显示城市并加入最近查看', async ({ page, context }) => {
  await mockWeatherApis(page);
  await page.route('https://api.bigdatacloud.net/data/reverse-geocode-client**', (route) => {
    return route.fulfill({ json: reverseLocation });
  });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 30.66667, longitude: 104.06667 });

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');

  await page.click('#locate-btn');

  await expect(page.locator('.hero-name')).toHaveText('成都市');
  await expect(page.locator('#history-bar')).toContainText('成都市');
});

test('浏览器没有定位权限时直接使用网络位置兜底', async ({ page }) => {
  await mockWeatherApis(page);
  await page.route('https://api.bigdatacloud.net/data/reverse-geocode-client**', (route) => {
    return route.fulfill({ json: reverseLocation });
  });
  await page.addInitScript(() => {
    window.__nativeGeolocationCalled = false;
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      configurable: true,
      value: (success, error) => {
        window.__nativeGeolocationCalled = true;
        setTimeout(() => error({ code: 1, message: 'User denied Geolocation' }), 0);
      },
    });
  });

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');

  await page.click('#locate-btn');

  await expect(page.locator('.hero-name')).toHaveText('成都市');
  await expect(page.locator('#toast')).toContainText('网络位置（城市级）');
  await expect(page.locator('#history-bar')).toContainText('成都市');
  expect(await page.evaluate(() => window.__nativeGeolocationCalled)).toBe(false);
});

test('浏览器已授权但原生定位失败时仍用网络位置兜底', async ({ page, context }) => {
  await mockWeatherApis(page);
  await page.route('https://api.bigdatacloud.net/data/reverse-geocode-client**', (route) => {
    return route.fulfill({ json: reverseLocation });
  });
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      configurable: true,
      value: (success, error) => {
        setTimeout(() => error({ code: 2, message: 'Position unavailable' }), 0);
      },
    });
  });

  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');

  await page.click('#locate-btn');

  await expect(page.locator('.hero-name')).toHaveText('成都市');
  await expect(page.locator('#toast')).toContainText('网络位置（城市级）');
});
