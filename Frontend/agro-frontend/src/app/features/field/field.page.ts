import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConfirmationService, MenuItem } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { MenuModule } from 'primeng/menu';
import { Observable, combineLatest, distinctUntilChanged, map, tap } from 'rxjs';

import { DEMO } from '../../core/demo';
import { LastField } from '../../core/last-field';
import { OpenAlerts } from '../../core/open-alerts';
import { alertText } from '../../i18n/alert-text';
import { cropName } from '../../i18n/crops';
import { t } from '../../i18n/i18n';
import { describeError } from '../../shared/api-error';
import { findField } from '../../shared/field-data';
import { clock, dateTime, dayTime } from '../../shared/format';
import {
  STATE_INFO,
  bySeverity,
  numberText,
  percentText,
  reasonOf,
  severityOf,
  stateOf,
  timeAgo,
} from '../../shared/field-state';
import { Loader } from '../../shared/loader';
import { MoistureBarComponent } from '../../shared/moisture-bar.component';
import { FieldStatusResponse } from '../alerts/api/alerts.models';
import { AlertsApiService } from '../alerts/api/alerts.service';
import { WeatherForecastResponse } from '../alerts/api/weather.models';
import { WeatherApiService } from '../alerts/api/weather.service';
import { FarmWithFieldsResponse } from '../farm/api/farm.models';
import { FarmApiService } from '../farm/api/farm.service';
import { buildRows } from '../map/map-model';
import { SimulationScenario } from '../sensor/api/sensor.models';
import { SensorApiService } from '../sensor/api/sensor.service';
import { formatDayLabel } from './day-label';
import {
  BURSTS,
  RANGES,
  Range,
  Series,
  buildSeries,
  describeLine,
  describeRain,
  parseRange,
  peak,
  slotStarts,
  stats,
  total,
} from './field-model';
import { ReadingsTabComponent } from './readings-tab.component';
import { RulesTabComponent } from './rules-tab.component';
import { SensorKeyComponent } from './sensor-key.component';
import { TimeChartComponent } from './time-chart.component';

/** Depois de uma simulação, as leituras são processadas aos poucos. */
const REFRESH_AFTER_MS = [1000, 3000, 6000, 10_000];

const TABS = ['regras', 'leituras'] as const;
type Tab = (typeof TABS)[number];

@Component({
  selector: 'app-field-page',
  imports: [
    RouterLink,
    ConfirmDialogModule,
    MenuModule,
    MoistureBarComponent,
    ReadingsTabComponent,
    RulesTabComponent,
    SensorKeyComponent,
    TimeChartComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './field.page.html',
  styleUrl: './field.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FieldPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly farmApi = inject(FarmApiService);
  private readonly alertsApi = inject(AlertsApiService);
  private readonly sensorApi = inject(SensorApiService);
  private readonly weatherApi = inject(WeatherApiService);
  private readonly openAlerts = inject(OpenAlerts);
  private readonly lastField = inject(LastField);
  private readonly confirmation = inject(ConfirmationService);
  protected readonly demo = !!inject(DEMO, { optional: true });

  protected readonly farms = new Loader<FarmWithFieldsResponse[]>();
  protected readonly status = new Loader<{ value: FieldStatusResponse; at: Date }>();
  protected readonly series = new Loader<Series>();
  protected readonly weather = new Loader<WeatherForecastResponse>();

  protected readonly fieldId = signal('');
  protected readonly range = signal<Range>('7d');
  protected readonly tab = toSignal(
    this.route.queryParamMap.pipe(
      map((q): Tab => TABS.find((tab) => tab === q.get('tab')) ?? 'regras'),
    ),
    { initialValue: 'regras' as Tab },
  );
  /** Muda quando as abas de regras e de leituras devem carregar de novo. */
  protected readonly version = signal(0);
  protected readonly updatedAt = signal<Date | null>(null);
  /** `last`: o último recarregamento depois de uma simulação foi pedido. */
  private readonly phase = signal<'idle' | 'sending' | 'waiting' | 'last' | 'sent'>('idle');
  protected readonly simulating = computed(() => this.phase() === 'sending');
  protected readonly processing = computed(() => ['waiting', 'last'].includes(this.phase()));
  protected readonly sent = computed(() => this.phase() === 'sent');
  private readonly simulationFailure = signal<unknown>(null);
  protected readonly simulationError = computed(() => {
    const error = this.simulationFailure();
    return error === null ? null : describeError(error);
  });

  protected readonly current = computed(() => findField(this.farms.data(), this.fieldId()));
  protected readonly unknown = computed(() => this.farms.data() !== null && !this.current());
  protected readonly farmsWithFields = computed(
    () => this.farms.data()?.filter((farm) => farm.fields.length) ?? [],
  );

  protected readonly state = computed(() => {
    const status = this.status.data();
    if (status) return stateOf(status.value, status.at);
    return this.status.error() ? 'unavailable' : null;
  });
  protected readonly reason = computed(() => {
    const status = this.status.data();
    return status ? reasonOf(status.value, status.at) : null;
  });
  protected readonly alerts = computed(() =>
    bySeverity(this.status.data()?.value.activeAlerts ?? []),
  );
  /** Nulo enquanto o estado não é conhecido, ou se a última consulta falhou. */
  protected readonly openAlertList = computed(() =>
    this.status.error() ? null : (this.status.data()?.value.activeAlerts ?? null),
  );
  /** Depois de uma falha, os números do período são os de antes: não aparecem como os de agora. */
  private readonly periodSeries = computed(() =>
    this.series.error() ? null : this.series.data(),
  );
  protected readonly period = computed(() => {
    const series = this.periodSeries();
    if (!series) return null;

    const rainPeak = peak(series.rain);
    return {
      hourly: series.range === '24h',
      moisture: stats(series.moisture),
      temperature: stats(series.temperature),
      rain: total(series.rain),
      rainPeak:
        rainPeak && rainPeak.value > 0
          ? { value: rainPeak.value, label: series.labels[rainPeak.index] }
          : null,
    };
  });
  /** Nulo quando a contagem não é conhecida: nunca zero nesse caso. */
  protected readonly alertCounts = computed(() => {
    const alerts = this.openAlertList();
    return (
      alerts && {
        total: alerts.length,
        critical: alerts.filter((a) => a.severity === 'Critical').length,
        warning: alerts.filter((a) => a.severity === 'Warning').length,
      }
    );
  });
  protected readonly rainLabel = computed(
    () => t().field.rainIn(RANGES.find((r) => r.value === this.range())!.label),
  );
  protected readonly charts = computed(() => {
    const series = this.series.data();
    if (!series?.hasReadings) return null;

    const limit = this.status.data()?.value.droughtLimitPercent ?? null;
    return {
      ...series,
      limit,
      moistureSummary:
        describeLine(t().moisture.soilMoisture, series, series.moisture, percentText) +
        (limit === null ? '' : ` ${t().field.limitSummary(percentText(limit))}`),
      temperatureSummary: describeLine(
        t().field.temperature,
        series,
        series.temperature,
        (value) => `${numberText(value)} °C`,
      ),
      rainSummary: describeRain(series),
    };
  });
  protected readonly rain3Days = computed(
    () => this.weather.data()?.daily.slice(0, 3).reduce((sum, d) => sum + d.precipSumMm, 0) ?? 0,
  );

  protected readonly menuItems = computed<MenuItem[]>(() => [
    {
      label: t().field.menuHeader,
      items: [
        { label: t().field.scenarios.normal, command: () => this.simulate('normal') },
        { label: t().field.scenarios.drought, command: () => this.simulate('drought') },
        { label: t().field.scenarios.heat, command: () => this.simulate('heat') },
        { label: t().field.scenarios.heavyrain, command: () => this.simulate('heavyrain') },
        { label: t().field.scenarios.disease, command: () => this.simulate('disease') },
        // A demonstração não tem de onde tirar o clima real.
        ...(this.demo
          ? []
          : [
              {
                label: t().field.scenarios.weather,
                disabled: !this.current()?.position,
                command: () => this.simulate('weather'),
              },
            ]),
      ],
    },
  ]);

  protected readonly ranges = RANGES;
  protected readonly tabs = TABS;
  protected readonly states = STATE_INFO;
  protected readonly severityOf = severityOf;
  protected readonly number = numberText;
  protected readonly timeAgo = timeAgo;
  protected readonly dayLabel = formatDayLabel;
  protected readonly t = t;
  protected readonly alertText = alertText;
  protected readonly cropName = cropName;
  protected readonly clock = clock;
  protected readonly dayTime = dayTime;
  protected readonly dateTime = dateTime;
  protected readonly percent = percentText;

  /** Muda a cada talhão: respostas e prazos de uma simulação anterior são ignorados. */
  private simulation = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    combineLatest([
      this.route.paramMap.pipe(
        map((p) => p.get('fieldId')!.toLowerCase()),
        distinctUntilChanged(),
      ),
      this.route.queryParamMap.pipe(
        map((q) => parseRange(q.get('range'))),
        distinctUntilChanged(),
      ),
    ])
      .pipe(takeUntilDestroyed())
      .subscribe(([fieldId, range]) => {
        this.range.set(range);
        if (fieldId === this.fieldId()) {
          this.loadStatus();
          this.loadSeries(false);
        } else {
          this.fieldId.set(fieldId);
          this.showField();
        }
      });
    this.loadFarms();

    // O painel volta ao último talhão aberto.
    effect(() => {
      const found = this.current();
      if (found) this.lastField.id = found.field.id;
    });

    effect(() => {
      if (this.phase() === 'last' && !this.status.loading() && !this.series.loading()) {
        this.phase.set('sent');
        this.openAlerts.refresh();
      }
    });

    inject(DestroyRef).onDestroy(() => {
      this.stopSimulation();
      [this.farms, this.status, this.series, this.weather].forEach((l) => l.cancel());
    });
  }

  protected selectField(fieldId: string) {
    this.router.navigate(['/fields', fieldId], { queryParamsHandling: 'preserve' });
  }

  /** Abre o talhão que mais precisa de atenção, na mesma ordem do mapa. */
  protected selectFarm(farmId: string) {
    const farm = this.farmsWithFields().find((f) => f.id === farmId);
    if (!farm) return;

    this.selectField(buildRows([farm], this.openAlerts.statuses(), new Date())[0].fieldId);
  }

  protected selectRange(range: Range) {
    this.setQuery({ range });
  }

  protected selectTab(tab: Tab) {
    this.setQuery({ tab: tab === 'regras' ? null : tab });
  }

  /** Setas, Home e End trocam de aba, como num grupo de abas comum. */
  protected onTabKey(event: KeyboardEvent, index: number) {
    const last = TABS.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;

    event.preventDefault();
    this.selectTab(TABS[next]);
    const buttons = (event.target as HTMLElement).parentElement!.children;
    (buttons[next] as HTMLElement).focus();
  }

  protected refresh() {
    if (this.sent()) this.phase.set('idle');
    this.loadFarms();
    this.loadStatus();
    this.loadSeries();
    this.version.update((v) => v + 1);
  }

  protected loadFarms() {
    this.farms.load(
      this.farmApi.getAllWithFields().pipe(tap((farms) => this.farmsArrived(farms))),
    );
  }

  protected loadStatus(keep = true) {
    if (this.unknown()) return;

    this.status.load(
      this.alertsApi.getFieldStatus(this.fieldId()).pipe(
        map((value) => ({ value, at: new Date() })),
        tap(({ at }) => this.updatedAt.set(at)),
      ),
      { keep },
    );
  }

  protected loadSeries(keep = true) {
    if (this.unknown()) return;

    const range = this.range();
    const now = new Date();
    const request = this.sensorApi.getSeries({
      fieldId: this.fieldId(),
      fromUtc: slotStarts(range, now)[0],
      toUtc: now,
      // Quinze minutos cabem nas horas locais de qualquer fuso; acima de uma hora o servidor erra.
      bucketMinutes: 15,
    });

    this.series.load(request.pipe(map((response) => buildSeries(range, now, response.points))), {
      keep,
    });
  }

  protected loadWeather(farms = this.farms.data()) {
    if (findField(farms, this.fieldId())?.position) {
      this.weather.load(this.weatherApi.getForecastByField(this.fieldId()));
    } else {
      this.weather.reset();
    }
  }

  private setQuery(queryParams: object) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  private showField() {
    this.stopSimulation();
    this.updatedAt.set(null);
    this.weather.reset();

    if (this.unknown()) {
      this.status.reset();
      this.series.reset();
      return;
    }

    this.loadStatus(false);
    this.loadSeries(false);
    if (this.farms.data()) this.loadWeather();
  }

  private farmsArrived(farms: FarmWithFieldsResponse[]) {
    if (findField(farms, this.fieldId())) {
      this.loadWeather(farms);
    } else {
      this.stopSimulation();
      [this.status, this.series, this.weather].forEach((l) => l.reset());
    }
  }

  private simulate(kind: SimulationScenario | 'weather') {
    const simulation = this.simulation;
    this.confirmation.confirm({
      header: t().field.simulate,
      message: t().field.simulateConfirm,
      acceptLabel: t().field.simulateAction,
      rejectLabel: t().common.cancel,
      rejectButtonStyleClass: 'p-button-outlined',
      accept: () => {
        // O talhão pode ter mudado com a pergunta aberta.
        if (simulation === this.simulation) this.send(kind);
      },
    });
  }

  private send(kind: SimulationScenario | 'weather') {
    const fieldId = this.fieldId();
    const position = this.current()?.position;
    let request: Observable<unknown>;
    if (kind !== 'weather') {
      request = this.sensorApi.simulateBurst({
        fieldId,
        ...BURSTS[this.range()],
        scenario: kind,
      });
    } else if (position) {
      request = this.sensorApi.simulateWeatherHistory({
        fieldId,
        latitude: position.lat,
        longitude: position.lng,
        days: 30,
        stepMinutes: 180,
      });
    } else {
      return;
    }

    this.stopSimulation();
    const simulation = this.simulation;
    this.phase.set('sending');

    // Sem cancelar ao sair: o servidor pode estar no meio da troca das leituras.
    request.subscribe({
      next: () => {
        if (simulation !== this.simulation) return;

        this.phase.set('waiting');
        if (kind === 'weather') this.selectRange('30d');
        this.timers = REFRESH_AFTER_MS.map((delay, i) =>
          setTimeout(() => {
            this.loadStatus();
            this.loadSeries();
            this.version.update((v) => v + 1);
            if (i === REFRESH_AFTER_MS.length - 1) this.phase.set('last');
          }, delay),
        );
      },
      error: (err: unknown) => {
        if (simulation !== this.simulation) return;

        this.phase.set('idle');
        this.simulationFailure.set(err);
      },
    });
  }

  private stopSimulation() {
    this.simulation++;
    this.confirmation.close();
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.phase.set('idle');
    this.simulationFailure.set(null);
  }
}
