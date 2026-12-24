import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { routes } from './app.routes';
import { authProviders } from './core/auth/auth.providers';
import { provideAnimations } from '@angular/platform-browser/animations';
import { providePrimeNG } from 'primeng/config';
import { AgroPreset } from './theme.preset';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptorsFromDi()),
    provideAnimations(),
    providePrimeNG({
      // O tema segue o botão do app (ThemeService), não o do sistema operacional.
      theme: { preset: AgroPreset, options: { darkModeSelector: '[data-theme="dark"]' } },
    }),
    ...authProviders,
  ],
};
