import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { LastField } from '../../core/last-field';
import { OpenAlerts } from '../../core/open-alerts';
import { ShellComponent } from './shell.component';

const STATUS = `${environment.api.alerts}/api/fields/status`;

describe('ShellComponent', () => {
  const logout = vi.fn();

  const setUp = async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { getUser: () => ({ name: 'Ana Souza', email: 'ana@example.com' }), logout },
        },
      ],
    });
    const fixture = TestBed.createComponent(ShellComponent);
    await fixture.whenStable();
    const http = TestBed.inject(HttpTestingController);
    const page = fixture.nativeElement as HTMLElement;
    const text = () => page.textContent!.replace(/\s+/g, ' ');
    return { fixture, http, page, text };
  };

  it('has the five places, the user and the number of open alerts', async () => {
    const { fixture, http, page, text } = await setUp();
    expect(page.querySelector('.badge')).toBeNull();

    http.expectOne(STATUS).flush([{ fieldId: 'a', activeAlerts: [{}, {}] }]);
    await fixture.whenStable();

    expect([...page.querySelectorAll('nav a')].map((a) => a.getAttribute('href'))).toEqual([
      '/dashboard',
      '/map',
      '/alerts',
      '/farms',
      '/rules',
    ]);
    expect(page.querySelector('.badge')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      '2 abertos',
    );
    expect(text()).toContain('ana@example.com');
    http.verify();
  });

  it('skips to the content, changes the theme and signs out', async () => {
    const { fixture, http, page } = await setUp();
    http.expectOne(STATUS).flush([]);
    document.body.appendChild(page);

    page.querySelector<HTMLElement>('.skip')!.click();
    expect(document.activeElement).toBe(page.querySelector('main'));

    const theme = page.querySelector<HTMLButtonElement>('.theme')!;
    const before = theme.getAttribute('aria-label');
    theme.click();
    await fixture.whenStable();
    expect(theme.getAttribute('aria-label')).not.toBe(before);

    page.querySelector<HTMLButtonElement>('.sign-out')!.click();
    expect(logout).toHaveBeenCalled();
    page.remove();
  });

  it('marks the dashboard on its own address and on a field', async () => {
    const { fixture, http, page } = await setUp();
    http.expectOne(STATUS).flush([]);
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: '**', children: [] }]);
    const current = () => page.querySelector('nav a[href="/dashboard"]')!.getAttribute('aria-current');

    for (const [url, expected] of [
      ['/dashboard', 'page'],
      ['/fields/soy?tab=leituras', 'page'],
      ['/map', null],
    ]) {
      await router.navigateByUrl(url!);
      await fixture.whenStable();
      expect(current()).toBe(expected);
    }
  });

  it('does not add to the history when the dashboard is opened from itself', async () => {
    const { fixture, http, page } = await setUp();
    http.expectOne(STATUS).flush([]);
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: '**', children: [] }]);
    const link = page.querySelector<HTMLElement>('nav a[href="/dashboard"]')!;

    for (const [url, replaceUrl] of [
      ['/fields/soy', true],
      ['/map', false],
    ] as const) {
      await router.navigateByUrl(url);
      await fixture.whenStable();
      const navigate = vi.spyOn(router, 'navigateByUrl');
      link.click();
      expect(navigate.mock.lastCall![1]).toMatchObject({ replaceUrl });
      navigate.mockRestore();
      await fixture.whenStable();
    }
  });

  it('forgets the alerts and the last field when the user leaves', async () => {
    const { fixture, http } = await setUp();
    http.expectOne(STATUS).flush([{ fieldId: 'a', activeAlerts: [{}] }]);
    TestBed.inject(LastField).id = 'a';

    fixture.destroy();

    expect(TestBed.inject(LastField).id).toBeNull();

    expect(TestBed.inject(OpenAlerts).statuses()).toBeNull();
  });
});
