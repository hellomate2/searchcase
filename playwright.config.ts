import { defineConfig } from '@playwright/test';

// End-to-end tests against the production build (npm run e2e builds first).
// Uses the system Chrome; set CHROME to point elsewhere.
const PORT = 4319;
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: {
    // The modeler lives at /app/; the landing page is at the root.
    baseURL: 'http://localhost:' + PORT + '/app/',
    // Existing flows exercise every input, so tests start in Pro mode (new visitors start in Simple).
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:' + PORT, localStorage: [{ name: 'searchcase:pro', value: 'true' }, { name: 'searchcase:pipeline', value: '[]' }, { name: 'searchcase:tour-done', value: 'true' }] }] },
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
    actionTimeout: 10_000,
    launchOptions: { executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] },
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: { command: 'npx vite preview --port ' + PORT + ' --strictPort --bypass-lock', url: 'http://localhost:' + PORT + '/', reuseExistingServer: false, timeout: 30_000 },
});
