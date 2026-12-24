import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';

import { cropName } from '../../i18n/crops';
import { t } from '../../i18n/i18n';
import { percentText, severityOf } from '../../shared/field-state';
import { Loader } from '../../shared/loader';
import { describeClosing, describeRule } from '../../shared/rule-text';
import { CropLimits, RuleEngineRule } from './api/rule-engine.models';
import { RuleEngineApiService } from './api/rule-engine.service';

@Component({
  selector: 'app-rules-page',
  templateUrl: './rules.page.html',
  styleUrl: './rules.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RulesPage {
  private readonly api = inject(RuleEngineApiService);

  protected readonly rules = new Loader<RuleEngineRule[]>();
  protected readonly limits = new Loader<CropLimits>();
  protected readonly crops = computed(() =>
    [...(this.limits.data()?.crops ?? [])].sort((a, b) => b.limitPercent - a.limitPercent),
  );

  protected readonly describe = describeRule;
  protected readonly closing = describeClosing;
  protected readonly severityOf = severityOf;
  protected readonly percent = percentText;
  protected readonly t = t;
  protected readonly cropName = cropName;

  constructor() {
    this.loadRules();
    this.loadLimits();
    inject(DestroyRef).onDestroy(() => {
      this.rules.cancel();
      this.limits.cancel();
    });
  }

  protected loadRules() {
    this.rules.load(this.api.getRules());
  }

  protected loadLimits() {
    this.limits.load(this.api.getCropLimits());
  }
}
