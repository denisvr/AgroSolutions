import { homeField } from './home-field';

const createdAtUtc = '2026-01-01T00:00:00Z';
const field = (id: string, name: string) => ({
  id,
  farmId: 'farm',
  name,
  crop: 'Soja',
  createdAtUtc,
});
const FARMS = [
  {
    id: 'farm',
    name: 'Santa Clara',
    createdAtUtc,
    fields: [field('b', 'B'), field('a', 'A')],
  },
];
const now = new Date('2026-12-23T12:00:00Z');
const status = (fieldId: string, level: 'Normal' | 'Critical') => ({
  fieldId,
  status: level,
  lastReadingAtUtc: now.toISOString(),
  updatedAtUtc: now.toISOString(),
  activeAlerts: [],
});

describe('home field', () => {
  const statuses = [status('b', 'Normal'), status('a', 'Critical')];

  it('is the last one of the session while it exists, else the worst one', () => {
    expect(homeField(FARMS, statuses, null, now)).toBe('a');
    expect(homeField(FARMS, statuses, 'b', now)).toBe('b');
    expect(homeField(FARMS, statuses, 'of-someone-else', now)).toBe('a');
  });

  it('is the first field when the states are unknown', () => {
    expect(homeField(FARMS, null, null, now)).toBe('b');
    expect(homeField(FARMS, null, 'a', now)).toBe('a');
  });

  it('is none without farms, fields or readings', () => {
    expect(homeField([], [], null, now)).toBeNull();
    expect(homeField([{ ...FARMS[0], fields: [] }], [], null, now)).toBeNull();
    expect(homeField(FARMS, [], 'b', now)).toBeNull();
  });
});
