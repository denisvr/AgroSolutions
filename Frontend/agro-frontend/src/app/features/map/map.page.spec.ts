import { Component, input, output } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { FieldMapComponent } from './field-map.component';
import { MapPoint } from './map-model';
import { MapPage } from './map.page';

@Component({ selector: 'app-field-map', template: '' })
class FieldMapStub {
  readonly points = input.required<MapPoint[]>();
  readonly selectedId = input<string | null>(null);
  readonly focus = input<{ fieldId: string } | null>(null);
  readonly refit = input('');
  readonly fieldSelected = output<string>();
}

const FARMS_URL = `${environment.api.farm}/api/farms/all-with-fields`;
const STATUS_URL = `${environment.api.alerts}/api/fields/status`;

const FARMS = [
  {
    id: 'farm',
    name: 'Santa Clara',
    latitude: -12,
    longitude: -55,
    createdAtUtc: '2026-01-01T00:00:00Z',
    fields: [
      { id: 'soy', farmId: 'farm', name: 'Talhão Soja', crop: 'Soja' },
      { id: 'corn', farmId: 'farm', name: 'Talhão Milho', crop: 'Milho' },
    ],
  },
];

const statuses = () => [
  {
    fieldId: 'soy',
    status: 'Normal',
    lastSoilMoisturePercent: 55,
    lastReadingAtUtc: new Date(Date.now() - 5 * 60_000).toISOString(),
    activeAlerts: [],
    droughtLimitPercent: 50,
  },
  {
    fieldId: 'corn',
    status: 'Warning',
    lastSoilMoisturePercent: 28,
    lastReadingAtUtc: new Date().toISOString(),
    activeAlerts: [{ id: '1', severity: 'Warning', message: 'Solo seco' }],
    droughtLimitPercent: 60,
  },
];

describe('MapPage', () => {
  let fixture: ComponentFixture<MapPage>;
  let http: HttpTestingController;

  const page = () => fixture.nativeElement as HTMLElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const rows = () => [...page().querySelectorAll<HTMLButtonElement>('button.row')];
  const map = () =>
    fixture.debugElement.query(By.directive(FieldMapStub)).componentInstance as FieldMapStub;

  const answer = async (farms: object | 'fail', status: object | 'fail' = statuses()) => {
    const farmsRequest = http.expectOne(FARMS_URL);
    const statusRequest = http.expectOne(STATUS_URL);
    const failure = { status: 500, statusText: 'Server Error' };

    if (status === 'fail') statusRequest.flush(null, failure);
    else statusRequest.flush(status);
    if (farms === 'fail') farmsRequest.flush(null, failure);
    else farmsRequest.flush(farms);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    TestBed.overrideComponent(MapPage, {
      remove: { imports: [FieldMapComponent] },
      add: { imports: [FieldMapStub] },
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MapPage);
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('shows loading, then the fields sorted by what needs attention', async () => {
    expect(text()).toContain('Carregando');

    await answer(FARMS);

    expect(text()).toContain('1 em atenção, 1 normal');
    expect(rows().map((r) => r.querySelector('.name')!.textContent)).toEqual([
      'Talhão Milho',
      'Talhão Soja',
    ]);
    const first = rows()[0].textContent!.replace(/\s+/g, ' ');
    expect(first).toContain('Milho · Santa Clara');
    expect(first).toContain('Atenção');
    expect(first).toContain('Solo seco');
    expect(first).toContain('28%, abaixo do limite, limite 60%');
    expect(rows()[1].parentElement!.textContent).toContain('há 5 min');
    expect(map().points()).toHaveLength(1);
    expect(page().querySelector('h1')!.textContent).toBe('1 talhão precisa de atenção');
    expect(page().querySelectorAll('a.open')).toHaveLength(2);
  });

  it('does not show fields as normal when the status call fails', async () => {
    await answer(FARMS, 'fail');

    expect(text()).toContain('Não foi possível consultar o estado');
    expect(text()).toContain('Estado indisponível para 2 talhões');
    expect(text()).not.toMatch(/Normal|normais/);
    expect(map().points()[0].state).toBe('unavailable');
  });

  it('offers to try again when the farms call fails', async () => {
    await answer('fail');
    expect(text()).toContain('Não foi possível carregar as fazendas');

    page().querySelector<HTMLButtonElement>('.notice button')!.click();
    await answer(FARMS);

    expect(rows()).toHaveLength(2);
    expect(text()).not.toContain('Não foi possível');
  });

  it('points to the farm page when there are no farms', async () => {
    await answer([], []);

    expect(page().querySelector('a[href="/farms"]')).not.toBeNull();
  });

  it('does not say there are no farms after a failed refresh, nor while retrying', async () => {
    await answer([], []);
    page().querySelector<HTMLButtonElement>('button.refresh')!.click();
    await answer('fail', []);
    expect(text()).not.toContain('ainda não tem fazendas');

    page().querySelector<HTMLButtonElement>('.notice button')!.click();
    await fixture.whenStable();
    expect(text()).not.toContain('ainda não tem fazendas');

    await answer([], []);
    expect(text()).toContain('ainda não tem fazendas');
  });

  it('centres the map when a row is clicked and links to the field page', async () => {
    await answer(FARMS);

    rows()[1].click();
    await fixture.whenStable();

    expect(map().selectedId()).toBe('soy');
    expect(map().focus()).toEqual({ fieldId: 'soy' });
    expect(rows()[1].getAttribute('aria-pressed')).toBe('true');
    expect(page().querySelector('[data-field-id="soy"] a.open')!.getAttribute('href')).toBe(
      '/fields/soy',
    );
  });

  it('selects the row and scrolls to it when a marker is clicked', async () => {
    await answer(FARMS);
    const scroll = vi.fn();
    page().querySelector<HTMLElement>('[data-field-id="soy"]')!.scrollIntoView = scroll;

    map().fieldSelected.emit('soy');
    await fixture.whenStable();

    expect(rows()[1].getAttribute('aria-pressed')).toBe('true');
    expect(scroll).toHaveBeenCalled();
    expect(map().focus()).toBeNull();
  });

  it('keeps the selection and the map on refresh', async () => {
    await answer(FARMS);
    rows()[0].click();
    const before = map();

    page().querySelector<HTMLButtonElement>('button.refresh')!.click();
    await answer(FARMS);

    expect(map()).toBe(before);
    expect(map().selectedId()).toBe('corn');
  });

  it('keeps a row short: age beside the link, and one sentence when nothing was received', async () => {
    await answer(FARMS, [statuses()[0]]);
    const [soy, corn] = ['soy', 'corn'].map((id) =>
      page().querySelector<HTMLElement>(`[data-field-id="${id}"]`)!,
    );

    const foot = soy.querySelector('.foot')!;
    expect(foot.textContent).toContain('há 5 min');
    expect(foot.querySelector('a.open')).not.toBeNull();
    expect(corn.textContent).toContain('Nenhuma leitura recebida.');
    expect(corn.textContent).not.toContain('Sem leitura');
    expect(corn.querySelector('app-moisture-bar')).toBeNull();
  });

  it('refreshes by itself every 30 seconds and keeps the old data when it fails', async () => {
    http.match(() => true); // os pedidos da tela já aberta, que sai agora
    fixture.destroy();
    vi.useFakeTimers();
    fixture = TestBed.createComponent(MapPage);
    TestBed.tick();
    http.expectOne(FARMS_URL).flush(FARMS);
    http.expectOne(STATUS_URL).flush(statuses());
    TestBed.tick();

    vi.advanceTimersByTime(30_000);
    TestBed.tick();
    expect(page().querySelector<HTMLButtonElement>('button.refresh')!.disabled).toBe(false);
    http.expectOne(FARMS_URL).flush(FARMS);
    http.expectOne(STATUS_URL).flush(null, { status: 500, statusText: 'Server Error' });
    TestBed.tick();

    expect(text()).toContain('O estado abaixo é o da última atualização');
    expect(rows()[0].textContent).toContain('Solo seco');
    vi.useRealTimers();
  });

  const filter = () =>
    [...page().querySelectorAll('label')]
      .find((l) => l.textContent!.includes('Fazenda'))
      ?.querySelector('select');
  const choose = async (value: string) => {
    filter()!.value = value;
    filter()!.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  const TWO_FARMS = [
    ...FARMS,
    {
      ...FARMS[0],
      id: 'other',
      name: 'Boa Vista',
      latitude: -20,
      fields: [{ id: 'cane', farmId: 'other', name: 'Talhão Cana', crop: 'Cana' }],
    },
  ];

  it('has no farm filter with a single farm', async () => {
    await answer(FARMS);

    expect(filter()).toBeUndefined();
    expect(page().querySelector('.farm')).toBeNull();
  });

  it('filters the list, the markers and the finding by farm, and refits the map', async () => {
    const old = { fieldId: 'cane', lastReadingAtUtc: '2026-01-01T00:00:00Z', activeAlerts: [] };
    await answer(TWO_FARMS, [...statuses(), old]);
    expect(rows()).toHaveLength(3);
    expect(page().querySelector('.farm')!.textContent!.trim()).toBe('Santa Clara');

    await choose('other');

    expect(rows().map((r) => r.querySelector('.name')!.textContent)).toEqual(['Talhão Cana']);
    expect(map().points().flatMap((p) => p.fieldIds)).toEqual(['cane']);
    expect(map().refit()).toBe('other');
    expect(page().querySelector('h1')!.textContent).toBe('1 talhão está sem leituras recentes');
    expect(text()).toContain('1 sem dados');

    await choose('');
    expect(rows()).toHaveLength(3);
    expect(map().refit()).toBe('');
  });

  describe('first run', () => {
    const BURST_URL = `${environment.api.sensor}/api/simulate/burst`;

    it('offers simulated data for every field and refreshes until it arrives', async () => {
      await answer(FARMS, []);
      expect(text()).toContain('Comece com dados de demonstração');
      expect(page().querySelector('h1')!.textContent).toBe('Nenhum talhão enviou dados ainda');

      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      page().querySelector<HTMLButtonElement>('.demo button')!.click();
      const posts = http.match((r) => r.url === BURST_URL);
      const sent = posts.map((p) => p.request.params);
      expect(sent.map((p) => [p.get('fieldId'), p.get('scenario')])).toEqual([
        ['soy', 'drought'],
        ['corn', 'disease'],
      ]);
      for (const params of sent) {
        // A regra de seca precisa de 24 horas de leituras.
        const span = (Number(params.get('count')) - 1) * Number(params.get('stepSeconds'));
        expect(span).toBeGreaterThanOrEqual(24 * 3600);
        expect(params.get('onlyIfEmpty')).toBe('true');
      }
      posts.forEach((p) => p.flush({}));

      vi.advanceTimersByTime(1000);
      http.expectOne(FARMS_URL).flush(FARMS);
      http.expectOne(STATUS_URL).flush(statuses());
      TestBed.tick();
      expect(text()).not.toContain('Comece com dados');

      vi.advanceTimersByTime(20_000);
      // Só o último pedido fica de pé; os anteriores foram trocados.
      http.match(FARMS_URL).filter((r) => !r.cancelled).forEach((r) => r.flush(FARMS));
      http.match(STATUS_URL).filter((r) => !r.cancelled).forEach((r) => r.flush(statuses()));
      vi.useRealTimers();
    });

    const press = async () => {
      await answer(FARMS, []);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      page().querySelector<HTMLButtonElement>('.demo button')!.click();
      return http.match((r) => r.url === BURST_URL);
    };
    const refreshAfter = (ms: number, status: object) => {
      vi.advanceTimersByTime(ms);
      http.match(FARMS_URL).filter((r) => !r.cancelled).forEach((r) => r.flush(FARMS));
      http.match(STATUS_URL).filter((r) => !r.cancelled).forEach((r) => r.flush(status));
      TestBed.tick();
    };

    it('keeps the notice only until every simulated field has readings', async () => {
      (await press()).forEach((p) => p.flush({}));

      refreshAfter(1000, [statuses()[0]]);
      expect(text()).toContain('Leituras simuladas enviadas');
      refreshAfter(2000, statuses());
      expect(text()).not.toContain('Leituras simuladas enviadas');
      refreshAfter(20_000, statuses());
      vi.useRealTimers();
    });

    it('takes a 409 as a field that already has data, not as a failure', async () => {
      const [soy, corn] = await press();
      soy.flush({}, { status: 409, statusText: 'Conflict' });
      corn.flush({});

      refreshAfter(1000, statuses());
      expect(text()).not.toContain('A simulação falhou');
      expect(text()).not.toContain('Leituras simuladas enviadas');
      refreshAfter(20_000, statuses());
      vi.useRealTimers();
    });

    it('is not offered when some field already has readings', async () => {
      await answer(FARMS);
      expect(text()).not.toContain('Comece com dados');
    });
  });
});
