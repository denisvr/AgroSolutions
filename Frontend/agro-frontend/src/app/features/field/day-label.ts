import { t } from '../../i18n/i18n';

/** "2026-12-23" vira "23/12" (ou "12/23"). É uma data de calendário: convertê-la em Date mudaria o dia conforme o fuso. */
export function formatDayLabel(date: string): string {
  const [, month, day] = date.split('-');
  return t().formats.dayMonth(day, month);
}
