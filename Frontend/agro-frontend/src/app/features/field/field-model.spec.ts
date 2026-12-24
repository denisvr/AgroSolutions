import { buildSeries, parseRange, peak, slotStarts, stats, total } from './field-model';

const point = (bucketStartUtc: string, moisture: number, count = 1, rain = 0) => ({
  bucketStartUtc,
  avgSoilMoisturePercent: moisture,
  avgTemperatureC: moisture / 2,
  sumRainMm: rain,
  count,
});

describe('field model', () => {
  it('summarises only the slots with readings, and nothing without any', () => {
    expect(stats([null, 10, null, 40, 10])).toEqual({ min: 10, max: 40, mean: 20 });
    expect(peak([null, 3, 7, 7])).toEqual({ value: 7, index: 2 });
    expect(peak([0, null])).toEqual({ value: 0, index: 0 });
    expect(stats([null, null])).toBeNull();
    expect(peak([null])).toBeNull();
  });

  // 12:30 em São Paulo (UTC-3).
  const now = () => new Date('2026-12-23T15:30:00Z');

  beforeEach(() => vi.stubEnv('TZ', 'America/Sao_Paulo'));
  afterEach(() => vi.unstubAllEnvs());

  it('uses 24 hourly slots ending at the current hour', () => {
    const starts = slotStarts('24h', now());

    expect(starts).toHaveLength(24);
    expect(starts[0].toISOString()).toBe('2026-12-22T16:00:00.000Z');
    expect(starts[23].toISOString()).toBe('2026-12-23T15:00:00.000Z');
  });

  it('uses local calendar days ending today', () => {
    const week = slotStarts('7d', now());

    expect(week).toHaveLength(7);
    expect(week[0].toISOString()).toBe('2026-12-17T03:00:00.000Z');
    expect(week[6].toISOString()).toBe('2026-12-23T03:00:00.000Z');
    expect(slotStarts('30d', now())).toHaveLength(30);
  });

  it('puts a reading at 01:00Z in the previous local day', () => {
    const series = buildSeries('7d', now(), [point('2026-12-23T01:00:00Z', 40)]);

    expect(series.labels.slice(-2)).toEqual(['22/12', '23/12']);
    expect(series.moisture.slice(-2)).toEqual([40, null]);
  });

  it('weighs averages by count and adds up the rain', () => {
    const series = buildSeries('7d', now(), [
      point('2026-12-23T10:00:00Z', 20, 3, 1.5),
      point('2026-12-23T11:00:00Z', 60, 1, 2),
    ]);

    expect(series.moisture[6]).toBe(30);
    expect(series.temperature[6]).toBe(15);
    expect(series.rain[6]).toBe(3.5);
    expect(total(series.rain)).toBe(3.5);
  });

  it('keeps half-hour offsets in the right local day', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    // 18:15Z é 23:45 na Índia; 18:30Z já é meia-noite do dia seguinte.
    const series = buildSeries('7d', now(), [
      point('2026-12-22T18:15:00Z', 10),
      point('2026-12-22T18:30:00Z', 20),
    ]);

    expect(series.moisture.slice(-2)).toEqual([10, 20]);
  });

  it('has the current hour last when a daylight saving hour repeats', () => {
    vi.stubEnv('TZ', 'America/New_York');

    // A segunda 01:30 do dia em que o horário de verão acaba.
    const starts = slotStarts('24h', new Date('2026-11-01T06:30:00Z'));

    expect(starts[23].toISOString()).toBe('2026-11-01T06:00:00.000Z');
    expect(starts[22].toISOString()).toBe('2026-11-01T05:00:00.000Z');
  });

  it('adds up small amounts of rain before any rounding', () => {
    const series = buildSeries('7d', now(), [
      point('2026-12-22T12:00:00Z', 30, 1, 0.04),
      point('2026-12-23T12:00:00Z', 30, 1, 0.04),
    ]);

    expect(total(series.rain)).toBeCloseTo(0.08);
  });

  it('leaves slots without readings as gaps, never zero', () => {
    const series = buildSeries('24h', now(), []);

    expect(series.hasReadings).toBe(false);
    expect(series.moisture.every((v) => v === null)).toBe(true);
    expect(total(series.rain)).toBeNull();
  });

  it('uses 7 days unless the address says otherwise', () => {
    expect(parseRange(null)).toBe('7d');
    expect(parseRange('1y')).toBe('7d');
    expect(parseRange('24h')).toBe('24h');
  });
});
