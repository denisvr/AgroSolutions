import { computed, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { describeError } from './api-error';

/** Uma consulta da tela: dados, erro e carregamento. Um pedido novo cancela o anterior. */
export class Loader<T> {
  readonly data = signal<T | null>(null);
  private readonly failure = signal<unknown>(undefined);
  /** Traduzido na leitura, para acompanhar a troca de idioma. */
  readonly error = computed(() =>
    this.failure() === undefined ? null : describeError(this.failure()),
  );
  readonly loading = signal(false);
  private subscription?: Subscription;

  /**
   * `keep: false` para outro assunto (outro talhão ou período): os dados antigos somem já.
   * O erro de antes só sai quando um pedido dá certo, para a tela não dizer que não há nada
   * enquanto tenta de novo.
   */
  load(request: Observable<T>, { keep = true } = {}) {
    this.cancel();
    if (!keep) {
      this.data.set(null);
      this.failure.set(undefined);
    }
    this.loading.set(true);

    this.subscription = request.subscribe({
      next: (data) => {
        this.data.set(data);
        this.failure.set(undefined);
      },
      error: (err: unknown) => {
        this.failure.set(err ?? null);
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
    this.failure.set(undefined);
  }
}
