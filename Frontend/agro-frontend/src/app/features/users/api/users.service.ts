import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { MsalService } from '@azure/msal-angular';
import { from, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { RuntimeConfigService } from '../../../core/config/runtime-config.service';

@Injectable({ providedIn: 'root' })
export class UsersApiService {
    constructor(
        private http: HttpClient,
        private msal: MsalService,
        private runtime: RuntimeConfigService
    ) { }

    /** Best-effort: tenta sincronizar login no Users; se falhar, ignora. */
    syncLogin$() {
        const baseUrl = (this.runtime.usersApiBaseUrl ?? '').trim();

        // ✅ Se não tem URL (config não carregou / variável vazia), não faz nada
        if (!baseUrl) return of(null);

        const account =
            this.msal.instance.getActiveAccount() ?? this.msal.instance.getAllAccounts()[0];

        if (!account) return of(null);

        return from(
            this.msal.instance.acquireTokenSilent({
                account,
                scopes: environment.scopes.users,
            })
        ).pipe(
            switchMap((token) => {
                const url = `${baseUrl.replace(/\/+$/, '')}/api/users/login`;
                const headers = new HttpHeaders({
                    Authorization: `Bearer ${token.accessToken}`,
                });

                return this.http.post(url, {}, { headers }).pipe(
                    map((res) => res ?? null),
                    catchError((err) => {
                        console.warn('[UsersApi] syncLogin failed (ignored):', err);
                        return of(null);
                    })
                );
            }),
            catchError((err) => {
                console.warn('[UsersApi] acquireTokenSilent failed (ignored):', err);
                return of(null);
            })
        );
    }
}
