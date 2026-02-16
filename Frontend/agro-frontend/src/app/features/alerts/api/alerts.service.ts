// src/app/features/alerts/api/alerts.service.ts

import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AlertResponse, FieldStatusResponse, ResolveResponse } from './alerts.models';

@Injectable({ providedIn: 'root' })
export class AlertsApiService {
  private readonly baseUrl = environment.api.alerts;

  constructor(private http: HttpClient) {}

  getByField(fieldId: string): Observable<AlertResponse[]> {
    const params = new HttpParams().set('fieldId', fieldId);
    return this.http.get<AlertResponse[]>(`${this.baseUrl}/api/alerts`, { params });
  }

  getFieldStatus(fieldId: string): Observable<FieldStatusResponse> {
    return this.http.get<FieldStatusResponse>(`${this.baseUrl}/api/fields/${fieldId}/status`);
  }

  // se você quiser usar depois na UI
  resolveById(alertId: string): Observable<ResolveResponse> {
    return this.http.post<ResolveResponse>(`${this.baseUrl}/api/alerts/${alertId}/resolve`, {});
  }

  resolveAll(fieldId: string): Observable<ResolveResponse> {
    const params = new HttpParams().set('fieldId', fieldId);
    return this.http.post<ResolveResponse>(`${this.baseUrl}/api/alerts/resolve/all`, {}, { params });
  }
}
