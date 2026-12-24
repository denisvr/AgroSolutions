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
    expect(first).toContain('Santa Clara · Milho');
    expect(first).toContain('Atenção');
    expect(first).toContain('Solo seco');
    expect(first).toContain('28% · limite 60%');
    expect(rows()[1].textContent).toContain('há 5 min');
    expect(map().points()).toHaveLength(1);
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

    expect(page().querySelector('a[href="/farm"]')).not.toBeNull();
  });

  it('does not say there are no farms after a failed refresh, nor while retrying', async () => {
    await answer([], []);
    page().querySelector<HTMLButtonElement>('.refresh button')!.click();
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
    expect(page().querySelector('a.open')!.getAttribute('href')).toBe('/fields/soy');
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

    page().querySelector<HTMLButtonElement>('.refresh button')!.click();
    await answer(FARMS);

    expect(map()).toBe(before);
    expect(map().selectedId()).toBe('corn');
  });
});
