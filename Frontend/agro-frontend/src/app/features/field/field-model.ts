import { numberText } from '../../shared/field-state';
import { SensorSeriesPoint } from '../sensor/api/sensor.models';

// Regras de período e de série da tela do talhão, sem Angular.
// Os intervalos seguem o relógio local de quem olha a tela.

export type Range = '24h' | '7d' | '30d';

export const RANGES: { value: Range; label: string; period: string }[] = [
  { value: '24h', label: '24 horas', period: 'nas últimas 24 horas' },
  { value: '7d', label: '7 dias', period: 'nos últimos 7 dias' },
  { value: '30d', label: '30 dias', period: 'nos últimos 30 dias' },
];

/** Leituras simuladas que cobrem cada período. */
export const BURSTS: Record<Range, { count: number; stepSeconds: number }> = {
  '24h': { count: 49, stepSeconds: 1800 },
  '7d': { count: 169, stepSeconds: 3600 },
  '30d': { count: 241, stepSeconds: 10800 },
};

export interface Series {
  range: Range;
  labels: string[];
  /** Nulo: intervalo sem leituras. Nunca zero. */
  moisture: (number | null)[];
  temperature: (number | null)[];
  rain: (number | null)[];
  hasReadings: boolean;
}

export function parseRange(value: string | null): Range {
  return RANGES.some((r) => r.value === value) ? (value as Range) : '7d';
}

/** 24 horas terminando na hora atual, ou 7/30 dias do calendário local terminando hoje. */
export function slotStarts(range: Range, now: Date): Date[] {
  if (range === '24h') {
    // Subtrair do instante: setMinutes pularia na hora repetida do fim do horário de verão.
    const past = now.getMinutes() * 60_000 + now.getSeconds() * 1000 + now.getMilliseconds();
    const hour = new Date(now.getTime() - past);
    return Array.from({ length: 24 }, (_, i) => new Date(hour.getTime() - (23 - i) * 3_600_000));
  }

  const days = range === '7d' ? 7 : 30;
  return Array.from(
    { length: days },
    (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i)),
  );
}

/** Junta os pontos do servidor nos intervalos da tela: médias ponderadas e chuva somada. */
export function buildSeries(range: Range, now: Date, points: SensorSeriesPoint[]): Series {
  const starts = slotStarts(range, now);
  const slots = starts.map(() => ({ count: 0, moisture: 0, temperature: 0, rain: 0 }));

  for (const point of points) {
    const at = Date.parse(point.bucketStartUtc);
    // O último intervalo que começou antes do ponto.
    const slot = slots[starts.filter((start) => start.getTime() <= at).length - 1];
    if (!slot) continue;

    slot.count += point.count;
    slot.moisture += point.avgSoilMoisturePercent * point.count;
    slot.temperature += point.avgTemperatureC * point.count;
    slot.rain += point.sumRainMm;
  }

  const values = (pick: (slot: (typeof slots)[number]) => number) =>
    slots.map((slot) => (slot.count ? pick(slot) : null));
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    range,
    labels: starts.map((s) =>
      range === '24h' ? `${pad(s.getHours())}:00` : `${pad(s.getDate())}/${pad(s.getMonth() + 1)}`,
    ),
    moisture: values((s) => s.moisture / s.count),
    temperature: values((s) => s.temperature / s.count),
    rain: values((s) => s.rain),
    hasReadings: slots.some((s) => s.count > 0),
  };
}

export function total(values: (number | null)[]): number | null {
  const present = values.filter((v) => v !== null);
  return present.length ? present.reduce((sum, v) => sum + v, 0) : null;
}

/** Resumo em texto de um gráfico de linha, para quem não o vê. */
export function describeLine(name: string, series: Series, values: (number | null)[], unit: string) {
  const present = values.filter((v) => v !== null);
  const text = (v: number) => `${numberText(v)}${unit}`;
  return (
    `${name} ${periodOf(series.range)}: de ${text(Math.min(...present))} ` +
    `a ${text(Math.max(...present))}, último valor ${text(present.at(-1)!)}.`
  );
}

export function describeRain(series: Series) {
  return `Chuva ${periodOf(series.range)}: total de ${numberText(total(series.rain) ?? 0)} mm.`;
}

function periodOf(range: Range) {
  return RANGES.find((r) => r.value === range)!.period;
}
