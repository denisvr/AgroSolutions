import { dayRange, delayText } from './readings-model';

describe('readings model', () => {
  it('covers whole local days, the last one included', () => {
    const { fromUtc, toUtc } = dayRange('2026-12-01', '2026-12-31');

    expect(fromUtc).toEqual(new Date(2026, 11, 1));
    expect(toUtc).toEqual(new Date(2026, 11, 31, 23, 59, 59, 999));
    expect(dayRange('', '')).toEqual({ fromUtc: null, toUtc: null });
  });

  it('writes the delay', () => {
    const delay = (ms: number) =>
      delayText(new Date(0).toISOString(), new Date(ms).toISOString());

    expect([delay(-5000), delay(2000), delay(5 * 60_000), delay(3 * 3_600_000), delay(72 * 3_600_000)])
      .toEqual(['0 s', '2 s', '5 min', '3 h', '3 dias']);
  });
});
