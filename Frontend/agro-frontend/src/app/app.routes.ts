import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { LoginPage } from './features/auth/pages/login.page';
import { ShellComponent } from './features/shell/shell.component';

const title = (page: string) => `${page} · AgroSolutions`;

export const routes: Routes = [
  { path: 'login', component: LoginPage, title: title('Entrar') },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'map' },
      {
        path: 'map',
        title: title('Visão geral'),
        loadComponent: () => import('./features/map/map.page').then((m) => m.MapPage),
      },
      {
        path: 'fields/:fieldId',
        title: title('Talhão'),
        loadComponent: () => import('./features/field/field.page').then((m) => m.FieldPage),
      },
      {
        path: 'alerts',
        title: title('Alertas'),
        loadComponent: () => import('./features/alerts/pages/alerts.page').then((m) => m.AlertsPage),
      },
      {
        path: 'farms',
        title: title('Fazendas'),
        loadComponent: () =>
          import('./features/farm/pages/farm-master-detail/farm-master-detail.page').then(
            (m) => m.FarmMasterDetailPage,
          ),
      },
      {
        path: 'rules',
        title: title('Regras'),
        loadComponent: () =>
          import('./features/rule-engine/pages/rule-engine.page').then((m) => m.RuleEnginePage),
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
