import { HTTP_INTERCEPTORS, HttpClient, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  MSAL_INSTANCE,
  MSAL_INTERCEPTOR_CONFIG,
  MsalBroadcastService,
  MsalInterceptor,
  MsalService,
} from '@azure/msal-angular';
import { AuthenticationResult, PublicClientApplication } from '@azure/msal-browser';
import { of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { msalInterceptorConfigFactory } from './msal-interceptor-config';

describe('MSAL interceptor configuration', () => {
  let http: HttpClient;
  let requests: HttpTestingController;

  beforeEach(() => {
    const msal = new PublicClientApplication({ auth: { clientId: 'test-client' } });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: MSAL_INSTANCE, useValue: msal },
        { provide: MSAL_INTERCEPTOR_CONFIG, useFactory: msalInterceptorConfigFactory },
        { provide: HTTP_INTERCEPTORS, useClass: MsalInterceptor, multi: true },
        MsalService,
        MsalBroadcastService,
      ],
    });

    const account = { homeAccountId: 'test-account' } as never;
    vi.spyOn(msal, 'initialize').mockResolvedValue();
    vi.spyOn(msal, 'getActiveAccount').mockReturnValue(account);
    vi.spyOn(TestBed.inject(MsalService), 'acquireTokenSilent').mockReturnValue(
      of({ accessToken: 'test-token' } as AuthenticationResult)
    );

    http = TestBed.inject(HttpClient);
    requests = TestBed.inject(HttpTestingController);
  });

  const authorizationSentTo = async (url: string) => {
    http.get(url).subscribe();
    await new Promise((resolve) => setTimeout(resolve));
    return requests.expectOne(url).request.headers.get('Authorization');
  };

  it.each([
    `${environment.api.farm}/api/farms`,
    `${environment.api.alerts}/api/alerts?fieldId=1`,
    `${environment.api.sensor}/api/readings?fieldId=1&take=300`,
  ])('sends the access token to %s', async (url) => {
    expect(await authorizationSentTo(url)).toBe('Bearer test-token');
  });

  it('does not send the access token to other origins', async () => {
    expect(await authorizationSentTo('https://example.com/api/farms')).toBeNull();
  });
});
