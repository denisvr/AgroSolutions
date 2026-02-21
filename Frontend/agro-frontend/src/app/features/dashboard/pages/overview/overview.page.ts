// overview.page.ts
import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  Injector,
  OnInit,
  computed,
  effect,
  inject,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

// PrimeNG
import { ToastModule } from 'primeng/toast';
import { ToolbarModule } from 'primeng/toolbar';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { ChartModule } from 'primeng/chart';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { MessageService, type MenuItem } from 'primeng/api';
import { FormsModule } from '@angular/forms';
import { SplitButtonModule } from 'primeng/splitbutton';

// APIs
import { FarmApiService } from '../../../farm/api/farm.service';
import { FarmWithFieldsResponse } from '../../../farm/api/farm.models';

import { AlertsApiService } from '../../../alerts/api/alerts.service';
import { AlertResponse, FieldStatusResponse, type AlertsApiSeverity } from '../../../alerts/api/alerts.models';

import { SensorApiService } from '../../../sensor/api/sensor.service';
import { ReadingResponse } from '../../../sensor/api/sensor.models';

// ✅ Weather (agora via endpoint por Field)
import { WeatherApiService } from '../../../alerts/api/weather.service';
import { WeatherForecastResponse } from '../../../alerts/api/weather.models';
import { TooltipModule } from 'primeng/tooltip';

// ✅ Backend-matched severities (Info/Warning/Critical)
type AlertSeverity = AlertsApiSeverity; // 'Info' | 'Warning' | 'Critical'
type SensorStatus = 'OK' | 'WARNING' | 'OFFLINE';

type Kpis = {
  fieldStatus: string;
  soilMoistureNowPct: number;
  temperatureNowC: number;
  rainAccumMm: number;
  activeAlerts: number;
};

type ActiveAlertRow = {
  id: string;
  when: Date;
  type: string;
  message: string;
  severity: AlertSeverity;
};

type SensorRow = {
  id: string;
  name: string;
  farm: string;
  field: string;
  status: SensorStatus;
  lastPing: Date | null;
};

type DeviceHealthVm = {
  status: SensorStatus;
  lastPing: Date | null;
  lastPingLabel: string;
  ageLabel: string;
  icon: string;
};

type RangeValue = '24h' | '7d' | '30d';

// ✅ Global status for KPI card
type FieldGlobalStatus = 'NORMAL' | 'ATTENTION' | 'CRITICAL' | 'SENSOR_OFFLINE';

// PrimeNG Tag accepts: "danger" | "secondary" | "success" | "info" | "warn" | "contrast" | null | undefined
type TagSeverity = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

// ✅ Weather VM
type WeatherVm = {
  location: string;
  tempC: number;
  windKmh: number;
  precipMm: number;
  code: number;
  nextDays: Array<{ label: string; tmin: number; tmax: number; rain: number; code: number }>;
};

// ✅ Trends
type TrendDir = 'UP' | 'DOWN' | 'FLAT';
type TrendVm = {
  dir: TrendDir;
  delta: number;
  label: string;
  icon: string;
  tone: 'pos' | 'neg' | 'neu';
};
type KpiTrends = {
  soil: TrendVm;
  temp: TrendVm;
  rain: TrendVm;
};

// ✅ Risk
type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
type RiskVm = {
  score: number;
  level: RiskLevel;
  label: string;
  factors: string[];
  chipIcon: string;
};

function toAlertSeverityUi(sev: string): AlertSeverity {
  const s = (sev ?? '').toLowerCase();
  if (s === 'critical') return 'Critical';
  if (s === 'warning') return 'Warning';
  return 'Info';
}

@Component({
  standalone: true,
  selector: 'overview-page',
  imports: [
    CommonModule,
    FormsModule,
    ToastModule,
    ToolbarModule,
    ButtonModule,
    CardModule,
    ChartModule,
    TableModule,
    TagModule,
    SelectModule,
    SplitButtonModule,
    SkeletonModule,
    TooltipModule
  ],
  providers: [MessageService],
  templateUrl: './overview.page.html',
  styleUrl: './overview.page.scss',
})
export class OverviewPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly SOIL_DROUGHT_THRESHOLD = 30; // %

  private reloadTimer: ReturnType<typeof setTimeout> | null = null;
  private inReload = false;

  // loading/erro
  loading = signal(false);
  simulating = signal(false);
  error = signal<string | null>(null);
  lastSync = signal<Date>(new Date());

  // data base
  farms = signal<FarmWithFieldsResponse[]>([]);

  // seleção
  selectedFarmId = signal<string | null>(null);
  selectedFieldId = signal<string | null>(null);
  selectedRange = signal<RangeValue>('7d');

  // ✅ Weather
  weather = signal<WeatherVm | null>(null);

  // ✅ Trends + Insights + Risk
  kpiTrends = signal<KpiTrends>({
    soil: { dir: 'FLAT', delta: 0, label: '→ estável', icon: 'pi-minus', tone: 'neu' },
    temp: { dir: 'FLAT', delta: 0, label: '→ estável', icon: 'pi-minus', tone: 'neu' },
    rain: { dir: 'FLAT', delta: 0, label: '→ estável', icon: 'pi-minus', tone: 'neu' },
  });

  crossInsights = signal<Array<{ tone: 'ok' | 'warn' | 'bad' | 'info'; icon: string; text: string }>>([]);

  // dropdown options
  farmOptions = computed(() => this.farms().map((f) => ({ label: f.name, value: f.id })));

  fieldOptions = computed(() => {
    const farm = this.farms().find((f) => f.id === this.selectedFarmId());
    return (farm?.fields ?? []).map((x) => ({ label: x.name, value: x.id }));
  });

  selectedFarm = computed(() => this.farms().find((f) => f.id === this.selectedFarmId()) ?? null);
  selectedFarmLabel = computed(() => this.selectedFarm()?.name ?? '');

  selectedFieldLabel = computed(() => {
    const farm = this.farms().find((f) => f.id === this.selectedFarmId());
    const field = farm?.fields?.find((x) => x.id === this.selectedFieldId());
    return field?.name ?? '';
  });

  rangeOptions = [
    { label: '24 horas', value: '24h' as RangeValue },
    { label: '7 dias', value: '7d' as RangeValue },
    { label: '30 dias', value: '30d' as RangeValue },
  ];

  rangeLabel = computed(() => {
    const r = this.selectedRange();
    if (r === '24h') return '24 horas';
    if (r === '7d') return '7 dias';
    return '30 dias';
  });

  bucketUnitLabel = computed(() => (this.selectedRange() === '24h' ? 'hora' : 'dia'));

  chartPointsLabel = computed(() => {
    const r = this.selectedRange();
    if (r === '24h') return '24 pontos';
    if (r === '7d') return '7 pontos';
    return '30 pontos';
  });

  rainUnitLabel = computed(() => (this.selectedRange() === '24h' ? 'mm/h' : 'mm/dia'));

  // ✅ KPIs
  kpis = signal<Kpis>({
    fieldStatus: '—',
    soilMoistureNowPct: 0,
    temperatureNowC: 0,
    rainAccumMm: 0,
    activeAlerts: 0,
  });

  // mini-stats de período
  periodStats = signal<{
    soilAvg: number;
    soilMin: number;
    soilMax: number;
    tempAvg: number;
    tempMin: number;
    tempMax: number;
    rainMaxBucket: number;
  }>({
    soilAvg: 0,
    soilMin: 0,
    soilMax: 0,
    tempAvg: 0,
    tempMin: 0,
    tempMax: 0,
    rainMaxBucket: 0,
  });

  // contadores de severidade
  activeAlerts = signal<ActiveAlertRow[]>([]);
  criticalCount = computed(() => (this.activeAlerts() ?? []).filter((a) => a.severity === 'Critical').length);
  warningCount = computed(() => (this.activeAlerts() ?? []).filter((a) => a.severity === 'Warning').length);
  infoCount = computed(() => (this.activeAlerts() ?? []).filter((a) => a.severity === 'Info').length);

  // ✅ Charts
  soilMoistureChartData = signal<any>({ labels: [], datasets: [{ label: 'Umidade (%)', data: [], tension: 0.35 }] });
  temperatureChartData = signal<any>({
    labels: [],
    datasets: [{ label: 'Temperatura (°C)', data: [], tension: 0.35 }],
  });
  rainChartData = signal<any>({ labels: [], datasets: [{ label: 'Chuva (mm)', data: [] }] });
  // ✅ sensor
  sensorStatus = signal<SensorRow[]>([]);

  readonly deviceHealth = computed<DeviceHealthVm>(() => {
    const row = this.sensorStatus()?.[0] ?? null;
    const lastPing = row?.lastPing ?? null;
    const status = this.computeSensorStatus(lastPing);

    return {
      status,
      lastPing,
      lastPingLabel: lastPing ? this.formatShort(lastPing) : '—',
      ageLabel: this.humanizeAge(lastPing),
      icon: this.deviceIcon(status),
    };
  });

  // ✅ Status global do talhão (KPI)
  readonly globalStatus = computed<FieldGlobalStatus>(() => {
    const sensor = this.sensorStatus()?.[0]?.status;
    const alerts = this.activeAlerts() ?? [];

    if (sensor === 'OFFLINE') return 'SENSOR_OFFLINE';
    if (alerts.some((a) => a.severity === 'Critical')) return 'CRITICAL';
    if (alerts.some((a) => a.severity === 'Warning')) return 'ATTENTION';
    return 'NORMAL';
  });

  readonly globalStatusMeta = computed(() => {
    switch (this.globalStatus()) {
      case 'CRITICAL':
        return { label: 'Crítico', severity: 'danger' as TagSeverity, icon: 'pi pi-times-circle' };
      case 'ATTENTION':
        return { label: 'Atenção', severity: 'warn' as TagSeverity, icon: 'pi pi-exclamation-triangle' };
      case 'SENSOR_OFFLINE':
        return { label: 'Sensor Offline', severity: 'secondary' as TagSeverity, icon: 'pi pi-wifi' };
      default:
        return { label: 'Normal', severity: 'success' as TagSeverity, icon: 'pi pi-check-circle' };
    }
  });

  readonly statusReason = computed(() => {
    const status = this.globalStatus();
    const alertsCount = this.kpis().activeAlerts;
    const list = this.activeAlerts() ?? [];

    if (status === 'SENSOR_OFFLINE') return 'Sensor sem comunicação recente';

    if (status === 'CRITICAL') {
      const c = list.filter((a) => a.severity === 'Critical').length;
      if (c > 0) return c === 1 ? '1 alerta crítico' : `${c} alertas críticos`;
      return alertsCount === 1 ? '1 alerta ativo' : `${alertsCount} alertas ativos`;
    }

    if (status === 'ATTENTION') {
      const top = list[0];
      if (top) return `Motor: ${this.translateAlertType(top.type)}`;
      return alertsCount === 1 ? '1 alerta ativo' : `${alertsCount} alertas ativos`;
    }

    return 'Operação normal';
  });

  // ✅ Risk score (computed)
  readonly risk = computed<RiskVm>(() => this.computeRisk());

  // ✅ coords disponíveis? (field sobrescreve farm)
  hasCoords = computed(() => {
    const farm = this.selectedFarm();
    if (!farm) return false;

    const field = farm.fields?.find((f) => f.id === this.selectedFieldId()) ?? null;

    const lat = field?.latitude ?? farm.latitude;
    const lon = field?.longitude ?? farm.longitude;

    return lat != null && lon != null;
  });

  // ✅ menu do splitbutton
  simulationMenu = computed<MenuItem[]>(() => {
    const canRealWeather = this.selectedRange() === '30d' && this.hasCoords();

    return [
      {
        label: 'Popular histórico (clima real)',
        icon: 'pi pi-calendar-plus',
        disabled: !canRealWeather,
        command: () => this.simulateWeatherHistory(),
      },
      { separator: true },

      // cenários exagerados (sempre disponíveis)
      { label: 'Simular Seca (força alerta)', icon: 'pi pi-exclamation-triangle', command: () => this.simulate('drought') },
      { label: 'Chuva Forte (força alerta)', icon: 'pi pi-cloud-download', command: () => this.simulate('heavyrain') },
      { label: 'Risco Doença (força alerta)', icon: 'pi pi-eye', command: () => this.simulate('disease') },
      { label: '72h Seca (força alerta)', icon: 'pi pi-bolt', command: () => this.simulateLongDrought() },
    ];
  });

  simulationLabel = computed(() => (this.simulating() ? 'Simulando…' : 'Simular'));

  // chart options
  lineOptions = signal<any>({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: true, position: 'top', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } },
      tooltip: { enabled: true },
    },
    scales: {
      x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
      y: {
        beginAtZero: true,
        suggestedMax: 100,
        grid: { color: 'rgba(255,255,255,0.06)' },
        ticks: { callback: (v: any) => `${v}` },
      },
    },
  });
  temperatureLineOptions = signal<any>(this.lineOptions());

  barOptions = signal<any>({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: true, position: 'top', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } },
      tooltip: { enabled: true },
    },
    scales: {
      x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
      y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.06)' } },
    },
  });

  constructor(
    private toast: MessageService,
    private farmApi: FarmApiService,
    private alertsApi: AlertsApiService,
    private sensorApi: SensorApiService,
    private weatherApi: WeatherApiService,
    private route: ActivatedRoute,
    private router: Router
  ) {
    this.destroyRef.onDestroy(() => {
      if (this.reloadTimer) {
        clearTimeout(this.reloadTimer);
        this.reloadTimer = null;
      }
    });

    // sync URL + debounce reload silencioso
    runInInjectionContext(this.injector, () => {
      effect(() => {
        const farmId = this.selectedFarmId();
        const fieldId = this.selectedFieldId();
        const range = this.selectedRange();
        if (!farmId || !fieldId) return;

        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { farmId, fieldId, range },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });

        if (this.reloadTimer) clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(() => this.reload({ silent: true, source: 'effect' }), 150);
      });
    });
  }

  ngOnInit(): void {
    this.loadFarmsAndInitSelection();
  }

  private loadFarmsAndInitSelection() {
    this.loading.set(true);
    this.error.set(null);

    this.farmApi
      .getAllWithFields()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => {
          const list = data ?? [];
          this.farms.set(list);

          const qFarmId = this.route.snapshot.queryParamMap.get('farmId');
          const qFieldId = this.route.snapshot.queryParamMap.get('fieldId');
          const qRange = this.route.snapshot.queryParamMap.get('range') as RangeValue | null;

          if (qRange === '24h' || qRange === '7d' || qRange === '30d') this.selectedRange.set(qRange);

          const farm = qFarmId ? list.find((x) => x.id === qFarmId) : null;
          const resolvedFarm = farm ?? list[0] ?? null;
          if (!resolvedFarm) return;

          this.selectedFarmId.set(resolvedFarm.id);

          const field = qFieldId ? resolvedFarm.fields?.find((ff) => ff.id === qFieldId) : null;
          const resolvedField = field ?? resolvedFarm.fields?.[0] ?? null;
          this.selectedFieldId.set(resolvedField?.id ?? null);
        },
        error: (err) => this.error.set(this.formatError(err)),
      });
  }

  private buildTempLineOptions(values: number[]) {
    const base = this.lineOptions(); // pega 1x só

    const nums = (values ?? []).filter((n) => Number.isFinite(n));
    if (!nums.length) return base;

    const min = Math.min(...nums);
    const max = Math.max(...nums);

    const pad = 2;

    return {
      ...base,
      scales: {
        ...base.scales,
        y: {
          ...base.scales.y,
          beginAtZero: false,
          suggestedMin: Math.floor(min - pad),
          suggestedMax: Math.ceil(max + pad),
        },
      },
    };
  }

  onFarmChange(farmId: string) {
    this.selectedFarmId.set(farmId);
    const farm = this.farms().find((f) => f.id === farmId);
    this.selectedFieldId.set(farm?.fields?.[0]?.id ?? null);
  }

  onFieldChange(fieldId: string) {
    this.selectedFieldId.set(fieldId);
  }

  onRangeChange(range: RangeValue) {
    this.selectedRange.set(range);
  }

  reload(opts?: { silent?: boolean; source?: 'manual' | 'effect' | 'simulation' }) {
    if (this.inReload) return;

    const fieldId = this.selectedFieldId();
    if (!fieldId) return;

    this.inReload = true;
    this.loading.set(true);
    this.error.set(null);

    const range = this.selectedRange();
    const farmLabel = this.selectedFarmLabel();
    const fieldLabel = this.selectedFieldLabel();

    const { fromUtc, toUtc, take } = this.resolveRange(range);

    forkJoin({
      alerts: this.alertsApi
        .getByField(fieldId)
        .pipe(catchError((e) => (console.warn('alerts fail', e), of([] as AlertResponse[])))),

      status: this.alertsApi
        .getFieldStatus(fieldId)
        .pipe(catchError((e) => (console.warn('status fail', e), of(null as any as FieldStatusResponse)))),

      readings: this.sensorApi
        .getReadingsByField({ fieldId, fromUtc, toUtc, take })
        .pipe(catchError((e) => (console.warn('readings fail', e), of([] as ReadingResponse[])))),

      weather: this.weatherApi
        .getForecastByField(fieldId)
        .pipe(catchError((e) => (console.warn('weather fail', e), of(null as any as WeatherForecastResponse)))),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading.set(false);
          this.inReload = false;
        })
      )
      .subscribe({
        next: ({ alerts, status, readings, weather }) => {
          this.lastSync.set(new Date());

          // Alerts ativos (reais)
          const active = (alerts ?? []).filter((a) => !a.resolvedAtUtc);
          this.activeAlerts.set(
            active
              .slice()
              .sort((a, b) => new Date(b.triggeredAtUtc).getTime() - new Date(a.triggeredAtUtc).getTime())
              .map((a) => ({
                id: a.id,
                when: new Date(a.triggeredAtUtc),
                type: a.type,
                message: a.message,
                severity: toAlertSeverityUi(a.severity),
              }))
          );

          // Readings (raw) ordenadas
          const rawSorted = (readings ?? [])
            .slice()
            .sort((a, b) => new Date(a.measuredAtUtc).getTime() - new Date(b.measuredAtUtc).getTime());

          const lastRaw = rawSorted.length ? rawSorted[rawSorted.length - 1] : null;

          // ✅ Weather VM
          if (weather && (weather as any).current) {
            const w = weather as WeatherForecastResponse;
            this.weather.set({
              location: w.location,
              tempC: Math.round((w.current.temperatureC ?? 0) * 10) / 10,
              windKmh: Math.round(w.current.windSpeedKmh ?? 0),
              precipMm: Math.round((w.current.precipitationMm ?? 0) * 10) / 10,
              code: w.current.weatherCode ?? 0,
              nextDays: (w.daily ?? []).slice(0, 5).map((d) => ({
                label: this.formatDayLabel(d.dateUtc),
                tmin: Math.round((d.tempMinC ?? 0) * 10) / 10,
                tmax: Math.round((d.tempMaxC ?? 0) * 10) / 10,
                rain: Math.round((d.precipSumMm ?? 0) * 10) / 10,
                code: d.weatherCodeMax ?? 0,
              })),
            });
          } else {
            this.weather.set(null);
          }

          // KPIs (último do motor com fallback no último reading)
          const soilNow = status?.lastSoilMoisturePercent ?? (lastRaw ? Number(lastRaw.soilMoisturePercent) : 0);

          // ✅ Temperatura real só em 30d (no KPI)
          const useRealTemp = this.selectedRange() === '30d';
          const tempFromWeather = useRealTemp ? (this.weather()?.tempC ?? null) : null;
          const tempFromSensor = lastRaw ? Number(lastRaw.temperatureC) : 0;
          const tempNow = tempFromWeather ?? tempFromSensor;

          const rainAccum = rawSorted.reduce((acc, r) => acc + Number(r.rainMm ?? 0), 0);
          const fieldStatus = this.translateFieldStatus(status?.status);

          this.kpis.set({
            fieldStatus,
            soilMoistureNowPct: Math.round(Number(soilNow ?? 0)),
            temperatureNowC: Math.round(Number(tempNow ?? 0) * 10) / 10,
            rainAccumMm: Math.round(rainAccum * 10) / 10,
            activeAlerts: active.length,
          });

          // ✅ Agrega para gráficos
          const agg = this.aggregateReadings(rawSorted, range);

          // mini-stats de período
          this.periodStats.set(this.computePeriodStats(rawSorted, agg.rainSum));

          // ✅ Tendências
          this.kpiTrends.set(this.computeTrends(rawSorted));

          // ✅ Insights clima + sensor
          this.crossInsights.set(this.computeCrossInsights());

          // Umidade (média por bucket) + limite
          const threshold = this.SOIL_DROUGHT_THRESHOLD;

          this.soilMoistureChartData.set({
            labels: agg.labels,
            datasets: [
              {
                label: 'Umidade (%)',
                data: agg.soilAvg,
                tension: 0.35,
                pointRadius: range === '24h' ? 2 : 3,
                pointHoverRadius: 4,
                segment: {
                  borderColor: (ctx: any) => {
                    const y = ctx?.p1?.parsed?.y;
                    if (typeof y !== 'number') return undefined;
                    return y < threshold ? 'var(--red-500)' : 'var(--primary-color)';
                  },
                },
              },
              {
                label: `Limite (${threshold}%)`,
                data: agg.labels.map(() => threshold),
                tension: 0,
                pointRadius: 0,
                borderDash: [6, 6],
                borderColor: 'var(--yellow-500)',
              },
            ],
          });

          // Temperatura (histórico sempre do sensor — bom para “exagerado” e regras)
          this.temperatureChartData.set({
            labels: agg.labels,
            datasets: [
              {
                label: 'Temperatura (°C)',
                data: agg.tempAvg,
                tension: 0.35,
                pointRadius: range === '24h' ? 2 : 3,
                pointHoverRadius: 4,
              },
            ],
          });

          this.temperatureLineOptions.set(this.buildTempLineOptions(agg.tempAvg));

          // Chuva (soma por bucket)
          this.rainChartData.set({
            labels: agg.labels,
            datasets: [
              {
                label: range === '24h' ? 'Chuva (mm/h)' : 'Chuva (mm/dia)',
                data: agg.rainSum,
              },
            ],
          });

          // Sensor status (inferido do lastReadingAtUtc)
          const lastPing =
            status?.lastReadingAtUtc
              ? new Date(status.lastReadingAtUtc)
              : lastRaw
                ? new Date((lastRaw as any).receivedAtUtc ?? lastRaw.measuredAtUtc)
                : null;

          this.sensorStatus.set([
            {
              id: `field_${fieldId}`,
              name: 'SoilProbe #01',
              farm: farmLabel,
              field: fieldLabel,
              status: this.computeSensorStatus(lastPing),
              lastPing,
            },
          ]);

          // recalcula insights com sensor atualizado
          this.crossInsights.set(this.computeCrossInsights());

          if (!opts?.silent) {
            this.toast.add({
              severity: 'success',
              summary: 'Atualizado',
              detail: `Dashboard do talhão recarregado (${range}).`,
            });
          }
        },
        error: (err) => this.error.set(this.formatError(err)),
      });
  }

  // =========================
  // ✅ RISCO / TENDÊNCIA / INSIGHTS
  // =========================

  private computeRisk(): RiskVm {
    const factors: string[] = [];
    let score = 0;

    const soil = Number(this.kpis().soilMoistureNowPct ?? 0);
    const device = this.deviceHealth().status;
    const alerts = this.activeAlerts() ?? [];

    // chuva prevista (3 dias)
    const w = this.weather();
    const rain3d = w?.nextDays?.slice(0, 3).reduce((acc, d) => acc + Number(d.rain ?? 0), 0) ?? 0;
    const heavyRain2d = w?.nextDays?.slice(0, 2).some((d) => Number(d.rain ?? 0) >= 30) ?? false;

    // Operacional
    if (device === 'OFFLINE') {
      score += 45;
      factors.push('Sensor sem comunicação');
    } else if (device === 'WARNING') {
      score += 15;
      factors.push('Sensor com atraso de leitura');
    }

    // Alertas
    if (alerts.some((a) => a.severity === 'Critical')) {
      score += 25;
      factors.push('Alertas críticos ativos');
    } else if (alerts.some((a) => a.severity === 'Warning')) {
      score += 12;
      factors.push('Alertas de atenção ativos');
    }

    // Hídrico (solo)
    if (soil < 25) {
      score += 40;
      factors.push('Umidade muito baixa');
    } else if (soil < this.SOIL_DROUGHT_THRESHOLD) {
      score += 25;
      factors.push('Umidade abaixo do limite');
    }

    const hasHydricCritical = alerts.some(
      (a) => a.severity === 'Critical' && /drought|norain|waterlogging|heavyrain/i.test(a.type ?? '')
    );

    // Previsão chuva
    if (w) {
      if (rain3d < 1 && soil < this.SOIL_DROUGHT_THRESHOLD) {
        score += 30;
        factors.push('Sem chuva prevista (3 dias)');
      } else if (rain3d < 3 && soil < 40) {
        score += 20;
        factors.push('Pouca chuva prevista (3 dias)');
      }

      if (heavyRain2d) {
        score += 8;
        factors.push('Chuva intensa prevista');
      }

      // ✅ compensação só se NÃO houver crítico hídrico
      if (!hasHydricCritical && soil >= 40 && rain3d >= 5) {
        score -= 10;
        factors.push('Condições externas favoráveis');
      } else if (hasHydricCritical) {
        factors.push('Risco hídrico crítico ativo');
      }
    } else {
      factors.push('Clima indisponível');
      score += 5;
    }

    score = Math.max(0, Math.min(100, Math.round(score)));

    const level: RiskLevel =
      score >= 75 ? 'CRITICAL' : score >= 50 ? 'HIGH' : score >= 25 ? 'MODERATE' : 'LOW';

    const label =
      level === 'CRITICAL'
        ? 'Crítico'
        : level === 'HIGH'
          ? 'Alto'
          : level === 'MODERATE'
            ? 'Moderado'
            : 'Baixo';

    const chipIcon =
      level === 'CRITICAL'
        ? 'pi pi-exclamation-circle'
        : level === 'HIGH'
          ? 'pi pi-exclamation-triangle'
          : level === 'MODERATE'
            ? 'pi pi-shield'
            : 'pi pi-check-circle';

    const uniq = Array.from(new Set(factors)).slice(0, 4);

    return { score, level, label, factors: uniq, chipIcon };
  }

  private computeTrends(rawSorted: ReadingResponse[]): KpiTrends {
    const soilArr = rawSorted.map((x) => Number(x.soilMoisturePercent ?? 0)).filter((n) => Number.isFinite(n));
    const rainArr = rawSorted.map((x) => Number(x.rainMm ?? 0)).filter((n) => Number.isFinite(n));

    const soilTrend = this.windowTrendAvg(soilArr, 6, 1.0, '%');
    const rainTrend = this.windowTrendSum(rainArr, 8, 2.0, 'mm');

    const w = this.weather();
    if (w && w.nextDays?.length >= 2) {
      const t0 = Number(w.nextDays[0].tmax ?? w.tempC);
      const t1 = Number(w.nextDays[1].tmax ?? w.tempC);
      const delta = t1 - t0;
      const tempTrend = this.deltaToTrend(delta, 0.6, '°C');
      return { soil: soilTrend, temp: tempTrend, rain: rainTrend };
    }

    const tempArr = rawSorted.map((x) => Number(x.temperatureC ?? 0)).filter((n) => Number.isFinite(n));
    const tempTrend = this.windowTrendAvg(tempArr, 6, 0.6, '°C');
    return { soil: soilTrend, temp: tempTrend, rain: rainTrend };
  }

  private computeCrossInsights(): Array<{ tone: 'ok' | 'warn' | 'bad' | 'info'; icon: string; text: string }> {
    const insights: Array<{ tone: 'ok' | 'warn' | 'bad' | 'info'; icon: string; text: string }> = [];

    const soil = Number(this.kpis().soilMoistureNowPct ?? 0);
    const device = this.deviceHealth().status;

    const w = this.weather();
    const rain3d = w?.nextDays?.slice(0, 3).reduce((acc, d) => acc + Number(d.rain ?? 0), 0) ?? null;
    const heavyRain2d = w?.nextDays?.slice(0, 2).some((d) => Number(d.rain ?? 0) >= 30) ?? false;

    if (device === 'OFFLINE') {
      insights.push({ tone: 'bad', icon: 'pi pi-wifi', text: 'Sensor offline: risco operacional elevado (dados limitados).' });
    } else if (device === 'WARNING') {
      insights.push({ tone: 'warn', icon: 'pi pi-clock', text: 'Sensor com atraso: leituras podem estar defasadas.' });
    }

    if (rain3d !== null) {
      if (soil < this.SOIL_DROUGHT_THRESHOLD && rain3d < 3) {
        const tone = soil < 25 && rain3d < 1 ? 'bad' : 'warn';
        insights.push({
          tone,
          icon: 'pi pi-sun',
          text:
            tone === 'bad'
              ? 'Risco crítico de seca: solo muito seco e quase sem chuva prevista (3 dias).'
              : 'Risco de estresse hídrico: solo abaixo do limite e pouca chuva prevista (3 dias).',
        });
      } else if (soil >= this.SOIL_DROUGHT_THRESHOLD && rain3d >= 3) {
        insights.push({ tone: 'ok', icon: 'pi pi-check-circle', text: 'Condição hídrica estável: umidade ok e chuva prevista.' });
      } else if (soil < this.SOIL_DROUGHT_THRESHOLD && rain3d >= 8) {
        insights.push({ tone: 'info', icon: 'pi pi-cloud-download', text: 'Solo seco, mas há boa chuva prevista: tendência de recuperação.' });
      }
    } else {
      insights.push({ tone: 'info', icon: 'pi pi-compass', text: 'Sem previsão de clima disponível para cruzamento.' });
    }

    if (heavyRain2d) {
      insights.push({ tone: 'warn', icon: 'pi pi-cloud', text: 'Chuva intensa prevista (48h): atenção para encharcamento e erosão.' });
    }

    const uniq = Array.from(new Map(insights.map((i) => [i.text, i])).values());
    return uniq.slice(0, 3);
  }

  // Helpers trend
  private windowTrendAvg(values: number[], win: number, eps: number, unit: string): TrendVm {
    if (!values?.length || values.length < win * 2) {
      return { dir: 'FLAT', delta: 0, label: '→ estável', icon: 'pi-minus', tone: 'neu' };
    }
    const n = Math.min(win, Math.floor(values.length / 2));
    const prev = values.slice(-2 * n, -n);
    const last = values.slice(-n);
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
    const delta = avg(last) - avg(prev);
    return this.deltaToTrend(delta, eps, unit);
  }

  private windowTrendSum(values: number[], win: number, eps: number, unit: string): TrendVm {
    if (!values?.length || values.length < win * 2) {
      return { dir: 'FLAT', delta: 0, label: '→ estável', icon: 'pi-minus', tone: 'neu' };
    }
    const n = Math.min(win, Math.floor(values.length / 2));
    const prev = values.slice(-2 * n, -n);
    const last = values.slice(-n);
    const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
    const delta = sum(last) - sum(prev);
    return this.deltaToTrend(delta, eps, unit);
  }

  private deltaToTrend(delta: number, eps: number, unit: string): TrendVm {
    const d = Math.round(delta * 10) / 10;
    if (Math.abs(d) < eps) {
      return { dir: 'FLAT', delta: d, label: '→ estável', icon: 'pi-minus', tone: 'neu' };
    }
    const up = d > 0;
    const dir: TrendDir = up ? 'UP' : 'DOWN';
    const icon = up ? 'pi-arrow-up' : 'pi-arrow-down';
    const tone: 'pos' | 'neg' = up ? 'pos' : 'neg';
    const sign = up ? '+' : '';
    return { dir, delta: d, label: `${up ? '↑' : '↓'} ${sign}${d}${unit}`, icon, tone };
  }

  // Classes para cores KPI
  kpiSoilClass(): string {
    const v = Number(this.kpis().soilMoistureNowPct ?? 0);
    if (v < 25) return 'kpi-bad';
    if (v < this.SOIL_DROUGHT_THRESHOLD) return 'kpi-warn';
    return 'kpi-ok';
  }

  kpiTempClass(): string {
    const v = Number(this.kpis().temperatureNowC ?? 0);
    if (v >= 35) return 'kpi-bad';
    if (v >= 32) return 'kpi-warn';
    return 'kpi-ok';
  }

  kpiRainClass(): string {
    const v = Number(this.kpis().rainAccumMm ?? 0);
    if (v >= 30) return 'kpi-info';
    return 'kpi-neutral';
  }

  riskClass(): string {
    const r = this.risk();
    if (r.level === 'CRITICAL') return 'risk-critical';
    if (r.level === 'HIGH') return 'risk-high';
    if (r.level === 'MODERATE') return 'risk-moderate';
    return 'risk-low';
  }

  trendClass(t: TrendVm): string {
    if (t.tone === 'pos') return 'trend-pos';
    if (t.tone === 'neg') return 'trend-neg';
    return 'trend-neu';
  }

  insightClass(tone: 'ok' | 'warn' | 'bad' | 'info'): string {
    if (tone === 'ok') return 'ins-ok';
    if (tone === 'warn') return 'ins-warn';
    if (tone === 'bad') return 'ins-bad';
    return 'ins-info';
  }

  // =========================
  // ✅ Weather helpers
  // =========================
  weatherIcon(code: number): string {
    if (code === 0) return 'pi-sun';
    if ([1, 2, 3].includes(code)) return 'pi-cloud';
    if ([45, 48].includes(code)) return 'pi-cloud';
    if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return 'pi-cloud-download';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'pi-snowflake';
    if ([95, 96, 99].includes(code)) return 'pi-bolt';
    return 'pi-compass';
  }

  private formatDayLabel(dateIso: string): string {
    const d = new Date(dateIso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
  }

  // ✅ Tag severity
  tagSeverity(sev: AlertSeverity): 'info' | 'warn' | 'danger' {
    switch (sev) {
      case 'Critical':
        return 'danger';
      case 'Warning':
        return 'warn';
      default:
        return 'info';
    }
  }

  alertSeverityLabel(sev: AlertSeverity): string {
    switch (sev) {
      case 'Critical':
        return 'Crítico';
      case 'Warning':
        return 'Atenção';
      default:
        return 'Info';
    }
  }

  alertRowClass(sev: AlertSeverity): string {
    switch (sev) {
      case 'Critical':
        return 'sev-critical';
      case 'Warning':
        return 'sev-warning';
      default:
        return 'sev-info';
    }
  }

  sensorStatusLabel(status: SensorStatus): string {
    switch (status) {
      case 'OK':
        return 'OK';
      case 'WARNING':
        return 'Atenção';
      case 'OFFLINE':
        return 'Offline';
    }
  }

  alertTypeIcon(type: string): string {
    const t = (type || '').toLowerCase();
    if (t.includes('drought')) return 'pi-sun';
    if (t.includes('waterlogging')) return 'pi-cloud';
    if (t.includes('norain')) return 'pi-ban';
    if (t.includes('heavyrain')) return 'pi-cloud-download';
    if (t.includes('heatstress')) return 'pi-thermometer';
    if (t.includes('coldstress')) return 'pi-snowflake';
    if (t.includes('frostrisk')) return 'pi-snowflake';
    if (t.includes('diseaserisk')) return 'pi-eye';
    if (t.includes('sensorstale')) return 'pi-wifi';
    return 'pi-exclamation-circle';
  }

  private computeSensorStatus(lastReadingAt: Date | null): SensorStatus {
    if (!lastReadingAt) return 'OFFLINE';
    const mins = (Date.now() - lastReadingAt.getTime()) / 60000;
    if (mins <= 10) return 'OK';
    if (mins <= 24 * 60) return 'WARNING';
    return 'OFFLINE';
  }

  private resolveRange(range: RangeValue) {
    const toUtc = new Date();
    let fromUtc = new Date(toUtc);
    let take = 300;

    if (range === '24h') {
      fromUtc = new Date(toUtc.getTime() - 24 * 60 * 60 * 1000);
      take = 500;
    } else if (range === '7d') {
      fromUtc = new Date(toUtc.getTime() - 7 * 24 * 60 * 60 * 1000);
      take = 900;
    } else {
      fromUtc = new Date(toUtc.getTime() - 30 * 24 * 60 * 60 * 1000);
      take = 1500;
    }

    return { fromUtc, toUtc, take };
  }

  private formatError(err: any): string {
    const status = err?.status;
    const msg = err?.error?.message || err?.message || 'Erro desconhecido';
    return status ? `[${status}] ${msg}` : msg;
  }

  // ✅ SIMULAÇÃO
  private simulationParamsForRange(range: RangeValue): { count: number; stepSeconds: number; label: string } {
    if (range === '24h') return { count: 48, stepSeconds: 1800, label: '48 leituras (30min)' };
    if (range === '7d') return { count: 7 * 24, stepSeconds: 3600, label: '168 leituras (1h)' };
    return { count: 30 * 8, stepSeconds: 3 * 3600, label: '240 leituras (3h)' };
  }

  simulate(scenario: 'drought' | 'heavyrain' | 'disease') {
    const fieldId = this.selectedFieldId();
    if (!fieldId) return;

    const range = this.selectedRange();
    const { count, stepSeconds, label } = this.simulationParamsForRange(range);

    this.simulating.set(true);

    this.sensorApi
      .simulateBurst({ fieldId, count, stepSeconds, scenario })
      .pipe(finalize(() => this.simulating.set(false)))
      .subscribe({
        next: () => {
          this.toast.add({
            severity: 'info',
            summary: 'Simulação aplicada',
            detail: `Cenário "${scenario}" • ${this.rangeLabel()} • ${label}`,
          });
          setTimeout(() => this.reload({ source: 'simulation' }), 900);
        },
        error: (err) => this.error.set(this.formatError(err)),
      });
  }

  simulateLongDrought() {
    const fieldId = this.selectedFieldId();
    if (!fieldId) return;

    this.simulating.set(true);

    this.sensorApi
      .simulateBurst({ fieldId, count: 72 * 2, stepSeconds: 1800, scenario: 'drought' })
      .pipe(finalize(() => this.simulating.set(false)))
      .subscribe({
        next: () => {
          this.toast.add({
            severity: 'warn',
            summary: 'Simulação 72h aplicada',
            detail: 'Seca prolongada (30min) • histórico forte para alertas',
          });
          this.progressiveReload(3, 900);
        },
        error: (err) => this.error.set(this.formatError(err)),
      });
  }

  // ✅ Clima real: só 30 dias + coords (field > farm)
  simulateWeatherHistory() {
    if (this.selectedRange() !== '30d') {
      this.toast.add({
        severity: 'info',
        summary: 'Clima real indisponível',
        detail: 'Use o período de 30 dias para popular histórico climático real.',
      });
      return;
    }

    const fieldId = this.selectedFieldId();
    const farm = this.selectedFarm();
    if (!fieldId || !farm) return;

    const field = farm.fields?.find((f) => f.id === fieldId) ?? null;
    const lat = field?.latitude ?? farm.latitude;
    const lon = field?.longitude ?? farm.longitude;

    if (lat == null || lon == null) {
      this.toast.add({
        severity: 'warn',
        summary: 'Sem coordenadas',
        detail: 'Cadastre latitude e longitude na fazenda ou talhão.',
      });
      return;
    }

    this.simulating.set(true);

    this.sensorApi
      .simulateWeatherHistory({
        fieldId,
        latitude: lat,
        longitude: lon,
        days: 30,
        stepMinutes: 180,
      })
      .pipe(finalize(() => this.simulating.set(false)))
      .subscribe({
        next: () => {
          this.toast.add({
            severity: 'success',
            summary: 'Histórico populado',
            detail: 'Clima real aplicado (30 dias).',
          });

          setTimeout(() => this.reload({ source: 'simulation' }), 900);
        },
        error: (err) => this.error.set(this.formatError(err)),
      });
  }

  private progressiveReload(times: number, intervalMs: number) {
    let count = 0;
    const interval = setInterval(() => {
      this.reload({ silent: true, source: 'simulation' });
      count++;
      if (count >= times) clearInterval(interval);
    }, intervalMs);
  }

  // ✅ AGREGAÇÃO PARA GRÁFICOS
  private aggregateReadings(
    sorted: ReadingResponse[],
    range: RangeValue
  ): { labels: string[]; soilAvg: number[]; tempAvg: number[]; rainSum: number[] } {
    const bucketKey = (d: Date) => {
      if (range === '24h') {
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, '0');
        const day = String(d.getUTCDate()).padStart(2, '0');
        const hh = String(d.getUTCHours()).padStart(2, '0');
        return `${y}-${m}-${day}T${hh}`;
      }
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    type Bucket = { key: string; label: string; soilSum: number; tempSum: number; rainSum: number; n: number };

    const buckets = new Map<string, Bucket>();

    for (const r of sorted) {
      const d = new Date(r.measuredAtUtc);
      const key = bucketKey(d);

      let b = buckets.get(key);
      if (!b) {
        b = { key, label: this.formatBucketLabel(range, d), soilSum: 0, tempSum: 0, rainSum: 0, n: 0 };
        buckets.set(key, b);
      }

      b.soilSum += Number(r.soilMoisturePercent ?? 0);
      b.tempSum += Number(r.temperatureC ?? 0);
      b.rainSum += Number(r.rainMm ?? 0);
      b.n += 1;
    }

    const ordered = Array.from(buckets.values()).sort((a, b) => a.key.localeCompare(b.key));

    const labels = ordered.map((b) => b.label);
    const soilAvg = ordered.map((b) => (b.n ? Math.round((b.soilSum / b.n) * 10) / 10 : 0));
    const tempAvg = ordered.map((b) => (b.n ? Math.round((b.tempSum / b.n) * 10) / 10 : 0));
    const rainSum = ordered.map((b) => Math.round(b.rainSum * 10) / 10);

    return { labels, soilAvg, tempAvg, rainSum };
  }

  private formatBucketLabel(range: RangeValue, d: Date) {
    const pad = (n: number) => String(n).padStart(2, '0');
    if (range === '24h') return `${pad(d.getUTCHours())}:00`;
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
  }

  private computePeriodStats(raw: ReadingResponse[], rainBuckets: number[]) {
    const soil = raw.map((x) => Number(x.soilMoisturePercent ?? 0)).filter((n) => Number.isFinite(n));
    const temp = raw.map((x) => Number(x.temperatureC ?? 0)).filter((n) => Number.isFinite(n));

    const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

    const soilAvg = Math.round(avg(soil) * 10) / 10;
    const tempAvg = Math.round(avg(temp) * 10) / 10;

    const soilMin = soil.length ? Math.round(Math.min(...soil) * 10) / 10 : 0;
    const soilMax = soil.length ? Math.round(Math.max(...soil) * 10) / 10 : 0;

    const tempMin = temp.length ? Math.round(Math.min(...temp) * 10) / 10 : 0;
    const tempMax = temp.length ? Math.round(Math.max(...temp) * 10) / 10 : 0;

    const rainMaxBucket = rainBuckets.length ? Math.round(Math.max(...rainBuckets) * 10) / 10 : 0;

    return { soilAvg, soilMin, soilMax, tempAvg, tempMin, tempMax, rainMaxBucket };
  }

  private translateFieldStatus(status?: string | null): string {
    const s = (status || '').toLowerCase();
    if (s.includes('critical')) return 'Crítico';
    if (s.includes('warning')) return 'Atenção';
    if (s.includes('normal')) return 'Normal';
    return status ?? '—';
  }

  translateAlertType(type?: string | null): string {
    const t = (type ?? '').toLowerCase();

    if (t.includes('drought')) return 'Seca prolongada';
    if (t.includes('waterlogging')) return 'Solo encharcado';
    if (t.includes('norain')) return 'Sem chuva';
    if (t.includes('heatstress')) return 'Estresse térmico';
    if (t.includes('coldstress')) return 'Estresse por frio';
    if (t.includes('frostrisk')) return 'Risco de geada';
    if (t.includes('heavyrain')) return 'Chuva intensa';
    if (t.includes('diseaserisk')) return 'Risco de doença';
    if (t.includes('sensorstale')) return 'Sensor sem leituras';

    return type ?? '—';
  }

  private deviceIcon(status: SensorStatus): string {
    switch (status) {
      case 'OK':
        return 'pi-wifi';
      case 'WARNING':
        return 'pi-exclamation-triangle';
      case 'OFFLINE':
        return 'pi-times-circle';
    }
  }

  private formatShort(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  private humanizeAge(lastPing: Date | null): string {
    if (!lastPing) return 'sem dados';

    const diffMs = Date.now() - lastPing.getTime();
    const mins = Math.max(0, Math.floor(diffMs / 60000));

    if (mins < 1) return 'agora';
    if (mins < 60) return `há ${mins} min`;

    const hours = Math.floor(mins / 60);
    if (hours < 24) return `há ${hours}h`;

    const days = Math.floor(hours / 24);
    return `há ${days}d`;
  }

  kpiAlertsClass(): string {
    const c = this.criticalCount();
    const w = this.warningCount();

    if (c > 0) return 'alerts-critical';
    if (w > 0) return 'alerts-warning';
    return 'alerts-normal';
  }

  kpiAlertsToneClass(): string {
    const c = this.criticalCount();
    const w = this.warningCount();

    if (c > 0) return 'tone-CRITICAL';
    if (w > 0) return 'tone-WARNING';
    return 'tone-NORMAL';
  }

  simulationTooltip = computed(() => {
    if (!this.selectedFieldId()) return 'Selecione um talhão';
    if (this.selectedRange() !== '30d') return 'Clima real disponível apenas no período de 30 dias';
    if (!this.hasCoords()) return 'A fazenda/talhão não possui coordenadas';
    return 'Simular cenários e popular histórico climático';
  });
}