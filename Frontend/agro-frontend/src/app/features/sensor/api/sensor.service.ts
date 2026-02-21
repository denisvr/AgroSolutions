import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs'; // ✅ map vem do rxjs (ou use rxjs/operators)

import { environment } from '../../../../environments/environment';
import { PagedResult, ReadingResponse, SimulationAcceptedResponse, SimulationScenario } from './sensor.models';

export type ReadingsSort = 'MeasuredAtDesc' | 'MeasuredAtAsc' | 'ReceivedAtDesc' | 'ReceivedAtAsc';

@Injectable({ providedIn: 'root' })
export class SensorApiService {
  private readonly alertsUrl = environment.api.alerts;
  private readonly ingestionUrl = environment.api.sensor;

  constructor(private http: HttpClient) { }

  // ✅ LISTA SIMPLES (Dashboard) -> SENSOR INGESTION (retorna array + take)
  getReadingsByField(args: {
    fieldId: string;
    fromUtc?: Date;
    toUtc?: Date;
    take?: number;
  }): Observable<ReadingResponse[]> {
    let params = new HttpParams().set('fieldId', args.fieldId);

    if (args.fromUtc) params = params.set('fromUtc', args.fromUtc.toISOString());
    if (args.toUtc) params = params.set('toUtc', args.toUtc.toISOString());
    if (args.take) params = params.set('take', String(args.take));

    return this.http.get<ReadingResponse[]>(`${this.ingestionUrl}/api/readings`, { params });
  }

  // ✅ PAGINADO (Tela Sensor) -> ALERTS (retorna PagedResult)
  getReadingsByFieldPaged(args: {
    fieldId: string;
    fromUtc?: Date | null;
    toUtc?: Date | null;
    page?: number;
    pageSize?: number;
    sort?: ReadingsSort;
  }): Observable<PagedResult<ReadingResponse>> {
    let params = new HttpParams().set('fieldId', args.fieldId);

    if (args.fromUtc) params = params.set('fromUtc', args.fromUtc.toISOString());
    if (args.toUtc) params = params.set('toUtc', args.toUtc.toISOString());

    params = params.set('page', String(args.page ?? 1));
    params = params.set('pageSize', String(args.pageSize ?? 50));
    params = params.set('sort', args.sort ?? 'MeasuredAtDesc');

    return this.http.get<PagedResult<ReadingResponse>>(`${this.alertsUrl}/api/readings`, { params });
  }

  // ✅ (opcional) se você quiser usar Alerts no dashboard, mas ainda retornar array:
  getReadingsByFieldFromAlertsAsArray(args: {
    fieldId: string;
    fromUtc?: Date;
    toUtc?: Date;
    take?: number;
  }): Observable<ReadingResponse[]> {
    const pageSize = args.take ?? 500;

    return this.getReadingsByFieldPaged({
      fieldId: args.fieldId,
      fromUtc: args.fromUtc ?? null,
      toUtc: args.toUtc ?? null,
      page: 1,
      pageSize,
      sort: 'MeasuredAtDesc',
    }).pipe(map(r => r.items ?? []));
  }

  // ✅ SIMULAÇÃO -> SENSOR INGESTION
  simulateBurst(args: {
    fieldId: string;
    count?: number;
    stepSeconds?: number;
    scenario?: SimulationScenario;
  }): Observable<SimulationAcceptedResponse> {
    let params = new HttpParams().set('fieldId', args.fieldId);

    if (args.count != null) params = params.set('count', String(args.count));
    if (args.stepSeconds != null) params = params.set('stepSeconds', String(args.stepSeconds));
    if (args.scenario) params = params.set('scenario', args.scenario);

    return this.http.post<SimulationAcceptedResponse>(`${this.ingestionUrl}/api/simulate/burst`, null, { params });
  }

  simulateWeatherHistory(args: {
    fieldId: string;
    latitude: number;
    longitude: number;
    days?: number;
    stepMinutes?: number;
  }) {
    let params = new HttpParams()
      .set('fieldId', args.fieldId)
      .set('latitude', String(args.latitude))
      .set('longitude', String(args.longitude));

    if (args.days) params = params.set('days', String(args.days));
    if (args.stepMinutes) params = params.set('stepMinutes', String(args.stepMinutes));

    return this.http.post(`${this.ingestionUrl}/api/simulate/weather-history`, null, { params });
  }
}
