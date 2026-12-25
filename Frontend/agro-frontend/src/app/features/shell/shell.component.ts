import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { DEMO } from '../../core/demo';
import { LastField } from '../../core/last-field';
import { OpenAlerts } from '../../core/open-alerts';
import { t } from '../../i18n/i18n';
import { autoRefresh } from '../../shared/auto-refresh';
import { LanguagePickerComponent } from '../../shared/language-picker.component';
import { ThemeService } from '../../shared/theme/theme.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LanguagePickerComponent],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellComponent {
  private readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  private readonly openAlerts = inject(OpenAlerts);
  private readonly lastField = inject(LastField);
  private readonly router = inject(Router);

  protected readonly t = t;
  protected readonly user = this.auth.getUser();
  protected readonly demo = !!inject(DEMO, { optional: true });
  protected readonly alertCount = this.openAlerts.count;
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /**
   * O painel de um talhão também é o Dashboard, o que o routerLinkActive não sabe. Já nele, o link
   * troca a entrada do histórico, senão o primeiro "voltar" cairia na mesma tela.
   */
  protected readonly onDashboard = computed(() => /^\/(dashboard|fields)([/?#]|$)/.test(this.url()));
  protected readonly links = [
    { path: '/map', label: () => t().nav.map, icon: 'pi pi-map' },
    { path: '/alerts', label: () => t().nav.alerts, icon: 'pi pi-bell' },
    { path: '/farms', label: () => t().nav.farms, icon: 'pi pi-th-large' },
    { path: '/rules', label: () => t().nav.rules, icon: 'pi pi-sliders-h' },
  ];

  constructor() {
    // Depois da primeira tela: se ela já pediu o estado dos talhões, não pede de novo.
    // 40 s entre consultas, acima dos 30 s das telas, que assim mantêm o número sozinhas.
    const refresh = () => this.openAlerts.refreshIfOlderThan(35_000);
    afterNextRender(refresh);
    autoRefresh(refresh, 40_000);
    inject(DestroyRef).onDestroy(() => {
      this.openAlerts.clear();
      this.lastField.id = null;
    });
  }

  protected signOut() {
    this.auth.logout();
  }

  /** Um link para "#conteudo" sairia da rota, por causa do <base href>. */
  protected skip(event: Event, content: HTMLElement) {
    event.preventDefault();
    content.focus();
  }
}
