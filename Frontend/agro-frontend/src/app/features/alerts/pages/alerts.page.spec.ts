import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { AlertsPage } from './alerts.page';

const FARMS = [
  {
    id: 'farm',
    name: 'Santa Clara',
    fields: [
      { id: 'soy', name: 'Talhão Soja' },
      { id: 'corn', name: 'Talhão Milho' },
    ],
  },
];

describe('AlertsPage', () => {
  /** Abre a página com o parâmetro dado e devolve o talhão cujos alertas ela pede. */
  const selected = async (query: Record<string, string>) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    // Só a escolha do talhão é testada, sem desenhar a página.
    const page = TestBed.runInInjectionContext(() => TestBed.createComponent(AlertsPage));
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(`${environment.api.farm}/api/farms/all-with-fields`).flush(FARMS);
    await page.whenStable();
    return page.componentInstance.selectedField()?.fieldId;
  };

  it('selects the field named in the address', async () => {
    expect(await selected({ fieldId: 'corn' })).toBe('corn');
  });

  it('falls back to the first field without a known one', async () => {
    expect(await selected({ fieldId: 'other' })).toBe('soy');
  });
});
