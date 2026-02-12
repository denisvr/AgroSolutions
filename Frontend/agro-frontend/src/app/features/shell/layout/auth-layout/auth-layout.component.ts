import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  standalone: true,
  selector: 'auth-layout',
  imports: [RouterOutlet],
  template: `<div class="auth-shell"><router-outlet /></div>`,
  styleUrl: './auth-layout.component.scss',
})
export class AuthLayoutComponent {}
