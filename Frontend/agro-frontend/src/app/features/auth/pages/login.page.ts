import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, SignInOption } from '../../../core/auth/auth.service';
import { t } from '../../../i18n/i18n';
import { LanguagePickerComponent } from '../../../shared/language-picker.component';

@Component({
  selector: 'app-login-page',
  imports: [LanguagePickerComponent],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage implements OnInit {
  protected readonly t = t;
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private returnUrl = '/';

  ngOnInit(): void {
    this.returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/';

    if (this.auth.isLoggedIn()) {
      this.router.navigateByUrl(this.returnUrl);
    }
  }

  protected signIn(option: SignInOption): void {
    option.signIn(this.returnUrl);
  }
}
