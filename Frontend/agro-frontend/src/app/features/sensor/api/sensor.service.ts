import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import {
  CreatedSensorKey,
  PagedResult,
  SensorKeyStatus,
  SensorSeriesResponse,
  SimulationScenario,
} from './sensor.models';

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

  getSensorKey(fieldId: string) {
    return this.http.get<SensorKeyStatus>(this.keyUrl(fieldId));
  }

  /** Cria ou troca. A resposta é a única vez que a chave aparece. */
  createSensorKey(fieldId: string) {
    return this.http.post<CreatedSensorKey>(this.keyUrl(fieldId), null);
  }

  deleteSensorKey(fieldId: string) {
    return this.http.delete<void>(this.keyUrl(fieldId));
  }

  private keyUrl(fieldId: string) {
    return `${this.ingestionUrl}/api/fields/${fieldId}/sensor-key`;
  }

  simulateBurst(args: {
    fieldId: string;
    count?: number;
    stepSeconds?: number;
    scenario?: SimulationScenario;
    /** O servidor recusa (409) se o talhão já tiver leituras, em vez de substituí-las. */
    onlyIfEmpty?: boolean;
  }): Observable<unknown> {
    let params = new HttpParams().set('fieldId', args.fieldId);

    if (args.count != null) params = params.set('count', String(args.count));
    if (args.stepSeconds != null) params = params.set('stepSeconds', String(args.stepSeconds));
    if (args.scenario) params = params.set('scenario', args.scenario);
    if (args.onlyIfEmpty) params = params.set('onlyIfEmpty', 'true');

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
