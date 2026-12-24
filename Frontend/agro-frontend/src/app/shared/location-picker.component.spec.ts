import { TestBed } from '@angular/core/testing';
import { FormControl, Validators } from '@angular/forms';
import { LocationPickerComponent } from './location-picker.component';

describe('LocationPickerComponent', () => {
  const setUp = async (farm: { lat: number; lng: number } | null = null) => {
    const latitude = new FormControl<number | null>(null, [Validators.min(-90), Validators.max(90)]);
    const longitude = new FormControl<number | null>(null);
    const fixture = TestBed.createComponent(LocationPickerComponent);
    fixture.componentRef.setInput('latitude', latitude);
    fixture.componentRef.setInput('longitude', longitude);
    fixture.componentRef.setInput('farm', farm);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const marker = () => element.querySelector('.picker-marker');
    const type = (id: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    return { fixture, element, latitude, longitude, marker, type };
  };

  it('keeps the inputs and the marker in step', async () => {
    const { latitude, longitude, marker, type } = await setUp();
    expect(marker()).toBeNull();

    type('latitude', '-12.5');
    type('longitude', '-55.7');

    expect([latitude.value, longitude.value]).toEqual([-12.5, -55.7]);
    expect(marker()).not.toBeNull();

    type('latitude', '');
    expect(marker()).toBeNull();
  });

  it('fills both from a click on the map', async () => {
    const { element, latitude, longitude, marker } = await setUp({ lat: -12, lng: -55 });

    element.querySelector('.picker-map')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(latitude.value).not.toBeNull();
    expect(longitude.value).not.toBeNull();
    expect(marker()).not.toBeNull();
  });

  it('copies the farm position and clears it', async () => {
    const { element, latitude, longitude } = await setUp({ lat: -12, lng: -55 });

    element.querySelector<HTMLElement>('.use-farm')!.click();
    expect([latitude.value, longitude.value]).toEqual([-12, -55]);

    element.querySelector<HTMLElement>('.clear')!.click();
    expect([latitude.value, longitude.value]).toEqual([null, null]);
  });

  it('offers no farm button without a farm position, and draws no invalid point', async () => {
    const { element, marker, type } = await setUp();
    expect(element.querySelector('.use-farm')).toBeNull();

    type('latitude', '100');
    type('longitude', '1');

    expect(marker()).toBeNull();
  });
});
