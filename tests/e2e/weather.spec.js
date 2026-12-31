const { test, expect } = require('@playwright/test');
const fixtures = require('../support/fixtures');
const { mockWeatherApis } = require('../support/helpers');

test.beforeEach(async ({ page }) => {
  await mockWeatherApis(page);
});

test('首页右上角天气按钮可以进入天气页，首屏渲染完整', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('我的小项目基地');

  const link = page.locator('#weather-btn');
  await expect(link).toHaveAttribute('href', './weather/');
  await link.click();

  await expect(page).toHaveURL(/\/weather\/$/);
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('.hero-temp .temp-unit')).toHaveText('°C');
  await expect(page.locator('.hero-desc')).toHaveText('大部晴朗');
  await expect(page.locator('.hour-item')).toHaveCount(24);
  await expect(page.locator('.day-row')).toHaveCount(7);
  await expect(page.locator('#hourly-chart svg')).toBeVisible();
  await expect(page.locator('#hourly-chart svg')).toHaveAttribute('aria-label', /未来24小时气温趋势/);
  await expect(page.locator('#hourly-chart .chart-bar')).not.toHaveCount(0);
  await expect(page.locator('#offline-banner')).toBeHidden();
});

test('天气页顶部返回按钮可以回到项目基地', async ({ page }) => {
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');

  const back = page.locator('.back-btn');
  await expect(back).toBeVisible();
  await expect(back).toHaveText('返回项目基地');
  await expect(back).toHaveAttribute('href', '../');
  await back.click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('h1')).toHaveText('我的小项目基地');
});

test('切换 °C/°F 时天气与图表同步更新', async ({ page }) => {
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#hourly-chart svg')).toBeVisible();

  const labelC = await page.locator('#hourly-chart svg').getAttribute('aria-label');
  expect(labelC).toContain('°C');

  await page.click('#unit-btn');

  await expect(page.locator('.temp-unit')).toHaveText('°F');
  await expect(page.locator('#unit-btn')).toHaveText('°F');
  await expect(page.locator('.hero-foot strong').first()).toHaveText(/°F$/);

  const labelF = await page.locator('#hourly-chart svg').getAttribute('aria-label');
  expect(labelF).toContain('°F');
  expect(labelF).not.toBe(labelC);
});

test('搜索联想、切换城市与最近查看持久化', async ({ page }) => {
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');

  await page.fill('#search-input', '成都');
  const suggestion = page.locator('#suggestions button.suggestion').first();
  await expect(suggestion).toBeVisible();
  await expect(suggestion).toContainText('成都');

  await suggestion.click();
  await expect(page.locator('.hero-name')).toHaveText('成都');
  await expect(page.locator('.hero-sub')).toHaveText('四川 · 中国');
  await expect(page.locator('#suggestions')).toBeHidden();
  await expect(page.locator('#history-bar')).toContainText('成都');

  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-app:history') || '[]'));
  expect(history[0].name).toBe('成都');

  await page.reload();
  await expect(page.locator('.hero-name')).toHaveText('成都');
  await expect(page.locator('#history-bar')).toContainText('成都');
  await expect(page.locator('.hour-item')).toHaveCount(24);
});

test('天气接口失败显示错误卡，重试后恢复', async ({ page }) => {
  let forecastCalls = 0;

  await page.route('https://api.open-meteo.com/**', (route) => {
    forecastCalls += 1;
    if (forecastCalls === 1) {
      return route.fulfill({ status: 500, json: { error: true } });
    }
    return route.fulfill({ json: fixtures.forecast });
  });

  await page.goto('/weather/');
  await expect(page.locator('#error-card')).toBeVisible();
  await expect(page.locator('#weather-content')).toBeHidden();
  await expect(page.locator('#error-message')).toContainText('500');

  await page.click('#retry-btn');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#weather-content')).toBeVisible();
  await expect(page.locator('#hourly-chart svg')).toBeVisible();
  expect(forecastCalls).toBeGreaterThanOrEqual(2);
});

test('移动端 375px 无横向溢出且图表自适应', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/weather/');
  await expect(page.locator('.hero-name')).toHaveText('北京');
  await expect(page.locator('#hourly-chart svg')).toBeVisible();

  await page.waitForFunction(() => {
    const svg = document.querySelector('#hourly-chart svg');
    const wrap = document.querySelector('#hourly-chart');
    if (!svg || !wrap) return false;
    return Math.abs(svg.getBoundingClientRect().width - wrap.clientWidth) < 2;
  });

  const metrics = await page.evaluate(() => {
    const svg = document.querySelector('#hourly-chart svg');
    const wrap = document.querySelector('#hourly-chart');
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      chartWidth: Math.round(svg.getBoundingClientRect().width),
      containerWidth: wrap.clientWidth,
    };
  });

  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
  expect(metrics.chartWidth).toBeGreaterThan(250);
  expect(Math.abs(metrics.chartWidth - metrics.containerWidth)).toBeLessThanOrEqual(2);
});
