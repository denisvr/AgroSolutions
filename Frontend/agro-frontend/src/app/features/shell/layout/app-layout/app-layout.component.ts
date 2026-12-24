import { Component, HostListener } from '@angular/core';
import { RouterOutlet, NavigationEnd, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../../../core/auth/auth.service';
import { ThemeService } from '../../../../shared/theme/theme.service';
import { MenuItem } from 'primeng/api';
import { Menu } from 'primeng/menu';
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
    { label: 'Mapa', icon: 'pi pi-map', routerLink: '/map', command: () => this.closeOnMobile() },
    { label: 'Painel', icon: 'pi pi-home', routerLink: '/dashboard', command: () => this.closeOnMobile() },
    { label: 'Fazendas', icon: 'pi pi-th-large', routerLink: '/farm', command: () => this.closeOnMobile() },
    { label: 'Alertas', icon: 'pi pi-bell', routerLink: '/alerts', command: () => this.closeOnMobile() },
    { label: 'Sensor', icon: 'pi pi-wave-pulse', routerLink: '/sensor', command: () => this.closeOnMobile() },
    { label: 'Motor de regras', icon: 'pi pi-cog', routerLink: '/rule-engine', command: () => this.closeOnMobile() },
  ];

  userMenuItems: MenuItem[] = [
    { label: 'Perfil', icon: 'pi pi-user', routerLink: '/profile' },
    { separator: true },
    { label: 'Sair', icon: 'pi pi-sign-out', command: () => this.auth.logout() },
  ];

  constructor(public auth: AuthService, private router: Router, public theme: ThemeService) {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.closeOnMobile());
  }

  get user() {
    return this.auth.getUser();
  }

  openUserMenu(ev: MouseEvent, menu: Menu) {
    menu.toggle(ev);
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
