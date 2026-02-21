import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../../environments/environment';
import { RuleEngineRule, RuleMetadata, RuleState } from './rule-engine.models';

@Injectable({ providedIn: 'root' })
export class RuleEngineApiService {
  private readonly baseUrl = environment.api.alerts;

  constructor(private http: HttpClient) {}

  getRules() {
    return this.http.get<RuleEngineRule[]>(`${this.baseUrl}/api/rule-engine/rules`);
  }

  getMetadata() {
    return this.http.get<RuleMetadata[]>(`${this.baseUrl}/api/rule-engine/metadata`);
  }

  getState(fieldId: string) {
    const params = new HttpParams().set('fieldId', fieldId);
    return this.http.get<RuleState[]>(`${this.baseUrl}/api/rule-engine/state`, { params });
  }
}