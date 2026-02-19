import {
  ApplicationConfig,
  importProvidersFrom,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  inject
} from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient, withInterceptorsFromDi, HTTP_INTERCEPTORS } from '@angular/common/http';

import { routes } from './app.routes';

import {
  MsalModule,
  MsalService,
  MsalGuard,
  MsalBroadcastService,
  MsalInterceptor,
  MSAL_INTERCEPTOR_CONFIG
} from '@azure/msal-angular';
import { PublicClientApplication, InteractionType } from '@azure/msal-browser';

import { msalConfig } from './core/auth/msal-config';
import { msalInterceptorConfigFactory } from './core/auth/msal-interceptor-config';
import { provideAnimations } from '@angular/platform-browser/animations';
import { providePrimeNG } from 'primeng/config';
import Aura from '@primeuix/themes/aura';
import { UsersApiService } from './features/users/api/users.service';
import { RuntimeConfigService } from './core/config/runtime-config.service';

export function msalInstanceFactory() {
  return new PublicClientApplication(msalConfig);
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptorsFromDi()),
    provideAnimations(),
    providePrimeNG({
      theme: { preset: Aura }
    }),
    importProvidersFrom(
      MsalModule.forRoot(
        msalInstanceFactory(),
        {
          interactionType: InteractionType.Redirect,
          authRequest: {
            scopes: [
              'openid',
              'profile',
              'email',
              'api://a58b98d5-4077-4d24-b63f-43f11118f68a/api_access'
            ]
          }
        },
        {
          interactionType: InteractionType.Redirect,
          protectedResourceMap: new Map()
        }
      )
    ),

    // Load dynamic Users API URL from SWA (/api/config) so ngrok changes
    // don't require rebuilding the Angular app.
    provideAppInitializer(() => {
      const cfg = inject(RuntimeConfigService);
      return cfg.load();
    }),

    // ✅ init + process redirect + set active account + redirect after login
    provideAppInitializer(() => {
      const msalService = inject(MsalService);
      const router = inject(Router);
      const usersApi = inject(UsersApiService);

      return msalService.instance
        .initialize()
        .then(() => msalService.instance.handleRedirectPromise())
        .then((result) => {
          const account =
            result?.account ?? msalService.instance.getAllAccounts()[0];

          if (account) {
            msalService.instance.setActiveAccount(account);

            if (result?.account) {
              usersApi.syncLogin$().subscribe();
            }

            // Se está em /login, manda pra /dashboard
            if (window.location.pathname === '/login') {
              router.navigateByUrl('/dashboard');
            }
          }
        });
    }),

    // interceptor
    { provide: MSAL_INTERCEPTOR_CONFIG, useFactory: msalInterceptorConfigFactory },
    { provide: HTTP_INTERCEPTORS, useClass: MsalInterceptor, multi: true },

    MsalService,
    MsalGuard,
    MsalBroadcastService
  ]
};
