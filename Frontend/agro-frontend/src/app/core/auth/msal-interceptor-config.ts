import { MsalInterceptorConfiguration } from '@azure/msal-angular';
import { InteractionType } from '@azure/msal-browser';
import { environment } from '../../../environments/environment';

export function msalInterceptorConfigFactory(): MsalInterceptorConfiguration {

  const protectedResourceMap = new Map<string, string[]>();

  const SCOPE = [
    'api://a58b98d5-4077-4d24-b63f-43f11118f68a/api_access'
  ];

  const apis = [
    // Configured environment
    environment.api.farm,
    environment.api.alerts,
    environment.api.sensor,

    // Local (HTTPS)
    'https://localhost:7079', // farm
    'https://localhost:7195', // alerts
    'https://localhost:7000', // sensor
  ];

  // MSAL matches the whole path, so the wildcard is what covers every endpoint.
  for (const api of apis) {
    protectedResourceMap.set(`${api}/*`, SCOPE);
  }

  return {
    interactionType: InteractionType.Redirect,
    protectedResourceMap
  };
}
