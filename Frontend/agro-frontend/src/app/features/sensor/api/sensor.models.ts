export interface ReadingResponse {
  id: string;
  fieldId: string;
  soilMoisturePercent: number;
  temperatureC: number;
  rainMm: number;
  measuredAtUtc: string; // ISO
  receivedAtUtc: string; // ISO
}

export interface ReadingVm extends ReadingResponse {
  delaySeconds: number;
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export type SimulationScenario =
  | 'normal'
  | 'drought'
  | 'heat'
  | 'heavyrain'
  | 'norain'
  | 'disease';

export interface SimulationAcceptedResponse {
  fieldId: string;
  count: number;
  stepSeconds: number;
  scenario: string;
}
