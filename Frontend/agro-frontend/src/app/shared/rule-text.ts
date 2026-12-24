import { RuleEngineRule } from '../features/rule-engine/api/rule-engine.models';
import { numberText } from './field-state';

// As regras do motor em frases, na tela de regras e na tela do talhão. Sem Angular.

const METRICS: Record<string, { subject: string; name: string; unit: string }> = {
  SoilMoisturePercent: { subject: 'Umidade do solo', name: 'a umidade', unit: '%' },
  TemperatureC: { subject: 'Temperatura', name: 'a temperatura', unit: ' °C' },
  RainMm: { subject: 'Chuva', name: 'a chuva', unit: ' mm' },
};

const OPERATORS: Record<string, (value: string) => string> = {
  LessThan: (v) => `abaixo de ${v}`,
  LessOrEqual: (v) => `até ${v}`,
  GreaterThan: (v) => `acima de ${v}`,
  GreaterOrEqual: (v) => `a partir de ${v}`,
};

const DURATION_KINDS = ['ThresholdDuration', 'DualMetricDuration'];

function timeText(minutes: number): string {
  if (minutes >= 2880 && minutes % 1440 === 0) return `${numberText(minutes / 1440)} dias`;
  return minutes % 60 === 0 ? `${numberText(minutes / 60)} h` : `${numberText(minutes)} min`;
}

/** O que dispara a regra. Para um tipo ou medida que a tela não conhece, o nome que veio da API. */
export function describeRule(rule: RuleEngineRule): string {
  const metric = METRICS[rule.metric];
  const operator = OPERATORS[rule.operator];
  if (!metric || !operator) return rule.name;

  const amount = (value: number) => `${numberText(value)}${metric.unit}`;
  const limit = amount(rule.thresholdValue);
  // Na seca, o motor troca o limite da regra pelo da cultura do talhão.
  const condition =
    rule.type === 'Drought' && rule.operator === 'LessThan'
      ? 'abaixo do limite da cultura'
      : operator(limit);
  const duration = rule.durationMinutes;

  switch (rule.kind) {
    case 'ThresholdDuration':
      return duration ? `${metric.subject} ${condition} por ${timeText(duration)}` : rule.name;

    case 'DualMetricDuration': {
      const second = METRICS[rule.secondaryMetric ?? ''];
      const { secondaryMinValue: min, secondaryMaxValue: max } = rule;
      if (!duration || !second || min == null || max == null) return rule.name;
      const range = `${numberText(min)} e ${numberText(max)}${second.unit}`;
      return `${metric.subject} ${condition} com ${second.subject.toLowerCase()} entre ${range} por ${timeText(duration)}`;
    }

    case 'ThresholdInstantCooldown':
      return `${metric.subject} ${condition} em uma única leitura`;

    case 'WindowSumThreshold':
      // Só a chuva é somada pelo motor.
      return duration && rule.metric === 'RainMm'
        ? `Chuva somada ${condition} em ${timeText(duration)}`
        : rule.name;

    default:
      return rule.name;
  }
}

/** Quando o motor fecha o alerta sozinho. Nulo para o que a tela não conhece. */
export function describeClosing(rule: RuleEngineRule): string | null {
  const metric = METRICS[rule.metric];
  if (!metric || !OPERATORS[rule.operator] || describeRule(rule) === rule.name) return null;

  const amount = (value: number) => `${numberText(value)}${metric.unit}`;
  const limit = rule.thresholdValue;
  const cooldown = rule.cooldownMinutes ?? 0;

  if (DURATION_KINDS.includes(rule.kind)) {
    // Regra com intervalo e duração não existe hoje; sem frase, para não prometer o que não vale.
    if (cooldown) return null;

    const margin = Math.max(rule.clearMargin ?? 0, 0);
    if (rule.type === 'Drought' && rule.operator === 'LessThan') {
      return margin
        ? `Fecha quando a umidade chega a ${numberText(margin)} pontos acima do limite.`
        : 'Fecha quando a umidade volta ao limite da cultura.';
    }

    const lower = rule.operator === 'LessThan' || rule.operator === 'LessOrEqual';
    const end = lower ? limit + margin : limit - margin;
    const reached = {
      LessThan: `chega a ${amount(end)} ou mais`,
      LessOrEqual: `passa de ${amount(end)}`,
      GreaterThan: `cai para ${amount(end)} ou menos`,
      GreaterOrEqual: `fica abaixo de ${amount(end)}`,
    }[rule.operator]!;
    const sentence = `Fecha quando ${metric.name} ${reached}`;
    if (rule.kind !== 'DualMetricDuration') return `${sentence}.`;

    const second = METRICS[rule.secondaryMetric!];
    const range = `${numberText(rule.secondaryMinValue!)} a ${numberText(rule.secondaryMaxValue!)}${second.unit}`;
    return `${sentence} ou ${second.name} sai da faixa de ${range}.`;
  }

  // Chuva: o intervalo conta desde a última vez em que a condição valeu.
  if (cooldown) {
    return `Fecha na primeira leitura sem essa condição, ${timeText(cooldown)} depois da última vez em que ela valeu.`;
  }

  if (rule.kind === 'WindowSumThreshold' && rule.operator === 'LessThan') {
    return `Fecha quando a chuva somada em ${timeText(rule.durationMinutes!)} chega a ${amount(limit)}.`;
  }

  return 'Fecha na primeira leitura sem essa condição.';
}
