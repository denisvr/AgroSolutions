import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';

import { t } from '../../i18n/i18n';
import { severityOf } from '../../shared/field-state';
import { Loader } from '../../shared/loader';
import { describeRule } from '../../shared/rule-text';
import { RuleEngineRule, RuleState } from '../rule-engine/api/rule-engine.models';
import { RuleEngineApiService } from '../rule-engine/api/rule-engine.service';
import { watchRules } from './rules-model';

/** O que o motor de regras está observando no talhão. */
@Component({
  selector: 'app-rules-tab',
  templateUrl: './rules-tab.component.html',
  styleUrl: './rules-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RulesTabComponent {
  private readonly api = inject(RuleEngineApiService);

  readonly fieldId = input.required<string>();
  readonly version = input(0);
  /** Os alertas abertos do talhão; nulo quando o estado não é conhecido. */
  readonly openAlerts = input.required<{ type: string; severity: string }[] | null>();

  protected readonly rules = new Loader<RuleEngineRule[]>();
  protected readonly states = new Loader<RuleState[]>();
  protected readonly watched = computed(() => {
    const rules = this.rules.data();
    const states = this.states.data();
    return rules && states ? watchRules(rules, states, this.openAlerts()) : null;
  });
  protected readonly attention = computed(
    () => this.watched()?.filter((w) => w.status !== 'unmet' && w.status !== 'nodata') ?? [],
  );
  /** As regras sem nada a mostrar, em listas curtas. */
  protected readonly quiet = computed(() =>
    [
      { status: 'nodata', title: t().watch.noData },
      { status: 'unmet', title: t().watch.unmet },
    ]
      .map((group) => ({
        ...group,
        items: this.watched()?.filter((w) => w.status === group.status) ?? [],
      }))
      .filter((group) => group.items.length),
  );
  protected readonly describe = describeRule;
  protected readonly t = t;
  protected readonly severityOf = severityOf;

  private shown = '';

  constructor() {
    effect(() => {
      this.version();
      const fieldId = this.fieldId();
      untracked(() => this.load(fieldId));
    });
    inject(DestroyRef).onDestroy(() => {
      this.rules.cancel();
      this.states.cancel();
    });
  }

  protected load(fieldId = this.fieldId()) {
    this.rules.load(this.api.getRules());
    this.states.load(this.api.getState(fieldId), { keep: fieldId === this.shown });
    this.shown = fieldId;
  }
}
