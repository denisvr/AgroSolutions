import { formatDayLabel } from './day-label';

describe('formatDayLabel', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps the calendar day in a Brazilian time zone', () => {
    vi.stubEnv('TZ', 'America/Sao_Paulo');
    // Confirma que o fuso valeu: aqui, a meia-noite UTC ainda é o dia anterior.
    expect(new Date('2026-12-23').getDate()).toBe(22);

    expect(formatDayLabel('2026-12-23')).toBe('23/12');
  });
});
