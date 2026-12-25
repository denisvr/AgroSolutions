// Responde da memória, no navegador, a toda chamada para as APIs da demonstração.
import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, defer, mergeMap, of, throwError, timer } from 'rxjs';
import type { components as AlertsApi } from '../api/alerts';
import type { components as FarmApi } from '../api/farm';
import type { components as IngestionApi } from '../api/sensor-ingestion';
import { environment } from '../../environments/environment';
import data from './data.json';
import { CROP_LIMITS, RULES, fieldStatus, iso, ruleStates, series } from './engine';
import { burst } from './scenarios';
import { DEMO_SENSOR_KEY, DemoStore, Farm, Field } from './store';
import { forecast } from './weather';

type Alerts = AlertsApi['schemas'];
type FarmSchemas = FarmApi['schemas'];
type Ingestion = IngestionApi['schemas'];

const DELAY_MS = 150;

interface Reply {
  status: number;
  body: unknown;
}

const ok = <T>(body: T, status = 200): Reply => ({ status, body });
const noContent = (): Reply => ({ status: 204, body: null });
const problem = (status: number, title: string, detail?: string): Reply => ({
  status,
  body: { title, status, detail },
});
const notFound = () => problem(404, 'Not Found');

type Handler = (params: URLSearchParams, body: unknown, id: string) => Reply;

@Injectable()
export class DemoApiInterceptor implements HttpInterceptor {
  private readonly store = inject(DemoStore);
  private readonly routes = this.table();

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    // "farm", "alerts" e "sensor" têm a mesma origem, num domínio reservado que não existe.
    const origin = new URL(environment.api.farm).origin;
    if (!request.url.startsWith(`${origin}/`)) return next.handle(request);

    return defer(() => {
      const { status, body } = this.reply(request);
      // Uma cópia: a tela não mexe no que está guardado.
      const copy = structuredClone(body);
      const url = request.urlWithParams;

      return timer(DELAY_MS).pipe(
        mergeMap(() =>
          status < 400
            ? of(new HttpResponse({ status, body: copy, url }))
            : throwError(() => new HttpErrorResponse({ status, error: copy, url })),
        ),
      );
    });
  }

  private reply(request: HttpRequest<unknown>): Reply {
    const url = new URL(request.urlWithParams);
    for (const [method, pattern, handler] of this.routes) {
      const match = method === request.method ? pattern.exec(url.pathname) : null;
      if (match) return handler(url.searchParams, request.body, match[1]?.toLowerCase() ?? '');
    }

    console.error(`Demo: no answer for ${request.method} ${url.pathname}`);
    return problem(501, 'Not Implemented');
  }

  private table(): [string, RegExp, Handler][] {
    const store = this.store;

    /** O talhão do endereço, ou o do parâmetro fieldId; desconhecido é 404. */
    const withField =
      (handler: (field: Field, params: URLSearchParams) => Reply): Handler =>
      (params, _body, id) => {
        const field = store.findField(id || (params.get('fieldId') ?? '').toLowerCase());
        return field ? handler(field, params) : notFound();
      };
    const withFarm =
      (handler: (farm: Farm, body: unknown) => Reply): Handler =>
      (_params, body, id) => {
        const farm = store.farms.find((f) => f.id === id);
        return farm ? handler(farm, body) : notFound();
      };
    const byName = <T extends { name: string }>(items: T[]) =>
      [...items].sort((a, b) => a.name.localeCompare(b.name));
    const farmValues = (body: unknown) => {
      const req = body as FarmSchemas['CreateFarmRequest'];
      return {
        name: req.name.trim(),
        locationDescription: req.locationDescription?.trim() ?? null,
        latitude: req.latitude ?? null,
        longitude: req.longitude ?? null,
      };
    };
    const fieldValues = (body: unknown) => {
      const req = body as FarmSchemas['CreateFieldRequest'];
      return {
        name: req.name.trim(),
        crop: req.crop.trim(),
        boundaryDescription: req.boundaryDescription?.trim() ?? null,
        latitude: req.latitude ?? null,
        longitude: req.longitude ?? null,
      };
    };
    const farmResponse = ({ fields, ...farm }: Farm): FarmSchemas['FarmResponse'] => farm;
    const status = (field: Field) =>
      fieldStatus(field.id, store.data(field.id), field.crop, Date.now());
    const timeOf = (value: string | null, fallback: number) =>
      value ? Date.parse(value) : fallback;

    return [
      [
        'GET',
        /^\/farm\/api\/farms\/all-with-fields$/,
        () =>
          ok<FarmSchemas['FarmWithFieldsResponse'][]>(
            byName(store.farms).map((farm) => ({ ...farm, fields: byName(farm.fields) })),
          ),
      ],
      [
        'POST',
        /^\/farm\/api\/farms$/,
        (_params, body) => {
          const farm: Farm = {
            id: crypto.randomUUID(),
            ...farmValues(body),
            createdAtUtc: iso(Date.now()),
            fields: [],
          };
          store.farms.push(farm);
          return ok(farmResponse(farm), 201);
        },
      ],
      [
        'PUT',
        /^\/farm\/api\/farms\/([^/]+)$/,
        withFarm((farm, body) => ok(farmResponse(Object.assign(farm, farmValues(body))))),
      ],
      [
        'DELETE',
        /^\/farm\/api\/farms\/([^/]+)$/,
        withFarm((farm) => {
          farm.fields.forEach((field) => store.forget(field.id));
          store.farms = store.farms.filter((f) => f !== farm);
          return noContent();
        }),
      ],
      [
        'POST',
        /^\/farm\/api\/farms\/([^/]+)\/fields$/,
        withFarm((farm, body) => {
          const field: FarmSchemas['FieldResponse'] = {
            id: crypto.randomUUID(),
            farmId: farm.id,
            ...fieldValues(body),
            createdAtUtc: iso(Date.now()),
          };
          farm.fields.push(field);
          return ok(field, 201);
        }),
      ],
      [
        'PUT',
        /^\/farm\/api\/fields\/([^/]+)$/,
        (_params, body, id) => {
          const field = store.findField(id);
          return field ? ok(Object.assign(field, fieldValues(body))) : notFound();
        },
      ],
      [
        'DELETE',
        /^\/farm\/api\/fields\/([^/]+)$/,
        withField((field) => {
          for (const farm of store.farms) {
            farm.fields = farm.fields.filter((f) => f.id !== field.id);
          }
          store.forget(field.id);
          return noContent();
        }),
      ],
      [
        'GET',
        /^\/farm\/api\/weather\/field\/([^/]+)$/,
        withField((field) => {
          const farm = store.farms.find((f) => f.id === field.farmId)!;
          const latitude = field.latitude ?? farm.latitude;
          const longitude = field.longitude ?? farm.longitude;
          return latitude == null || longitude == null
            ? notFound()
            : ok(forecast(field.name, latitude, longitude, Date.now()));
        }),
      ],

      [
        'GET',
        /^\/alerts\/api\/alerts$/,
        withField((field) =>
          ok<Alerts['AlertResponse'][]>(
            [...store.data(field.id).alerts]
              .sort((a, b) => b.triggeredAt - a.triggeredAt)
              .map((a) => ({
                id: a.id,
                fieldId: field.id,
                type: a.type,
                severity: a.severity,
                message: a.message,
                triggeredAtUtc: iso(a.triggeredAt),
                resolvedAtUtc: a.resolvedAt === null ? null : iso(a.resolvedAt),
                values: a.values,
              })),
          ),
        ),
      ],
      [
        'POST',
        /^\/alerts\/api\/alerts\/([^/]+)\/resolve$/,
        (_params, _body, id) => {
          const alert = store.farms
            .flatMap((farm) => farm.fields)
            .flatMap((field) => store.data(field.id).alerts)
            .find((a) => a.id === id);
          if (!alert) return notFound();

          const now = Date.now();
          const resolvedCount = alert.resolvedAt === null ? 1 : 0;
          alert.resolvedAt ??= now;
          return ok<Alerts['ResolveResponse']>({ resolvedCount, resolvedAtUtc: iso(now) });
        },
      ],
      [
        'GET',
        /^\/alerts\/api\/fields\/status$/,
        () =>
          ok<Alerts['FieldStatusResponse'][]>(
            store.farms.flatMap((farm) => farm.fields).map(status),
          ),
      ],
      [
        'GET',
        /^\/alerts\/api\/fields\/([^/]+)\/status$/,
        withField((field) => ok(status(field))),
      ],
      [
        'GET',
        /^\/alerts\/api\/fields\/([^/]+)\/sensor\/series$/,
        withField((field, params) => {
          const from = Date.parse(params.get('fromUtc') ?? '');
          const to = Date.parse(params.get('toUtc') ?? '');
          if (!(to > from)) return problem(400, 'Bad Request');

          const bucket = Number(params.get('bucketMinutes') ?? 15);
          return ok(series(field.id, store.data(field.id).readings, from, to, bucket));
        }),
      ],
      [
        'GET',
        /^\/alerts\/api\/readings$/,
        withField((field, params) => {
          const from = timeOf(params.get('fromUtc'), -Infinity);
          const to = timeOf(params.get('toUtc'), Infinity);
          const page = Number(params.get('page') ?? 1);
          const pageSize = Number(params.get('pageSize') ?? 50);
          const sort = params.get('sort') ?? 'MeasuredAtDesc';
          const key = sort.startsWith('ReceivedAt') ? 'receivedAt' : 'measuredAt';
          const direction = sort.endsWith('Asc') ? 1 : -1;
          const items = store
            .data(field.id)
            .readings.filter((r) => r.measuredAt >= from && r.measuredAt <= to)
            .sort((a, b) => (a[key] - b[key]) * direction);

          return ok<Alerts['ReadingResponsePagedResult']>({
            items: items.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
              id: r.id,
              fieldId: field.id,
              soilMoisturePercent: r.soilMoisturePercent,
              temperatureC: r.temperatureC,
              rainMm: r.rainMm,
              measuredAtUtc: iso(r.measuredAt),
              receivedAtUtc: iso(r.receivedAt),
            })),
            page,
            pageSize,
            total: items.length,
          });
        }),
      ],
      [
        'GET',
        /^\/alerts\/api\/rule-engine\/rules$/,
        () =>
          ok<Alerts['RuleEngineRuleResponse'][]>(RULES),
      ],
      ['GET', /^\/alerts\/api\/rule-engine\/crop-limits$/, () => ok(CROP_LIMITS)],
      [
        'GET',
        /^\/alerts\/api\/rule-engine\/state$/,
        withField((field) => ok(ruleStates(store.data(field.id)))),
      ],

      [
        'GET',
        /^\/sensor\/api\/fields\/([^/]+)\/sensor-key$/,
        withField((field) =>
          ok<Ingestion['SensorKeyStatusResponse']>(store.keys.get(field.id) ?? { exists: false }),
        ),
      ],
      [
        'POST',
        /^\/sensor\/api\/fields\/([^/]+)\/sensor-key$/,
        withField((field) => {
          const createdAtUtc = iso(Date.now());
          store.keys.set(field.id, { exists: true, createdAtUtc, lastUsedAtUtc: null });
          return ok<Ingestion['CreatedSensorKeyResponse']>(
            { key: DEMO_SENSOR_KEY, createdAtUtc },
            201,
          );
        }),
      ],
      [
        'DELETE',
        /^\/sensor\/api\/fields\/([^/]+)\/sensor-key$/,
        withField((field) => {
          store.keys.delete(field.id);
          return noContent();
        }),
      ],
      [
        'POST',
        /^\/sensor\/api\/simulate\/burst$/,
        withField((field, params) => {
          if (params.get('onlyIfEmpty') === 'true' && store.hasReadings(field.id)) {
            return problem(409, 'Conflict', data.notEmpty);
          }

          const count = Number(params.get('count') ?? 50);
          const stepSeconds = Number(params.get('stepSeconds') ?? 60);
          const scenario = params.get('scenario') ?? 'normal';
          store.simulate(field.id, burst(scenario, count, stepSeconds, Date.now()));
          return ok({ fieldId: field.id, count, stepSeconds, scenario }, 202);
        }),
      ],
    ];
  }
}
