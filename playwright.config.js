const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 45000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:8139',
    locale: 'zh-CN',
    trace: 'on-first-retry',
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [{
    command: 'npx http-server site -p 8139 -c-1',
    url: 'http://127.0.0.1:8139/',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  }, {
    command: 'node scripts/dev/gomoku-demo.mjs',
    url: 'http://127.0.0.1:8140/gomoku/',
    reuseExistingServer: !process.env.CI,
    timeout: 15000,
  }],
});
