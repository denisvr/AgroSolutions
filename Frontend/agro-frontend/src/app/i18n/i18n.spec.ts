import { TestBed } from '@angular/core/testing';
import { initialLanguage, language, locale, setLanguage, t } from './i18n';
import { numberText, percentText } from '../shared/field-state';

describe('language', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setLanguage('pt');
    localStorage.clear();
  });

  const browser = (...languages: string[]) =>
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);

  it('is the saved one, even with another in the browser', () => {
    localStorage.setItem('agro.language', 'es');
    browser('fr-FR');

    expect(initialLanguage()).toBe('es');
  });

  it.each([
    [['fr-CA', 'en-US'], 'fr'],
    [['de-DE', 'pt-PT'], 'pt'],
    [['de-DE'], 'en'],
    [[], 'en'],
  ])('is chosen from the browser languages %j', (languages, expected) => {
    localStorage.setItem('agro.language', 'xx');
    browser(...languages);

    expect(initialLanguage()).toBe(expected);
  });

  it('works without storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('private mode');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('private mode');
    });
    browser('es-AR');

    expect(initialLanguage()).toBe('es');
    setLanguage('fr');
    expect(language()).toBe('fr');
  });

  it('is saved, marks the page and changes texts and numbers', () => {
    TestBed.tick();
    setLanguage('en');

    expect(localStorage.getItem('agro.language')).toBe('en');
    expect(document.documentElement.lang).toBe('en-US');
    expect([locale(), t().nav.overview, numberText(1.5)]).toEqual(['en-US', 'Overview', '1.5']);

    setLanguage('fr');
    expect([numberText(1.5), percentText(40)]).toEqual(['1,5', '40\u202f%']);
  });

  it.each([
    ['pt', ['0 alertas resolvidos.', '1 alerta resolvido.', '2 alertas resolvidos.']],
    ['en', ['0 alerts resolved.', '1 alert resolved.', '2 alerts resolved.']],
    ['es', ['0 alertas resueltas.', '1 alerta resuelta.', '2 alertas resueltas.']],
    ['fr', ['0 alerte résolue.', '1 alerte résolue.', '2 alertes résolues.']],
  ] as const)('counts 0, 1 and 2 in %s', (code, expected) => {
    setLanguage(code);

    expect([0, 1, 2].map((n) => t().alerts.resolvedMany(n))).toEqual(expected);
  });
});
