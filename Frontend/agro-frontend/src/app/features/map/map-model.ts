import { FarmWithFieldsResponse } from '../farm/api/farm.models';
import { FieldStatusResponse } from '../alerts/api/alerts.models';
import {
  FieldState,
  Position,
  STATE_INFO,
  positionOf,
  reasonOf,
  stateOf,
} from '../../shared/field-state';

// Regras da tela do mapa, sem Angular e sem Leaflet.

/** Do pior para o melhor. */
const STATE_ORDER: FieldState[] = ['critical', 'warning', 'noData', 'normal', 'unavailable'];

export interface FieldRow {
  fieldId: string;
  farmId: string;
  name: string;
  farmName: string;
  crop: string;
  state: FieldState;
  position: Position | null;
  /** Por que está neste estado. Nulo quando o estado está indisponível. */
  reason: string | null;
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
      const alerts = status?.activeAlerts ?? [];

      return {
        fieldId: field.id,
        farmId: farm.id,
        name: field.name,
        farmName: farm.name,
        crop: field.crop,
        state: statuses ? stateOf(status, now) : 'unavailable',
        position: positionOf(field) ?? positionOf(farm),
        reason: statuses ? reasonOf(status, now) : null,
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

/** A conclusão no alto da tela. */
export function finding(rows: FieldRow[]): string {
  const count = (...states: FieldState[]) => rows.filter((r) => states.includes(r.state)).length;
  if (count('unavailable')) return 'Estado dos talhões indisponível';

  const attention = count('critical', 'warning');
  if (attention) {
    return attention === 1
      ? '1 talhão precisa de atenção'
      : `${attention} talhões precisam de atenção`;
  }
  if (hasNoReadings(rows)) return 'Nenhum talhão enviou dados ainda';

  const stale = count('noData');
  if (stale) {
    return stale === 1
      ? '1 talhão está sem leituras recentes'
      : `${stale} talhões estão sem leituras recentes`;
  }
  return rows.length === 1 ? 'Tudo certo no talhão' : `Tudo certo nos ${rows.length} talhões`;
}

/** Nenhum talhão recebeu leitura até hoje: é o primeiro uso. */
export function hasNoReadings(rows: FieldRow[]): boolean {
  return rows.length > 0 && rows.every((r) => r.state !== 'unavailable' && !r.lastReadingAt);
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

function rank(state: FieldState): number {
  return STATE_ORDER.indexOf(state);
}
