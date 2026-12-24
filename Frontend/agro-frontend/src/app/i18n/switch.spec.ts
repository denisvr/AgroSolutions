import { provideHttpClient } from '@angular/common/http';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { App } from '../app';
import { routes } from '../app.routes';
import { AuthService } from '../core/auth/auth.service';
import { RulesPage } from '../features/rule-engine/rules.page';
import { describeError } from '../shared/api-error';
import { Loader } from '../shared/loader';
import { describeRule } from '../shared/rule-text';
import { setLanguage } from './i18n';

const alerts = environment.api.alerts;

describe('switching the language', () => {
  afterEach(() => setLanguage('pt'));

  it('updates a page already open: headings, rules, crops and numbers', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(RulesPage);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(`${alerts}/api/rule-engine/rules`).flush([]);
    http.expectOne(`${alerts}/api/rule-engine/crop-limits`).flush({
      defaultLimitPercent: 32.5,
      crops: [{ crop: 'Soja', limitPercent: 50 }],
    });
    await fixture.whenStable();
    const text = () => fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    expect(text()).toContain('Outras culturas: 32,5%.');

    setLanguage('en');
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Alert rules');
    expect(text()).toContain('Soybean');
    expect(text()).toContain('Other crops: 32.5%.');
  });

  it('updates the page title and html lang without navigating', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isLoggedIn: () => true, getUser: () => null } },
      ],
    });
    const app = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/alerts');
    await app.whenStable();
    expect(document.title).toBe('Alertas · AgroSolutions');

    setLanguage('en');
    await app.whenStable();

    expect(document.title).toBe('Alerts · AgroSolutions');
    expect(document.documentElement.lang).toBe('en-US');
  });

  it('translates an error already on screen', () => {
    const loader = TestBed.runInInjectionContext(() => new Loader<string>());
    loader.load(throwError(() => new HttpErrorResponse({ status: 0 })));
    expect(loader.error()).toContain('Sem resposta');

    setLanguage('en');

    expect(loader.error()).toContain('did not respond');
    loader.load(of('ok'));
    expect(loader.error()).toBeNull();
  });

  it.each([
    [409, 'The current data does not allow this. (error 409)'],
    [404, 'Not found. It may have been deleted. (error 404)'],
    [503, 'The service is unavailable right now. Try again in a moment. (error 503)'],
    [500, 'The server returned error 500.'],
  ])('does not show the text of the API to another language (%i)', (status, expected) => {
    setLanguage('en');
    const error = { detail: 'O banco não respondeu.' };

    expect(describeError(new HttpErrorResponse({ status, error }))).toBe(expected);
  });

  it('does not show the Portuguese name of a rule it cannot describe', () => {
    setLanguage('en');
    const rule = { name: 'Regra nova', ruleKey: 'NewV1', metric: 'Wind' } as never;

    expect(describeRule(rule)).toBe('NewV1');
  });
});
