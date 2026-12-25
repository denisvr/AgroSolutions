import { EnvironmentProviders, Provider } from '@angular/core';
import { HTTP_INTERCEPTORS } from '@angular/common/http';
import { DemoApiInterceptor } from '../../demo/demo-api.interceptor';
import { DemoAuthService } from '../../demo/demo-auth.service';
import { DemoNoticeComponent } from '../../demo/demo-notice.component';
import { DEMO } from '../demo';
import { AuthService } from './auth.service';

// Demonstração estática: sem login e sem servidor. Só entra no build "demo".
export const authProviders: (Provider | EnvironmentProviders)[] = [
  { provide: AuthService, useClass: DemoAuthService },
  { provide: HTTP_INTERCEPTORS, useClass: DemoApiInterceptor, multi: true },
  { provide: DEMO, useValue: DemoNoticeComponent },
];
