import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface RuntimeConfig {
  usersApiBaseUrl?: string;
}

@Injectable({ providedIn: 'root' })
export class RuntimeConfigService {
  private cfg: RuntimeConfig = {};

  constructor(private http: HttpClient) {}

  get usersApiBaseUrl(): string | null {
    const v = (this.cfg.usersApiBaseUrl ?? '').trim();
    return v ? v.replace(/\/+$/, '') : null;
  }

  async load(): Promise<void> {
    try {
      this.cfg = await firstValueFrom(this.http.get<RuntimeConfig>('/api/config'));
      console.info('[RuntimeConfig] loaded', this.cfg);
    } catch (e) {
      console.warn('[RuntimeConfig] load failed (ignored)', e);
      this.cfg = {};
    }
  }
}
