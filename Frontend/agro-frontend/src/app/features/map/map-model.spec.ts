import { FieldStatusResponse } from '../alerts/api/alerts.models';
import { FarmWithFieldsResponse, FieldResponse } from '../farm/api/farm.models';
import {
  buildRows,
  finding,
  groupByPosition,
  hasNoReadings,
  nextSelection,
  summarize,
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

    expect(row.reason).toBe('flood');
    expect(row.otherAlerts).toBe(1);
  });

  it('never shows a field as normal when the status is unavailable', () => {
    const rows = buildRows([farm([field('a'), field('b')])], null, NOW);

    expect(rows.map((r) => r.state)).toEqual(['unavailable', 'unavailable']);
    expect(summarize(rows)).toBe('Estado indisponível para 2 talhões');
    expect(rows.map((r) => r.reason)).toEqual([null, null]);
    expect(finding(rows)).toBe('Estado dos talhões indisponível');
    expect(hasNoReadings(rows)).toBe(false);
  });

  it('says what was found', () => {
    const of = (statuses: FieldStatusResponse[], ids = ['a', 'b']) =>
      finding(buildRows([farm(ids.map((id) => field(id)))], statuses, NOW));

    expect(of([status('a'), status('b')])).toBe('Tudo certo nos 2 talhões');
    expect(of([status('a')], ['a'])).toBe('Tudo certo no talhão');
    expect(of([status('a', { status: 'Warning' }), status('b', { status: 'Critical' })])).toBe(
      '2 talhões precisam de atenção',
    );
    expect(of([status('a', { lastSoilMoisturePercent: 10 }), status('b')])).toBe(
      '1 talhão precisa de atenção',
    );
    expect(of([status('a')])).toBe('1 talhão está sem leituras recentes');
    expect(of([])).toBe('Nenhum talhão enviou dados ainda');
    expect(hasNoReadings(buildRows([farm([field('a')])], [], NOW))).toBe(true);
    expect(hasNoReadings(buildRows([farm([field('a')])], [status('a')], NOW))).toBe(false);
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
});
