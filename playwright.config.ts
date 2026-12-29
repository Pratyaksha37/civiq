import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'retain-on-failure',
    launchOptions: {
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'pnpm exec tsx scripts/e2e-server.ts',
      url: 'http://127.0.0.1:4100/api/v1/health/live',
      timeout: 180_000,
    },
    {
      command: 'pnpm exec tsx scripts/start-web.ts',
      url: 'http://127.0.0.1:3100',
      env: { API_BASE_URL: 'http://127.0.0.1:4100', PORT: '3100' },
    },
  ],
});
