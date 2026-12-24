import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { t } from '../i18n/i18n';
import { percentText } from './field-state';

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/** Umidade do solo de 0 a 100%, com um traço no limite de seca. Só usa spans: cabe num botão. */
@Component({
  selector: 'app-moisture-bar',
  template: `
    @if (value() === null) {
      <span class="missing">{{ t().moisture.noReading }}</span>
    } @else {
      <span class="text">
        <span class="visually-hidden">{{ t().moisture.soilMoisture }}: </span>
        <strong class="value">{{ percent(value()!) }}</strong>
        @if (below()) {
          <span class="visually-hidden">, {{ t().moisture.belowLimit }}</span>
        }
        @if (limit() !== null) {
          <span class="limit"><span class="visually-hidden">, </span>{{ t().moisture.limit(percent(limit()!)) }}</span>
        }
      </span>
      <span class="track" aria-hidden="true">
        <span class="fill" [style.width.%]="width(value()!)"></span>
        @if (limit() !== null) {
          <span class="tick" [style.left.%]="width(limit()!)"></span>
        }
      </span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .text {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      font-variant-numeric: tabular-nums;
    }

    .limit,
    .missing {
      color: var(--muted);
      font-size: 13px;
    }

    .track {
      display: block;
      position: relative;
      height: 8px;
      border-radius: 999px;
      background: var(--sunken);
    }

    .fill {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--moisture);
    }

    :host(.below) .fill {
      background: var(--warning);
    }

    .tick {
      position: absolute;
      top: -3px;
      bottom: -3px;
      width: 2px;
      margin-left: -1px;
      background: var(--text);
    }

    :host(.large) .value {
      font-size: 28px;
    }

    :host(.large) .track {
      height: 14px;
    }
  `,
  host: { '[class.large]': "size() === 'large'", '[class.below]': 'below()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoistureBarComponent {
  protected readonly t = t;
  readonly value = input.required<number | null>();
  readonly limit = input.required<number | null>();
  readonly size = input<'small' | 'large'>('small');

  protected readonly below = computed(() => {
    const value = this.value();
    const limit = this.limit();
    return value !== null && limit !== null && value < limit;
  });
  protected readonly percent = percentText;
  protected readonly width = clamp;
}
