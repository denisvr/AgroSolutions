import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, catchError, distinctUntilChanged, forkJoin, map, of, tap } from 'rxjs';

import { describeError } from '../../../shared/api-error';
import { bySeverity, severityOf } from '../../../shared/field-state';
import { Loader } from '../../../shared/loader';
import { FarmWithFieldsResponse } from '../../farm/api/farm.models';
import { FarmApiService } from '../../farm/api/farm.service';
import { AlertResponse } from '../api/alerts.models';
import { AlertsApiService } from '../api/alerts.service';
import { alertTypeName } from './alert-type';

type Filter = 'open' | 'resolved' | 'all';

const PAGE_SIZE = 50;

const FILTERS: { value: Filter; label: string; title: string; empty: string }[] = [
  {
    value: 'open',
    label: 'Abertos',
    title: 'Alertas abertos',
    empty: 'Nenhum alerta aberto.',
  },
  {
    value: 'resolved',
    label: 'Resolvidos',
    title: 'Alertas resolvidos',
    empty: 'Nenhum alerta resolvido.',
  },
  {
    value: 'all',
    label: 'Todos',
    title: 'Todos os alertas',
    empty: 'Nenhum alerta neste talhão.',
  },
];

/** Sem talhão no endereço: os alertas abertos de todos, com os críticos e os mais recentes antes. */
@Component({
  selector: 'app-alerts-page',
  imports: [DatePipe, RouterLink],
  templateUrl: './alerts.page.html',
  styleUrls: ['../../../shared/page.scss', './alerts.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertsPage {
  private readonly router = inject(Router);
  private readonly farmApi = inject(FarmApiService);
  private readonly alertsApi = inject(AlertsApiService);

  protected readonly farms = new Loader<FarmWithFieldsResponse[]>();
  protected readonly list = new Loader<AlertResponse[]>();

  /** Vazio: todos os talhões. */
  protected readonly fieldId = signal('');
  protected readonly filter = signal<Filter>('open');
  private readonly limit = signal(PAGE_SIZE);
  /** Alertas com a resolução pedida. */
  protected readonly resolving = signal<ReadonlySet<string>>(new Set());
  protected readonly resolvingAll = signal(false);
  protected readonly resolveError = signal<string | null>(null);
  protected readonly announcement = signal('');

  private readonly names = computed(() => {
    const names = new Map<string, { field: string; farm: string }>();
    for (const farm of this.farms.data() ?? []) {
      for (const field of farm.fields) names.set(field.id, { field: field.name, farm: farm.name });
    }
    return names;
  });
  protected readonly current = computed(() => this.names().get(this.fieldId()));
  protected readonly unknown = computed(
    () => this.fieldId() !== '' && this.farms.data() !== null && !this.current(),
  );

  protected readonly view = computed(
    () => FILTERS.find((f) => f.value === (this.fieldId() ? this.filter() : 'open'))!,
  );
  private readonly matching = computed(() => {
    const alerts = this.list.data() ?? [];
    const filter = this.view().value;
    return filter === 'all'
      ? alerts
      : alerts.filter((a) => !!a.resolvedAtUtc === (filter === 'resolved'));
  });
  protected readonly rows = computed(() =>
    this.fieldId() ? this.matching().slice(0, this.limit()) : this.matching(),
  );
  protected readonly hasMore = computed(() => this.rows().length < this.matching().length);
  protected readonly openCount = computed(
    () => (this.list.data() ?? []).filter((a) => !a.resolvedAtUtc).length,
  );

  protected readonly filters = FILTERS;
  protected readonly severityOf = severityOf;
  protected readonly typeName = alertTypeName;
  protected readonly nameOf = (fieldId: string) => this.names().get(fieldId);

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  /** Muda a cada talhão: a resposta de uma resolução pedida em outro é ignorada. */
  private generation = 0;
  private destroyed = false;
  private readonly injector = inject(Injector);

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(
        map((q) => q.get('fieldId')?.toLowerCase() ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((fieldId) => {
        this.fieldId.set(fieldId);
        this.showField();
      });
    this.loadFarms();

    inject(DestroyRef).onDestroy(() => {
      this.generation++;
      this.destroyed = true;
      this.farms.cancel();
      this.list.cancel();
    });
  }

  protected selectField(fieldId: string) {
    this.router.navigate(['/alerts'], { queryParams: fieldId ? { fieldId } : {} });
  }

  protected selectFilter(filter: Filter) {
    this.filter.set(filter);
    this.limit.set(PAGE_SIZE);
  }

  protected showMore() {
    const first = this.rows().length;
    this.limit.update((limit) => limit + PAGE_SIZE);
    // O botão pode sumir: o foco vai para a primeira linha nova.
    afterNextRender(() => this.host.querySelectorAll<HTMLElement>('.alert')[first]?.focus(), {
      injector: this.injector,
    });
  }

  protected refresh() {
    this.loadFarms();
    this.loadList();
  }

  protected loadFarms() {
    this.farms.load(
      this.farmApi.getAllWithFields().pipe(
        tap((farms) => {
          const id = this.fieldId();
          if (id && !farms.some((farm) => farm.fields.some((f) => f.id === id))) this.list.reset();
        }),
      ),
    );
  }

  protected loadList(keep = true) {
    if (this.unknown()) return;

    const fieldId = this.fieldId();
    this.list.load(fieldId ? this.alertsApi.getByField(fieldId) : this.openAlertsOfAllFields(), {
      keep,
    });
  }

  protected resolve(alert: AlertResponse) {
    if (this.resolvingAll() || this.resolving().has(alert.id)) return;

    this.resolving.update((ids) => new Set(ids).add(alert.id));
    const name = this.fieldId() ? '' : this.nameOf(alert.fieldId)?.field;
    const what = `${alertTypeName(alert.type)}${name ? `, ${name}` : ''}`;

    this.send([alert], () => `Alerta resolvido: ${what}.`, `[data-alert="${alert.id}"]`);
  }

  protected resolveAll() {
    const current = this.current();
    if (!current || this.resolvingAll()) return;

    // Só os que estão na tela: um alerta aberto depois da lista não foi visto.
    const open = (this.list.data() ?? []).filter((a) => !a.resolvedAtUtc);
    const what = open.length === 1 ? 'o alerta aberto' : `os ${open.length} alertas abertos`;
    const question = `Resolver ${what} do talhão "${current.field}" da fazenda "${current.farm}"?`;
    if (!window.confirm(question)) return;

    this.resolvingAll.set(true);
    this.send(
      open,
      (count) => (count === 1 ? '1 alerta resolvido.' : `${count} alertas resolvidos.`),
      '.resolve-all',
    );
  }

  private send(alerts: AlertResponse[], done: (count: number) => string, focused: string) {
    const generation = this.generation;
    this.resolveError.set(null);
    this.announcement.set('');

    const requests = alerts.map((alert) =>
      this.alertsApi.resolveById(alert.id).pipe(
        map(({ resolvedAtUtc }) => ({ alert, resolvedAtUtc, error: null as unknown })),
        catchError((error: unknown) => of({ alert, resolvedAtUtc: null, error })),
      ),
    );

    // Sem cancelar ao trocar de talhão: os pedidos já podem estar no servidor.
    forkJoin(requests).subscribe((results) => {
      const resolved = results.filter((r) => r.resolvedAtUtc !== null);
      const failed = results.filter((r) => r.resolvedAtUtc === null);

      if (generation !== this.generation) {
        // A tela atual pode ter sido carregada antes de o servidor gravar: atualiza em silêncio.
        const fieldId = this.fieldId();
        if (!this.destroyed && resolved.some((r) => !fieldId || r.alert.fieldId === fieldId)) {
          this.showResolved(resolved);
        }
        return;
      }

      this.resolvingAll.set(false);
      // Depois de resolvido o botão não volta, então só uma falha libera o alerta.
      const released = new Set(failed.map((r) => r.alert.id));
      this.resolving.update((ids) => new Set([...ids].filter((id) => !released.has(id))));

      if (failed.length) {
        const which = alerts.length === 1 ? '' : ` ${failed.length} de ${alerts.length} alertas`;
        this.resolveError.set(
          `Não foi possível resolver${which}. ${describeError(failed[0].error)}`,
        );
      }
      if (!resolved.length) return;

      this.announcement.set(done(resolved.length));
      // A linha ou o botão vai sumir: o foco não pode cair no <body>.
      const active = document.activeElement;
      if (!failed.length && (active === document.body || active?.closest(focused))) {
        this.heading()?.nativeElement.focus();
      }
      this.showResolved(resolved);
    });
  }

  /** Marca já na lista, para o caso de a atualização falhar, e depois atualiza. */
  private showResolved(results: { alert: AlertResponse; resolvedAtUtc: string | null }[]) {
    const times = new Map(results.map((r) => [r.alert.id, r.resolvedAtUtc]));
    this.list.data.update(
      (alerts) =>
        alerts?.map((a) => (times.has(a.id) ? { ...a, resolvedAtUtc: times.get(a.id) } : a)) ??
        null,
    );
    this.loadList();
  }

  private openAlertsOfAllFields(): Observable<AlertResponse[]> {
    return this.alertsApi.getAllStatuses().pipe(
      map((statuses) =>
        bySeverity(
          statuses
            .flatMap((s) => s.activeAlerts.map((a) => ({ ...a, fieldId: s.fieldId })))
            .sort((a, b) => Date.parse(b.triggeredAtUtc) - Date.parse(a.triggeredAtUtc)),
        ),
      ),
    );
  }

  private showField() {
    this.generation++;
    this.filter.set('open');
    this.limit.set(PAGE_SIZE);
    this.resolving.set(new Set());
    this.resolvingAll.set(false);
    this.resolveError.set(null);
    this.announcement.set('');

    this.list.reset();
    this.loadList(false);
  }
}
