import { TestBed } from '@angular/core/testing';
import * as L from 'leaflet';
import { FieldMapComponent } from './field-map.component';
import { MapPoint } from './map-model';

const point = (key: string, fieldIds: string[], lat: number): MapPoint => ({
  key,
  fieldIds,
  lat,
  lng: -55,
  state: 'warning',
  label: `Talhão ${key}`,
});

describe('FieldMapComponent', () => {
  const setUp = async () => {
    const fixture = TestBed.createComponent(FieldMapComponent);
    fixture.componentRef.setInput('points', [point('a', ['1'], -12), point('b', ['2', '3'], -13)]);
    await fixture.whenStable();
    const markers = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.field-marker'),
    ];
    return { fixture, markers };
  };

  it('draws focusable markers with a name and the number of fields', async () => {
    const { markers } = await setUp();

    expect(markers().map((m) => m.getAttribute('aria-label'))).toEqual(['Talhão a', 'Talhão b']);
    expect(markers()[0].getAttribute('tabindex')).toBe('0');
    expect(markers()[1].textContent).toBe('2');
  });

  it('selects with a click or the keyboard and marks the selected one', async () => {
    const { fixture, markers } = await setUp();
    const selected: string[] = [];
    fixture.componentInstance.fieldSelected.subscribe((id) => selected.push(id));

    markers()[0].click();
    markers()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.componentRef.setInput('selectedId', '3');
    await fixture.whenStable();

    expect(selected).toEqual(['1', '2']);
    expect(markers().map((m) => m.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });

  it('has a button that shows all the markers again', async () => {
    const { fixture } = await setUp();
    const fit = vi.spyOn(L.Map.prototype, 'fitBounds');
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;

    try {
      expect(button.textContent!.trim()).toBe('Mostrar todos');
      button.click();
      expect(fit).toHaveBeenCalledTimes(1);

      fixture.componentRef.setInput('refit', 'farm');
      await fixture.whenStable();
      expect(fit).toHaveBeenCalledTimes(2);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('moves close to the requested field, but never zooms out', async () => {
    const { fixture } = await setUp();
    const setView = vi.spyOn(L.Map.prototype, 'setView');
    const zoom = vi.spyOn(L.Map.prototype, 'getZoom');
    const request = async (fieldId: string, currentZoom: number) => {
      zoom.mockReturnValue(currentZoom);
      setView.mockClear();
      fixture.componentRef.setInput('focus', { fieldId });
      await fixture.whenStable();
      return setView.mock.calls[0];
    };

    try {
      expect(await request('1', 6)).toEqual([[-12, -55], 13, expect.objectContaining({ animate: false })]);
      expect(await request('3', 16)).toEqual([[-13, -55], 16, expect.objectContaining({ animate: false })]);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
