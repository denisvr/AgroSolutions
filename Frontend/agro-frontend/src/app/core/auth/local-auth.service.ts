import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { AccountInfo } from '@azure/msal-browser';
import type { AuthService, AuthUser, SignInOption } from './auth.service';

// Os mesmos usuários dos dados de exemplo da Farm API (SeedData.cs).
const USERS = [
  { id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana', name: 'Ana Souza', email: 'ana@example.com', initials: 'AS' },
  { id: '22222222-2222-4222-8222-222222222222', firstName: 'Bruno', name: 'Bruno Lima', email: 'bruno@example.com', initials: 'BL' }
];

type LocalAuth = Pick<
  AuthService,
  'providerName' | 'signInHint' | 'signInOptions' | 'isLoggedIn' | 'getUser' | 'getAccount' | 'logout'
>;

@Injectable()
export class LocalAuthService implements LocalAuth {
  private readonly storageKey = 'agro.localUser';
  private readonly router = inject(Router);

  readonly providerName = 'Login de desenvolvimento (sem senha)';
  readonly signInHint = 'Escolha um usuário de desenvolvimento para continuar.';
  readonly signInOptions: SignInOption[] = USERS.map((user) => ({
    label: `Entrar como ${user.firstName}`,
    icon: 'pi pi-user',
    signIn: (returnUrl: string) => {
      localStorage.setItem(this.storageKey, user.id);
      this.router.navigateByUrl(returnUrl);
    }
  }));

  userId(): string | null {
    return this.current()?.id ?? null;
  }

  isLoggedIn(): boolean {
    return !!this.current();
  }

  getUser(): AuthUser | null {
    const user = this.current();
    return user ? { name: user.name, email: user.email, initials: user.initials } : null;
  }

  // No formato da conta do MSAL, que a tela de perfil mostra.
  getAccount(): AccountInfo | null {
    const user = this.current();
    if (!user) return null;

    return {
      homeAccountId: user.id,
      localAccountId: user.id,
      environment: 'local',
      tenantId: 'local',
      username: user.email,
      name: user.name,
      idTokenClaims: { oid: user.id, name: user.name, preferred_username: user.email }
    };
  }

  logout(): void {
    localStorage.removeItem(this.storageKey);
    this.router.navigateByUrl('/login');
  }

  private current() {
    const id = localStorage.getItem(this.storageKey);
    return USERS.find((user) => user.id === id);
  }
}
