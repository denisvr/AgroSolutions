import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { t } from '../../i18n/i18n';
import type { AuthService, AuthUser, SignInOption } from './auth.service';

// Os mesmos usuários dos dados de exemplo da Farm API (SeedData.cs).
const USERS = [
  { id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana', name: 'Ana Souza', email: 'ana@example.com', initials: 'AS' },
  { id: '22222222-2222-4222-8222-222222222222', firstName: 'Bruno', name: 'Bruno Lima', email: 'bruno@example.com', initials: 'BL' }
];

type LocalAuth = Pick<
  AuthService,
  'signInHint' | 'signInOptions' | 'isLoggedIn' | 'getUser' | 'logout'
>;

@Injectable()
export class LocalAuthService implements LocalAuth {
  private readonly storageKey = 'agro.localUser';
  private readonly router = inject(Router);

  get signInHint(): string {
    return t().login.devHint;
  }

  readonly signInOptions: SignInOption[] = USERS.map((user) => ({
    get label() {
      return t().login.devUser(user.firstName);
    },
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

  logout(): void {
    localStorage.removeItem(this.storageKey);
    this.router.navigateByUrl('/login');
  }

  private current() {
    const id = localStorage.getItem(this.storageKey);
    return USERS.find((user) => user.id === id);
  }
}
