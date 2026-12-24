import { Page, expect, test } from '@playwright/test';

/** Talhão de soja da Ana nos dados de exemplo. */
const FIELD = 'Talhão 01 - Soja';

const signIn = async (page: Page, user: 'Ana' | 'Bruno') => {
  await page.goto('/');
  await page.getByRole('button', { name: `Entrar como ${user}` }).click();
  await expect(page.getByRole('heading', { name: 'Seus talhões' })).toBeVisible();
};

/** Uma execução interrompida pode ter deixado alertas abertos, que passariam pelo novo. */
const resolveLeftovers = async (page: Page, fieldId: string) => {
  await page.goto(`/alerts?fieldId=${fieldId}`);
  const none = page.getByText('Nenhum alerta aberto.');
  await expect(none.or(page.locator('li.alert')).first()).toBeVisible();

  if (await none.isHidden()) {
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Resolver todos' }).click();
    await expect(none).toBeVisible();
  }
};

test('a simulated drought raises an alert that only its owner can see and resolve', async ({
  page,
  browser,
}) => {
  await signIn(page, 'Ana');

  const list = page.getByRole('list', { name: /Talhões, do que mais precisa de atenção/ });
  await list.getByRole('button', { name: FIELD }).click();
  await list.getByRole('link', { name: `Ver talhão ${FIELD}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: FIELD })).toBeVisible();
  const fieldId = new URL(page.url()).pathname.split('/').pop()!;

  await resolveLeftovers(page, fieldId);
  await page.goto(`/fields/${fieldId}`);

  // Em 24 horas, a última leitura é a que completa a regra: nada mais chega depois do alerta.
  await page.getByRole('button', { name: '24 horas' }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Simular' }).click();
  await page.getByRole('menuitem', { name: 'Seca' }).click();

  const drought = page.locator('.alerts-panel li', { hasText: 'Umidade do solo abaixo' });
  await expect(async () => {
    if (!(await drought.isVisible())) {
      await page.getByRole('button', { name: 'Atualizar' }).click();
    }
    await expect(drought).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });

  await page.getByRole('link', { name: 'Ver alertas' }).click();
  await expect(page).toHaveURL(`/alerts?fieldId=${fieldId}`);
  await expect(page.getByRole('combobox', { name: 'Talhão' })).toHaveValue(fieldId);

  const row = page.locator('li.alert', { hasText: 'Seca prolongada' });
  await row.getByRole('button', { name: /^Resolver/ }).click();
  await expect(page.getByRole('status')).toHaveText('Alerta resolvido: Seca prolongada.');
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Alertas abertos' })).toBeFocused();

  await page.getByRole('button', { name: 'Resolvidos' }).click();
  await expect(row).toContainText('Resolvido em');

  const bruno = await browser.newContext();
  const other = await bruno.newPage();
  await signIn(other, 'Bruno');
  for (const address of [`/fields/${fieldId}`, `/alerts?fieldId=${fieldId}`]) {
    await other.goto(address);
    await expect(other.getByRole('heading', { name: 'Talhão não encontrado' })).toBeVisible();
  }
  await bruno.close();
});
