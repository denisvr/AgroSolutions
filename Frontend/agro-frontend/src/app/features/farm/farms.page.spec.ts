import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { FarmsPage } from './farms.page';

const { farm, alerts } = environment.api;
const ALL = `${farm}/api/farms/all-with-fields`;
const FARMS = `${farm}/api/farms`;
const FIELDS = `${farm}/api/fields`;
const LIMITS = `${alerts}/api/rule-engine/crop-limits`;
const STATUSES = `${alerts}/api/fields/status`;
const FAILURE = { status: 500, statusText: 'Server Error' };

const field = (id: string, name: string, over: object = {}) => ({
  id,
  farmId: 'clara',
  name,
  crop: 'Soja',
  latitude: -12,
  longitude: -55,
  ...over,
});
const santaClara = () => ({
  id: 'clara',
  name: 'Santa Clara',
  locationDescription: 'Sorriso',
  latitude: -12,
  longitude: -55,
  fields: [field('soy', 'Talhão Soja'), field('corn', 'Talhão Milho', { latitude: null })],
});

describe('FarmsPage', () => {
  let fixture: ComponentFixture<FarmsPage>;
  let http: HttpTestingController;

  const page = () => fixture.nativeElement as HTMLElement;
  const text = () => document.body.textContent!.replace(/\s+/g, ' ');
  const settle = () => fixture.whenStable();
  const get = (url: string, method = 'GET') =>
    http.expectOne((r) => r.url === url && r.method === method);
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
    document.querySelector<T>(selector)!;
  const click = async (element: HTMLElement | string) => {
    const target = typeof element === 'string' ? $(element) : element;
    target.focus();
    target.click();
    await settle();
  };
  const type = async (selector: string, value: string) => {
    const input = $<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const dialogOpen = () => !!document.querySelector('app-place-form');
  const confirmButton = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('p-confirmdialog button, .p-confirmdialog button')]
      .find((b) => b.textContent!.trim() === label)!;

  const open = async (farms: object[] = [santaClara()]) => {
    fixture = TestBed.createComponent(FarmsPage);
    http = TestBed.inject(HttpTestingController);
    document.body.appendChild(fixture.nativeElement);
    await settle();
    get(ALL).flush(farms);
    get(LIMITS).flush({ defaultLimitPercent: 30, crops: [{ crop: 'Soja', limitPercent: 50 }] });
    await settle();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('lists each farm with its fields, and links to them', async () => {
    await open();

    expect($('h2').textContent).toBe('Santa Clara');
    expect(text()).toContain('Sorriso');
    expect([...page().querySelectorAll('li a')].map((a) => a.getAttribute('href'))).toEqual([
      '/fields/soy',
      '/fields/corn',
    ]);
    expect(page().querySelectorAll('li')[1].textContent).toContain('sem localização');
    expect(page().querySelector('input[type=search]')).toBeNull();
  });

  it('searches only when there are more than 5 farms', async () => {
    await open(
      Array.from({ length: 6 }, (_, i) => ({ ...santaClara(), id: `${i}`, name: `Sítio ${i}` })),
    );

    await type('input[type=search]', 'sítio 3');

    expect(page().querySelectorAll('.farm')).toHaveLength(1);
  });

  it('explains the first step when there is no farm', async () => {
    await open([]);

    expect(text()).toContain('Comece cadastrando uma fazenda');
  });

  it('shows a failed load as an error and retries it', async () => {
    fixture = TestBed.createComponent(FarmsPage);
    http = TestBed.inject(HttpTestingController);
    await settle();
    get(ALL).flush(null, FAILURE);
    get(LIMITS).flush(null, FAILURE);
    await settle();

    expect(text()).toContain('Não foi possível carregar as fazendas');
    expect(text()).not.toContain('Comece cadastrando');

    await click(page().querySelector<HTMLElement>('.load-error button')!);
    get(ALL).flush([]);
  });

  it('validates the farm form and does not send it', async () => {
    await open();
    await click('.new-farm');
    await type('#name', '   ');
    await type('#latitude', '100');
    await click('button[type=submit]');

    expect(text()).toContain('Preencha este campo.');
    expect(text()).toContain('Use um valor entre -90 e 90.');

    await type('#name', 'x'.repeat(121));
    await type('#latitude', '1');
    await type('#place', 'x'.repeat(251));
    await click('button[type=submit]');

    expect(text()).toContain('Use no máximo 120 caracteres.');
    expect(text()).toContain('Use no máximo 250 caracteres.');
    expect(text()).toContain('Informe latitude e longitude, ou nenhuma das duas.');
    http.expectNone(FARMS);
  });

  it('saves once, keeps the dialog open on an error, then closes and returns the focus', async () => {
    await open();
    const trigger = $('.new-farm');
    await click(trigger);
    await type('#name', ' Boa Vista ');
    await click('button[type=submit]');
    await click('button[type=submit]');

    const failed = get(FARMS, 'POST');
    expect($('button[type=submit]').getAttribute('aria-disabled')).toBe('true');
    failed.flush({ title: 'O banco não respondeu.' }, FAILURE);
    await settle();

    expect(dialogOpen()).toBe(true);
    expect(text()).toContain('Não foi possível salvar. O banco não respondeu. (erro 500)');

    await click('button[type=submit]');
    const saved = get(FARMS, 'POST');
    expect(saved.request.body).toEqual({
      name: 'Boa Vista',
      locationDescription: null,
      latitude: null,
      longitude: null,
    });
    saved.flush({});
    await settle();

    expect(dialogOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    get(STATUSES).flush([]);
    get(ALL).flush([santaClara()]);
  });

  it('opens a field by its name, without a second link', async () => {
    await open();

    const links = [...page().querySelectorAll('a[href="/fields/soy"]')];
    expect(links.map((a) => a.textContent!.trim())).toEqual(['Talhão Soja']);
    expect(text()).not.toContain('Abrir');
  });

  it('leaves the focus in the dialog opened while a slow delete was running', async () => {
    await open();
    await click('.delete-field');
    await click(confirmButton('Excluir'));
    const request = get(`${FIELDS}/soy`, 'DELETE');

    await click('.new-farm');
    $('#name').focus();
    request.flush(null);
    await settle();

    expect(document.activeElement).toBe($('#name'));
    get(STATUSES).flush([]);
    get(ALL).flush([santaClara()]);
  });

  it('edits a field, saying which drought limit its crop gets', async () => {
    await open();
    await click('[aria-label="Editar talhão Talhão Soja"]');

    expect($('#crop-hint').textContent).toBe('Limite de seca: 50%');
    expect($<HTMLInputElement>('#latitude').value).toBe('-12');
    await type('#crop', 'Sorgo');
    expect($('#crop-hint').textContent).toBe('Cultura sem limite próprio: usa 30%');

    await click('button[type=submit]');
    const saved = get(`${FIELDS}/soy`, 'PUT');
    expect(saved.request.body).toMatchObject({ crop: 'Sorgo', latitude: -12, longitude: -55 });
    saved.flush({});
    get(STATUSES).flush([]);
    get(ALL).flush([santaClara()]);
  });

  it('creates a field in the farm, using the farm location', async () => {
    await open();
    await click('.new-field');
    await type('#name', 'Talhão Café');
    await type('#crop', 'Café');
    await click('.use-farm');
    await click('button[type=submit]');

    const saved = get(`${FARMS}/clara/fields`, 'POST');
    expect(saved.request.body).toMatchObject({ latitude: -12, longitude: -55 });
    saved.flush({});
    get(STATUSES).flush([]);
    get(ALL).flush([santaClara()]);
  });

  it('deletes a farm only after a confirmation that names what is lost', async () => {
    await open();
    const trigger = $('.delete-farm');
    await click(trigger);

    expect(text()).toContain(
      'Excluir a fazenda "Santa Clara"? Os 2 talhões dela também serão excluídos: Talhão Soja, Talhão Milho.',
    );
    await click(confirmButton('Cancelar'));
    http.expectNone(`${FARMS}/clara`);
    expect(document.activeElement).toBe(trigger);

    await click(trigger);
    await click(confirmButton('Excluir'));
    await click(trigger);
    get(`${FARMS}/clara`, 'DELETE').flush(null);
    await settle();

    expect(page().querySelector('.farm')).toBeNull();
    expect(document.activeElement).toBe(page().querySelector('h1'));
    get(STATUSES).flush([]);
    get(ALL).flush([]);
  });

  it('keeps the field and says why it was not deleted', async () => {
    await open();
    await click('.delete-field');
    await click(confirmButton('Excluir'));
    get(`${FIELDS}/soy`, 'DELETE').flush(null, FAILURE);
    await settle();

    expect(text()).toContain('Não foi possível excluir.');
    expect(page().querySelectorAll('li')).toHaveLength(2);
    expect($('.delete-field').getAttribute('aria-disabled')).toBe('false');
  });
});
