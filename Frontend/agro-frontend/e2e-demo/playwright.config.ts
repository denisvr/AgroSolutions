import { defineConfig } from '@playwright/test';

// Precisa só do build de demonstração (npm run build:demo): não há servidor nem banco.
export default defineConfig({
  testDir: '.',
  outputDir: './test-results',
  timeout: 60_000,
  forbidOnly: !!process.env['CI'],
  reporter: [['list']],
  webServer: {
    command: 'node server.mjs',
    url: 'http://127.0.0.1:4300/AgroSolutions/',
    reuseExistingServer: false,
  },
  use: {
    baseURL: 'http://127.0.0.1:4300/AgroSolutions/',
    // E2E_CHANNEL=msedge onde não houver Chrome.
    channel: process.env['E2E_CHANNEL'] || 'chrome',
    locale: 'pt-BR',
    trace: 'retain-on-failure',
  },
});
