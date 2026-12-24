import type { components } from '../../../api/alerts';

type Schemas = components['schemas'];

export type ReadingResponse = Schemas['ReadingResponse'];
export type PagedResult = Schemas['ReadingResponsePagedResult'];
export type SensorSeriesResponse = Schemas['SensorSeriesResponse'];
export type SensorSeriesPoint = Schemas['SensorSeriesPoint'];

export type SimulationScenario =
  | 'normal'
  | 'drought'
  | 'heat'
  | 'heavyrain'
  | 'norain'
  | 'disease';
