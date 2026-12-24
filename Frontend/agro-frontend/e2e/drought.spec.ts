import { Page, expect, test } from '@playwright/test';

/** Talhão de soja da Ana nos dados de exemplo. */
const FIELD = 'Talhão 01 - Soja';

const signIn = async (page: Page, user: 'Ana' | 'Bruno') => {
  await page.goto('/');
  await page.getByRole('button', { name: `Entrar como ${user}` }).click();
  // Depois de entrar, o Dashboard abre um talhão, ou o mapa se não há leituras.
  await expect(page).toHaveURL(/\/(map|fields\/[^/]+)$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
};

/** O botão de confirmar do diálogo aberto. */
const confirm = (page: Page, label: string) =>
  page.getByRole('alertdialog').getByRole('button', { name: label, exact: true }).click();

/** Uma execução interrompida pode ter deixado alertas abertos, que passariam pelo novo. */
const resolveLeftovers = async (page: Page, fieldId: string) => {
  await page.goto(`/alerts?fieldId=${fieldId}`);
  const none = page.getByText('Nenhum alerta aberto.');
  await expect(none.or(page.locator('li.alert')).first()).toBeVisible();

  if (await none.isHidden()) {
    await page.getByRole('button', { name: 'Resolver todos' }).click();
    await confirm(page, 'Resolver');
    await expect(none).toBeVisible();
  }
};

test('a simulated drought raises an alert that only its owner can see and resolve', async ({
  page,
  browser,
}) => {
  await signIn(page, 'Ana');
  await page.goto('/map');

  const list = page.getByRole('list', { name: /Talhões, do que mais precisa de atenção/ });
  await list.getByRole('button', { name: FIELD }).click();
  await list.getByRole('link', { name: `Ver talhão ${FIELD}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: FIELD })).toBeVisible();
  const fieldId = new URL(page.url()).pathname.split('/').pop()!;

  await resolveLeftovers(page, fieldId);
  await page.goto(`/fields/${fieldId}`);

  // Em 24 horas, a última leitura é a que completa a regra: nada mais chega depois do alerta.
  await page.getByRole('button', { name: '24 horas' }).click();
  await page.getByRole('button', { name: 'Simular sensor' }).click();
  await page.getByRole('menuitem', { name: 'Seca' }).click();
  await confirm(page, 'Simular');

  const drought = page.locator('.alerts-panel li', { hasText: 'Umidade do solo abaixo' });
  await expect(async () => {
    if (!(await drought.isVisible())) {
      await page.getByRole('button', { name: 'Atualizar' }).click();
    }
    await expect(drought).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });

  // O menu volta ao Dashboard do último talhão aberto.
  await page.getByRole('link', { name: 'Ver alertas' }).click();
  await expect(page).toHaveURL(`/alerts?fieldId=${fieldId}`);
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL(`/fields/${fieldId}`);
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

test('a farm and a field placed on the map show on the map until the farm is deleted', async ({
  page,
}) => {
  // Nomes próprios de cada execução: uma interrompida não atrapalha a seguinte.
  const stamp = Date.now();
  const farm = `Fazenda de teste ${stamp}`;
  const field = `Talhão de teste ${stamp}`;
  const dialog = page.getByRole('dialog');
  const pick = async () => {
    await dialog.getByRole('region', { name: 'Mapa para escolher o local' }).click();
    await expect(dialog.getByLabel('Latitude')).not.toHaveValue('');
    await expect(dialog.getByLabel('Longitude')).not.toHaveValue('');
  };

  await signIn(page, 'Ana');
  await page.goto('/farms');

  await page.getByRole('button', { name: 'Nova fazenda' }).click();
  await dialog.getByLabel('Nome').fill(farm);
  await pick();
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: `Novo talhão em ${farm}` }).click();
  await dialog.getByLabel('Nome').fill(field);
  await dialog.getByLabel('Cultura').fill('Soja');
  await expect(dialog.getByText('Limite de seca: 50%')).toBeVisible();
  await pick();
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(dialog).toBeHidden();

  await page.goto('/map');
  const list = page.getByRole('list', { name: /Talhões, do que mais precisa de atenção/ });
  await expect(list.getByRole('link', { name: `Ver talhão ${field}` })).toBeVisible();

  await page.goto('/farms');
  await page.getByRole('button', { name: `Excluir fazenda ${farm}` }).click();
  await confirm(page, 'Excluir');
  // Só recarrega depois de o servidor responder, para não interromper a exclusão.
  await expect(page.getByText('Fazenda excluída.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Nova fazenda' })).toBeVisible();
  await expect(page.getByRole('heading', { name: farm })).toHaveCount(0);

  await page.goto('/map');
  await expect(list).toBeVisible();
  await expect(list.getByText(field)).toHaveCount(0);
});
