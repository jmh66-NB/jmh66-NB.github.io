const fixtures = require('./fixtures');

async function mockWeatherApis(page, overrides = {}) {
  const forecast = overrides.forecast || fixtures.forecast;
  const air = overrides.air || fixtures.air;

  await page.route('https://geocoding-api.open-meteo.com/**', (route) => {
    const url = new URL(route.request().url());
    const name = url.searchParams.get('name') || '';
    const results = name.includes('成都') ? [fixtures.geocodingChengdu] : [];
    return route.fulfill({ json: { results } });
  });

  await page.route('https://api.open-meteo.com/**', (route) => {
    return route.fulfill({ json: forecast });
  });

  await page.route('https://air-quality-api.open-meteo.com/**', (route) => {
    return route.fulfill({ json: air });
  });
}

async function unrouteWeatherApis(page) {
  await page.unroute('https://geocoding-api.open-meteo.com/**');
  await page.unroute('https://api.open-meteo.com/**');
  await page.unroute('https://air-quality-api.open-meteo.com/**');
}

module.exports = {
  mockWeatherApis,
  unrouteWeatherApis,
};
