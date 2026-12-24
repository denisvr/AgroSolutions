import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { LastField } from '../../core/last-field';
import { DashboardPage } from './dashboard.page';

@Component({ template: '' })
class Blank {}

const FARMS_URL = `${environment.api.farm}/api/farms/all-with-fields`;
const STATUS_URL = `${environment.api.alerts}/api/fields/status`;
const FARMS = [
  {
    id: 'farm',
    name: 'Santa Clara',
    fields: [
      { id: 'soy', farmId: 'farm', name: 'Soja', crop: 'Soja' },
      { id: 'corn', farmId: 'farm', name: 'Milho', crop: 'Milho' },
    ],
  },
];
const FAILURE = { status: 500, statusText: 'Server Error' };

describe('DashboardPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;

  const answer = async (farms: object, statuses: object | null) => {
    const status = http.expectOne(STATUS_URL);
    if (statuses) status.flush(statuses);
    else status.flush(null, FAILURE);
    http.expectOne(FARMS_URL).flush(farms);
    await harness.fixture.whenStable();
  };
  const statuses = () => [
    { fieldId: 'soy', status: 'Normal', lastReadingAtUtc: new Date().toISOString(), activeAlerts: [] },
    { fieldId: 'corn', status: 'Critical', activeAlerts: [] },
  ];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'dashboard', component: DashboardPage },
          { path: 'map', component: Blank },
          { path: 'fields/:fieldId', component: Blank },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  it('replaces itself with the worst field', async () => {
    await harness.navigateByUrl('/dashboard');
    const navigate = vi.spyOn(router, 'navigate');
    await answer(FARMS, statuses());

    expect(router.url).toBe('/fields/corn');
    expect(navigate).toHaveBeenCalledWith(['/fields', 'corn'], { replaceUrl: true });
  });

  it('goes back to the field of the session', async () => {
    TestBed.inject(LastField).id = 'soy';
    await harness.navigateByUrl('/dashboard');
    await answer(FARMS, statuses());

    expect(router.url).toBe('/fields/soy');
  });

  it('goes to the map when there is nothing to show', async () => {
    await harness.navigateByUrl('/dashboard');
    await answer([], []);

    expect(router.url).toBe('/map');
  });

  it('shows the failure to load the farms, and retries', async () => {
    await harness.navigateByUrl('/dashboard');
    http.expectOne(STATUS_URL).flush([]);
    http.expectOne(FARMS_URL).flush(null, FAILURE);
    await harness.fixture.whenStable();
    const page = harness.fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Não foi possível carregar as fazendas');

    page.querySelector('button')!.click();
    await answer(FARMS, null);

    expect(router.url).toBe('/fields/soy');
  });
});
