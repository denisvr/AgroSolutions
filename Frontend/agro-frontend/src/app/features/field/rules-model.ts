import { RuleEngineRule, RuleState } from '../rule-engine/api/rule-engine.models';

// O que o motor está vendo no talhão, para cada regra. Sem Angular.

export interface RuleWatch {
  rule: RuleEngineRule;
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

export function watchRules(rules: RuleEngineRule[], states: RuleState[]): RuleWatch[] {
  return rules
    .filter((rule) => rule.isEnabled)
    .map((rule) => {
      const state = states.find((s) => s.ruleKey === rule.ruleKey);
      const elapsed = state?.minutesInCondition;
      const duration = rule.durationMinutes;
      const counting = !state?.alertActive && elapsed != null && !!duration;
      const where = /less|</i.test(rule.operator)
        ? 'abaixo do limite'
        : /greater|>/i.test(rule.operator)
          ? 'acima do limite'
          : 'na condição';

      let text = 'Condição não atendida';
      if (state?.alertActive) text = 'Alerta aberto';
      else if (counting) {
        text = `${where} há ${durationText(Math.min(elapsed, duration))} de ${durationText(duration)}`;
      } else if (elapsed != null) text = `${where} há ${durationText(elapsed)}`;

      const cooldown = state?.cooldownRemainingMinutes;
      return {
        rule,
        text,
        progress: counting ? { value: Math.min(elapsed, duration), max: duration } : null,
        cooldown: cooldown ? `novo alerta só daqui a ${durationText(cooldown)}` : null,
      };
    });
}
