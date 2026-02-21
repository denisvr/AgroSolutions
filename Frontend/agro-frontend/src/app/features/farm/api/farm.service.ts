import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  CreateFarmRequest,
  FarmResponse,
  CreateFieldRequest,
  FieldResponse,
  FarmWithFieldsResponse,
} from './farm.models';

@Injectable({ providedIn: 'root' })
export class FarmApiService {
  private readonly baseUrl = environment.api.farm;
  private readonly farmsUrl = `${this.baseUrl}/api/farms`;
  private readonly fieldsUrl = `${this.baseUrl}/api/fields`;

  constructor(private http: HttpClient) {}

  // ✅ 1 call for master-detail
  getAllWithFields(): Observable<FarmWithFieldsResponse[]> {
    return this.http.get<FarmWithFieldsResponse[]>(`${this.farmsUrl}/all-with-fields`);
  }

  // farms
  getFarms(): Observable<FarmResponse[]> {
    return this.http.get<FarmResponse[]>(this.farmsUrl);
  }

  getFarmById(farmId: string): Observable<FarmResponse> {
    return this.http.get<FarmResponse>(`${this.farmsUrl}/${farmId}`);
  }

  createFarm(req: CreateFarmRequest): Observable<FarmResponse> {
    return this.http.post<FarmResponse>(this.farmsUrl, req);
  }

  updateFarm(farmId: string, req: CreateFarmRequest): Observable<FarmResponse> {
    return this.http.put<FarmResponse>(`${this.farmsUrl}/${farmId}`, req);
  }

  deleteFarm(farmId: string): Observable<void> {
    return this.http.delete<void>(`${this.farmsUrl}/${farmId}`);
  }

  createField(farmId: string, req: CreateFieldRequest): Observable<FieldResponse> {
    return this.http.post<FieldResponse>(`${this.farmsUrl}/${farmId}/fields`, req);
  }

  getFields(farmId?: string): Observable<FieldResponse[]> {
    let params = new HttpParams();
    if (farmId) params = params.set('farmId', farmId);
    return this.http.get<FieldResponse[]>(this.fieldsUrl, { params });
  }

  getFieldById(fieldId: string): Observable<FieldResponse> {
    return this.http.get<FieldResponse>(`${this.fieldsUrl}/${fieldId}`);
  }

  updateField(fieldId: string, req: CreateFieldRequest): Observable<FieldResponse> {
    return this.http.put<FieldResponse>(`${this.fieldsUrl}/${fieldId}`, req);
  }

  deleteField(fieldId: string): Observable<void> {
    return this.http.delete<void>(`${this.fieldsUrl}/${fieldId}`);
  }
}
