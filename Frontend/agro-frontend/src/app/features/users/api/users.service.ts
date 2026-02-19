import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { MsalService } from '@azure/msal-angular';
import { from, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';


@Injectable({ providedIn: 'root' })
export class UsersApiService {
    constructor(private http: HttpClient, private msal: MsalService) { }

    /** Tenta criar usuário (se não existir) e registrar login. Nunca joga erro pra cima. */
    syncLogin$() {
        const account =
            this.msal.instance.getActiveAccount() ?? this.msal.instance.getAllAccounts()[0];

        if (!account) {
            // Sem conta ativa ainda => não faz nada
            return of(null);
        }

        return from(
            this.msal.instance.acquireTokenSilent({
                account,
                scopes: environment.scopes.users,
            })
        ).pipe(
            switchMap((token) => {
                const url = `${environment.api.users}/api/users/login`; // endpoint idempotente
                const headers = new HttpHeaders({
                    Authorization: `Bearer ${token.accessToken}`,
                });

                // body vazio mesmo (claims vão no token)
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
