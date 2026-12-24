import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
} from '@angular/core';

import { t } from '../../i18n/i18n';
import { dateTime } from '../../shared/format';
import { numberText } from '../../shared/field-state';
import { Loader } from '../../shared/loader';
import { PagedResult } from '../sensor/api/sensor.models';
import { SensorApiService } from '../sensor/api/sensor.service';
import { dayRange, delayText } from './readings-model';

const PAGE_SIZE = 25;

/** As leituras cruas do talhão. */
@Component({
  selector: 'app-readings-tab',
  templateUrl: './readings-tab.component.html',
  styleUrl: './readings-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadingsTabComponent {
  private readonly api = inject(SensorApiService);

  readonly fieldId = input.required<string>();
  /** Muda quando a tela pede para carregar de novo. */
  readonly version = input(0);

  // Outro talhão começa sem filtro, na primeira página.
  protected readonly from = linkedSignal({ source: this.fieldId, computation: () => '' });
  protected readonly to = linkedSignal({ source: this.fieldId, computation: () => '' });
  protected readonly page = linkedSignal({ source: this.fieldId, computation: () => 1 });
  protected readonly invalid = computed(
    () => !!this.from() && !!this.to() && this.from() > this.to(),
  );

  protected readonly readings = new Loader<PagedResult>();
  protected readonly pages = computed(() =>
    Math.max(1, Math.ceil((this.readings.data()?.total ?? 0) / PAGE_SIZE)),
  );
  protected readonly number = numberText;
  protected readonly delay = delayText;
  protected readonly t = t;
  protected readonly dateTime = dateTime;

  private shown = '';

  constructor() {
    effect(() => {
      this.version();
      const query = [this.fieldId(), this.from(), this.to(), this.page()];
      untracked(() => this.load(query.join('|')));
    });
    // Com menos leituras que antes, a página pedida pode não existir mais.
    effect(() => {
      const result = this.readings.data();
      if (!result || result.items.length) return;
      untracked(() => {
        if (this.page() > 1) this.page.set(Math.min(this.page() - 1, this.pages()));
      });
    });
    inject(DestroyRef).onDestroy(() => this.readings.cancel());
  }

  protected setDay(end: 'from' | 'to', value: string) {
    this[end].set(value);
    this.page.set(1);
  }

  protected clear() {
    this.from.set('');
    this.to.set('');
    this.page.set(1);
  }

  protected load(query = this.shown) {
    if (this.invalid()) {
      this.readings.reset();
      return;
    }

    const keep = query === this.shown;
    this.shown = query;
    this.readings.load(
      this.api.getReadingsByFieldPaged({
        fieldId: this.fieldId(),
        ...dayRange(this.from(), this.to()),
        page: this.page(),
        pageSize: PAGE_SIZE,
      }),
      { keep },
    );
  }
}
