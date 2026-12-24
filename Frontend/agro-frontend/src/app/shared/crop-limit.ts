import { CropLimits } from '../features/rule-engine/api/rule-engine.models';
import { normalizeCrop, storedCrop } from '../i18n/crops';
import { t } from '../i18n/i18n';
import { percentText } from './field-state';

/** O limite de seca que o motor vai usar para a cultura digitada. */
export function cropLimitText(limits: CropLimits | null, crop: string): string | null {
  if (!limits || !crop.trim()) return null;

  // O nome que vai ser gravado, comparado como o motor compara.
  const wanted = normalizeCrop(storedCrop(crop));
  const found = limits.crops.find((c) => normalizeCrop(c.crop) === wanted);
  const texts = t().cropLimit;
  if (found) return texts.own(percentText(found.limitPercent));

  return limits.defaultLimitPercent == null
    ? texts.none
    : texts.general(percentText(limits.defaultLimitPercent));
}
