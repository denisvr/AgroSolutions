import type { components as IngestionComponents } from '../../../api/sensor-ingestion';
import type { components } from '../../../api/alerts';

type Schemas = components['schemas'];
type Ingestion = IngestionComponents['schemas'];

export type ReadingResponse = Schemas['ReadingResponse'];
export type PagedResult = Schemas['ReadingResponsePagedResult'];
export type SensorSeriesResponse = Schemas['SensorSeriesResponse'];
export type SensorSeriesPoint = Schemas['SensorSeriesPoint'];

export type SensorKeyStatus = Ingestion['SensorKeyStatusResponse'];
export type CreatedSensorKey = Ingestion['CreatedSensorKeyResponse'];

export type SimulationScenario =
  | 'normal'
  | 'drought'
  | 'heat'
  | 'heavyrain'
  | 'norain'
  | 'disease';
