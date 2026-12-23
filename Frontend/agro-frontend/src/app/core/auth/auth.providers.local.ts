import { EnvironmentProviders, Provider } from '@angular/core';
import { HTTP_INTERCEPTORS } from '@angular/common/http';
import { AuthService } from './auth.service';
import { LocalAuthInterceptor } from './local-auth.interceptor';
import { LocalAuthService } from './local-auth.service';

// Login de desenvolvimento, sem senha. Só entra no build "local".
export const authProviders: (Provider | EnvironmentProviders)[] = [
  { provide: AuthService, useClass: LocalAuthService },
  { provide: HTTP_INTERCEPTORS, useClass: LocalAuthInterceptor, multi: true }
];
