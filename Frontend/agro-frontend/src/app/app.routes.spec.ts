import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';

describe('routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: AuthService, useValue: { isLoggedIn: () => true } },
      ],
    });
  });

  it.each([
    ['/', '/dashboard', 'Dashboard'],
    ['/map', '/map', 'Mapa'],
    ['/farm', '/farms', 'Fazendas'],
    ['/rule-engine', '/rules', 'Regras'],
    ['/sensor', '/map', 'Mapa'],
    ['/profile', '/map', 'Mapa'],
    ['/alerts?fieldId=soy', '/alerts?fieldId=soy', 'Alertas'],
    ['/fields/soy', '/fields/soy', 'Talhão'],
  ])('opens %s as %s, with its title', async (from, to, name) => {
    const router = TestBed.inject(Router);

    await router.navigateByUrl(from);

    expect(router.url).toBe(to);
    expect(document.title).toBe(`${name} · AgroSolutions`);
  });
});
