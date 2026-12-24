import { Injectable } from '@angular/core';
import { MsalService } from '@azure/msal-angular';
import { AccountInfo } from '@azure/msal-browser';
import { t } from '../../i18n/i18n';
import { environment } from '../../../environments/environment';

export type AuthUser = {
  name: string;
  email: string;
  initials: string;
};

export type SignInOption = {
  label: string;
  icon: string;
  signIn: (returnUrl: string) => void;
};

@Injectable({ providedIn: 'root' })
export class AuthService {
  // Lidos na hora, para acompanhar o idioma.
  get signInHint(): string {
    return t().login.microsoftHint;
  }

  readonly signInOptions: SignInOption[] = [
    {
      get label() {
        return t().login.microsoft;
      },
      icon: 'pi pi-microsoft',
      signIn: (returnUrl) => this.login(returnUrl),
    },
  ];

  constructor(private msal: MsalService) { }

  isLoggedIn(): boolean {
    return !!this.getAccount();
  }

  ensureActiveAccount(): void {
    const active = this.msal.instance.getActiveAccount();
    if (active) return;

    const first = this.msal.instance.getAllAccounts()[0];
    if (first) this.msal.instance.setActiveAccount(first);
  }

  getAccount(): AccountInfo | null {
    const active = this.msal.instance.getActiveAccount();
    if (active) return active;

    const first = this.msal.instance.getAllAccounts()[0];
    return first ?? null;
  }

  getUser(): AuthUser | null {
    this.ensureActiveAccount();

    const acc = this.getAccount();
    if (!acc) return null;

    const claims = (acc.idTokenClaims ?? {}) as any;

    const name =
      (claims.name as string | undefined) ??
      (acc.name ?? '') ??
      '';

    const email =
      (claims.preferred_username as string | undefined) ??
      (claims.email as string | undefined) ??
      '';

    const safeName = name || email;
    return {
      get name() {
        return safeName || t().shell.userFallback;
      },
      email: email || '',
      initials: this.toInitials(safeName),
    };
  }

  login(returnUrl: string = '/'): void {
    this.msal.loginRedirect({
      scopes: ['openid', 'profile', 'email', ...environment.scopes.farm],
      redirectStartPage: window.location.origin + returnUrl,
    });
  }

  logout(): void {
    this.msal.instance.setActiveAccount(null);

    this.msal.logoutRedirect({
      postLogoutRedirectUri: window.location.origin + '/login',
    });
  }

  private toInitials(text: string): string {
    const parts = (text ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const a = parts[0]?.[0] ?? '';
    const b = parts.length > 1 ? parts[parts.length - 1]?.[0] : '';
    return (a + b).toUpperCase() || 'U';
  }
}
