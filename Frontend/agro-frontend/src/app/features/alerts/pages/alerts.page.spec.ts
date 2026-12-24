import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../../environments/environment';
import { AlertsPage } from './alerts.page';

const { farm, alerts } = environment.api;
const FARMS = `${farm}/api/farms/all-with-fields`;
const STATUSES = `${alerts}/api/fields/status`;
const ALERTS = `${alerts}/api/alerts`;
const RESOLVE = (id: string) => `${alerts}/api/alerts/${id}/resolve`;
const FAILURE = { status: 500, statusText: 'Server Error' };
const HELP = 'Resolver um alerta não muda o talhão';

const field = (id: string, name: string) => ({ id, farmId: 'clara', name, crop: 'Soja' });
const FARM_LIST = [
  {
    id: 'clara',
    name: 'Santa Clara',
    fields: [field('soy', 'Talhão Soja'), field('corn', 'Talhão Milho')],
  },
];

const alert = (id: string, over: object = {}) => ({
  id,
  fieldId: 'soy',
  type: 'Drought',
  severity: 'Warning',
  message: `mensagem ${id}`,
  triggeredAtUtc: '2026-01-02T10:00:00Z',
  resolvedAtUtc: null as string | null,
  ...over,
});
const DONE = { resolvedAtUtc: '2026-01-03T10:00:00Z' };

describe('AlertsPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const page = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const render = () => harness.fixture.detectChanges();
  const get = (url: string) => http.expectOne((r) => r.url === url);
  const none = (url: string) => http.expectNone((r) => r.url === url);
  const rows = () => [...page().querySelectorAll<HTMLElement>('li.alert')];
  const messages = () => rows().map((r) => r.querySelector('.message')!.textContent);
  const button = (label: string) =>
    [...page().querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!;
  const click = (element: HTMLElement) => {
    element.focus();
    element.click();
    render();
  };

  const open = async (url: string) => {
    await harness.navigateByUrl(url);
    render();
  };
  const openField = async (list: object[], id = 'soy') => {
    await open(`/alerts?fieldId=${id}`);
    get(FARMS).flush(FARM_LIST);
    get(ALERTS).flush(list);
    render();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'alerts', component: AlertsPage }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    // O foco só funciona com a página no documento.
    document.body.appendChild(harness.fixture.nativeElement);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    try {
      http.verify();
    } finally {
      harness.fixture.nativeElement.remove();
      harness.fixture.destroy();
    }
  });

  it('shows the open alerts of all fields, critical first and then newest', async () => {
    await open('/alerts');
    get(FARMS).flush(FARM_LIST);
    get(STATUSES).flush([
      {
        fieldId: 'soy',
        activeAlerts: [alert('old', { triggeredAtUtc: '2026-01-01T10:00:00Z' })],
      },
      {
        fieldId: 'corn',
        activeAlerts: [
          alert('new', { triggeredAtUtc: '2026-01-05T10:00:00Z' }),
          alert('critical', { severity: 'Critical', triggeredAtUtc: '2025-12-01T10:00:00Z' }),
        ],
      },
    ]);
    render();

    expect(messages()).toEqual(['mensagem critical', 'mensagem new', 'mensagem old']);
    expect(rows()[0].textContent).toContain('Crítico');
    expect(rows()[0].textContent!.replace(/\s+/g, ' ')).toContain('Talhão Milho · Santa Clara');
    expect(rows()[0].querySelector('a')!.getAttribute('href')).toBe('/fields/corn');
    expect(button('Resolver todos')).toBeUndefined();
    expect(page().querySelector('.segmented')).toBeNull();
    expect(text()).toContain(HELP);
  });

  it('shows the open alerts of one field, and the resolved ones on request', async () => {
    await openField([
      alert('a', { type: 'HeavyRain' }),
      alert('b', { type: 'Novo', resolvedAtUtc: DONE.resolvedAtUtc }),
    ]);

    expect(messages()).toEqual(['mensagem a']);
    expect(rows()[0].textContent).toContain('Chuva intensa');
    expect(rows()[0].textContent).toContain('Desde');

    click(button('Resolvidos'));
    expect(button('Resolvidos').getAttribute('aria-pressed')).toBe('true');
    expect(messages()).toEqual(['mensagem b']);
    expect(rows()[0].textContent).toContain('Novo');
    expect(rows()[0].textContent).toContain('Resolvido em');
    expect(rows()[0].querySelector('button')).toBeNull();

    click(button('Todos'));
    expect(rows()).toHaveLength(2);
  });

  it('shows 50 rows and more on request', async () => {
    await openField(Array.from({ length: 60 }, (_, i) => alert(`${i}`)));
    expect(rows()).toHaveLength(50);

    // O foco vem junto com o desenho das linhas, sem depender de um prazo.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });
    button('Mostrar mais').click();
    render();
    const focused = document.activeElement;
    vi.useRealTimers();

    expect(rows()).toHaveLength(60);
    expect(focused).toBe(rows()[50]);
    expect(button('Mostrar mais')).toBeUndefined();
  });

  it('accepts an id in upper case and changes the field through the address', async () => {
    await openField([], 'SOY');
    const select = page().querySelector('select')!;
    expect(select.value).toBe('soy');
    expect(text()).toContain('Nenhum alerta aberto.');

    select.value = 'corn';
    select.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/alerts?fieldId=corn');
    get(ALERTS).flush([]);
  });

  it('resolves one alert, announces it and keeps the focus on the page', async () => {
    await openField([alert('a'), alert('b')]);
    const resolve = rows()[0].querySelector('button')!;

    click(resolve);
    click(resolve);

    expect(resolve.getAttribute('aria-disabled')).toBe('true');
    get(RESOLVE('a')).flush({ resolvedCount: 1, ...DONE });
    get(ALERTS).flush([alert('a', DONE), alert('b')]);
    render();

    expect(messages()).toEqual(['mensagem b']);
    expect(page().querySelector('[aria-live]')!.textContent).toBe(
      'Alerta resolvido: Seca prolongada.',
    );
    expect(document.activeElement).toBe(page().querySelector('h2'));
  });

  it('keeps the alert open and shows why it was not resolved', async () => {
    await openField([alert('a')]);
    click(button('Resolver'));
    get(RESOLVE('a')).flush({ title: 'O banco não respondeu.' }, FAILURE);
    render();

    expect(text()).toContain('Não foi possível resolver. O banco não respondeu. (erro 500)');
    expect(rows()).toHaveLength(1);
    expect(button('Resolver').getAttribute('aria-disabled')).toBe('false');
    none(ALERTS);
  });

  it('resolves all only after a confirmation that names the field, the farm and the count', async () => {
    await openField([alert('a'), alert('b'), alert('c', DONE)]);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    click(button('Resolver todos'));
    expect(confirm).toHaveBeenCalledWith(
      'Resolver os 2 alertas abertos do talhão "Talhão Soja" da fazenda "Santa Clara"?',
    );

    confirm.mockReturnValue(true);
    click(button('Resolver todos'));
    // Só os listados, um a um: um alerta aberto depois da lista continua aberto.
    get(RESOLVE('a')).flush({ resolvedCount: 1, ...DONE });
    get(RESOLVE('b')).flush({ resolvedCount: 1, ...DONE });
    get(ALERTS).flush([alert('a', DONE), alert('b', DONE), alert('c', DONE), alert('new')]);
    render();

    expect(text()).toContain('2 alertas resolvidos.');
    expect(messages()).toEqual(['mensagem new']);
    expect(document.activeElement).toBe(page().querySelector('h2'));
  });

  it('says how many were not resolved and keeps them actionable', async () => {
    await openField([alert('a'), alert('b'), alert('c')]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    click(button('Resolver todos'));
    get(RESOLVE('a')).flush({ resolvedCount: 1, ...DONE });
    get(RESOLVE('b')).flush(null, FAILURE);
    get(RESOLVE('c')).flush(null, FAILURE);
    get(ALERTS).flush([alert('a', DONE), alert('b'), alert('c')]);
    render();

    expect(text()).toContain('1 alerta resolvido.');
    expect(text()).toContain('Não foi possível resolver 2 de 3 alertas.');
    expect(messages()).toEqual(['mensagem b', 'mensagem c']);
    expect(button('Resolver todos').getAttribute('aria-disabled')).toBe('false');
    expect(button('Resolver').getAttribute('aria-disabled')).toBe('false');
  });

  it('does not offer to resolve all while the field has no name', async () => {
    await open('/alerts?fieldId=soy');
    get(ALERTS).flush([alert('a')]);
    render();
    expect(button('Resolver todos')).toBeUndefined();

    get(FARMS).flush(null, FAILURE);
    render();
    expect(button('Resolver todos')).toBeUndefined();
  });

  it('shows no empty text while retrying after a failure', async () => {
    await openField([]);
    click(button('Atualizar'));
    get(FARMS).flush(FARM_LIST);
    get(ALERTS).flush(null, FAILURE);
    render();

    click(page().querySelector<HTMLElement>('.list-error button')!);
    expect(text()).not.toContain('Nenhum alerta');

    get(ALERTS).flush([]);
    render();
    expect(text()).toContain('Nenhum alerta aberto.');
    expect(text()).not.toContain('Não foi possível');
  });

  it('keeps a resolved alert resolved when the refresh that follows fails', async () => {
    await openField([alert('a'), alert('b')]);
    click(rows()[0].querySelector('button')!);
    get(RESOLVE('a')).flush({ resolvedCount: 1, ...DONE });
    get(ALERTS).flush(null, FAILURE);
    render();

    expect(messages()).toEqual(['mensagem b']);
  });

  it('refreshes the list when a resolution asked in another view succeeds late', async () => {
    await openField([alert('a')]);
    click(button('Resolver'));
    const resolve = get(RESOLVE('a'));

    // A visão de todos carrega antes de o servidor gravar a resolução.
    await open('/alerts');
    get(STATUSES).flush([{ fieldId: 'soy', activeAlerts: [alert('a')] }]);
    render();
    resolve.flush({ resolvedCount: 1, ...DONE });
    get(STATUSES).flush([{ fieldId: 'soy', activeAlerts: [] }]);
    render();

    expect(rows()).toHaveLength(0);
    expect(page().querySelector('[aria-live]')!.textContent).toBe('');
    expect(document.activeElement).not.toBe(page().querySelector('h2'));
  });

  it('ignores what a resolution of the previous field answers', async () => {
    await openField([alert('a'), alert('b')]);
    click(rows()[0].querySelector('button')!);
    click(rows()[1].querySelector('button')!);
    const one = get(RESOLVE('a'));
    const two = get(RESOLVE('b'));

    await open('/alerts?fieldId=corn');
    const pending = get(ALERTS);
    one.flush({ resolvedCount: 1, ...DONE });
    two.flush(null, FAILURE);
    render();

    // O talhão atual não é afetado: sem novo pedido, aviso nem erro do anterior.
    expect(pending.cancelled).toBe(false);
    none(ALERTS);
    expect(page().querySelector('[aria-live]')!.textContent).toBe('');
    expect(text()).not.toContain('Não foi possível');
    pending.flush([alert('z', { fieldId: 'corn' })]);
    render();
    expect(messages()).toEqual(['mensagem z']);
  });

  it('cancels the list of the previous field', async () => {
    await open('/alerts?fieldId=soy');
    get(FARMS).flush(FARM_LIST);
    const previous = get(ALERTS);

    await open('/alerts');

    expect(previous.cancelled).toBe(true);
    get(STATUSES).flush([]);
  });

  it('shows a failed load as an error, never as "no alerts", and retries it', async () => {
    await open('/alerts');
    get(FARMS).flush(null, FAILURE);
    get(STATUSES).flush(null, FAILURE);
    render();

    expect(text()).toContain('Não foi possível carregar as fazendas');
    expect(text()).toContain('Não foi possível carregar os alertas');
    expect(text()).not.toContain('Nenhum alerta');

    click(page().querySelector<HTMLElement>('.farms-error button')!);
    get(FARMS).flush(FARM_LIST);
    click(page().querySelector<HTMLElement>('.list-error button')!);
    get(STATUSES).flush([]);
    render();

    expect(text()).not.toContain('Não foi possível');
    expect(text()).toContain('Nenhum alerta aberto.');
  });

  it('keeps the old rows, and no empty text, when a refresh fails', async () => {
    await openField([alert('a')]);
    click(button('Atualizar'));
    get(FARMS).flush(FARM_LIST);
    get(ALERTS).flush(null, FAILURE);
    render();

    expect(messages()).toEqual(['mensagem a']);
    expect(text()).toContain('Não foi possível carregar os alertas');

    click(button('Resolvidos'));
    expect(text()).not.toContain('Nenhum alerta resolvido.');
  });

  it('says that an unknown field was not found and drops its request', async () => {
    await open('/alerts?fieldId=other');
    const pending = get(ALERTS);
    get(FARMS).flush(FARM_LIST);
    render();

    expect(pending.cancelled).toBe(true);
    expect(text()).toContain('Talhão não encontrado');
    expect(page().querySelector('.panel')).toBeNull();
    expect(page().querySelector('a[href="/map"]')).not.toBeNull();
  });
});
