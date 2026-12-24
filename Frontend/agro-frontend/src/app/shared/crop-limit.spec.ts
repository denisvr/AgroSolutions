import { cropLimitText } from './crop-limit';

const limits = {
  defaultLimitPercent: 30,
  crops: [
    { crop: 'Café', limitPercent: 60 },
    { crop: 'Cana-de-açúcar', limitPercent: 35 },
  ],
};

describe('cropLimitText', () => {
  it.each([
    [' CAFE ', 'Limite de seca: 60%'],
    ['cana', 'Limite de seca: 35%'],
    ['Sorgo', 'Cultura sem limite próprio: usa 30%'],
    ['  ', null],
  ])('says the limit used for "%s"', (crop, expected) => {
    expect(cropLimitText(limits, crop)).toBe(expected);
  });

  it('says nothing without the table and no number without a default', () => {
    expect(cropLimitText(null, 'Café')).toBeNull();
    expect(cropLimitText({ defaultLimitPercent: null, crops: [] }, 'Sorgo')).toBe(
      'Cultura sem limite próprio.',
    );
  });
});
