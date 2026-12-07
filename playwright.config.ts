import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests',
  use: { baseURL: origin, browserName: 'chromium', reducedMotion: 'reduce' },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --ignore-lock',
    url: origin,
    reuseExistingServer: !process.env.CI,
  },
  workers: 2,
});
