import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  ChartConfiguration,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';

import { language, t } from '../../i18n/i18n';
import { numberText } from '../../shared/field-state';
import { ThemeService } from '../../shared/theme/theme.service';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
);

/** Um gráfico ao longo do tempo. Valores nulos são lacunas. */
@Component({
  selector: 'app-time-chart',
  template: '<canvas #canvas role="img" [attr.aria-label]="description()"></canvas>',
  styles: ':host { display: block; position: relative; height: 220px; min-width: 0; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimeChartComponent {
  readonly type = input<'line' | 'bar'>('line');
  readonly name = input.required<string>();
  readonly description = input.required<string>();
  readonly labels = input.required<string[]>();
  readonly values = input.required<(number | null)[]>();
  readonly unit = input.required<string>();
  /** Variável CSS com a cor da série; o canvas não entende `var()`. */
  readonly color = input('--moisture');
  readonly limit = input<number | null>(null);

  private readonly theme = inject(ThemeService).theme;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private chart?: Chart;

  constructor() {
    effect(() => {
      // Lido para redesenhar com as cores do novo tema.
      this.theme();
      // E com os números do novo idioma.
      language();
      const canvas = this.canvas().nativeElement;
      const config = this.config(canvas);

      if (this.chart) {
        this.chart.data = config.data;
        this.chart.options = config.options!;
        this.chart.update();
      } else {
        this.chart = new Chart(canvas, config);
      }
    });

    inject(DestroyRef).onDestroy(() => this.chart?.destroy());
  }

  private config(canvas: HTMLCanvasElement): ChartConfiguration {
    const styles = getComputedStyle(canvas);
    const css = (name: string) => styles.getPropertyValue(name).trim();
    const color = css(this.color());
    const text = css('--muted');
    const grid = { color: css('--line') };
    const values = this.values();
    const limit = this.limit();
    const unit = this.unit();
    const bar = this.type() === 'bar';

    return {
      type: this.type(),
      data: {
        labels: this.labels(),
        datasets: [
          {
            label: this.name(),
            data: values,
            borderColor: color,
            backgroundColor: color,
            borderWidth: 2,
            spanGaps: false,
            // Um ponto entre duas lacunas não forma linha: precisa da marca para aparecer.
            pointRadius: values.map((v, i) =>
              v !== null && values[i - 1] == null && values[i + 1] == null ? 3 : 0,
            ),
          },
          ...(limit === null
            ? []
            : [
                {
                  label: t().field.droughtLimit,
                  data: values.map(() => limit),
                  borderColor: css('--critical'),
                  borderDash: [6, 6],
                  borderWidth: 2,
                  pointRadius: 0,
                },
              ]),
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          tooltip: {
            backgroundColor: css('--text'),
            titleColor: css('--surface'),
            bodyColor: css('--surface'),
            callbacks: {
              label: (item) => `${item.dataset.label}: ${numberText(item.parsed.y!)}${unit}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: text, maxRotation: 0, autoSkip: true } },
          y: {
            beginAtZero: bar,
            grid,
            // Os rótulos têm no máximo uma casa: passos menores repetiriam números.
            ticks: {
              color: text,
              precision: bar ? 1 : 0,
              callback: (v) => numberText(Number(v)),
            },
          },
        },
      },
    };
  }
}
