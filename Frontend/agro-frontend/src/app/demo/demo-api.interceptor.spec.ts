import {
  HTTP_INTERCEPTORS,
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment.demo';
import { environment as current } from '../../environments/environment';
import { AlertsApiService } from '../features/alerts/api/alerts.service';
import { WeatherApiService } from '../features/alerts/api/weather.service';
import { FarmApiService } from '../features/farm/api/farm.service';
import { RuleEngineApiService } from '../features/rule-engine/api/rule-engine.service';
import { SensorApiService } from '../features/sensor/api/sensor.service';
import { DemoApiInterceptor } from './demo-api.interceptor';
import { APPLY_DELAY_MS, DEMO_SENSOR_KEY } from './store';

// Os testes compilam o environment de desenvolvimento: os endereços viram os da demonstração.
const development = { ...current.api };

const SOY = 'e1a2b3c4-1111-4a6b-8c9d-01a2b3c4d101';
const CORN = 'e1a2b3c4-2222-4a6b-8c9d-01a2b3c4d102';
const COFFEE = 'e1a2b3c4-4444-4a6b-8c9d-01a2b3c4d201';
const BEANS = 'e1a2b3c4-5555-4a6b-8c9d-01a2b3c4d202';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('demo API', () => {
  let farms: FarmApiService;
  let alerts: AlertsApiService;
  let sensors: SensorApiService;
  let rules: RuleEngineApiService;
  let weather: WeatherApiService;
  let network: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(current.api, environment.api);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: DemoApiInterceptor, multi: true },
      ],
    });
    farms = TestBed.inject(FarmApiService);
    alerts = TestBed.inject(AlertsApiService);
    sensors = TestBed.inject(SensorApiService);
    rules = TestBed.inject(RuleEngineApiService);
    weather = TestBed.inject(WeatherApiService);
    network = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // Nada saiu para a rede.
    network.verify();
    Object.assign(current.api, development);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const get = async <T>(request: Observable<T>): Promise<T> => {
    const answer = firstValueFrom(request);
    answer.catch(() => {});
    await vi.advanceTimersByTimeAsync(200);
    return answer;
  };
  const status = async (request: Observable<unknown>) => {
    try {
      await get(request);
    } catch (error) {
      return (error as HttpErrorResponse).status;
    }
    return 200;
  };
  const applied = () => vi.advanceTimersByTimeAsync(APPLY_DELAY_MS);
  const open = async (fieldId: string) =>
    (await get(alerts.getByField(fieldId))).filter((a) => !a.resolvedAtUtc);

  it('starts with the same mix of fields', async () => {
    const statuses = await get(alerts.getAllStatuses());
    const of = (id: string) => statuses.find((s) => s.fieldId === id)!;

    expect(statuses).toHaveLength(5);
    expect(of(CORN).status).toBe('Critical');
    expect(of(SOY).status).toBe('Warning');
    expect((await open(SOY)).map((a) => a.type)).toContain('Drought');
    expect(statuses.filter((s) => s.status === 'Normal')).toHaveLength(3);
    expect(of(BEANS).lastReadingAtUtc).toBeNull();
    expect(of(COFFEE).lastReadingAtUtc).not.toBeNull();
  });

  it('answers the reads of the five services', async () => {
    const listed = await get(farms.getAllWithFields());
    expect(listed.flatMap((f) => f.fields)).toHaveLength(5);
    expect((await get(alerts.getFieldStatus(SOY))).droughtLimitPercent).toBe(50);
    expect(await get(rules.getRules())).toHaveLength(9);
    expect((await get(rules.getCropLimits())).crops).toHaveLength(8);
    expect(await get(rules.getState(SOY))).toHaveLength(9);
    expect((await get(weather.getForecastByField(SOY))).daily).toHaveLength(5);
    const now = new Date();
    const series = await get(
      sensors.getSeries({
        fieldId: SOY,
        fromUtc: new Date(now.getTime() - 24 * 3_600_000),
        toUtc: now,
        bucketMinutes: 15,
      }),
    );
    expect(series.points.length).toBeGreaterThan(20);
    const page = await get(sensors.getReadingsByFieldPaged({ fieldId: SOY, page: 2 }));
    expect([page.total, page.items.length]).toEqual([169, 50]);
    expect(page.items[0].measuredAtUtc > page.items[1].measuredAtUtc).toBe(true);
    expect(await get(sensors.getSensorKey(SOY))).toEqual({ exists: false });
  });

  it('creates and removes a fake sensor key', async () => {
    expect((await get(sensors.createSensorKey(SOY))).key).toBe(DEMO_SENSOR_KEY);
    expect((await get(sensors.getSensorKey(SOY))).exists).toBe(true);
    await get(sensors.deleteSensorKey(SOY));
    expect((await get(sensors.getSensorKey(SOY))).exists).toBe(false);
  });

  it('shows the simulated readings and alerts a moment after accepting them, then resolves', async () => {
    await get(sensors.simulateBurst({ fieldId: BEANS, count: 49, stepSeconds: 1800, scenario: 'drought' }));
    expect(await open(BEANS)).toEqual([]);

    await applied();
    const [drought] = await open(BEANS);
    expect(drought.type).toBe('Drought');

    expect((await get(alerts.resolveById(drought.id))).resolvedCount).toBe(1);
    expect(await open(BEANS)).toEqual([]);
    expect(
      (await get(rules.getState(BEANS))).find((r) => r.ruleKey === 'DroughtV1')!
        .cooldownRemainingMinutes,
    ).toBe(1440);
  });

  it('keeps only the last of two simulations, and nothing of a deleted field', async () => {
    const simulate = (scenario: 'heat' | 'disease', fieldId: string) =>
      get(sensors.simulateBurst({ fieldId, count: 49, stepSeconds: 1800, scenario }));
    await simulate('heat', BEANS);
    await simulate('disease', BEANS);
    await applied();
    expect((await open(BEANS)).map((a) => a.type)).toEqual(['DiseaseRisk']);
    expect((await get(sensors.getReadingsByFieldPaged({ fieldId: BEANS }))).total).toBe(49);

    await simulate('heat', COFFEE);
    await get(farms.deleteField(COFFEE));
    await applied();
    expect(await status(alerts.getFieldStatus(COFFEE))).toBe(404);
    expect(await get(alerts.getAllStatuses())).toHaveLength(4);
  });

  it('refuses onlyIfEmpty for a field with readings, or with a simulation on the way', async () => {
    const onlyIfEmpty = (fieldId: string) =>
      status(sensors.simulateBurst({ fieldId, onlyIfEmpty: true }));

    expect(await onlyIfEmpty(SOY)).toBe(409);
    expect(await onlyIfEmpty(BEANS)).toBe(200);
    expect(await onlyIfEmpty(BEANS)).toBe(409);
  });

  it('creates, edits and deletes farms and fields', async () => {
    const farm = await get(farms.createFarm({ name: ' Test farm ', latitude: -10, longitude: -50 }));
    expect(farm.name).toBe('Test farm');
    expect((await get(farms.updateFarm(farm.id, { name: 'Other' }))).name).toBe('Other');

    const field = await get(farms.createField(farm.id, { name: 'Plot', crop: 'Soja' }));
    expect((await get(alerts.getFieldStatus(field.id))).droughtLimitPercent).toBe(50);
    await get(farms.updateField(field.id, { name: 'Plot', crop: 'Milho' }));
    expect((await get(alerts.getFieldStatus(field.id))).droughtLimitPercent).toBe(45);

    await get(farms.deleteFarm(farm.id));
    expect(await get(farms.getAllWithFields())).toHaveLength(2);
    expect(await status(alerts.getFieldStatus(field.id))).toBe(404);
  });

  it('answers 404 for what does not exist', async () => {
    for (const request of [
      farms.updateFarm(UNKNOWN, { name: 'x' }),
      farms.deleteFarm(UNKNOWN),
      farms.createField(UNKNOWN, { name: 'x', crop: 'x' }),
      farms.updateField(UNKNOWN, { name: 'x', crop: 'x' }),
      farms.deleteField(UNKNOWN),
      alerts.getByField(UNKNOWN),
      alerts.getFieldStatus(UNKNOWN),
      alerts.resolveById(UNKNOWN),
      rules.getState(UNKNOWN),
      weather.getForecastByField(UNKNOWN),
      sensors.getSensorKey(UNKNOWN),
      sensors.simulateBurst({ fieldId: UNKNOWN }),
    ]) {
      expect(await status(request)).toBe(404);
    }
  });

  it('answers 501 for a route it does not have, such as the real weather history', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await status(sensors.simulateWeatherHistory({ fieldId: SOY, latitude: 0, longitude: 0 }))).toBe(501);
    expect(await status(TestBed.inject(HttpClient).get(`${environment.api.farm}/nothing`))).toBe(501);
    expect(log).toHaveBeenCalledTimes(2);
  });
});
