import { MsalInterceptorConfiguration } from '@azure/msal-angular';
import { InteractionType } from '@azure/msal-browser';
import { environment } from '../../../environments/environment';

export function msalInterceptorConfigFactory(): MsalInterceptorConfiguration {

  const protectedResourceMap = new Map<string, string[]>();

  const SCOPE = [
    'api://a58b98d5-4077-4d24-b63f-43f11118f68a/api_access'
  ];

  // Cloud
  protectedResourceMap.set(environment.api.farm, SCOPE);
  protectedResourceMap.set(environment.api.alerts, SCOPE);
  protectedResourceMap.set(environment.api.sensor, SCOPE);

  // Local (HTTP)
  protectedResourceMap.set('http://localhost:5268', SCOPE); // farm
  protectedResourceMap.set('http://localhost:5036', SCOPE); // alerts
  protectedResourceMap.set('http://localhost:5266', SCOPE); // sensor

  // Local (HTTPS) - se usar profile https
  protectedResourceMap.set('https://localhost:7079', SCOPE); // farm
  protectedResourceMap.set('https://localhost:7195', SCOPE); // alerts
  protectedResourceMap.set('https://localhost:7000', SCOPE); // sensor

  return {
    interactionType: InteractionType.Redirect,
    protectedResourceMap
  };
}