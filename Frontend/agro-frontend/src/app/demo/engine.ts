// Imitação do motor de alertas (AlertEngineService, CropDroughtLimits e as consultas do Alerts),
// sem Angular. engine.spec.ts confere contra o que o motor real respondeu (recorded.json).
import type { components } from '../api/alerts';
import data from './data.json';
import seed from './rules.json';

type Schemas = components['schemas'];
type Rule = Schemas['RuleEngineRuleResponse'];

export const RULES: Rule[] = seed.rules;
export const CROP_LIMITS: Schemas['CropDroughtLimitsResponse'] = seed.cropLimits;

export interface Reading {
  id: string;
  measuredAt: number;
  receivedAt: number;
  soilMoisturePercent: number;
  temperatureC: number;
  rainMm: number;
}

export interface Alert {
  id: string;
  ruleKey: string;
  type: string;
  severity: string;
  message: string;
  values: Schemas['AlertValues'];
  triggeredAt: number;
  resolvedAt: number | null;
}

interface RuleState {
  alertActive: boolean;
  windowStartAt: number | null;
  lastMetAt: number | null;
  lastTriggeredAt: number | null;
  updatedAt: number;
}

interface FieldState {
  lastReadingAt: number | null;
  lastMeasuredAt: number | null;
  continuousSince: number;
  updatedAt: number;
  lastSoilMoisturePercent: number;
  lastTemperatureC: number;
  rules: Map<string, RuleState>;
}

/** O que o Alerts guarda de um talhão. */
export interface FieldData {
  readings: Reading[];
  alerts: Alert[];
  state: FieldState | null;
}

export const emptyData = (): FieldData => ({ readings: [], alerts: [], state: null });

const MINUTE = 60_000;
const MAX_GAP = 6 * 60 * MINUTE;

/** Duas casas, meio para longe do zero, como o decimal do C#. */
export const round2 = (v: number) => (Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-7)) / 100;

export const iso = (at: number) => new Date(at).toISOString();
const isoOrNull = (at: number | null) => (at === null ? null : iso(at));

/** A mesma comparação do CropDroughtLimits: sem acento, sem diferença de maiúsculas. */
const normalize = (crop: string) =>
  crop.trim().toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');

const ALIASES: Record<string, string> = { cana: 'cana-de-acucar', pasto: 'pastagem' };

function cropLimit(crop: string): number | null {
  const key = normalize(crop);
  const wanted = ALIASES[key] ?? key;
  return CROP_LIMITS.crops.find((c) => normalize(c.crop) === wanted)?.limitPercent ?? null;
}

const limitFor = (rule: Rule, crop: string) =>
  (rule.type === 'Drought' ? cropLimit(crop) : null) ?? rule.thresholdValue;

function metricValue(metric: string, reading: Reading): number {
  switch (metric) {
    case 'SoilMoisturePercent':
      return reading.soilMoisturePercent;
    case 'TemperatureC':
      return reading.temperatureC;
    case 'RainMm':
      return reading.rainMm;
    default:
      return 0;
  }
}

function compare(left: number, operator: string, right: number): boolean {
  switch (operator) {
    case 'LessThan':
      return left < right;
    case 'LessOrEqual':
      return left <= right;
    case 'GreaterThan':
      return left > right;
    case 'GreaterOrEqual':
      return left >= right;
    default:
      return false;
  }
}

/** Chuva medida em (from, to]. */
const sumRain = (readings: Reading[], from: number, to: number) =>
  round2(
    readings.reduce((sum, r) => (r.measuredAt > from && r.measuredAt <= to ? sum + r.rainMm : sum), 0),
  );

/** Acima do limite vale mesmo com falhas; abaixo, só com a janela inteira de dados. */
function evaluateTotal(
  rule: Rule,
  limit: number,
  total: number,
  continuousSince: number,
  from: number,
): boolean | null {
  const met = compare(total, rule.operator, limit);
  const lowerLimit = rule.operator === 'GreaterThan' || rule.operator === 'GreaterOrEqual';
  return met === lowerLimit || continuousSince <= from ? met : null;
}

function isWithinMargin(rule: Rule, value: number, limit: number): boolean {
  const margin = rule.clearMargin;
  if (margin == null || margin <= 0) return false;

  const upperLimit = rule.operator === 'LessThan' || rule.operator === 'LessOrEqual';
  return compare(value, rule.operator, round2(upperLimit ? limit + margin : limit - margin));
}

function evaluateDuration(
  rule: Rule,
  limit: number,
  ruleState: RuleState,
  continuousSince: number,
  reading: Reading,
): boolean | null {
  if (rule.durationMinutes == null || rule.durationMinutes <= 0) return null;

  const value = metricValue(rule.metric, reading);
  let met = compare(value, rule.operator, limit);
  let secondInRange = true;

  if (rule.kind === 'DualMetricDuration') {
    if (rule.secondaryMetric == null) return null;

    const second = metricValue(rule.secondaryMetric, reading);
    secondInRange =
      second >= (rule.secondaryMinValue ?? -Infinity) &&
      second <= (rule.secondaryMaxValue ?? Infinity);
    met &&= secondInRange;
  }

  if (!met) {
    // Dentro da folga, um alerta ativo nem fecha nem dispara de novo.
    if (ruleState.alertActive && secondInRange && isWithinMargin(rule, value, limit)) return null;

    ruleState.windowStartAt = null;
    return false;
  }

  if (ruleState.windowStartAt === null || ruleState.windowStartAt < continuousSince) {
    ruleState.windowStartAt = reading.measuredAt;
  }

  return reading.measuredAt - ruleState.windowStartAt >= rule.durationMinutes * MINUTE ? true : null;
}

const repeatInterval = (rule: Rule) =>
  (rule.cooldownMinutes ?? rule.durationMinutes ?? 0) * MINUTE;

const numberText = (v: number) => String(round2(v)).replace('.', ',');

function alertFor(rule: Rule, limit: number, crop: string, reading: Reading, value: number): Alert {
  const ownCrop = cropLimit(crop) === null ? null : crop.trim();
  const second = rule.secondaryMetric ? metricValue(rule.secondaryMetric, reading) : null;
  const dual = rule.kind === 'DualMetricDuration' && second !== null;
  const templates: Record<string, string> = data.templates;

  const message = (templates[rule.ruleKey] ?? '')
    .replace('{threshold}', numberText(limit))
    .replace('{hours}', numberText((rule.durationMinutes ?? 0) / 60))
    .replace('{minutes}', String(rule.durationMinutes ?? 0))
    .replace('{value}', numberText(value))
    .replace('{secondary}', second === null ? '' : numberText(second))
    .replace('{limitOrigin}', ownCrop ? data.limitCrop.replace('{crop}', ownCrop) : data.limitGeneral);

  return {
    id: crypto.randomUUID(),
    ruleKey: rule.ruleKey,
    type: rule.type,
    severity: rule.severity,
    message,
    values: {
      limit,
      measured: value,
      minutes: rule.kind === 'ThresholdInstantCooldown' ? null : (rule.durationMinutes ?? null),
      secondary: dual ? second : null,
      secondaryMin: dual ? (rule.secondaryMinValue ?? null) : null,
      secondaryMax: dual ? (rule.secondaryMaxValue ?? null) : null,
      crop: rule.type === 'Drought' ? ownCrop : null,
    },
    triggeredAt: reading.measuredAt,
    resolvedAt: null,
  };
}

const openAlert = (field: FieldData, ruleKey: string) =>
  field.alerts.find((a) => a.ruleKey === ruleKey && a.resolvedAt === null);

function applyRule(
  rule: Rule,
  field: FieldData,
  state: FieldState,
  reading: Reading,
  crop: string,
): void {
  const at = reading.measuredAt;
  let ruleState = state.rules.get(rule.ruleKey);
  if (!ruleState) {
    ruleState = {
      alertActive: false,
      windowStartAt: null,
      lastMetAt: null,
      lastTriggeredAt: null,
      updatedAt: at,
    };
    state.rules.set(rule.ruleKey, ruleState);
  }
  ruleState.updatedAt = at;

  let value = metricValue(rule.metric, reading);
  const limit = limitFor(rule, crop);
  // true: dispara; false: a condição acabou; null: ainda não dá para concluir.
  let met: boolean | null;

  if (rule.kind === 'ThresholdInstantCooldown') {
    met = compare(value, rule.operator, limit);
  } else if (rule.kind === 'ThresholdDuration' || rule.kind === 'DualMetricDuration') {
    met = evaluateDuration(rule, limit, ruleState, state.continuousSince, reading);
  } else if (rule.kind === 'WindowSumThreshold' && (rule.durationMinutes ?? 0) > 0) {
    const from = at - rule.durationMinutes! * MINUTE;
    // A leitura atual ainda não está na lista.
    value = round2(reading.rainMm + sumRain(field.readings, from, at));
    met = evaluateTotal(rule, limit, value, state.continuousSince, from);
  } else {
    return;
  }

  if (met === true) {
    ruleState.lastMetAt = at;

    if (openAlert(field, rule.ruleKey)) {
      ruleState.alertActive = true;
      return;
    }

    // alertActive sem alerta aberto: o usuário resolveu e a condição continua.
    if (
      ruleState.alertActive &&
      ruleState.lastTriggeredAt !== null &&
      at - ruleState.lastTriggeredAt < repeatInterval(rule)
    ) {
      return;
    }

    field.alerts.push(alertFor(rule, limit, crop, reading, value));
    ruleState.alertActive = true;
    ruleState.lastTriggeredAt = at;
  } else if (met === false) {
    const cooldown = (rule.cooldownMinutes ?? 0) * MINUTE;
    if (!ruleState.alertActive) return;
    if (ruleState.lastMetAt !== null && at - ruleState.lastMetAt < cooldown) return;

    ruleState.alertActive = false;
    const alert = openAlert(field, rule.ruleKey);
    if (alert) alert.resolvedAt = at;
  }
}

/** O ProcessAsync do motor: guarda a leitura e avalia as regras no tempo da medição. */
export function ingest(field: FieldData, reading: Reading, crop: string): void {
  const at = reading.measuredAt;
  const state = (field.state ??= {
    lastReadingAt: null,
    lastMeasuredAt: null,
    continuousSince: at,
    updatedAt: reading.receivedAt,
    lastSoilMoisturePercent: reading.soilMoisturePercent,
    lastTemperatureC: reading.temperatureC,
    rules: new Map(),
  });

  if (state.lastReadingAt === null || reading.receivedAt > state.lastReadingAt) {
    state.lastReadingAt = reading.receivedAt;
  }

  // Uma leitura atrasada entra só no histórico.
  if (state.lastMeasuredAt === null || at >= state.lastMeasuredAt) {
    if (state.lastMeasuredAt === null || at - state.lastMeasuredAt > MAX_GAP) {
      state.continuousSince = at;
    }

    state.lastMeasuredAt = at;
    state.lastSoilMoisturePercent = reading.soilMoisturePercent;
    state.lastTemperatureC = reading.temperatureC;
    state.updatedAt = reading.receivedAt;

    // Silence não é avaliada: na demonstração nenhum talhão emudece.
    for (const rule of RULES) {
      if (rule.isEnabled && rule.kind !== 'Silence') applyRule(rule, field, state, reading, crop);
    }
  }

  field.readings.push(reading);
}

export function fieldStatus(
  fieldId: string,
  field: FieldData,
  crop: string,
  now: number,
): Schemas['FieldStatusResponse'] {
  const active = field.alerts
    .filter((a) => a.resolvedAt === null)
    .sort((a, b) => b.triggeredAt - a.triggeredAt);
  const has = (severity: string) => active.some((a) => a.severity === severity);
  const drought = RULES.find((r) => r.isEnabled && r.type === 'Drought');
  const state = field.state;

  return {
    fieldId,
    status: !active.length
      ? 'Normal'
      : has('Critical')
        ? 'Critical'
        : has('Warning')
          ? 'Warning'
          : 'Info',
    lastSoilMoisturePercent: state?.lastSoilMoisturePercent ?? null,
    lastReadingAtUtc: isoOrNull(state?.lastReadingAt ?? null),
    updatedAtUtc: iso(state?.updatedAt ?? now),
    activeAlerts: active.map((a) => ({
      id: a.id,
      type: a.type,
      severity: a.severity,
      message: a.message,
      triggeredAtUtc: iso(a.triggeredAt),
      values: { ...a.values },
    })),
    droughtLimitPercent: drought ? limitFor(drought, crop) : null,
    lastTemperatureC: state?.lastTemperatureC ?? null,
  };
}

export function ruleStates(field: FieldData): Schemas['RuleStateResponse'][] {
  const state = field.state;
  if (!state) return [];

  // Os tempos das regras são contados pela medição mais recente, não pelo relógio.
  const now = state.lastMeasuredAt;
  const result: Schemas['RuleStateResponse'][] = [];

  for (const [ruleKey, rs] of state.rules) {
    const rule = RULES.find((r) => r.ruleKey === ruleKey)!;

    let cooldownRemaining: number | null = null;
    if (rs.alertActive && !openAlert(field, ruleKey) && now !== null && rs.lastTriggeredAt !== null) {
      const remaining = repeatInterval(rule) - (now - rs.lastTriggeredAt);
      if (remaining > 0) cooldownRemaining = remaining / MINUTE;
    }

    let insufficientData = false;
    if (rule.kind === 'WindowSumThreshold' && (rule.durationMinutes ?? 0) > 0 && now !== null) {
      const from = now - rule.durationMinutes! * MINUTE;
      const total = sumRain(field.readings, from, now);
      insufficientData =
        evaluateTotal(rule, rule.thresholdValue, total, state.continuousSince, from) === null;
    }

    result.push({
      ruleKey,
      ruleName: rule.name,
      alertActive: rs.alertActive,
      windowStartUtc: isoOrNull(rs.windowStartAt),
      lastTriggeredAtUtc: isoOrNull(rs.lastTriggeredAt),
      updatedAtUtc: iso(rs.updatedAt),
      minutesInCondition:
        now !== null && rs.windowStartAt !== null ? (now - rs.windowStartAt) / MINUTE : null,
      cooldownRemainingMinutes: cooldownRemaining,
      insufficientData,
    });
  }

  const silence = RULES.find((r) => r.isEnabled && r.kind === 'Silence');
  if (silence) {
    result.push({
      ruleKey: silence.ruleKey,
      ruleName: silence.name,
      alertActive: false,
      windowStartUtc: null,
      lastTriggeredAtUtc: null,
      updatedAtUtc: iso(state.updatedAt),
      minutesInCondition: null,
      cooldownRemainingMinutes: null,
      insufficientData: false,
    });
  }

  return result;
}

/** O GetSeriesAsync: blocos contados a partir da época Unix, com médias e chuva somada. */
export function series(
  fieldId: string,
  readings: Reading[],
  from: number,
  to: number,
  bucketMinutes: number,
): Schemas['SensorSeriesResponse'] {
  bucketMinutes = bucketMinutes <= 0 ? 15 : Math.min(bucketMinutes, 240);
  const size = bucketMinutes * MINUTE;
  // Somas em centésimos inteiros, para as médias não acumularem erro.
  const buckets = new Map<number, { moisture: number; temperature: number; rain: number; count: number }>();

  for (const r of readings) {
    if (r.measuredAt < from || r.measuredAt > to) continue;

    const start = Math.floor(r.measuredAt / size) * size;
    const bucket = buckets.get(start) ?? { moisture: 0, temperature: 0, rain: 0, count: 0 };
    bucket.moisture += Math.round(r.soilMoisturePercent * 100);
    bucket.temperature += Math.round(r.temperatureC * 100);
    bucket.rain += Math.round(r.rainMm * 100);
    bucket.count++;
    buckets.set(start, bucket);
  }

  return {
    fieldId,
    fromUtc: iso(from),
    toUtc: iso(to),
    bucketMinutes,
    points: [...buckets]
      .sort(([a], [b]) => a - b)
      .map(([start, b]) => ({
        bucketStartUtc: iso(start),
        avgSoilMoisturePercent: b.moisture / (100 * b.count),
        avgTemperatureC: b.temperature / (100 * b.count),
        sumRainMm: b.rain / 100,
        count: b.count,
      })),
  };
}
