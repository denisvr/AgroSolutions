import { Page, expect, test as base } from '@playwright/test';

const FEIJAO = 'e1a2b3c4-5555-4a6b-8c9d-01a2b3c4d202';
const NOTICE = 'Só uma demonstração: dados inventados e nenhum servidor por trás.';

/** Em todos os testes: nenhum pedido sai da máquina (o mapa é bloqueado) e o console fica limpo. */
const test = base.extend<{ guarded: void }>({
  guarded: [
    async ({ page }, use) => {
      const outside: string[] = [];
      const errors: string[] = [];
      await page.route('**/*', (route) => {
        const { hostname } = new URL(route.request().url());
        if (hostname === '127.0.0.1') return route.continue();
        // Uma imagem vazia no lugar dos quadros do mapa, para o bloqueio não virar erro.
        if (hostname.endsWith('.openstreetmap.org')) return route.fulfill({ body: '' });
        outside.push(route.request().url());
        return route.abort();
      });
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // Um endereço profundo chega com 404, como no GitHub Pages: é o único esperado.
        const deepLink =
          message.text().includes('status of 404') &&
          message.location().url.startsWith('http://127.0.0.1:4300/AgroSolutions/');
        if (message.type() === 'error' && !deepLink) errors.push(message.text());
      });

      await use();

      expect(outside).toEqual([]);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const notice = (page: Page) => page.getByRole('region', { name: 'Aviso de demonstração' });

test('every page shows the notice, without signing in', async ({ page }) => {
  for (const address of ['.', 'map', 'alerts', 'farms', 'rules', `fields/${FEIJAO}`, 'login']) {
    await page.goto(address);
    await expect(notice(page)).toContainText(NOTICE);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sair' })).toHaveCount(0);
  }
});

test('a simulated drought raises an alert that can be resolved', async ({ page }) => {
  await page.goto(`fields/${FEIJAO}`);
  await page.getByRole('button', { name: '24 horas' }).click();
  await page.getByRole('button', { name: 'Simular sensor' }).click();
  await expect(page.getByRole('menuitem', { name: 'Seca' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /clima real/ })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Seca' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Simular' }).click();

  await expect(page.getByText('Processando as leituras...')).toBeVisible();
  await expect(page.locator('.alerts-panel li', { hasText: 'Umidade do solo abaixo' })).toBeVisible(
    { timeout: 15_000 },
  );
  await expect(page.getByText('Fonte: valores inventados')).toBeVisible();

  await page.getByRole('link', { name: 'Ver alertas' }).click();
  const row = page.locator('li.alert', { hasText: 'Seca prolongada' });
  await row.getByRole('button', { name: /^Resolver/ }).click();
  await expect(page.getByRole('status')).toHaveText('Alerta resolvido: Seca prolongada.');
  await expect(row).toHaveCount(0);
});

test('a deep link loads again, and the sensor key is plainly fake', async ({ page }) => {
  await page.goto(`fields/${FEIJAO}?tab=leituras`);
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/AgroSolutions/fields/${FEIJAO}\\?tab=leituras$`));
  await expect(page.getByRole('heading', { level: 1, name: /Feij/ })).toBeVisible();
  await expect(notice(page)).toContainText(NOTICE);

  await page.getByRole('button', { name: 'Criar chave' }).click();
  await expect(page.getByLabel('Nova chave')).toHaveValue('demo-key-it-does-not-work');
});

test('on a phone, only the content scrolls, even with the details open', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('.');
  // São estes textos, ocultos na tela, que já criaram uma segunda rolagem.
  await page.locator('main .visually-hidden').first().waitFor({ state: 'attached' });
  await page.getByText('O que não é real aqui').click();
  await expect(page.getByText('fila RabbitMQ')).toBeVisible();
  const extra = () => document.documentElement.scrollHeight - window.innerHeight;
  expect(await page.evaluate(extra)).toBe(0);
});
