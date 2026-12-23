import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders the router outlet', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('router-outlet')).not.toBeNull();
  });

  it.each(['light', 'dark'])('applies the saved %s theme on startup', (theme) => {
    localStorage.setItem('agro.theme', theme);

    TestBed.createComponent(App).detectChanges();

    expect(document.documentElement.getAttribute('data-theme')).toBe(theme);
  });
});
