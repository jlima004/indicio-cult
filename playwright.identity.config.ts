import { defineConfig } from '@playwright/test'
import base from './playwright.config'
if (process.env.PLAYWRIGHT_INTEGRATION !== '1' || process.env.IDENTITY_WEB_TEST !== '1')
  throw new Error('Requires isolated identity supervisor')
export default defineConfig({
  ...base,
  webServer: undefined,
  workers: 1,
  reporter: 'dot',
  retries: 0,
  use: { ...base.use, trace: 'off', video: 'off', screenshot: 'off' },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 960 } } },
  ],
})
