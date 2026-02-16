import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { MsalService } from '@azure/msal-angular';
import { FarmApiService } from './features/farm/api/farm.service';
import { ThemeService } from './shared/theme/theme.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  constructor(
    private msal: MsalService,
    private farmApi: FarmApiService,
    private theme: ThemeService
  ) {}

  ngOnInit(): void {
    this.theme.init();
  }

  login() {
    this.msal
      .loginRedirect({
        scopes: [
          'openid',
          'profile',
          'email',
          'api://a58b98d5-4077-4d24-b63f-43f11118f68a/api_access',
        ],
      })
      .subscribe({ error: (e) => console.error('MSAL loginRedirect error', e) });
  }

  logout() {
    this.msal.logoutRedirect().subscribe({
      error: (e) => console.error('MSAL logoutRedirect error', e),
    });
  }

  isLoggedIn(): boolean {
    return !!this.msal.instance.getActiveAccount() || this.msal.instance.getAllAccounts().length > 0;
  }

  testGetFarms() {
    this.farmApi.getFarms().subscribe({
      next: (data) => console.log('FARMS:', data),
      error: (err) => console.error('GET FARMS ERROR:', err),
    });
  }
}
