import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { LoginPage } from './features/auth/pages/login.page';
import { ShellComponent } from './features/shell/shell.component';
import { t } from './i18n/i18n';
import { Messages } from './i18n/pt';

/** Uma função, para o título sair no idioma da hora. */
const title = (page: (texts: Messages) => string) => () => `${page(t())} · AgroSolutions`;

export const routes: Routes = [
  { path: 'login', component: LoginPage, title: title((m) => m.login.title) },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: title((m) => m.nav.dashboard),
        loadComponent: () =>
          import('./features/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'map',
        title: title((m) => m.nav.map),
        loadComponent: () => import('./features/map/map.page').then((m) => m.MapPage),
      },
      {
        path: 'fields/:fieldId',
        title: title((m) => m.common.field),
        loadComponent: () => import('./features/field/field.page').then((m) => m.FieldPage),
      },
      {
        path: 'alerts',
        title: title((m) => m.nav.alerts),
        loadComponent: () => import('./features/alerts/pages/alerts.page').then((m) => m.AlertsPage),
      },
      {
        path: 'farms',
        title: title((m) => m.nav.farms),
        loadComponent: () => import('./features/farm/farms.page').then((m) => m.FarmsPage),
      },
      {
        path: 'rules',
        title: title((m) => m.nav.rules),
        loadComponent: () => import('./features/rule-engine/rules.page').then((m) => m.RulesPage),
      },
      // Endereços antigos.
      { path: 'farm', redirectTo: 'farms' },
      { path: 'rule-engine', redirectTo: 'rules' },
      { path: 'sensor', redirectTo: 'map' },
      { path: 'profile', redirectTo: 'map' },
    ],
  },
  { path: '**', redirectTo: '' },
];
