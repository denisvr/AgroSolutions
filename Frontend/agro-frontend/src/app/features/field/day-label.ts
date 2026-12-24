/** "2026-12-23" vira "23/12". É uma data de calendário: convertê-la em Date mudaria o dia conforme o fuso. */
export function formatDayLabel(date: string): string {
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}
