import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../environments/environment';
import { RulesPage } from './rules.page';

const RULES = `${environment.api.alerts}/api/rule-engine/rules`;
const LIMITS = `${environment.api.alerts}/api/rule-engine/crop-limits`;
const FAILURE = { status: 500, statusText: 'Server Error' };

describe('RulesPage', () => {
  const setUp = async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(RulesPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      element,
      http: TestBed.inject(HttpTestingController),
      text: () => element.textContent!.replace(/\s+/g, ' '),
    };
  };

  it('shows each rule as a sentence and the limits from the highest to the lowest', async () => {
    const { fixture, element, http, text } = await setUp();
    http.expectOne(RULES).flush([
      {
        id: '1',
        ruleKey: 'DroughtV1',
        name: 'Seca',
        type: 'Drought',
        severity: 'Warning',
        kind: 'ThresholdDuration',
        metric: 'SoilMoisturePercent',
        operator: 'LessThan',
        thresholdValue: 30,
        durationMinutes: 1440,
        clearMargin: 5,
        isEnabled: true,
      },
    ]);
    http.expectOne(LIMITS).flush({
      defaultLimitPercent: 30,
      crops: [
        { crop: 'Milho', limitPercent: 45 },
        { crop: 'Café', limitPercent: 60 },
      ],
    });
    await fixture.whenStable();

    expect(text()).toContain('Umidade do solo abaixo do limite da cultura por 24 h');
    expect(text()).toContain('Fecha quando a umidade chega a 5 pontos acima do limite.');
    expect(text()).toContain('Atenção');
    expect(element.querySelector('details')!.textContent).toContain('DroughtV1');
    expect([...element.querySelectorAll('.bars li > span:first-child')].map((s) => s.textContent))
      .toEqual(['Café', 'Milho']);
    expect(text()).toContain('Outras culturas: 30%.');
    http.verify();
  });

  it('keeps the rules when only the limits fail, and retries them', async () => {
    const { fixture, element, http, text } = await setUp();
    http.expectOne(RULES).flush([]);
    http.expectOne(LIMITS).flush(null, FAILURE);
    await fixture.whenStable();

    expect(text()).toContain('Nenhuma regra cadastrada.');
    expect(text()).toContain('Não foi possível carregar os limites.');

    element.querySelector<HTMLElement>('.limits-error button')!.click();
    http.expectOne(LIMITS).flush({ defaultLimitPercent: null, crops: [] });
    await fixture.whenStable();

    expect(text()).not.toContain('Não foi possível');
    expect(text()).not.toContain('Outras culturas');
    http.verify();
  });
});
