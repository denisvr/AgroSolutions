import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { AuthService, AuthUser, SignInOption } from '../core/auth/auth.service';
import { t } from '../i18n/i18n';

type DemoAuth = Pick<
  AuthService,
  'signInHint' | 'signInOptions' | 'isLoggedIn' | 'getUser' | 'logout'
>;

/** O visitante está sempre dentro; a tela de login leva ao painel. */
@Injectable()
export class DemoAuthService implements DemoAuth {
  private readonly router = inject(Router);
  readonly signInHint = '';
  readonly signInOptions: SignInOption[] = [];

  isLoggedIn(): boolean {
    return true;
  }

  getUser(): AuthUser {
    return {
      get name() {
        return t().demo.visitor;
      },
      email: '',
      initials: 'D',
    };
  }

  logout(): void {
    this.router.navigateByUrl('/');
  }
}
