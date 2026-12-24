import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { OpenAlerts } from './open-alerts';

const URL = `${environment.api.alerts}/api/fields/status`;
const statuses = (...alerts: number[]) =>
  alerts.map((n, i) => ({ fieldId: `${i}`, activeAlerts: Array.from({ length: n }, () => ({})) }));

describe('OpenAlerts', () => {
  let service: OpenAlerts;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OpenAlerts);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('counts the open alerts of all fields and keeps them when a refresh fails', () => {
    service.refresh();
    http.expectOne(URL).flush(statuses(2, 0, 1));
    expect(service.count()).toBe(3);

    service.refresh();
    http.expectOne(URL).flush(null, { status: 500, statusText: 'Server Error' });
    expect(service.count()).toBe(3);
  });

  it('ignores an answer older than one already applied', () => {
    service.load().subscribe();
    service.load().subscribe();
    const [older, newer] = http.match(URL);

    newer.flush(statuses(0));
    older.flush(statuses(1));

    expect(service.count()).toBe(0);
  });

  it('does not ask again while someone asked recently', () => {
    vi.useFakeTimers();
    service.load().subscribe();
    http.expectOne(URL).flush([]);

    service.refreshIfOlderThan(35_000);
    http.expectNone(URL);

    vi.advanceTimersByTime(35_000);
    service.refreshIfOlderThan(35_000);
    http.expectOne(URL).flush([]);
  });

  it('forgets everything on clear, including a pending answer', () => {
    service.refresh();
    http.expectOne(URL).flush(statuses(1));
    const late = service.load();
    late.subscribe();
    const pending = http.expectOne(URL);

    service.clear();
    pending.flush(statuses(5));

    expect(service.statuses()).toBeNull();
    expect(service.count()).toBe(0);
  });
});
