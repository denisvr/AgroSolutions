import { Injectable } from '@angular/core';
import { MsalService } from '@azure/msal-angular';
import { AccountInfo } from '@azure/msal-browser';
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
  private readonly returnUrlKey = 'agro.returnUrl';

  readonly providerName: string = 'Azure AD (MSAL)';
  readonly signInHint: string = 'Entre com sua conta Microsoft para continuar.';
  readonly signInOptions: SignInOption[] = [
    { label: 'Entrar com Microsoft', icon: 'pi pi-microsoft', signIn: (returnUrl) => this.login(returnUrl) },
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

  getClaims(): Record<string, any> {
    const acc: any = this.getAccount();
    return (acc?.idTokenClaims ?? {}) as Record<string, any>;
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

    const safeName = name || email || 'Usuário';
    return {
      name: safeName,
      email: email || '',
      initials: this.toInitials(safeName),
    };
  }

  login(returnUrl: string = '/dashboard'): void {
    sessionStorage.setItem(this.returnUrlKey, returnUrl);

    this.msal.loginRedirect({
      scopes: ['openid', 'profile', 'email', ...environment.scopes.farm],
      redirectStartPage: window.location.origin + returnUrl,
    });
  }

  consumeReturnUrl(): string | null {
    const v = sessionStorage.getItem(this.returnUrlKey);
    if (v) sessionStorage.removeItem(this.returnUrlKey);
    return v;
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
