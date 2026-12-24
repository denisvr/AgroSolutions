import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription, catchError, finalize, forkJoin, map, of } from 'rxjs';

import { OpenAlerts } from '../../core/open-alerts';
import { t } from '../../i18n/i18n';
import { describeError } from '../../shared/api-error';
import { autoRefresh } from '../../shared/auto-refresh';
import { clock } from '../../shared/format';
import { FieldStatusResponse } from '../alerts/api/alerts.models';
import { FarmWithFieldsResponse } from '../farm/api/farm.models';
import { FarmApiService } from '../farm/api/farm.service';
import { SimulationScenario } from '../sensor/api/sensor.models';
import { SensorApiService } from '../sensor/api/sensor.service';
import { FieldListComponent } from './field-list.component';
import { FieldMapComponent } from './field-map.component';
import { buildRows, finding, groupByPosition, hasNoReadings, summarize } from './map-model';

interface Snapshot {
  farms: FarmWithFieldsResponse[];
  /** Nulo quando nenhuma consulta de estado deu certo ainda. */
  statuses: FieldStatusResponse[] | null;
  loadedAt: Date;
}

/** Cenários dos primeiros talhões nos dados de demonstração; os outros ficam normais. */
const DEMO_SCENARIOS: SimulationScenario[] = ['drought', 'disease', 'heavyrain'];
/** As leituras simuladas são processadas aos poucos. */
const REFRESH_AFTER_MS = [1000, 3000, 6000, 10_000];
/** 50 leituras a cada 30 minutos: mais que as 24 h que a regra de seca precisa. */
const DEMO_BURST = { count: 50, stepSeconds: 1800 };

@Component({
  selector: 'app-map-page',
  imports: [RouterLink, FieldListComponent, FieldMapComponent],
  templateUrl: './map.page.html',
  styleUrl: './map.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapPage {
  private readonly farmApi = inject(FarmApiService);
  private readonly sensorApi = inject(SensorApiService);
  private readonly openAlerts = inject(OpenAlerts);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly data = signal<Snapshot | null>(null);
  /** Só o pedido feito pelo botão; o automático não mexe na tela. */
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly statusFailed = signal(false);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly focus = signal<{ fieldId: string } | null>(null);
  protected readonly reveal = signal<{ fieldId: string } | null>(null);
  protected readonly demo = signal<'idle' | 'sending' | 'waiting'>('idle');
  private readonly demoFailure = signal<unknown>(null);
  protected readonly demoError = computed(() =>
    this.demoFailure() === null ? null : describeError(this.demoFailure()),
  );
  protected readonly t = t;
  protected readonly clock = clock;
  /** Os talhões que receberam a simulação. */
  private readonly demoFields = signal<string[]>([]);

  protected readonly rows = computed(() => {
    const data = this.data();
    return data ? buildRows(data.farms, data.statuses, data.loadedAt) : [];
  });
  protected readonly farms = computed(
    () => this.data()?.farms.filter((farm) => farm.fields.length) ?? [],
  );
  private readonly chosenFarm = signal('');
  /** Vazio: todas. Também quando a fazenda escolhida deixou de existir ou sobrou uma só. */
  protected readonly farmId = computed(() => {
    const farms = this.farms();
    return farms.length > 1 && farms.some((f) => f.id === this.chosenFarm())
      ? this.chosenFarm()
      : '';
  });
  /** Os talhões na tela: a lista, o mapa e a conclusão seguem o filtro. */
  protected readonly shown = computed(() => {
    const farmId = this.farmId();
    return farmId ? this.rows().filter((row) => row.farmId === farmId) : this.rows();
  });
  // Marcas iguais não são redesenhadas, para não tirar o foco do mapa.
  protected readonly points = computed(() => groupByPosition(this.shown()), {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  protected readonly title = computed(() =>
    this.shown().length ? finding(this.shown()) : t().nav.map,
  );
  protected readonly summary = computed(() => summarize(this.shown()));
  protected readonly firstRun = computed(() => hasNoReadings(this.rows()));
  /** Algum talhão simulado ainda não mostra leituras. */
  protected readonly demoPending = computed(() =>
    this.demoFields().some(
      (id) => !this.rows().find((row) => row.fieldId === id)?.lastReadingAt,
    ),
  );

  private request?: Subscription;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    this.load();
    autoRefresh(() => {
      if (!this.request || this.request.closed) this.load();
    });
    this.destroyRef.onDestroy(() => this.timers.forEach(clearTimeout));
  }

  protected load(manual = false) {
    this.request?.unsubscribe();
    if (manual || !this.data()) this.loading.set(true);

    this.request = forkJoin({
      farms: this.farmApi.getAllWithFields(),
      statuses: this.openAlerts.load().pipe(
        map((statuses): FieldStatusResponse[] | null => statuses),
        catchError(() => of(null)),
      ),
    })
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ farms, statuses }) => {
          const last = this.data();
          this.failed.set(false);
          this.statusFailed.set(statuses === null);
          this.keepFocus();
          // Sem o estado novo, fica o de antes, com a data dele.
          this.data.set(
            statuses === null && last?.statuses
              ? { farms, statuses: last.statuses, loadedAt: last.loadedAt }
              : { farms, statuses, loadedAt: new Date() },
          );
        },
        error: () => this.failed.set(true),
      });
  }

  protected selectFarm(farmId: string) {
    this.chosenFarm.set(farmId);
    this.selectedId.set(null);
    this.focus.set(null);
    this.reveal.set(null);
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

  protected createDemo() {
    const fields = (this.data()?.farms ?? []).flatMap((farm) => farm.fields);
    this.demo.set('sending');
    this.demoFailure.set(null);

    // Sem cancelar ao sair: o servidor pode estar no meio da gravação.
    forkJoin(
      fields.map((field, i) =>
        this.sensorApi
          .simulateBurst({
            fieldId: field.id,
            ...DEMO_BURST,
            scenario: DEMO_SCENARIOS[i] ?? 'normal',
            onlyIfEmpty: true,
          })
          .pipe(
            map(() => ({ sent: field.id, error: null })),
            catchError((err: unknown) =>
              // 409: o talhão já tem leituras, que ficam como estão.
              of({
                sent: null,
                error: err instanceof HttpErrorResponse && err.status === 409 ? null : err,
              }),
            ),
          ),
      ),
    ).subscribe((results) => {
      if (this.destroyRef.destroyed) {
        this.openAlerts.refresh();
        return;
      }

      this.demoFailure.set(results.find((r) => r.error !== null)?.error ?? null);
      this.demoFields.set(results.flatMap((r) => r.sent ?? []));
      if (results.every((r) => r.error !== null)) {
        this.demo.set('idle');
        return;
      }

      this.demo.set('waiting');
      this.timers = REFRESH_AFTER_MS.map((delay, i) =>
        setTimeout(() => {
          this.load();
          if (i === REFRESH_AFTER_MS.length - 1) this.demo.set('idle');
        }, delay),
      );
    });
  }

  /** Reordenar a lista move os elementos, e o navegador tira o foco de quem é movido. */
  private keepFocus() {
    const active = this.document.activeElement as HTMLElement | null;
    if (!active || active === this.document.body) return;

    afterNextRender(
      () => {
        if (active.isConnected && this.document.activeElement !== active) {
          active.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }
}
