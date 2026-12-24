import { RuleEngineRule } from '../features/rule-engine/api/rule-engine.models';
import { language, t } from '../i18n/i18n';
import { numberText, percentText } from './field-state';

// As regras do motor em frases, na tela de regras e na tela do talhão. Sem Angular.

type Metric = keyof ReturnType<typeof t>['rules']['metrics'];
type Operator = keyof ReturnType<typeof t>['rules']['conditions'];

const UNITS: Record<Metric, (value: number) => string> = {
  SoilMoisturePercent: percentText,
  TemperatureC: (value) => `${numberText(value)} °C`,
  RainMm: (value) => `${numberText(value)} mm`,
};

const isMetric = (name: string): name is Metric => Object.hasOwn(UNITS, name);
const isOperator = (name: string): name is Operator =>
  Object.hasOwn(t().rules.conditions, name);

const DURATION_KINDS = ['ThresholdDuration', 'DualMetricDuration'];

function timeText(minutes: number): string {
  if (minutes >= 2880 && minutes % 1440 === 0) return t().time.days(numberText(minutes / 1440));
  return minutes % 60 === 0 ? `${numberText(minutes / 60)} h` : `${numberText(minutes)} min`;
}

/** O nome que veio da API é em português: nos outros idiomas, só a chave da regra. */
const unknownRule = (rule: RuleEngineRule) => (language() === 'pt' ? rule.name : rule.ruleKey);

/** O que dispara a regra. Para um tipo ou medida que a tela não conhece, o nome ou a chave. */
export function describeRule(rule: RuleEngineRule): string {
  const texts = t().rules;
  const unknown = unknownRule(rule);
  // Falta de leituras: não há medida, o limite é o tempo em horas.
  if (rule.kind === 'Silence') return texts.silence(timeText(rule.thresholdValue * 60));

  const { metric, operator } = rule;
  if (!isMetric(metric) || !isOperator(operator)) return unknown;

  const subject = texts.metrics[metric].subject;
  // Na seca, o motor troca o limite da regra pelo da cultura do talhão.
  const condition =
    rule.type === 'Drought' && operator === 'LessThan'
      ? texts.belowCropLimit
      : texts.conditions[operator](UNITS[metric](rule.thresholdValue));
  const duration = rule.durationMinutes;

  switch (rule.kind) {
    case 'ThresholdDuration':
      return duration ? texts.during(subject, condition, timeText(duration)) : unknown;

    case 'DualMetricDuration': {
      const second = rule.secondaryMetric ?? '';
      const { secondaryMinValue: min, secondaryMaxValue: max } = rule;
      if (!duration || !isMetric(second) || min == null || max == null) return unknown;
      return texts.dual(
        subject,
        condition,
        texts.metrics[second].companion,
        numberText(min),
        UNITS[second](max),
        timeText(duration),
      );
    }

    case 'ThresholdInstantCooldown':
      return texts.single(subject, condition);

    case 'WindowSumThreshold':
      // Só a chuva é somada pelo motor.
      return duration && metric === 'RainMm'
        ? texts.rainSum(condition, timeText(duration))
        : unknown;

    default:
      return unknown;
  }
}

/** Quando o motor fecha o alerta sozinho. Nulo para o que a tela não conhece. */
export function describeClosing(rule: RuleEngineRule): string | null {
  const texts = t().rules;
  if (rule.kind === 'Silence') return texts.closesOnReading;

  const { metric, operator } = rule;
  if (!isMetric(metric) || !isOperator(operator) || describeRule(rule) === unknownRule(rule)) {
    return null;
  }

  const amount = UNITS[metric];
  const limit = rule.thresholdValue;
  const cooldown = rule.cooldownMinutes ?? 0;

  if (DURATION_KINDS.includes(rule.kind)) {
    // Regra com intervalo e duração não existe hoje; sem frase, para não prometer o que não vale.
    if (cooldown) return null;

    const margin = Math.max(rule.clearMargin ?? 0, 0);
    if (rule.type === 'Drought' && operator === 'LessThan') {
      return margin ? texts.closesAtMargin(numberText(margin)) : texts.closesAtCropLimit;
    }

    const lower = operator === 'LessThan' || operator === 'LessOrEqual';
    const end = lower ? limit + margin : limit - margin;
    const sentence = texts.closes(texts.metrics[metric].name, texts.reached[operator](amount(end)));
    if (rule.kind !== 'DualMetricDuration') return `${sentence}.`;

    const second = rule.secondaryMetric as Metric;
    return `${texts.orLeaves(
      sentence,
      texts.metrics[second].name,
      numberText(rule.secondaryMinValue!),
      UNITS[second](rule.secondaryMaxValue!),
    )}.`;
  }

  // Chuva: o intervalo conta desde a última vez em que a condição valeu.
  if (cooldown) return texts.closesAfter(timeText(cooldown));

  if (rule.kind === 'WindowSumThreshold' && operator === 'LessThan') {
    return texts.closesRainSum(timeText(rule.durationMinutes!), amount(limit));
  }

  return texts.closesFirst;
}
