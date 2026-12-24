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

  const rules = [
    rule('unmet', { type: 'Cold', operator: 'GreaterThan' }),
    rule('dry', { type: 'Drought' }),
    rule('solved', { type: 'Heat' }),
    rule('open', { type: 'Waterlogging' }),
    rule('now', { type: 'Rain', operator: 'GreaterOrEqual', durationMinutes: null }),
    rule('new', { type: 'NoRain' }),
    rule('off', { type: 'Wind', isEnabled: false }),
  ];
  const states = [
    state('unmet'),
    state('dry', { minutesInCondition: 540 }),
    state('solved', { alertActive: true, minutesInCondition: 3000, cooldownRemainingMinutes: 180 }),
    state('open', { alertActive: true, minutesInCondition: 3000 }),
    state('now', { minutesInCondition: 30 }),
  ];

  it('says what each enabled rule is seeing, the ones that need attention first', () => {
    const open = [{ type: 'Waterlogging', severity: 'Warning' }];
    const watched = watchRules(rules, states, open);

    expect(watched.map((w) => [w.rule.ruleKey, w.status, w.text])).toEqual([
      ['open', 'open', 'Alerta aberto'],
      ['solved', 'resolved', 'Alerta resolvido por você. A condição continua.'],
      ['dry', 'counting', 'abaixo do limite há 9 h de 24 h'],
      ['now', 'counting', 'acima do limite há 30 min'],
      ['new', 'nodata', 'Sem dados suficientes'],
      ['unmet', 'unmet', 'Condição não atendida'],
    ]);
    expect(watched.map((w) => w.progress)).toEqual([null, null, { value: 540, max: 1440 }, null, null, null]);
    expect(watched[1].cooldown).toBe('novo alerta só daqui a 3 h');
    expect(watched[2].cooldown).toBeNull();
  });

  it('does not say that a rule is not met while its window lacks data', () => {
    const [watched] = watchRules(
      [rule('norain', { type: 'NoRain' })],
      [state('norain', { insufficientData: true })],
      [],
    );

    expect([watched.status, watched.text]).toEqual(['nodata', 'Sem dados suficientes']);
  });

  it('reads the silence rule from its state and open alert, like the others', () => {
    const stale = rule('stale', {
      type: 'SensorStale',
      operator: 'GreaterOrEqual',
      durationMinutes: null,
    });
    const status = (states: RuleState[], open: { type: string; severity: string }[]) =>
      watchRules([stale], states, open)[0].status;

    expect(status([state('stale')], [])).toBe('unmet');
    expect(status([state('stale', { alertActive: true })], [])).toBe('resolved');
    expect(
      status(
        [state('stale', { alertActive: true })],
        [{ type: 'SensorStale', severity: 'Warning' }],
      ),
    ).toBe('open');
  });

  it('matches the open alert by type and severity', () => {
    const other = [{ type: 'Waterlogging', severity: 'Critical' }];

    expect(watchRules(rules, states, other).find((w) => w.rule.ruleKey === 'open')!.status).toBe(
      'resolved',
    );
  });

  it('claims neither open nor resolved while the open alerts are unknown', () => {
    const watched = watchRules(rules, states, null);

    expect(watched.map((w) => w.text).join(' ')).not.toMatch(/Alerta aberto|resolvido/);
    expect(watched.slice(0, 2).map((w) => w.status)).toEqual(['unknown', 'unknown']);
    expect(watched[0].text).toBe('Situação do alerta indisponível');
  });

  it('claims nothing about a field with no readings, which has no state', () => {
    const watched = watchRules(rules, [], []);

    expect(new Set(watched.map((w) => w.status))).toEqual(new Set(['nodata']));
  });
});
