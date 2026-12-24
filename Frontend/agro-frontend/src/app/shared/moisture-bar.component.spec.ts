import { TestBed } from '@angular/core/testing';
import { MoistureBarComponent } from './moisture-bar.component';

const render = async (value: number | null, limit: number | null, size?: 'large') => {
  const fixture = TestBed.createComponent(MoistureBarComponent);
  fixture.componentRef.setInput('value', value);
  fixture.componentRef.setInput('limit', limit);
  if (size) fixture.componentRef.setInput('size', size);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return { host, text: host.textContent!.replace(/\s+/g, ' ').trim() };
};

describe('MoistureBarComponent', () => {
  it('writes the value and the limit and marks a value below it', async () => {
    const { host, text } = await render(28, 50);

    expect(text).toBe('Umidade do solo: 28%, abaixo do limite, limite 50%');
    expect(host.classList).toContain('below');
    expect(host.querySelector<HTMLElement>('.fill')!.style.width).toBe('28%');
    expect(host.querySelector<HTMLElement>('.tick')!.style.left).toBe('50%');
  });

  it('is not below at the limit, and has no tick without a limit', async () => {
    expect((await render(50, 50)).host.classList).not.toContain('below');

    const { host } = await render(120, null, 'large');
    expect(host.querySelector('.tick')).toBeNull();
    expect(host.querySelector<HTMLElement>('.fill')!.style.width).toBe('100%');
    expect(host.classList).toContain('large');
  });

  it('says there is no reading', async () => {
    const { host, text } = await render(null, 50);

    expect(text).toBe('Sem leitura');
    expect(host.querySelector('.track')).toBeNull();
  });
});
