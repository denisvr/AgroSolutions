import { Component, input } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { LastField } from '../../core/last-field';
import { OpenAlerts } from '../../core/open-alerts';
import { FieldPage } from './field.page';
import { TimeChartComponent } from './time-chart.component';

@Component({ selector: 'app-time-chart', template: '{{ description() }}' })
class TimeChartStub {
  readonly type = input('line');
  readonly name = input.required<string>();
  readonly description = input.required<string>();
  readonly labels = input.required<string[]>();
  readonly values = input.required<(number | null)[]>();
  readonly unit = input.required<string>();
  readonly color = input('');
  readonly limit = input<number | null>(null);
}

const { farm, alerts, sensor } = environment.api;
const FARMS = `${farm}/api/farms/all-with-fields`;
const STATUS = (id: string) => `${alerts}/api/fields/${id}/status`;
const SERIES = (id: string) => `${alerts}/api/fields/${id}/sensor/series`;
const WEATHER = (id: string) => `${farm}/api/weather/field/${id}`;
const BURST = `${sensor}/api/simulate/burst`;
const HISTORY = `${sensor}/api/simulate/weather-history`;
const ALL_STATUS = `${alerts}/api/fields/status`;
const RULES = `${alerts}/api/rule-engine/rules`;
const RULE_STATE = `${alerts}/api/rule-engine/state`;
const READINGS = `${alerts}/api/readings`;
const KEY = (id: string) => `${sensor}/api/fields/${id}/sensor-key`;

const field = (id: string, name: string) => ({ id, farmId: id, name, crop: 'Soja' });
const FARM_LIST = [
  {
    id: 'clara',
    name: 'Santa Clara',
    latitude: -12,
    longitude: -55,
    fields: [field('soy', 'Talhão Soja'), field('corn', 'Talhão Milho')],
  },
  { id: 'lost', name: 'Sem Mapa', fields: [field('nowhere', 'Talhão Perdido')] },
];

const status = (over: object = {}) => ({
  fieldId: 'soy',
  status: 'Warning',
  lastSoilMoisturePercent: 28,
  lastTemperatureC: 31.5,
  lastReadingAtUtc: new Date(Date.now() - 5 * 60_000).toISOString(),
  droughtLimitPercent: 30,
  activeAlerts: [
    { id: '1', severity: 'Warning', message: 'Solo seco', triggeredAtUtc: '2026-01-01T10:00:00Z' },
    { id: '2', severity: 'Critical', message: 'Calor forte', triggeredAtUtc: '2026-01-01T09:00:00Z' },
  ],
  ...over,
});

const points = () => ({
  points: [
    {
      bucketStartUtc: new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString(),
      avgSoilMoisturePercent: 28,
      avgTemperatureC: 31,
      sumRainMm: 4.5,
      count: 2,
    },
  ],
});

const forecast = () => ({
  current: { temperatureC: 25, windSpeedKmh: 10, precipitationMm: 0 },
  daily: [1, 2, 3, 4, 5, 6].map((d) => ({
    dateUtc: `2026-12-0${d}`,
    tempMinC: 18,
    tempMaxC: 30,
    precipSumMm: d,
  })),
});

const SENT = 'Simulação enviada. Se faltarem leituras, clique em Atualizar.';
const FAILURE = { status: 500, statusText: 'Server Error' };

describe('FieldPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const page = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const panel = (selector: string) =>
    page().querySelector(selector)!.textContent!.replace(/\s+/g, ' ');
  const render = () => harness.fixture.detectChanges();
  const get = (url: string) => http.expectOne((r) => r.url === url);
  const none = (url: string) => http.expectNone((r) => r.url === url);
  const button = (label: string) =>
    [...page().querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;

  const kpi = (name: string) => panel(`[data-kpi="${name}"]`);
  /** A aba de regras é a inicial: responde o que ela pede, quando o teste não olha para ela. */
  const answerRules = () => {
    for (const url of [RULES, RULE_STATE]) {
      http.match((r) => r.url === url).forEach((r) => r.cancelled || r.flush([]));
    }
  };

  /** Responde o que a tela pede ao abrir um talhão. */
  const answer = (id = 'soy', over: { status?: object; series?: object } = {}) => {
    get(FARMS).flush(FARM_LIST);
    get(STATUS(id)).flush(over.status ?? status());
    get(SERIES(id)).flush(over.series ?? points());
    get(WEATHER(id)).flush(forecast());
    render();
  };

  const open = async (url = '/fields/soy') => {
    await harness.navigateByUrl(url);
    render();
  };

  const confirmDialog = () => document.querySelector<HTMLElement>('.p-confirmdialog');
  /** Responde a pergunta que precede a simulação. */
  const reply = async (accept: boolean) => {
    const selector = accept ? '.p-confirmdialog-accept-button' : '.p-confirmdialog-reject-button';
    document.querySelector<HTMLButtonElement>(selector)!.click();
    render();
  };

  /** Abre o menu "Simular sensor" e escolhe uma opção. */
  const choose = (label: string) => {
    page().querySelector<HTMLButtonElement>('.simulate-button')!.click();
    render();
    const item = [...document.querySelectorAll<HTMLElement>('.p-menu a')].find(
      (a) => a.textContent!.trim() === label,
    )!;
    item.click();
    render();
  };

  /** Escolhe e confirma. */
  const simulate = (label: string) => {
    choose(label);
    reply(true);
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'fields/:fieldId', component: FieldPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    TestBed.overrideComponent(FieldPage, {
      remove: { imports: [TimeChartComponent] },
      add: { imports: [TimeChartStub] },
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    answerRules();
    http.verify();
    harness.fixture.destroy();
    document.querySelectorAll('.p-menu, .p-dialog-mask').forEach((m) => m.remove());
  });

  it('shows the state, the alerts by severity, the charts and the forecast', async () => {
    await open();
    answer();

    expect(page().querySelector('h1')!.textContent).toBe('Talhão Soja');
    expect(panel('.state-panel')).toContain('Atenção');
    expect(kpi('reading')).toContain('há 5 min');
    expect(kpi('moisture')).toContain('28%, abaixo do limite, limite 30%');
    expect(kpi('moisture')).toContain('Por dia: 28% a 28% · média 28%');
    expect(kpi('temperature')).toContain('31,5 °C');
    expect(kpi('temperature')).toContain('Por dia: 31 a 31 °C · média 31 °C');
    expect(kpi('alerts')).toContain('2 1 crítico · 1 em atenção');
    // A frase é a do alerta mais grave.
    expect(page().querySelector('.reason')!.textContent).toBe('Calor forte');
    expect(kpi('rain')).toContain('Chuva em 7 dias4,5 mm Maior dia: 4,5 mm');
    expect([...page().querySelectorAll('.alerts li')].map((li) => li.textContent)).toEqual([
      expect.stringContaining('Calor forte'),
      expect.stringContaining('Solo seco'),
    ]);
    expect(page().querySelectorAll('app-time-chart')).toHaveLength(3);
    expect(page().querySelectorAll('.days li')).toHaveLength(5);
    expect(panel('.forecast')).toContain('Previsão de 6 mm de chuva em 3 dias.');
    expect(page().querySelector('a.back')).toBeNull();
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('asks for 15-minute buckets over 7 days', async () => {
    await open();
    const request = get(SERIES('soy'));

    expect(request.request.params.get('bucketMinutes')).toBe('15');
    const from = new Date(request.request.params.get('fromUtc')!);
    expect(from.getHours()).toBe(0);
    expect(Date.now() - from.getTime()).toBeGreaterThanOrEqual(6 * 86_400_000 - 3_600_000);

    request.flush(points());
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(status());
    get(WEATHER('soy')).flush(forecast());
  });

  it('shows each failed call as an error, never as "no data", and retries it', async () => {
    await open();
    get(STATUS('soy')).flush(null, FAILURE);
    get(SERIES('soy')).flush(null, FAILURE);
    get(FARMS).flush(null, FAILURE);
    render();

    expect(text()).toContain('Não foi possível carregar as fazendas');
    expect(panel('.state-panel')).toContain('Estado indisponível');
    expect(panel('.alerts-panel')).toContain('Indisponível');
    expect(panel('.alerts-panel')).not.toContain('Nenhum alerta aberto');
    for (const name of ['moisture', 'temperature', 'rain', 'alerts', 'reading']) {
      expect(kpi(name)).toMatch(/—\s*Indisponível/);
    }
    expect(page().querySelector('.reason')).toBeNull();
    expect(page().querySelector('app-moisture-bar')).toBeNull();
    expect(text()).toContain('Não foi possível carregar as leituras');
    expect(text()).not.toContain('Nenhuma leitura');
    expect(text()).not.toContain('Sem dados');

    page().querySelector<HTMLButtonElement>('.farms-error button')!.click();
    get(FARMS).flush(FARM_LIST);
    get(WEATHER('soy')).flush(null, FAILURE);
    render();
    expect(panel('.forecast')).toContain('Não foi possível carregar a previsão');

    page().querySelector<HTMLButtonElement>('.state-panel .notice button')!.click();
    get(STATUS('soy')).flush(status());
    page().querySelector<HTMLButtonElement>('.series-error button')!.click();
    get(SERIES('soy')).flush(points());
    page().querySelector<HTMLButtonElement>('.forecast button')!.click();
    get(WEATHER('soy')).flush(forecast());
    render();

    expect(text()).not.toContain('Não foi possível');
    expect(page().querySelectorAll('app-time-chart')).toHaveLength(3);
  });

  it('keeps the old data and shows the error when a refresh fails', async () => {
    await open();
    answer();

    button('Atualizar').click();
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(null, FAILURE);
    get(SERIES('soy')).flush(null, FAILURE);
    get(WEATHER('soy')).flush(forecast());
    render();

    expect(text()).toContain('Não foi possível consultar o estado');
    expect(text()).toContain('Não foi possível carregar as leituras');
    expect(kpi('moisture')).toContain('28%, abaixo do limite, limite 30%');
    expect(kpi('moisture')).not.toContain('Por dia');
    expect(kpi('alerts')).toMatch(/—\s*Indisponível/);
    expect(page().querySelectorAll('app-time-chart')).toHaveLength(3);
  });

  it('does not show an old rain total as current, and says so in every tab', async () => {
    await open();
    answer();
    expect(kpi('rain')).toContain('4,5 mm');

    button('Atualizar').click();
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(status());
    get(SERIES('soy')).flush(null, FAILURE);
    get(WEATHER('soy')).flush(forecast());
    render();

    expect(kpi('rain')).not.toContain('4,5 mm');
    tabs()[1].click();
    await harness.fixture.whenStable();
    render();
    get(READINGS).flush({ items: [], page: 1, pageSize: 25, total: 0 });
    get(KEY('soy')).flush({ exists: false });
    render();
    expect(text()).toContain('Não foi possível carregar as leituras');
  });

  it('goes back to the last page when the one shown no longer exists', async () => {
    await open('/fields/soy?tab=leituras');
    answer();
    get(KEY('soy')).flush({ exists: false });
    const reading = {
      id: 'r1',
      measuredAtUtc: '2026-12-01T10:00:00Z',
      receivedAtUtc: '2026-12-01T10:00:00Z',
      soilMoisturePercent: 28,
      temperatureC: 30,
      rainMm: 0,
    };
    const flushPage = async (items: object[], total: number) => {
      const request = get(READINGS);
      request.flush({ items, page: 1, pageSize: 25, total });
      await harness.fixture.whenStable();
      render();
      return request.request.params.get('page');
    };
    const next = async () => {
      page().querySelector<HTMLButtonElement>('.pager .next')!.click();
      await harness.fixture.whenStable();
      render();
    };
    await flushPage([reading], 60);
    await next();
    await flushPage([reading], 60);
    await next();
    await flushPage([reading], 60);

    button('Atualizar').click();
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(status());
    get(SERIES('soy')).flush(points());
    get(WEATHER('soy')).flush(forecast());
    await harness.fixture.whenStable();
    get(KEY('soy')).flush({ exists: false });
    expect(await flushPage([], 30)).toBe('3');
    expect(await flushPage([reading], 30)).toBe('2');
    expect(panel('.pager')).toContain('Página 2 de 2');
  });

  it('simulates at least the 24 hours the drought rule needs', async () => {
    await open('/fields/soy?range=24h');
    answer();

    simulate('Seca');
    const post = get(BURST);
    const { params } = post.request;
    expect(
      (Number(params.get('count')) - 1) * Number(params.get('stepSeconds')),
    ).toBeGreaterThanOrEqual(24 * 3600);
    expect(params.has('onlyIfEmpty')).toBe(false);
    post.flush(null, FAILURE);
  });

  it('does not show the empty texts together with a failed refresh', async () => {
    await open();
    answer('soy', { status: status({ activeAlerts: [] }), series: { points: [] } });

    button('Atualizar').click();
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(null, FAILURE);
    get(SERIES('soy')).flush(null, FAILURE);
    get(WEATHER('soy')).flush(forecast());
    render();

    expect(text()).toContain('Não foi possível carregar as leituras');
    expect(text()).not.toContain('Nenhuma leitura neste período');
    expect(panel('.alerts-panel')).not.toContain('Nenhum alerta aberto');

    // Nem enquanto a nova tentativa não responde.
    button('Atualizar').click();
    render();
    expect(text()).not.toContain('Nenhuma leitura neste período');
    expect(panel('.alerts-panel')).not.toContain('Nenhum alerta aberto');
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(status({ activeAlerts: [] }));
    get(SERIES('soy')).flush({ points: [] });
    get(WEATHER('soy')).flush(forecast());
    render();
    expect(page().querySelector('.reason')!.textContent).toBe('Há um alerta aberto.');
    expect(panel('.alerts-panel')).toContain('Nenhum alerta aberto.');
    expect(kpi('alerts')).toMatch(/Alertas abertos\s*0\s*Ver alertas/);
  });

  it('links to the alerts of this field', async () => {
    await open();
    answer();

    expect(page().querySelector('[data-kpi="alerts"] a')!.getAttribute('href')).toBe(
      '/alerts?fieldId=soy',
    );
  });

  it('gives the chart values in a table', async () => {
    await open();
    answer();

    const rows = [...page().querySelectorAll('details tbody tr')];
    expect(page().querySelector('details summary')!.textContent).toBe('Ver valores em tabela');
    expect(page().querySelector('details caption')).not.toBeNull();
    expect(page().querySelectorAll('details th[scope="col"]')).toHaveLength(4);
    expect(rows).toHaveLength(7);
    const cells = (row: Element) => [...row.children].slice(1).map((c) => c.textContent!.trim());
    expect(cells(rows[0])).toEqual(['—', '—', '—']);
    expect(cells(rows[6])).toEqual(['28', '31', '4,5']);
  });

  it('accepts a field id written in upper case', async () => {
    await open('/fields/SOY');
    answer();

    expect(page().querySelector('h1')!.textContent).toBe('Talhão Soja');
  });

  it('shows the text of a problem+json answer', async () => {
    await open();
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush({ title: 'Erro', detail: 'O banco não respondeu.' }, FAILURE);
    get(SERIES('soy')).flush(points());
    get(WEATHER('soy')).flush(forecast());
    render();

    expect(text()).toContain('O banco não respondeu. (erro 500)');
  });

  it('cancels what is pending when the field changes, and shows nothing of the previous one', async () => {
    await open();
    answer();
    button('Atualizar').click();
    get(FARMS).flush(FARM_LIST);
    const pending: TestRequest[] = [get(STATUS('soy')), get(SERIES('soy')), get(WEATHER('soy'))];

    await open('/fields/corn');

    expect(pending.map((r) => r.cancelled)).toEqual([true, true, true]);
    expect(page().querySelector('h1')!.textContent).toBe('Talhão Milho');
    expect(text()).not.toMatch(/Solo seco|28%|31,5|4,5 mm|Agora:/);
    expect(page().querySelector('app-time-chart')).toBeNull();

    get(STATUS('corn')).flush(status({ activeAlerts: [], status: 'Normal' }));
    get(SERIES('corn')).flush({ points: [] });
    get(WEATHER('corn')).flush(forecast());
  });

  it('shows a field without readings as having no data, without zeros or a risk score', async () => {
    await open();
    answer('soy', {
      status: status({
        status: 'Normal',
        lastSoilMoisturePercent: null,
        lastTemperatureC: null,
        lastReadingAtUtc: null,
        activeAlerts: [],
      }),
      series: { points: [] },
    });

    expect(panel('.state-panel')).toContain('Sem dados');
    for (const name of ['moisture', 'temperature', 'rain', 'reading']) {
      expect(kpi(name).trim()).toMatch(/—$/);
    }
    expect(page().querySelector('.reason')!.textContent).toBe('Nenhuma leitura recebida.');
    expect(panel('.alerts-panel')).toContain('Nenhum alerta aberto.');
    expect(text()).toContain('Nenhuma leitura neste período.');
    expect(text()).not.toMatch(/risco \d|Risco:|0%/i);
  });

  it('says that an unknown field was not found and drops its requests', async () => {
    await open('/fields/other');
    const pending = [get(STATUS('other')), get(SERIES('other'))];
    get(FARMS).flush(FARM_LIST);
    render();

    expect(pending.map((r) => r.cancelled)).toEqual([true, true]);
    expect(text()).toContain('Talhão não encontrado');
    expect(page().querySelector('a[href="/map"]')).not.toBeNull();
    expect(page().querySelector('.panel')).toBeNull();
    none(WEATHER('other'));
  });

  it('does not ask for the forecast of a place without coordinates', async () => {
    await open('/fields/nowhere');
    get(FARMS).flush(FARM_LIST);
    get(STATUS('nowhere')).flush(status());
    get(SERIES('nowhere')).flush(points());
    render();

    none(WEATHER('nowhere'));
    expect(panel('.forecast')).toContain('não têm localização');
    expect(page().querySelector('.forecast a')!.getAttribute('href')).toBe('/farms');

    choose('Histórico com clima real (30 dias)');
    expect(confirmDialog()).toBeNull();
    none(HISTORY);
  });

  it('reloads series and status when the period changes, and dates the screen by the status', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 1, 10, 0));
    await open();
    answer();
    vi.setSystemTime(new Date(2026, 0, 1, 11, 0));

    button('24 horas').click();
    await harness.fixture.whenStable();
    render();

    expect(page().querySelector('app-time-chart')).toBeNull();
    expect(button('24 horas').getAttribute('aria-pressed')).toBe('true');
    get(SERIES('soy')).flush(points());
    render();
    expect(text()).toContain('Atualizado às 10:00');

    get(STATUS('soy')).flush(status());
    render();
    expect(text()).toContain('Atualizado às 11:00');
  });

  it('offers the scenarios in order and sends the new ones', async () => {
    await open();
    answer();
    page().querySelector<HTMLButtonElement>('.simulate-button')!.click();
    render();
    expect(
      [...document.querySelectorAll('.p-menu a')].map((a) => a.textContent!.trim()),
    ).toEqual([
      'Condições normais',
      'Seca',
      'Calor intenso',
      'Chuva forte',
      'Risco de doença',
      'Histórico com clima real (30 dias)',
    ]);

    [...document.querySelectorAll<HTMLElement>('.p-menu a')]
      .find((a) => a.textContent!.trim() === 'Calor intenso')!
      .click();
    render();
    reply(true);
    const post = get(BURST);
    expect(post.request.params.get('scenario')).toBe('heat');
    post.flush(null, FAILURE);
  });

  it('simulates only after confirmation', async () => {
    await open();
    answer();
    choose('Seca');

    expect(confirmDialog()!.textContent).toContain('substitui');
    none(BURST);
    reply(false);
    none(BURST);
  });

  it('refreshes status and series after 1, 3, 6 and 10 seconds', async () => {
    await open('/fields/soy?range=24h');
    answer();

    simulate('Chuva forte');
    const post = get(BURST);
    expect(post.request.params.toString()).toContain('count=49&stepSeconds=1800&scenario=heavyrain');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    post.flush({});
    render();
    expect(text()).toContain('Processando as leituras...');

    for (const wait of [1000, 2000, 3000]) {
      none(STATUS('soy'));
      vi.advanceTimersByTime(wait);
      get(STATUS('soy')).flush(status());
      get(SERIES('soy')).flush(points());
    }
    vi.advanceTimersByTime(4000);
    render();
    expect(text()).toContain('Processando');

    get(STATUS('soy')).flush(status());
    render();
    expect(text()).toContain('Processando');
    expect(text()).not.toContain('Simulação enviada');

    get(SERIES('soy')).flush(null, FAILURE);
    render();
    // O número de alertas do menu é pedido de novo.
    get(ALL_STATUS).flush([]);
    expect(text()).not.toContain('Processando');
    expect(text()).toContain(SENT);

    button('Atualizar').click();
    render();
    expect(text()).not.toContain(SENT);
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(status());
    get(SERIES('soy')).flush(points());
    get(WEATHER('soy')).flush(forecast());
  });

  it('stops the delayed refreshes when the field changes', async () => {
    await open();
    answer();

    simulate('Risco de doença');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    get(BURST).flush({});

    await open('/fields/corn');
    expect(text()).not.toContain('Processando');
    get(STATUS('corn')).flush(status());
    get(SERIES('corn')).flush(points());
    get(WEATHER('corn')).flush(forecast());
    vi.advanceTimersByTime(10_000);
    none(STATUS('corn'));
    none(SERIES('corn'));
    none(STATUS('soy'));
  });

  it('switches to 30 days for the real weather history', async () => {
    await open();
    answer();

    simulate('Histórico com clima real (30 dias)');
    const post = get(HISTORY);
    expect(post.request.params.toString()).toContain('days=30&stepMinutes=180');
    post.flush({});
    await harness.fixture.whenStable();
    render();

    expect(button('30 dias').getAttribute('aria-pressed')).toBe('true');
    get(STATUS('soy')).flush(status());
    get(SERIES('soy')).flush(points());
  });

  it('shows why a simulation failed', async () => {
    await open();
    answer();

    simulate('Seca');
    get(BURST).flush({ title: 'Not Found' }, { status: 404, statusText: 'Not Found' });
    render();

    expect(text()).toContain('A simulação falhou. Not Found (erro 404)');
  });

  it('drops the confirmation when the field changes', async () => {
    await open();
    answer();
    choose('Seca');

    await open('/fields/corn');
    document.querySelector<HTMLButtonElement>('.p-confirmdialog-accept-button')?.click();

    none(BURST);
    get(STATUS('corn')).flush(status());
    get(SERIES('corn')).flush(points());
    get(WEATHER('corn')).flush(forecast());
  });

  const tabs = () => [...page().querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const settle = async () => {
    await harness.fixture.whenStable();
    render();
  };

  it('changes tab by click and arrow keys, keeping it in the address', async () => {
    await open('/fields/soy?tab=graficos');
    answer();
    // Endereços antigos ou desconhecidos abrem as regras.
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    answerRules();

    tabs()[1].click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/fields/soy?tab=leituras');
    get(READINGS).flush({ items: [], page: 1, pageSize: 25, total: 0 });
    get(KEY('soy')).flush({ exists: false });

    tabs()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await settle();
    expect(TestBed.inject(Router).url).toBe('/fields/soy');
    expect(document.activeElement).toBe(tabs()[0]);
    expect(page().querySelector('app-rules-tab')).not.toBeNull();
  });

  const select = (label: string) =>
    [...page().querySelectorAll('label')]
      .find((l) => l.textContent!.trim().startsWith(label))!
      .querySelector('select')!;
  const choiceOf = (label: string) => {
    const el = select(label);
    return [...el.options].map((o) => o.textContent!.trim());
  };

  it('offers only the fields of the farm, and opens the worst field of the chosen one', async () => {
    const farms = [
      ...FARM_LIST,
      {
        id: 'boa',
        name: 'Boa Vista',
        fields: [field('cana', 'Talhão Cana'), field('cafe', 'Talhão Café')],
      },
      { id: 'empty', name: 'Vazia', fields: [] },
    ];
    const statuses = TestBed.inject(OpenAlerts);
    statuses.refresh();
    get(ALL_STATUS).flush([
      status({ fieldId: 'cana', status: 'Normal', activeAlerts: [] }),
      status({ fieldId: 'cafe', status: 'Critical' }),
    ]);

    await open('/fields/soy?range=30d');
    get(FARMS).flush(farms);
    get(STATUS('soy')).flush(status());
    get(SERIES('soy')).flush(points());
    get(WEATHER('soy')).flush(forecast());
    render();

    expect(choiceOf('Fazenda')).toEqual(['Santa Clara', 'Sem Mapa', 'Boa Vista']);
    expect(choiceOf('Talhão')).toEqual(['Talhão Soja', 'Talhão Milho']);

    const farm = select('Fazenda');
    farm.value = 'boa';
    farm.dispatchEvent(new Event('change'));
    await settle();

    expect(TestBed.inject(Router).url).toBe('/fields/cafe?range=30d');
    expect(choiceOf('Talhão')).toEqual(['Talhão Cana', 'Talhão Café']);
    expect(TestBed.inject(LastField).id).toBe('cafe');
    get(STATUS('cafe')).flush(status());
    get(SERIES('cafe')).flush(points());
  });

  it('gives the period numbers from the slots with readings only', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 10, 12, 0));
    const at = (day: number, moisture: number, rain: number) => ({
      bucketStartUtc: new Date(2026, 0, day, 10).toISOString(),
      avgSoilMoisturePercent: moisture,
      avgTemperatureC: moisture / 2,
      sumRainMm: rain,
      count: 1,
    });
    await open();
    answer('soy', { series: { points: [at(5, 20, 2), at(8, 50, 7)] } });

    expect(kpi('moisture')).toContain('Por dia: 20% a 50% · média 35%');
    expect(kpi('rain')).toContain('9 mm Maior dia: 7 mm (08/01)');
  });

  it('shows what each rule is watching', async () => {
    await open('/fields/soy?tab=regras');
    answer();
    get(RULES).flush([
      {
        ruleKey: 'DroughtV1',
        type: 'Drought',
        metric: 'SoilMoisture',
        operator: 'LessThan',
        thresholdValue: 30,
        durationMinutes: 1440,
        severity: 'Warning',
        isEnabled: true,
      },
    ]);
    const request = get(RULE_STATE);
    expect(request.request.params.get('fieldId')).toBe('soy');
    request.flush([
      {
        ruleKey: 'DroughtV1',
        alertActive: false,
        minutesInCondition: 540,
        cooldownRemainingMinutes: 180,
      },
    ]);
    render();

    expect(panel('.tab-panel')).toContain('abaixo do limite há 9 h de 24 h');
    expect(panel('.tab-panel')).toContain('novo alerta só daqui a 3 h');
    expect(page().querySelector('progress')!.getAttribute('max')).toBe('1440');
  });

  it('lists the raw readings by page and by local days', async () => {
    await open('/fields/soy?tab=leituras');
    answer();
    get(KEY('soy')).flush({ exists: false });
    const reading = {
      id: 'r1',
      fieldId: 'soy',
      soilMoisturePercent: 28.4,
      temperatureC: 31,
      rainMm: 0,
      measuredAtUtc: '2026-12-01T10:00:00Z',
      receivedAtUtc: '2026-12-01T10:05:00Z',
    };
    const first = get(READINGS);
    expect(first.request.params.get('pageSize')).toBe('25');
    expect(first.request.params.has('fromUtc')).toBe(false);
    first.flush({ items: [reading], page: 1, pageSize: 25, total: 26 });
    render();

    expect(panel('.tab-panel tbody')).toContain('5 min');
    expect(panel('.tab-panel tbody')).toContain('28,4%');
    expect(panel('.pager')).toContain('Página 1 de 2');

    page().querySelector<HTMLButtonElement>('.pager .next')!.click();
    await settle();
    const second = get(READINGS);
    expect(second.request.params.get('page')).toBe('2');
    second.flush({ items: [reading], page: 2, pageSize: 25, total: 26 });

    const day = async (name: string, value: string) => {
      const input = page().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('change'));
      await settle();
    };
    await day('from', '2026-12-01');
    get(READINGS).flush({ items: [], page: 1, pageSize: 25, total: 0 });
    await day('to', '2026-12-02');
    const filtered = get(READINGS);
    expect(filtered.request.params.get('page')).toBe('1');
    expect(filtered.request.params.get('fromUtc')).toBe(new Date(2026, 11, 1).toISOString());
    expect(filtered.request.params.get('toUtc')).toBe(
      new Date(2026, 11, 2, 23, 59, 59, 999).toISOString(),
    );
    filtered.flush({ items: [], page: 1, pageSize: 25, total: 0 });
    render();
    expect(panel('.tab-panel')).toContain('Nenhuma leitura nestas datas.');

    await day('to', '2026-11-01');
    none(READINGS);
    expect(panel('.tab-panel')).toContain('A data inicial é depois da final.');
  });

  it('shows a resolved alert as resolved, and nothing about alerts while the status failed', async () => {
    const rule = {
      ruleKey: 'DroughtV1',
      type: 'Drought',
      metric: 'SoilMoisturePercent',
      operator: 'LessThan',
      kind: 'ThresholdDuration',
      thresholdValue: 30,
      durationMinutes: 1440,
      severity: 'Warning',
      isEnabled: true,
    };
    const active = [
      { ruleKey: 'DroughtV1', alertActive: true, minutesInCondition: 3000 },
      { ruleKey: 'Cold', alertActive: false },
    ];
    await open('/fields/soy?tab=regras');
    answer('soy', { status: status({ activeAlerts: [] }) });
    get(RULES).flush([rule, { ...rule, ruleKey: 'Cold', type: 'Cold' }]);
    get(RULE_STATE).flush(active);
    render();

    expect(panel('.tab-panel')).toContain('Alerta resolvido por você. A condição continua.');
    // A regra não atendida vai para a lista curta, sem etiqueta de severidade.
    expect(panel('.tab-panel h3')).toBe('Condição não atendida');
    expect(page().querySelector('.unmet .chip')).toBeNull();
    expect(page().querySelectorAll('.unmet li')).toHaveLength(1);

    button('Atualizar').click();
    render();
    get(FARMS).flush(FARM_LIST);
    get(STATUS('soy')).flush(null, FAILURE);
    get(SERIES('soy')).flush(points());
    get(WEATHER('soy')).flush(forecast());
    get(RULES).flush([rule]);
    get(RULE_STATE).flush(active);
    render();

    expect(panel('.tab-panel')).not.toMatch(/resolvido|Alerta aberto/);
  });

  describe('sensor key', () => {
    const SECRET = 'agro_test_key';
    const section = () => page().querySelector<HTMLElement>('app-sensor-key')!;
    const keyInput = () => section().querySelector<HTMLInputElement>('input[readonly]');
    const openKeys = async (keyStatus: object) => {
      await open('/fields/soy?tab=leituras');
      answer();
      get(READINGS).flush({ items: [], page: 1, pageSize: 25, total: 0 });
      get(KEY('soy')).flush(keyStatus);
      render();
    };
    const create = () => {
      const request = get(KEY('soy'));
      expect(request.request.method).toBe('POST');
      request.flush({ key: SECRET, createdAtUtc: '2026-12-01T10:00:00Z' });
      render();
    };
    const existing = { exists: true, createdAtUtc: '2026-12-01T10:00:00Z', lastUsedAtUtc: null };

    it('creates a key, shows it once, copies it and forgets it with the tab', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      await openKeys({ exists: false });

      button('Criar chave').click();
      create();
      expect(keyInput()!.value).toBe(SECRET);
      expect(section().textContent).toContain('não será mostrada de novo');
      expect(section().textContent).toContain('nunca usada');
      expect(TestBed.inject(Router).url).not.toContain(SECRET);
      expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(SECRET);

      button('Copiar').click();
      await settle();
      expect(writeText).toHaveBeenCalledWith(SECRET);
      expect(section().textContent).toContain('Chave copiada.');

      tabs()[0].click();
      await settle();
      answerRules();
      tabs()[1].click();
      await settle();
      get(READINGS).flush({ items: [], page: 1, pageSize: 25, total: 0 });
      get(KEY('soy')).flush(existing);
      render();
      expect(keyInput()).toBeNull();
      vi.unstubAllGlobals();
    });

    it('asks before replacing or deleting the key, and forgets it when the field changes', async () => {
      await openKeys(existing);

      button('Trocar chave').click();
      render();
      expect(confirmDialog()!.textContent).toContain('deixam de ser aceitos');
      reply(false);
      none(KEY('soy'));
      button('Trocar chave').click();
      render();
      reply(true);
      create();
      expect(keyInput()!.value).toBe(SECRET);

      await open('/fields/corn?tab=leituras');
      expect(keyInput()).toBeNull();
      get(STATUS('corn')).flush(status());
      get(SERIES('corn')).flush(points());
      get(WEATHER('corn')).flush(forecast());
      get(READINGS).flush({ items: [], page: 1, pageSize: 25, total: 0 });
      get(KEY('corn')).flush(existing);
      render();

      button('Apagar chave').click();
      render();
      expect(confirmDialog()!.textContent).toContain('deixam de ser aceitos');
      reply(true);
      const request = get(KEY('corn'));
      expect(request.request.method).toBe('DELETE');
      request.flush(null, { status: 204, statusText: 'No Content' });
      render();
      expect(button('Criar chave')).toBeDefined();
    });

    it('shows errors and retries, without saying there is no key', async () => {
      await open('/fields/soy?tab=leituras');
      answer();
      get(READINGS).flush({ items: [], page: 1, pageSize: 25, total: 0 });
      get(KEY('soy')).flush(null, FAILURE);
      render();
      expect(section().textContent).toContain('Não foi possível consultar a chave');
      expect(button('Criar chave')).toBeUndefined();

      section().querySelector<HTMLButtonElement>('.notice button')!.click();
      get(KEY('soy')).flush({ exists: false });
      render();
      button('Criar chave').click();
      get(KEY('soy')).flush(null, FAILURE);
      render();
      expect(section().textContent).toContain('Não foi possível criar a chave');
      expect(button('Criar chave').disabled).toBe(false);
    });
  });
});
