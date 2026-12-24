import { FieldStatusResponse } from '../features/alerts/api/alerts.models';
import { moistureText, stateOf, timeAgo } from './field-state';

const NOW = new Date('2026-12-23T12:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

const status = (over: Partial<FieldStatusResponse> = {}): FieldStatusResponse => ({
  fieldId: 'a',
  status: 'Normal',
  lastSoilMoisturePercent: 40,
  lastReadingAtUtc: hoursAgo(1),
  updatedAtUtc: hoursAgo(1),
  activeAlerts: [],
  droughtLimitPercent: 30,
  ...over,
});

describe('field state', () => {
  it('ranks an open alert above missing data', () => {
    const old = { lastReadingAtUtc: hoursAgo(72) };
    const info = {
      id: '1',
      type: 'Drought',
      severity: 'Info',
      message: 'x',
      triggeredAtUtc: hoursAgo(1),
    };

    expect(stateOf(status({ ...old, status: 'Critical' }), NOW)).toBe('critical');
    expect(stateOf(status({ ...old, status: 'Warning' }), NOW)).toBe('warning');
    expect(stateOf(status({ status: 'Info', activeAlerts: [info] }), NOW)).toBe('warning');
    expect(stateOf(status(old), NOW)).toBe('noData');
  });

  it('has no data only after more than 24 hours, or without any reading', () => {
    const justOver = new Date(NOW.getTime() - 86_400_001).toISOString();

    expect(stateOf(status({ lastReadingAtUtc: hoursAgo(24) }), NOW)).toBe('normal');
    expect(stateOf(status({ lastReadingAtUtc: justOver }), NOW)).toBe('noData');
    expect(stateOf(status({ lastReadingAtUtc: null }), NOW)).toBe('noData');
    expect(stateOf(undefined, NOW)).toBe('noData');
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
