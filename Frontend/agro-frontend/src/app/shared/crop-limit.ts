import { CropLimits } from '../features/rule-engine/api/rule-engine.models';
import { percentText } from './field-state';

// A mesma comparação do CropDroughtLimits, no Alerts: sem acento, sem diferença de maiúsculas.
const normalize = (crop: string) =>
  crop.trim().toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');

/** Outros nomes que o motor aceita e que a API não lista. */
const ALIASES: Record<string, string> = { cana: 'cana-de-acucar', pasto: 'pastagem' };

/** O limite de seca que o motor vai usar para a cultura digitada. */
export function cropLimitText(limits: CropLimits | null, crop: string): string | null {
  if (!limits || !crop.trim()) return null;

  const wanted = ALIASES[normalize(crop)] ?? normalize(crop);
  const found = limits.crops.find((c) => normalize(c.crop) === wanted);
  if (found) return `Limite de seca: ${percentText(found.limitPercent)}`;

  return limits.defaultLimitPercent == null
    ? 'Cultura sem limite próprio.'
    : `Cultura sem limite próprio: usa ${percentText(limits.defaultLimitPercent)}`;
}
