import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

import {
  CreateFarmRequest,
  FarmResponse,
  CreateFieldRequest,
  FieldResponse,
  FarmWithFieldsResponse
} from './farm.models';

@Injectable({ providedIn: 'root' })
export class FarmApiService {
  private readonly baseUrl = environment.api.farm;
  private readonly farmsUrl = `${this.baseUrl}/api/farms`;
  private readonly fieldsUrl = `${this.baseUrl}/api/fields`;

  constructor(private http: HttpClient) {}

  // GET /api/farms
  getFarms(): Observable<FarmResponse[]> {
    return this.http.get<FarmResponse[]>(this.farmsUrl);
  }

  // GET /api/farms/{farmId}
  getFarmById(farmId: string): Observable<FarmResponse> {
    return this.http.get<FarmResponse>(`${this.farmsUrl}/${farmId}`);
  }

  // POST /api/farms
  createFarm(req: CreateFarmRequest): Observable<FarmResponse> {
    return this.http.post<FarmResponse>(this.farmsUrl, req);
  }

  // GET /api/farms/all-with-fields
  getAllWithFields(): Observable<FarmWithFieldsResponse[]> {
    return this.http.get<FarmWithFieldsResponse[]>(`${this.farmsUrl}/all-with-fields`);
  }

  // POST /api/farms/{farmId}/fields
  createField(farmId: string, req: CreateFieldRequest): Observable<FieldResponse> {
    return this.http.post<FieldResponse>(`${this.farmsUrl}/${farmId}/fields`, req);
  }

  // GET /api/fields?farmId=...
  getFields(farmId?: string): Observable<FieldResponse[]> {
    let params = new HttpParams();
    if (farmId) params = params.set('farmId', farmId);
    return this.http.get<FieldResponse[]>(this.fieldsUrl, { params });
  }

  // GET /api/fields/{fieldId}
  getFieldById(fieldId: string): Observable<FieldResponse> {
    return this.http.get<FieldResponse>(`${this.fieldsUrl}/${fieldId}`);
  }
}
