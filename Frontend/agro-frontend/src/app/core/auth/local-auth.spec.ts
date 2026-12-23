import { HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { authProviders } from './auth.providers.local';
import { AuthService } from './auth.service';

const ANA = '11111111-1111-4111-8111-111111111111';
const BRUNO = '22222222-2222-4222-8222-222222222222';

const setUp = () => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptorsFromDi()),
      provideHttpClientTesting(),
      ...authProviders,
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  return TestBed.inject(AuthService);
};

const signIn = (auth: AuthService, label: string) =>
  auth.signInOptions.find((option) => option.label === label)!.signIn('/farm');

describe('Local sign-in', () => {
  beforeEach(() => localStorage.clear());

  it('signs in, stays signed in after a reload and signs out', () => {
    let auth = setUp();
    expect(auth.isLoggedIn()).toBe(false);

    signIn(auth, 'Entrar como Bruno');
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/farm');

    TestBed.resetTestingModule();
    auth = setUp();
    expect(auth.getUser()?.email).toBe('bruno@example.com');

    auth.logout();
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.getUser()).toBeNull();
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/login');
  });

  describe('interceptor', () => {
    const authorizationSentTo = (url: string) => {
      TestBed.inject(HttpClient).get(url).subscribe();
      return TestBed.inject(HttpTestingController).expectOne(url).request.headers.get('Authorization');
    };

    it.each([
      [`${environment.api.farm}/api/farms`, 'Entrar como Ana', ANA],
      [`${environment.api.alerts}/api/alerts?fieldId=1`, 'Entrar como Ana', ANA],
      [`${environment.api.sensor}/api/readings?fieldId=1`, 'Entrar como Bruno', BRUNO],
    ])('sends the signed-in user to %s', (url, label, userId) => {
      signIn(setUp(), label);

      expect(authorizationSentTo(url)).toBe(`Development ${userId}`);
    });

    it.each([
      'https://example.com/api/farms',
      `${environment.api.farm}0/api/farms`,
      `${environment.api.farm}.example.com/api/farms`,
    ])('does not send it to %s', (url) => {
      signIn(setUp(), 'Entrar como Ana');

      expect(authorizationSentTo(url)).toBeNull();
    });

    it('sends nothing before sign-in', () => {
      setUp();

      expect(authorizationSentTo(`${environment.api.farm}/api/farms`)).toBeNull();
    });
  });
});
