import { FarmWithFieldsResponse } from '../features/farm/api/farm.models';
import { fieldNames, findField } from './field-data';

const FARMS = [
  {
    id: 'clara',
    name: 'Santa Clara',
    latitude: -12,
    longitude: -55,
    fields: [
      { id: 'soy', name: 'Soja', latitude: -13, longitude: -56 },
      { id: 'corn', name: 'Milho' },
    ],
  },
  { id: 'lost', name: 'Sem Mapa', fields: [{ id: 'nowhere', name: 'Perdido' }] },
] as unknown as FarmWithFieldsResponse[];

describe('field data', () => {
  it('finds a field with its own position, the farm position or none', () => {
    expect(findField(FARMS, 'soy')?.position).toEqual({ lat: -13, lng: -56 });
    expect(findField(FARMS, 'corn')?.position).toEqual({ lat: -12, lng: -55 });
    expect(findField(FARMS, 'nowhere')?.position).toBeNull();
    expect(findField(FARMS, 'nowhere')?.farm.name).toBe('Sem Mapa');
    expect(findField(FARMS, 'other')).toBeNull();
    expect(findField(null, 'soy')).toBeNull();
  });

  it('names every field with its farm', () => {
    expect(fieldNames(FARMS).get('corn')).toEqual({ field: 'Milho', farm: 'Santa Clara' });
    expect(fieldNames(FARMS).size).toBe(3);
    expect(fieldNames(null).size).toBe(0);
  });
});
