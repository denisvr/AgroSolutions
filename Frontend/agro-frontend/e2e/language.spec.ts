import { expect, test } from '@playwright/test';

test.use({ locale: 'fr-FR' });

test('opens in the browser language and keeps the one chosen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Se connecter comme Ana' }).click();
  // O título da visão geral é a conclusão sobre as parcelas.
  const title = page.getByRole('heading', { level: 1, name: /parcelle|Tout va bien/ });
  await expect(title).toBeVisible();

  await page.getByRole('combobox', { name: 'Langue' }).selectOption('en');
  const english = page.getByRole('heading', { level: 1, name: /field|All good/ });
  await expect(english).toBeVisible();

  await page.reload();
  await expect(english).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
});
