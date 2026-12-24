import { RuleEngineRule, RuleState } from '../rule-engine/api/rule-engine.models';
import { durationText, watchRules } from './rules-model';

const rule = (ruleKey: string, over: object = {}) =>
  ({
    ruleKey,
    operator: 'LessThan',
    durationMinutes: 1440,
    isEnabled: true,
    severity: 'Warning',
    ...over,
  }) as RuleEngineRule;
const state = (ruleKey: string, over: object = {}) =>
  ({ ruleKey, alertActive: false, ...over }) as RuleState;

describe('rules model', () => {
  it('writes durations', () => {
    expect([durationText(0), durationText(45), durationText(180), durationText(200)]).toEqual([
      '0 min',
      '45 min',
      '3 h',
      '3 h 20 min',
    ]);
  });

  it('says what each enabled rule is seeing', () => {
    const watched = watchRules(
      [
        rule('dry'),
        rule('open'),
        rule('quiet', { operator: 'GreaterThan' }),
        rule('now', { operator: 'GreaterOrEqual', durationMinutes: null }),
        rule('off', { isEnabled: false }),
      ],
      [
        state('dry', { minutesInCondition: 540 }),
        state('open', { alertActive: true, minutesInCondition: 3000, cooldownRemainingMinutes: 180 }),
        state('now', { minutesInCondition: 30 }),
      ],
    );

    expect(watched.map((w) => w.text)).toEqual([
      'abaixo do limite há 9 h de 24 h',
      'Alerta aberto',
      'Condição não atendida',
      'acima do limite há 30 min',
    ]);
    expect(watched.map((w) => w.progress)).toEqual([{ value: 540, max: 1440 }, null, null, null]);
    expect(watched[1].cooldown).toBe('novo alerta só daqui a 3 h');
    expect(watched[0].cooldown).toBeNull();
  });
});
