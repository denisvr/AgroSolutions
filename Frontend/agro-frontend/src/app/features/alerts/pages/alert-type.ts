import { t } from '../../../i18n/i18n';

/** Nomes dos valores de AlertType, no Alerts. */
export function alertTypeName(type: string): string {
  const names: Record<string, string> = t().alertTypes;
  return names[type] ?? type;
}
