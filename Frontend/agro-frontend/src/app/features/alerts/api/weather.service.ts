import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { WeatherForecastResponse } from './weather.models';
import { environment } from '../../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class WeatherApiService {
  // ajuste se você já usa environment + baseUrl

  private readonly baseUrl = environment.api.farm;
  
  constructor(private http: HttpClient) { }

 getForecastByField(fieldId: string) {
    return this.http.get<WeatherForecastResponse>(`${this.baseUrl}/api/weather/field/${fieldId}`);
  }
}
