import { FieldStatusResponse } from '../alerts/api/alerts.models';
import { FarmWithFieldsResponse, FieldResponse } from '../farm/api/farm.models';
import {
  buildRows,
  groupByPosition,
  moistureText,
  nextSelection,
  stateOf,
  summarize,
  timeAgo,
} from './map-model';

const NOW = new Date('2026-12-23T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

const status = (fieldId: string, over: Partial<FieldStatusResponse> = {}): FieldStatusResponse => ({
  fieldId,
  status: 'Normal',
  lastSoilMoisturePercent: 40,
  lastReadingAtUtc: hoursAgo(1),
  updatedAtUtc: hoursAgo(1),
  activeAlerts: [],
  droughtLimitPercent: 30,
  ...over,
});

const alert = (severity: string, message: string) => ({
  id: message,
  type: 'Drought',
  severity,
  message,
  triggeredAtUtc: hoursAgo(1),
});

const field = (id: string, over: Partial<FieldResponse> = {}): FieldResponse => ({
  id,
  farmId: 'farm',
  name: id,
  crop: 'Soja',
  createdAtUtc: hoursAgo(100),
  ...over,
});

const farm = (fields: FieldResponse[], position = true): FarmWithFieldsResponse => ({
  id: 'farm',
  name: 'Santa Clara',
  latitude: position ? -12 : null,
  longitude: position ? -55 : null,
  createdAtUtc: hoursAgo(100),
  fields,
});

describe('map model', () => {
  it('ranks an open alert above missing data', () => {
    const old = { lastReadingAtUtc: hoursAgo(72) };

    expect(stateOf(status('a', { ...old, status: 'Critical' }), NOW)).toBe('critical');
    expect(stateOf(status('a', { ...old, status: 'Warning' }), NOW)).toBe('warning');
    expect(
      stateOf(status('a', { status: 'Info', activeAlerts: [alert('Info', 'x')] }), NOW),
    ).toBe('warning');
    expect(stateOf(status('a', old), NOW)).toBe('noData');
  });

  it('has no data only after more than 24 hours, or without any reading', () => {
    expect(stateOf(status('a', { lastReadingAtUtc: hoursAgo(24) }), NOW)).toBe('normal');
    expect(
      stateOf(status('a', { lastReadingAtUtc: new Date(NOW.getTime() - 86_400_001).toISOString() }), NOW),
    ).toBe('noData');
    expect(stateOf(status('a', { lastReadingAtUtc: null }), NOW)).toBe('noData');
    expect(stateOf(undefined, NOW)).toBe('noData');
  });

  it('sorts worst first, then by name', () => {
    const fields = ['normal-b', 'nodata', 'warning', 'normal-a', 'critical'].map((id) => field(id));
    const statuses = [
      status('normal-b'),
      status('normal-a'),
      status('warning', { status: 'Warning' }),
      status('critical', { status: 'Critical' }),
    ];

    const rows = buildRows([farm(fields)], statuses, NOW);

    expect(rows.map((r) => r.fieldId)).toEqual([
      'critical',
      'warning',
      'nodata',
      'normal-a',
      'normal-b',
    ]);
    expect(summarize(rows)).toBe('1 crítico, 1 em atenção, 1 sem dados, 2 normais');
  });

  it('shows the most severe alert first and counts the others', () => {
    const activeAlerts = [alert('Warning', 'dry'), alert('Critical', 'flood')];

    const [row] = buildRows(
      [farm([field('a')])],
      [status('a', { status: 'Critical', activeAlerts })],
      NOW,
    );

    expect(row.alertMessage).toBe('flood');
    expect(row.otherAlerts).toBe(1);
  });

  it('never shows a field as normal when the status is unavailable', () => {
    const rows = buildRows([farm([field('a'), field('b')])], null, NOW);

    expect(rows.map((r) => r.state)).toEqual(['unavailable', 'unavailable']);
    expect(summarize(rows)).toBe('Estado indisponível para 2 talhões');
  });

  it('uses the position of the field, then of the farm, then none', () => {
    const own = field('own', { latitude: -1, longitude: -2 });
    const half = field('half', { latitude: -1, longitude: null });

    const rows = buildRows([farm([own, half])], [], NOW);
    const nowhere = buildRows([farm([field('lost')], false)], [], NOW);

    expect(rows.find((r) => r.fieldId === 'own')!.position).toEqual({ lat: -1, lng: -2 });
    expect(rows.find((r) => r.fieldId === 'half')!.position).toEqual({ lat: -12, lng: -55 });
    expect(nowhere[0].position).toBeNull();
    expect(groupByPosition(nowhere)).toEqual([]);
  });

  it('shares one marker between fields at the same position, with the worst state', () => {
    const fields = [field('a'), field('b'), field('c', { latitude: -1, longitude: -2 })];
    const rows = buildRows(
      [farm(fields)],
      [status('a'), status('b', { status: 'Critical' }), status('c')],
      NOW,
    );

    const points = groupByPosition(rows);

    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({ fieldIds: ['b', 'a'], state: 'critical', lat: -12, lng: -55 });
    expect(points[0].label).toContain('2 talhões');
    expect(nextSelection(points[0].fieldIds, null)).toBe('b');
    expect(nextSelection(points[0].fieldIds, 'b')).toBe('a');
    expect(nextSelection(points[0].fieldIds, 'a')).toBe('b');
  });

  it('writes moisture and age in Portuguese', () => {
    expect(moistureText(28, 60)).toBe('28% · limite 60%');
    expect(moistureText(59.6, null)).toBe('59,6%');
    expect(moistureText(null, 60)).toBeNull();
    expect(timeAgo(hoursAgo(0), NOW)).toBe('agora');
    expect(timeAgo(hoursAgo(5 / 60), NOW)).toBe('há 5 min');
    expect(timeAgo(hoursAgo(30), NOW)).toBe('há 30 h');
    expect(timeAgo(hoursAgo(72), NOW)).toBe('há 3 dias');
  });
});
