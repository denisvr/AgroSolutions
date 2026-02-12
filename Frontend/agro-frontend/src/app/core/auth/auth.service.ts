import { Injectable } from '@angular/core';
import { MsalService } from '@azure/msal-angular';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  constructor(private msal: MsalService) {}

  isLoggedIn(): boolean {
    return !!this.msal.instance.getActiveAccount()
      || this.msal.instance.getAllAccounts().length > 0;
  }

  login(): void {
    // pede o scope da API já no login (bom pra evitar “surpresa” depois)
    this.msal.loginRedirect({
      scopes: ['openid', 'profile', 'email', ...environment.scopes.farm],
    });
  }

  logout(): void {
    this.msal.logoutRedirect();
  }
}
