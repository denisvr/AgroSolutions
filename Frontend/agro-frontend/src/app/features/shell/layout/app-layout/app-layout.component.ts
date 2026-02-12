import { Component, HostListener } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';

import { MenuItem } from 'primeng/api';
import { DrawerModule } from 'primeng/drawer';
import { PanelMenuModule } from 'primeng/panelmenu';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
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

  private closeOnMobile() {
    if (this.isMobile) this.sidebarOpen = false;
  }
  userMenu: MenuItem[] = [
    { label: 'Sair', icon: 'pi pi-sign-out', command: () => this.auth.logout() },
  ];

  constructor(public auth: AuthService, private router: Router) {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.closeOnMobile());
  }

  toggleSidebar() {
    this.sidebarOpen = !this.sidebarOpen;
  }

  @HostListener('window:resize')
  onResize() {
    const nextIsMobile = window.innerWidth <= 1100;

    if (nextIsMobile !== this.isMobile) {
      this.isMobile = nextIsMobile;

      // ao entrar no mobile, começa fechado
      if (this.isMobile) this.sidebarOpen = false;

      // ao voltar pro desktop, começa aberto (opcional)
      else this.sidebarOpen = true;
    }
  }

}
