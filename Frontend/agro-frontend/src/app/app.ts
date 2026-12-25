import { Component, OnInit, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { Router, RouterOutlet } from '@angular/router';
import { PrimeNG } from 'primeng/config';
import { DEMO } from './core/demo';
import { language, t } from './i18n/i18n';
import { ThemeService } from './shared/theme/theme.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  protected readonly demoNotice = inject(DEMO, { optional: true });

  constructor(private theme: ThemeService) {
    const primeng = inject(PrimeNG);
    const router = inject(Router);
    const title = inject(Title);

    effect(() => {
      const { close } = t().common;
      untracked(() => primeng.setTranslation({ aria: { ...primeng.translation.aria, close } }));
    });

    // O título da rota só é pedido na navegação; na troca de idioma, é pedido de novo aqui.
    effect(() => {
      language();
      let route = router.routerState.snapshot.root;
      while (route.firstChild) route = route.firstChild;
      const resolve = route.routeConfig?.title;
      if (typeof resolve === 'function') title.setTitle((resolve as () => string)());
    });
  }

  ngOnInit(): void {
    this.theme.init();
  }
}
