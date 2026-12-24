import { FarmWithFieldsResponse } from '../farm/api/farm.models';
import { ActiveAlertItem, FieldStatusResponse } from '../alerts/api/alerts.models';

// Regras da tela do mapa, sem Angular e sem Leaflet.

export type FieldState = 'critical' | 'warning' | 'noData' | 'normal' | 'unavailable';

/** Do pior para o melhor. */
const STATE_ORDER: FieldState[] = ['critical', 'warning', 'noData', 'normal', 'unavailable'];

export const STATE_INFO: Record<FieldState, { label: string; icon: string }> = {
  critical: { label: 'Crítico', icon: 'pi pi-exclamation-circle' },
  warning: { label: 'Atenção', icon: 'pi pi-exclamation-triangle' },
  noData: { label: 'Sem dados', icon: 'pi pi-question-circle' },
  normal: { label: 'Normal', icon: 'pi pi-check-circle' },
  unavailable: { label: 'Estado indisponível', icon: 'pi pi-ban' },
};

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export interface Position {
  lat: number;
  lng: number;
}

export interface FieldRow {
  fieldId: string;
  farmId: string;
  name: string;
  farmName: string;
  crop: string;
  state: FieldState;
  position: Position | null;
  alertMessage: string | null;
  otherAlerts: number;
  moisture: number | null;
  droughtLimit: number | null;
  lastReadingAt: string | null;
}

export interface MapPoint extends Position {
  key: string;
  /** Talhões nesta posição, do pior para o melhor. */
  fieldIds: string[];
  state: FieldState;
  label: string;
}

/** Um talhão que o Alerts ainda não conhece nunca teve leitura. */
export function stateOf(status: FieldStatusResponse | undefined, now: Date): FieldState {
  if (status?.status === 'Critical') return 'critical';
  // Qualquer alerta aberto pede atenção, mesmo sem leituras recentes.
  if (status && (status.status === 'Warning' || status.activeAlerts.length > 0)) return 'warning';

  const last = status?.lastReadingAtUtc;
  return !last || now.getTime() - Date.parse(last) > STALE_AFTER_MS ? 'noData' : 'normal';
}

/** `statuses` nulo: a consulta de estado falhou, e nenhum talhão pode aparecer como normal. */
export function buildRows(
  farms: FarmWithFieldsResponse[],
  statuses: FieldStatusResponse[] | null,
  now: Date,
): FieldRow[] {
  const byField = new Map(statuses?.map((s) => [s.fieldId, s]));

  const rows = farms.flatMap((farm) =>
    farm.fields.map((field): FieldRow => {
      const status = byField.get(field.id);
      const alerts = bySeverity(status?.activeAlerts ?? []);

      return {
        fieldId: field.id,
        farmId: farm.id,
        name: field.name,
        farmName: farm.name,
        crop: field.crop,
        state: statuses ? stateOf(status, now) : 'unavailable',
        position: positionOf(field) ?? positionOf(farm),
        alertMessage: alerts[0]?.message ?? null,
        otherAlerts: Math.max(0, alerts.length - 1),
        moisture: status?.lastSoilMoisturePercent ?? null,
        droughtLimit: status?.droughtLimitPercent ?? null,
        lastReadingAt: status?.lastReadingAtUtc ?? null,
      };
    }),
  );

  return rows.sort(
    (a, b) =>
      rank(a.state) - rank(b.state) ||
      a.name.localeCompare(b.name, 'pt-BR') ||
      a.farmName.localeCompare(b.farmName, 'pt-BR'),
  );
}

/** Uma marca por posição; `rows` já vem do pior para o melhor. */
export function groupByPosition(rows: FieldRow[]): MapPoint[] {
  const groups = new Map<string, FieldRow[]>();

  for (const row of rows) {
    if (!row.position) continue;
    const key = `${row.position.lat},${row.position.lng}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  return [...groups].map(([key, group]) => ({
    key,
    ...group[0].position!,
    fieldIds: group.map((r) => r.fieldId),
    state: group[0].state,
    label:
      group.length === 1
        ? `${group[0].name}, ${group[0].farmName}: ${STATE_INFO[group[0].state].label}`
        : `${group.length} talhões no mesmo ponto (${group.map((r) => r.name).join(', ')}). ` +
          `Pior estado: ${STATE_INFO[group[0].state].label}`,
  }));
}

/** Clicar de novo em uma marca com vários talhões passa para o próximo. */
export function nextSelection(fieldIds: string[], selectedId: string | null): string {
  return fieldIds[(fieldIds.indexOf(selectedId ?? '') + 1) % fieldIds.length];
}

export function summarize(rows: FieldRow[]): string {
  const count = (state: FieldState) => rows.filter((r) => r.state === state).length;
  const unavailable = count('unavailable');
  if (unavailable) {
    return `Estado indisponível para ${unavailable} ${unavailable === 1 ? 'talhão' : 'talhões'}`;
  }

  const parts: [number, string, string][] = [
    [count('critical'), 'crítico', 'críticos'],
    [count('warning'), 'em atenção', 'em atenção'],
    [count('noData'), 'sem dados', 'sem dados'],
    [count('normal'), 'normal', 'normais'],
  ];

  return parts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    .join(', ');
}

export function timeAgo(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `há ${hours} h` : `há ${Math.floor(hours / 24)} dias`;
}

export function moistureText(moisture: number | null, limit: number | null): string | null {
  if (moisture === null) return null;

  const percent = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  return limit === null ? percent(moisture) : `${percent(moisture)} · limite ${percent(limit)}`;
}

function positionOf(item: { latitude?: number | null; longitude?: number | null }): Position | null {
  return item.latitude != null && item.longitude != null
    ? { lat: item.latitude, lng: item.longitude }
    : null;
}

function bySeverity(alerts: ActiveAlertItem[]): ActiveAlertItem[] {
  const weight = (a: ActiveAlertItem) => (a.severity === 'Critical' ? 0 : 1);
  // A ordenação é estável: entre iguais, continua o mais recente primeiro.
  return [...alerts].sort((a, b) => weight(a) - weight(b));
}

function rank(state: FieldState): number {
  return STATE_ORDER.indexOf(state);
}
