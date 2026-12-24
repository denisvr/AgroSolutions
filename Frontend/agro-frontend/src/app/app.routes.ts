import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { AuthLayoutComponent } from './features/shell/layout/auth-layout/auth-layout.component';
import { AppLayoutComponent } from './features/shell/layout/app-layout/app-layout.component';
import { LoginPage } from './features/auth/pages/login.page';

export const routes: Routes = [
    {
        path: 'login',
        component: AuthLayoutComponent,
        children: [{ path: '', component: LoginPage }],
    },
    {
        path: '',
        component: AppLayoutComponent,
        canActivate: [authGuard],
        children: [
            {
                path: 'map',
                loadComponent: () =>
                    import('./features/map/map.page').then(m => m.MapPage),
            },
            {
                path: 'dashboard',
                loadComponent: () =>
                    import('./features/dashboard/pages/overview/overview.page')
                        .then(m => m.OverviewPage),
            },
            { path: '', pathMatch: 'full', redirectTo: 'map' },
            {
                path: 'farm',
                loadComponent: () =>
                    import('./features/farm/pages/farm-master-detail/farm-master-detail.page').then(
                        (m) => m.FarmMasterDetailPage
                    ),
            },
            {
                path: 'alerts',
                loadComponent: () =>
                    import('./features/alerts/pages/alerts.page').then(m => m.AlertsPage),
            },
            {
                path: 'sensor',
                loadComponent: () =>
                    import('./features/sensor/pages/sensor.page')
                        .then(m => m.SensorPage),
            },
            {
                path: 'profile',
                loadComponent: () =>
                    import('./features/profile/pages/profile.page').then(m => m.ProfilePage),
            },
            {
                path: 'rule-engine',
                loadComponent: () =>
                    import('./features/rule-engine/pages/rule-engine.page')
                        .then(m => m.RuleEnginePage),
            },
        ],
    },
    { path: '**', redirectTo: '' },
];
