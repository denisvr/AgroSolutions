import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, defer, tap } from 'rxjs';

import { FieldStatusResponse } from '../features/alerts/api/alerts.models';
import { AlertsApiService } from '../features/alerts/api/alerts.service';

/** Estado dos talhões que alimenta o número de alertas no menu. */
@Injectable({ providedIn: 'root' })
export class OpenAlerts {
  private readonly api = inject(AlertsApiService);
  private readonly list = signal<FieldStatusResponse[] | null>(null);
  /** Nulo até a primeira resposta. */
  readonly statuses = this.list.asReadonly();
  readonly count = computed(() =>
    (this.list() ?? []).reduce((sum, s) => sum + s.activeAlerts.length, 0),
  );

  private asked = 0;
  private applied = 0;
  private askedAt = 0;
  private pending?: Subscription;

  /** Consulta o estado e atualiza o número. Para a tela que também precisa da lista. */
  load(): Observable<FieldStatusResponse[]> {
    return defer(() => {
      const request = ++this.asked;
      this.askedAt = Date.now();
      return this.api.getAllStatuses().pipe(
        tap((statuses) => {
          // Uma resposta atrasada não desfaz outra pedida depois.
          if (request < this.applied) return;
          this.applied = request;
          this.list.set(statuses);
        }),
      );
    });
  }

  /** Pede de novo, por exemplo depois de resolver um alerta. Em caso de falha, fica o que havia. */
  refresh() {
    this.pending?.unsubscribe();
    this.pending = this.load().subscribe({ error: () => undefined });
  }

  /** Só pede se ninguém pediu há pouco, para não repetir o pedido da tela aberta. */
  refreshIfOlderThan(ms: number) {
    if (Date.now() - this.askedAt >= ms) this.refresh();
  }

  /** Ao sair: o próximo usuário não pode ver os alertas deste. */
  clear() {
    this.pending?.unsubscribe();
    this.applied = ++this.asked;
    this.askedAt = 0;
    this.list.set(null);
  }
}
