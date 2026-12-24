// @ts-ignore: só o teste lê arquivos, e o projeto não tem os tipos do Node.
import { readFileSync, readdirSync } from 'node:fs';

/** Letras acentuadas fora de comentários são texto em português que não passou pelos dicionários. */
const ACCENTED = /[À-ÖØ-öø-ÿ]/;

const withoutComments = (source: string) =>
  source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    // "//" de um endereço vem depois de ":" ou de aspas.
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

it('keeps display text only in src/app/i18n', () => {
  const files = (readdirSync('src', { recursive: true }) as string[])
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.(ts|html)$/.test(f) && !/\.spec\.ts$|^app\/i18n\/|^app\/api\//.test(f));
  expect(files).toContain('app/app.ts');

  const found = files.flatMap((file) =>
    withoutComments(readFileSync(`src/${file}`, 'utf8') as string)
      .split('\n')
      .filter((line) => ACCENTED.test(line))
      .map((line) => `${file}: ${line.trim()}`),
  );

  expect(found).toEqual([]);
});
