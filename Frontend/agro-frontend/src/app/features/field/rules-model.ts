import { t } from '../../i18n/i18n';
import { RuleEngineRule, RuleState } from '../rule-engine/api/rule-engine.models';

// O que o motor está vendo no talhão, para cada regra. Sem Angular.

export type WatchStatus = 'open' | 'unknown' | 'resolved' | 'counting' | 'nodata' | 'unmet';

/** Do que mais pede atenção ao que não pede. */
const ORDER: WatchStatus[] = ['open', 'unknown', 'resolved', 'counting', 'nodata', 'unmet'];

export interface RuleWatch {
  rule: RuleEngineRule;
  status: WatchStatus;
  text: string;
  /** Só quando a condição está contando o tempo que falta para o alerta. */
  progress: { value: number; max: number } | null;
  cooldown: string | null;
}

export function durationText(minutes: number): string {
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  if (!hours) return `${total} min`;
  return total % 60 ? `${hours} h ${total % 60} min` : `${hours} h`;
}

/**
 * `openAlerts` diz se há alerta: o motor continua marcando `alertActive` depois que o usuário
 * resolve um à mão. Nulo: os alertas abertos não são conhecidos.
 */
export function watchRules(
  rules: RuleEngineRule[],
  states: RuleState[],
  openAlerts: { type: string; severity: string }[] | null,
): RuleWatch[] {
  return rules
    .filter((rule) => rule.isEnabled)
    .map((rule): RuleWatch => {
      const state = states.find((s) => s.ruleKey === rule.ruleKey);
      const elapsed = state?.minutesInCondition;
      const duration = rule.durationMinutes;
      const open = openAlerts?.some((a) => a.type === rule.type && a.severity === rule.severity);
      const texts = t().watch;
      const where = /less|</i.test(rule.operator)
        ? texts.below
        : /greater|>/i.test(rule.operator)
          ? texts.above
          : texts.condition;

      let status: WatchStatus = 'unmet';
      let text = texts.unmet;
      let progress: RuleWatch['progress'] = null;
      if (open) {
        status = 'open';
        text = texts.open;
      } else if (state?.alertActive) {
        status = openAlerts ? 'resolved' : 'unknown';
        text = openAlerts ? texts.resolved : texts.unknown;
      } else if (elapsed != null) {
        status = 'counting';
        if (duration) {
          progress = { value: Math.min(elapsed, duration), max: duration };
          text = texts.progress(where, durationText(progress.value), durationText(duration));
        } else {
          text = texts.since(where, durationText(elapsed));
        }
      } else if (!state || state.insufficientData) {
        // O motor ainda não avaliou a regra, ou os dados não cobrem a janela dela.
        status = 'nodata';
        text = texts.noData;
      }

      const cooldown = state?.cooldownRemainingMinutes;
      return {
        rule,
        status,
        text,
        progress,
        cooldown: cooldown ? texts.cooldown(durationText(cooldown)) : null,
      };
    })
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
}
