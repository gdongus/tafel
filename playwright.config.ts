import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 800 },
    trace: 'off',
  },
  projects: [
    { name: 'chromium', testIgnore: /(mobile|webkit)\.spec/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // Touch-Geräte: iPhone-Profil (Größe, Pixeldichte, Touch) und Android-Profil, beide in Chromium.
    { name: 'iphone', testMatch: /mobile\.spec/, testIgnore: /webkit\.spec/, use: { ...devices['iPhone 13'], browserName: 'chromium', defaultBrowserType: 'chromium' } },
    { name: 'android', testMatch: /mobile\.spec/, testIgnore: /webkit\.spec/, use: { ...devices['Pixel 7'] } },
    // WebKit-Kurzlauf (Desktop Safari): nur Start, Notiz, HTML-Export und Lizenzen (webkit.spec.ts).
    { name: 'webkit', testMatch: /webkit\.spec/, use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
