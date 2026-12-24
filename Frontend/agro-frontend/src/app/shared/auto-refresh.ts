import { DOCUMENT, DestroyRef, inject } from '@angular/core';

/**
 * Chama `refresh` a cada intervalo enquanto a aba está visível e, na volta, na hora se o intervalo
 * já passou. Para quando o componente é destruído. Usar no construtor.
 */
export function autoRefresh(refresh: () => void, everyMs = 30_000): void {
  const document = inject(DOCUMENT);
  const visible = () => document.visibilityState === 'visible';
  let last = Date.now();
  let timer: ReturnType<typeof setInterval>;

  const run = () => {
    last = Date.now();
    refresh();
  };
  const schedule = () => {
    clearInterval(timer);
    timer = setInterval(() => visible() && run(), everyMs);
  };
  const onVisibility = () => {
    if (!visible() || Date.now() - last < everyMs) return;
    run();
    schedule();
  };

  schedule();
  document.addEventListener('visibilitychange', onVisibility);
  inject(DestroyRef).onDestroy(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  });
}
