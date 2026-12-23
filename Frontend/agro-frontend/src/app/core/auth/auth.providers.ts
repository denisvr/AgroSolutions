import { EnvironmentProviders, importProvidersFrom, inject, provideAppInitializer, Provider } from '@angular/core';
import { HTTP_INTERCEPTORS } from '@angular/common/http';
import { Router } from '@angular/router';
import { MsalModule, MsalService, MsalGuard, MsalBroadcastService, MsalInterceptor, MSAL_INTERCEPTOR_CONFIG } from '@azure/msal-angular';
import { PublicClientApplication, InteractionType } from '@azure/msal-browser';
import { msalConfig } from './msal-config';
import { msalInterceptorConfigFactory } from './msal-interceptor-config';

export function msalInstanceFactory() {
  return new PublicClientApplication(msalConfig);
}

// Login com Entra ID. O build "local" troca este arquivo por auth.providers.local.ts.
export const authProviders: (Provider | EnvironmentProviders)[] = [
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

  provideAppInitializer(() => {
    const msalService = inject(MsalService);
    const router = inject(Router);

    return msalService.instance
      .initialize()
      .then(() => msalService.instance.handleRedirectPromise())
      .then((result) => {
        const account =
          result?.account ?? msalService.instance.getAllAccounts()[0];

        if (account) {
          msalService.instance.setActiveAccount(account);

          if (window.location.pathname === '/login') {
            router.navigateByUrl('/dashboard');
          }
        }
      });
  }),

  { provide: MSAL_INTERCEPTOR_CONFIG, useFactory: msalInterceptorConfigFactory },
  { provide: HTTP_INTERCEPTORS, useClass: MsalInterceptor, multi: true },

  MsalService,
  MsalGuard,
  MsalBroadcastService
];
