import { FieldStatusResponse } from '../features/alerts/api/alerts.models';

// Estado de um talhão, igual no mapa e na tela do talhão. Sem Angular.

export type FieldState = 'critical' | 'warning' | 'noData' | 'normal' | 'unavailable';

export const STATE_INFO: Record<FieldState, { label: string; icon: string }> = {
  critical: { label: 'Crítico', icon: 'pi pi-exclamation-circle' },
  warning: { label: 'Atenção', icon: 'pi pi-exclamation-triangle' },
  noData: { label: 'Sem dados', icon: 'pi pi-question-circle' },
  normal: { label: 'Normal', icon: 'pi pi-check-circle' },
  unavailable: { label: 'Estado indisponível', icon: 'pi pi-ban' },
};

const SEVERITIES: Record<string, { label: string; icon: string; state: string }> = {
  Critical: { label: 'Crítico', icon: 'pi pi-exclamation-circle', state: 'critical' },
  Warning: { label: 'Atenção', icon: 'pi pi-exclamation-triangle', state: 'warning' },
  Info: { label: 'Informativo', icon: 'pi pi-info-circle', state: 'nodata' },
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
  if (alert) return alert.message;
  if (status?.status === 'Critical' || status?.status === 'Warning') return 'Há um alerta aberto.';

  const last = status?.lastReadingAtUtc;
  if (!last) return 'Nenhuma leitura recebida.';
  if (isStale(last, now)) return `Sem leituras ${timeAgo(last, now)}.`;
  if (isBelowLimit(status!)) return 'Umidade abaixo do limite, ainda sem alerta.';
  return status!.lastSoilMoisturePercent == null || status!.droughtLimitPercent == null
    ? 'Nenhum alerta aberto.'
    : 'Umidade acima do limite.';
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
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `há ${hours} h` : `há ${Math.floor(hours / 24)} dias`;
}

/** Número em pt-BR, com no máximo uma casa decimal. */
export function numberText(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

export function percentText(value: number): string {
  return `${numberText(value)}%`;
}

export function moistureText(moisture: number | null, limit: number | null): string | null {
  if (moisture === null) return null;

  return limit === null
    ? percentText(moisture)
    : `${percentText(moisture)} · limite ${percentText(limit)}`;
}
