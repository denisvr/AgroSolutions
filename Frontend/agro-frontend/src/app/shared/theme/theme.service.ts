import { Injectable, signal } from '@angular/core';

export type AppTheme = 'light' | 'dark';

/** A mesma escolha é feita pelo script do index.html, antes de a primeira tela ser pintada. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly storageKey = 'agro.theme';
  private readonly current = signal<AppTheme>(this.getTheme());
  /** Para quem precisa redesenhar quando o tema muda, como os gráficos em canvas. */
  readonly theme = this.current.asReadonly();

  /** O tema salvo; sem um, o do sistema, que não é salvo para continuar sendo seguido. */
  init() {
    const saved = localStorage.getItem(this.storageKey);
    if (saved === 'light' || saved === 'dark') {
      this.apply(saved);
    } else {
      this.apply(window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    }
  }

  getTheme(): AppTheme {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  setTheme(theme: AppTheme) {
    localStorage.setItem(this.storageKey, theme);
    this.apply(theme);
  }

  toggle() {
    this.setTheme(this.getTheme() === 'dark' ? 'light' : 'dark');
  }

  private apply(theme: AppTheme) {
    document.documentElement.setAttribute('data-theme', theme);
    this.current.set(theme);
  }
}
