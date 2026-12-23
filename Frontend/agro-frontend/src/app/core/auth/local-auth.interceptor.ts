import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import type { LocalAuthService } from './local-auth.service';

@Injectable()
export class LocalAuthInterceptor implements HttpInterceptor {
  private readonly auth = inject(AuthService) as unknown as LocalAuthService;

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const userId = this.auth.userId();
    // Com a barra no final, "localhost:52680" não passa por "localhost:5268".
    const isApi = Object.values(environment.api).some((api) => request.url.startsWith(`${api}/`));

    if (!userId || !isApi) return next.handle(request);

    return next.handle(request.clone({ setHeaders: { Authorization: `Development ${userId}` } }));
  }
}
