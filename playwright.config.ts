import { defineConfig, devices } from '@playwright/test';

// Never run demo interactions against an unrelated local Vite server.
const demoPort = Number(process.env.BIDILENS_VISUAL_PORT ?? 14173);
if (!Number.isInteger(demoPort) || demoPort < 1 || demoPort > 65535) {
  throw new Error('BIDILENS_VISUAL_PORT must be a TCP port between 1 and 65535');
}
const demoOrigin = `http://127.0.0.1:${demoPort}`;

export default defineConfig({
  testDir: './tests/visual',
  use: { baseURL: demoOrigin },
  timeout: 30_000,
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.02
    }
  },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  webServer: {
    command: `pnpm --filter @bidilens/demo exec vite --host 127.0.0.1 --port ${demoPort} --strictPort`,
    url: demoOrigin,
    reuseExistingServer: false,
    timeout: 120_000
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } }
  ]
});
