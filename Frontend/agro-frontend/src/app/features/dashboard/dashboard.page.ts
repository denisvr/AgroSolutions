import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';

import { LastField } from '../../core/last-field';
import { OpenAlerts } from '../../core/open-alerts';
import { t } from '../../i18n/i18n';
import { FarmApiService } from '../farm/api/farm.service';
import { homeField } from './home-field';

/** A porta de entrada: escolhe um talhão e abre o painel dele. */
@Component({
  selector: 'app-dashboard-page',
  template: `
    <div class="page">
      <h1>{{ t().nav.dashboard }}</h1>
      @if (failed()) {
        <div class="notice" role="alert">
          <span>{{ t().common.loadFarmsFailed }}</span>
          <button type="button" class="button" (click)="load()">{{ t().common.retry }}</button>
        </div>
      } @else {
        <p class="empty" role="status">
          <i class="pi pi-spin pi-spinner" aria-hidden="true"></i> {{ t().map.loading }}
        </p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPage {
  private readonly router = inject(Router);
  private readonly farmApi = inject(FarmApiService);
  private readonly openAlerts = inject(OpenAlerts);
  private readonly lastField = inject(LastField);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = t;
  protected readonly failed = signal(false);

  constructor() {
    this.load();
  }

  protected load() {
    this.failed.set(false);
    forkJoin({
      farms: this.farmApi.getAllWithFields(),
      statuses: this.openAlerts.load().pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ farms, statuses }) => {
          const fieldId = homeField(farms, statuses, this.lastField.id, new Date());
          // Sem entrada no histórico: voltar não pode trazer de novo para cá.
          this.router.navigate(fieldId ? ['/fields', fieldId] : ['/map'], { replaceUrl: true });
        },
        error: () => this.failed.set(true),
      });
  }
}
