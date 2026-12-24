import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';

import { AlertsApiService } from '../alerts/api/alerts.service';
import { FieldStatusResponse } from '../alerts/api/alerts.models';
import { FarmApiService } from '../farm/api/farm.service';
import { FarmWithFieldsResponse } from '../farm/api/farm.models';
import { FieldListComponent } from './field-list.component';
import { FieldMapComponent } from './field-map.component';
import { buildRows, groupByPosition, summarize } from './map-model';

interface Snapshot {
  farms: FarmWithFieldsResponse[];
  /** Nulo quando a consulta de estado falhou. */
  statuses: FieldStatusResponse[] | null;
  loadedAt: Date;
}

@Component({
  selector: 'app-map-page',
  imports: [DatePipe, RouterLink, FieldListComponent, FieldMapComponent],
  templateUrl: './map.page.html',
  styleUrls: ['../../shared/page.scss', './map.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapPage {
  private readonly farmApi = inject(FarmApiService);
  private readonly alertsApi = inject(AlertsApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly data = signal<Snapshot | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly focus = signal<{ fieldId: string } | null>(null);
  protected readonly reveal = signal<{ fieldId: string } | null>(null);

  protected readonly rows = computed(() => {
    const data = this.data();
    return data ? buildRows(data.farms, data.statuses, data.loadedAt) : [];
  });
  protected readonly points = computed(() => groupByPosition(this.rows()));
  protected readonly summary = computed(() => summarize(this.rows()));

  constructor() {
    this.load();
  }

  protected load() {
    this.loading.set(true);

    forkJoin({
      farms: this.farmApi.getAllWithFields(),
      statuses: this.alertsApi.getAllStatuses().pipe(catchError(() => of(null))),
    })
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.data.set({ ...result, loadedAt: new Date() });
          this.failed.set(false);
        },
        error: () => this.failed.set(true),
      });
  }

  /** Clique na lista: o mapa vai até o talhão. */
  protected selectFromList(fieldId: string) {
    this.selectedId.set(fieldId);
    this.focus.set({ fieldId });
  }

  /** Clique no mapa: a lista rola até o talhão. */
  protected selectFromMap(fieldId: string) {
    this.selectedId.set(fieldId);
    this.reveal.set({ fieldId });
  }
}
