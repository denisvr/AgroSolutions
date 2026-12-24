import { LANGUAGES, t } from './i18n';

// A cultura é texto livre, e o motor compara nomes em português. Aqui, um nome conhecido é mostrado
// no idioma da tela e gravado em português; qualquer outro texto fica como foi digitado.

type Crop = keyof ReturnType<typeof t>['crops'];

/** A mesma comparação do CropDroughtLimits, no Alerts: sem acento, sem diferença de maiúsculas. */
export const normalizeCrop = (crop: string) =>
  crop
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '');

const names = (crop: Crop) => Object.values(LANGUAGES).map((l) => l.messages.crops[crop]);
const KEYS = Object.keys(LANGUAGES.pt.messages.crops) as Crop[];

/** Outros nomes que o motor aceita; e outros que se digitam em cada idioma. */
const ENGINE_ALIASES: Record<string, Crop> = { cana: 'cana', pasto: 'pastagem' };
const TYPED_ALIASES: Record<string, Crop> = {
  ...ENGINE_ALIASES,
  soy: 'soja',
  soybeans: 'soja',
  soya: 'soja',
  maize: 'milho',
};

const find = (crop: string, aliases: Record<string, Crop>, namesOf: (crop: Crop) => string[]) => {
  const wanted = normalizeCrop(crop);
  return (
    aliases[wanted] ?? KEYS.find((key) => namesOf(key).some((n) => normalizeCrop(n) === wanted))
  );
};

/** O nome no idioma da tela, só para o que o motor reconhece: o resto aparece como está. */
export function cropName(crop: string): string {
  const key = find(crop, ENGINE_ALIASES, (k) => [LANGUAGES.pt.messages.crops[k]]);
  return key ? t().crops[key] : crop;
}

/** O que gravar para o que foi digitado, em qualquer dos quatro idiomas. */
export function storedCrop(typed: string): string {
  const key = find(typed, TYPED_ALIASES, names);
  return key ? LANGUAGES.pt.messages.crops[key] : typed.trim();
}
