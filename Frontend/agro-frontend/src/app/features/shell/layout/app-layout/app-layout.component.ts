import { Component, HostListener } from '@angular/core';
import { RouterOutlet, NavigationEnd, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { filter } from 'rxjs/operators';

import { AuthService } from '../../../../core/auth/auth.service';
import { ThemeService } from '../../../../shared/theme/theme.service';

import { MenuItem } from 'primeng/api';
import { DrawerModule } from 'primeng/drawer';
import { PanelMenuModule } from 'primeng/panelmenu';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';

@Component({
  standalone: true,
  selector: 'app-layout',
  imports: [CommonModule, RouterOutlet, DrawerModule, PanelMenuModule, ButtonModule, MenuModule],
  templateUrl: './app-layout.component.html',
  styleUrl: './app-layout.component.scss',
})
export class AppLayoutComponent {
  sidebarOpen = true;
  isMobile = window.innerWidth <= 1100;

  menu: MenuItem[] = [
    { label: 'Dashboard', icon: 'pi pi-home', routerLink: '/dashboard', command: () => this.closeOnMobile() },
    { label: 'Farms', icon: 'pi pi-th-large', routerLink: '/farm', command: () => this.closeOnMobile() },
    { label: 'Alerts', icon: 'pi pi-bell', routerLink: '/alerts', command: () => this.closeOnMobile() },
    { label: 'Sensor', icon: 'pi pi-wave-pulse', routerLink: '/sensor', command: () => this.closeOnMobile() },
  ];

  constructor(public auth: AuthService, private router: Router, public theme: ThemeService) {

    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.closeOnMobile());
  }

  toggleTheme() {
    this.theme.toggle();
  }

  currentThemeIcon() {
    return this.theme.getTheme() === 'dark' ? 'pi pi-sun' : 'pi pi-moon';
  }

  private closeOnMobile() {
    if (this.isMobile) this.sidebarOpen = false;
  }

  toggleSidebar() {
    this.sidebarOpen = !this.sidebarOpen;
  }

  @HostListener('window:resize')
  onResize() {
    const nextIsMobile = window.innerWidth <= 1100;
    if (nextIsMobile !== this.isMobile) {
      this.isMobile = nextIsMobile;
      this.sidebarOpen = this.isMobile ? false : true;
    }
  }
}
