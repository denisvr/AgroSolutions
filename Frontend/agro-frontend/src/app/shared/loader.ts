import { signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { describeError } from './api-error';

/** Uma consulta da tela: dados, erro e carregamento. Um pedido novo cancela o anterior. */
export class Loader<T> {
  readonly data = signal<T | null>(null);
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);
  private subscription?: Subscription;

  /** `keep: false` para outro assunto (outro talhão ou período): os dados antigos somem já. */
  load(request: Observable<T>, { keep = true } = {}) {
    this.cancel();
    if (!keep) this.data.set(null);
    this.error.set(null);
    this.loading.set(true);

    this.subscription = request.subscribe({
      next: (data) => this.data.set(data),
      error: (err: unknown) => {
        this.error.set(describeError(err));
        this.loading.set(false);
      },
      complete: () => this.loading.set(false),
    });
  }

  cancel() {
    this.subscription?.unsubscribe();
    this.loading.set(false);
  }

  reset() {
    this.cancel();
    this.data.set(null);
    this.error.set(null);
  }
}
