import { FieldStatusResponse } from '../features/alerts/api/alerts.models';
import { alertText } from '../i18n/alert-text';
import { locale, t } from '../i18n/i18n';

// Estado de um talhão, igual no mapa e na tela do talhão. Sem Angular.

export type FieldState = 'critical' | 'warning' | 'noData' | 'normal' | 'unavailable';

/** O rótulo é lido na hora, para acompanhar o idioma. */
const info = (name: keyof ReturnType<typeof t>['states'], icon: string) => ({
  icon,
  get label() {
    return t().states[name];
  },
});

export const STATE_INFO: Record<FieldState, { label: string; icon: string }> = {
  critical: info('critical', 'pi pi-exclamation-circle'),
  warning: info('warning', 'pi pi-exclamation-triangle'),
  noData: info('noData', 'pi pi-question-circle'),
  normal: info('normal', 'pi pi-check-circle'),
  unavailable: info('unavailable', 'pi pi-ban'),
};

const severity = (name: 'critical' | 'warning' | 'info', icon: string, state: string) =>
  Object.assign(info(name, icon), { state });

const SEVERITIES: Record<string, { label: string; icon: string; state: string }> = {
  Critical: severity('critical', 'pi pi-exclamation-circle', 'critical'),
  Warning: severity('warning', 'pi pi-exclamation-triangle', 'warning'),
  Info: severity('info', 'pi pi-info-circle', 'nodata'),
};

/** Texto, ícone e cor da severidade de um alerta. */
export function severityOf(severity: string) {
  return SEVERITIES[severity] ?? SEVERITIES['Info'];
}

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export interface Position {
  lat: number;
  lng: number;
}

/** Um talhão que o Alerts ainda não conhece nunca teve leitura. */
export function stateOf(status: FieldStatusResponse | undefined, now: Date): FieldState {
  if (status?.status === 'Critical') return 'critical';
  // Qualquer alerta aberto pede atenção, mesmo sem leituras recentes.
  if (status && (status.status === 'Warning' || status.activeAlerts.length > 0)) return 'warning';

  if (isStale(status?.lastReadingAtUtc, now)) return 'noData';
  return isBelowLimit(status!) ? 'warning' : 'normal';
}

/** Uma frase curta dizendo por que o talhão está no estado de `stateOf`. */
export function reasonOf(status: FieldStatusResponse | undefined, now: Date): string {
  const [alert] = bySeverity(status?.activeAlerts ?? []);
  if (alert) return alertText(alert);
  const reasons = t().reasons;
  if (status?.status === 'Critical' || status?.status === 'Warning') return reasons.openAlert;

  const last = status?.lastReadingAtUtc;
  if (!last) return reasons.noReading;
  if (isStale(last, now)) return reasons.stale(timeAgo(last, now));
  if (isBelowLimit(status!)) return reasons.belowLimit;
  return status!.lastSoilMoisturePercent == null || status!.droughtLimitPercent == null
    ? reasons.noOpenAlert
    : reasons.aboveLimit;
}

function isStale(last: string | null | undefined, now: Date): boolean {
  return !last || now.getTime() - Date.parse(last) > STALE_AFTER_MS;
}

function isBelowLimit({ lastSoilMoisturePercent, droughtLimitPercent }: FieldStatusResponse) {
  return (
    lastSoilMoisturePercent != null &&
    droughtLimitPercent != null &&
    lastSoilMoisturePercent < droughtLimitPercent
  );
}

export function bySeverity<T extends { severity: string }>(alerts: T[]): T[] {
  const weight = (a: T) => (a.severity === 'Critical' ? 0 : 1);
  // A ordenação é estável: entre iguais, continua o mais recente primeiro.
  return [...alerts].sort((a, b) => weight(a) - weight(b));
}

export function positionOf(item: {
  latitude?: number | null;
  longitude?: number | null;
}): Position | null {
  return item.latitude != null && item.longitude != null
    ? { lat: item.latitude, lng: item.longitude }
    : null;
}

export function timeAgo(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  const time = t().time;
  if (minutes < 1) return time.now;
  if (minutes < 60) return time.minutesAgo(minutes);

  const hours = Math.floor(minutes / 60);
  return hours < 48 ? time.hoursAgo(hours) : time.daysAgo(Math.floor(hours / 24));
}

/** Número no idioma da tela, com no máximo uma casa decimal. */
export function numberText(value: number): string {
  return value.toLocaleString(locale(), { maximumFractionDigits: 1 });
}

export function percentText(value: number): string {
  return t().formats.percent(numberText(value));
}
