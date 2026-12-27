import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests', workers: 1,
  use: { baseURL: 'http://127.0.0.1:5196', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', channel: process.env.CHROME_CHANNEL } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: {
    command: 'vite preview --outDir standalone --host 127.0.0.1 --port 5196 --strictPort',
    url: 'http://127.0.0.1:5196',
  },
});
