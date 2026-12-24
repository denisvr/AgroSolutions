import { RuleEngineRule } from '../features/rule-engine/api/rule-engine.models';
import { describeClosing, describeRule } from './rule-text';

const rule = (over: Partial<RuleEngineRule>): RuleEngineRule => ({
  id: 'r',
  ruleKey: 'K',
  name: 'Nome da regra',
  kind: 'ThresholdDuration',
  metric: 'SoilMoisturePercent',
  operator: 'LessThan',
  thresholdValue: 30,
  isEnabled: true,
  type: 'Outro',
  severity: 'Warning',
  ...over,
});

// As 9 regras do RulesSeeder.
const SEEDED: [string, Partial<RuleEngineRule>, string, string][] = [
  [
    'drought',
    { type: 'Drought', durationMinutes: 1440, clearMargin: 5 },
    'Umidade do solo abaixo do limite da cultura por 24 h',
    'Fecha quando a umidade chega a 5 pontos acima do limite.',
  ],
  [
    'waterlogging',
    { operator: 'GreaterThan', thresholdValue: 80, durationMinutes: 720, clearMargin: 5 },
    'Umidade do solo acima de 80% por 12 h',
    'Fecha quando a umidade cai para 75% ou menos.',
  ],
  [
    'heat',
    {
      metric: 'TemperatureC',
      operator: 'GreaterOrEqual',
      thresholdValue: 35,
      durationMinutes: 120,
      clearMargin: 1,
    },
    'Temperatura a partir de 35 °C por 2 h',
    'Fecha quando a temperatura fica abaixo de 34 °C.',
  ],
  [
    'cold',
    {
      metric: 'TemperatureC',
      operator: 'LessOrEqual',
      thresholdValue: 5,
      durationMinutes: 60,
      clearMargin: 1,
    },
    'Temperatura até 5 °C por 1 h',
    'Fecha quando a temperatura passa de 6 °C.',
  ],
  [
    'heavy rain',
    {
      kind: 'ThresholdInstantCooldown',
      metric: 'RainMm',
      operator: 'GreaterOrEqual',
      thresholdValue: 20,
      cooldownMinutes: 1440,
    },
    'Chuva a partir de 20 mm em uma única leitura',
    'Fecha na primeira leitura sem essa condição, 24 h depois da última vez em que ela valeu.',
  ],
  [
    'extreme rain',
    {
      kind: 'WindowSumThreshold',
      metric: 'RainMm',
      operator: 'GreaterOrEqual',
      thresholdValue: 50,
      durationMinutes: 60,
      cooldownMinutes: 1440,
    },
    'Chuva somada a partir de 50 mm em 1 h',
    'Fecha na primeira leitura sem essa condição, 24 h depois da última vez em que ela valeu.',
  ],
  [
    'no rain',
    { kind: 'WindowSumThreshold', metric: 'RainMm', thresholdValue: 1, durationMinutes: 10080 },
    'Chuva somada abaixo de 1 mm em 7 dias',
    'Fecha quando a chuva somada em 7 dias chega a 1 mm.',
  ],
  [
    'disease',
    {
      kind: 'DualMetricDuration',
      operator: 'GreaterOrEqual',
      thresholdValue: 70,
      durationMinutes: 720,
      clearMargin: 5,
      secondaryMetric: 'TemperatureC',
      secondaryMinValue: 20,
      secondaryMaxValue: 32,
    },
    'Umidade do solo a partir de 70% com temperatura entre 20 e 32 °C por 12 h',
    'Fecha quando a umidade fica abaixo de 65% ou a temperatura sai da faixa de 20 a 32 °C.',
  ],
  [
    'silent sensor',
    {
      kind: 'Silence',
      metric: 'HoursSinceLastReading',
      operator: 'GreaterOrEqual',
      thresholdValue: 24,
    },
    'Nenhuma leitura recebida por 24 h',
    'Fecha quando o sensor volta a enviar leituras.',
  ],
];

describe('rule text', () => {
  it.each(SEEDED)('describes the seeded %s rule and when it closes', (_, over, what, closing) => {
    expect(describeRule(rule(over))).toBe(what);
    expect(describeClosing(rule(over))).toBe(closing);
  });

  it.each([{ kind: 'Novo' }, { metric: 'Vento' }, { operator: 'Equal' }])(
    'falls back to the name of the rule for %o',
    (over) => {
      expect(describeRule(rule({ ...over, durationMinutes: 60 }))).toBe('Nome da regra');
      expect(describeClosing(rule({ ...over, durationMinutes: 60 }))).toBeNull();
    },
  );
});
