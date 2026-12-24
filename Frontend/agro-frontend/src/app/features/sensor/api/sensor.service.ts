import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { PagedResult, ReadingResponse, SensorSeriesResponse, SimulationScenario } from './sensor.models';

export type ReadingsSort = 'MeasuredAtDesc' | 'MeasuredAtAsc' | 'ReceivedAtDesc' | 'ReceivedAtAsc';

@Injectable({ providedIn: 'root' })
export class SensorApiService {
  private readonly alertsUrl = environment.api.alerts;
  private readonly ingestionUrl = environment.api.sensor;

  constructor(private http: HttpClient) { }

  getSeries(args: { fieldId: string; fromUtc: Date; toUtc: Date; bucketMinutes: number }) {
    const params = new HttpParams()
      .set('fromUtc', args.fromUtc.toISOString())
      .set('toUtc', args.toUtc.toISOString())
      .set('bucketMinutes', String(args.bucketMinutes));

    return this.http.get<SensorSeriesResponse>(
      `${this.alertsUrl}/api/fields/${args.fieldId}/sensor/series`,
      { params },
    );
  }

  getReadingsByFieldPaged(args: {
    fieldId: string;
    fromUtc?: Date | null;
    toUtc?: Date | null;
    page?: number;
    pageSize?: number;
    sort?: ReadingsSort;
  }): Observable<PagedResult> {
    let params = new HttpParams().set('fieldId', args.fieldId);

    if (args.fromUtc) params = params.set('fromUtc', args.fromUtc.toISOString());
    if (args.toUtc) params = params.set('toUtc', args.toUtc.toISOString());

    params = params.set('page', String(args.page ?? 1));
    params = params.set('pageSize', String(args.pageSize ?? 50));
    params = params.set('sort', args.sort ?? 'MeasuredAtDesc');

    return this.http.get<PagedResult>(`${this.alertsUrl}/api/readings`, { params });
  }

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

  simulateBurst(args: {
    fieldId: string;
    count?: number;
    stepSeconds?: number;
    scenario?: SimulationScenario;
  }): Observable<unknown> {
    let params = new HttpParams().set('fieldId', args.fieldId);

    if (args.count != null) params = params.set('count', String(args.count));
    if (args.stepSeconds != null) params = params.set('stepSeconds', String(args.stepSeconds));
    if (args.scenario) params = params.set('scenario', args.scenario);

    return this.http.post(`${this.ingestionUrl}/api/simulate/burst`, null, { params });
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
