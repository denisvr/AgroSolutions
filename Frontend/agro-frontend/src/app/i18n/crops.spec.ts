import { cropName, storedCrop } from './crops';
import { setLanguage } from './i18n';

describe('crops', () => {
  afterEach(() => setLanguage('pt'));

  it.each([
    ['soja', 'Soybean'],
    ['  CAFE ', 'Coffee'],
    ['Cana', 'Sugarcane'],
    ['pasto', 'Pasture'],
    ['algodao', 'Cotton'],
    ['Sorgo', 'Sorgo'],
    // O motor não reconhece o nome em inglês: aparece como foi gravado.
    ['soybean', 'soybean'],
  ])('shows "%s" in the current language as "%s"', (stored, shown) => {
    setLanguage('en');

    expect(cropName(stored)).toBe(shown);
  });

  it.each([
    ['Soybean', 'Soja'],
    ['maize', 'Milho'],
    ['Corn', 'Milho'],
    ['algodón', 'Algodão'],
    ['frijol', 'Feijão'],
    ['Canne à sucre', 'Cana-de-açúcar'],
    ['pâturage', 'Pastagem'],
    ['millet', 'Milheto'],
    ['café', 'Café'],
    [' Sorghum ', 'Sorghum'],
  ])('stores "%s", typed in any language, as "%s"', (typed, stored) => {
    expect(storedCrop(typed)).toBe(stored);
  });
});
