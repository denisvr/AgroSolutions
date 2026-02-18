import { CommonModule } from '@angular/common';
import { Component, computed } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';

import { CardModule } from 'primeng/card';
import { ButtonModule } from 'primeng/button';

@Component({
  standalone: true,
  selector: 'app-profile-page',
  imports: [CommonModule, CardModule, ButtonModule],
  templateUrl: './profile.page.html',
  styleUrl: './profile.page.scss',
})
export class ProfilePage {
  user = computed(() => this.auth.getUser());
  account = computed(() => this.auth.getAccount());

  constructor(public auth: AuthService) {}
}
