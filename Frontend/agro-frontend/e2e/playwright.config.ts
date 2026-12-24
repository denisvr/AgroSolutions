import { defineConfig } from '@playwright/test';

// Precisa do sistema do compose.yaml no ar. Nenhum navegador é baixado: usa o instalado.
export default defineConfig({
  testDir: '.',
  outputDir: './test-results',
  timeout: 120_000,
  // O teste substitui as leituras de um talhão: um de cada vez.
  workers: 1,
  forbidOnly: !!process.env['CI'],
  reporter: [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4200',
    // E2E_CHANNEL=msedge onde não houver Chrome.
    channel: process.env['E2E_CHANNEL'] || 'chrome',
    locale: 'pt-BR',
    trace: 'retain-on-failure',
  },
});
