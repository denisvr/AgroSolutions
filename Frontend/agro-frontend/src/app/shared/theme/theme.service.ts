import { Injectable, signal } from '@angular/core';

export type AppTheme = 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly storageKey = 'agro.theme';
  private readonly current = signal<AppTheme>(this.getTheme());
  /** Para quem precisa redesenhar quando o tema muda, como os gráficos em canvas. */
  readonly theme = this.current.asReadonly();

  init() {
    const saved = (localStorage.getItem(this.storageKey) as AppTheme | null) ?? null;

    if (saved) {
      this.setTheme(saved);
      return;
    }

    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? true;
    this.setTheme(prefersDark ? 'dark' : 'light');
  }

  getTheme(): AppTheme {
    const t = document.documentElement.getAttribute('data-theme');
    return (t === 'light' ? 'light' : 'dark');
  }

  setTheme(theme: AppTheme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(this.storageKey, theme);
    this.current.set(theme);
  }

  toggle() {
    this.setTheme(this.getTheme() === 'dark' ? 'light' : 'dark');
  }
}
