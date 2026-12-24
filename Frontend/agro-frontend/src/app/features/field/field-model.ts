import { formatDate } from '@angular/common';
import { locale, t } from '../../i18n/i18n';
import { numberText } from '../../shared/field-state';
import { SensorSeriesPoint } from '../sensor/api/sensor.models';

// Regras de período e de série da tela do talhão, sem Angular.
// Os intervalos seguem o relógio local de quem olha a tela.

export type Range = '24h' | '7d' | '30d';

const range = (value: Range) => ({
  value,
  get label() {
    return t().field.ranges[value].label;
  },
  get period() {
    return t().field.ranges[value].period;
  },
});

export const RANGES = [range('24h'), range('7d'), range('30d')];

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
    // Lidos na hora, para acompanhar o idioma.
    get labels() {
      return starts.map((s) =>
        range === '24h'
          ? formatDate(s, t().formats.hour, locale())
          : t().formats.dayMonth(pad(s.getDate()), pad(s.getMonth() + 1)),
      );
    },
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

/** Menor, maior e média dos intervalos com leituras; nulo sem nenhum. */
export function stats(values: (number | null)[]) {
  const present = values.filter((v) => v !== null);
  return present.length
    ? { min: Math.min(...present), max: Math.max(...present), mean: total(present)! / present.length }
    : null;
}

/** O intervalo de maior valor (o primeiro, se houver empate); nulo sem leituras. */
export function peak(values: (number | null)[]) {
  const value = stats(values)?.max;
  return value === undefined ? null : { value, index: values.indexOf(value) };
}

/** Resumo em texto de um gráfico de linha, para quem não o vê. */
export function describeLine(
  name: string,
  series: Series,
  values: (number | null)[],
  text: (value: number) => string,
) {
  const present = values.filter((v) => v !== null);
  return t().field.lineSummary(
    name,
    periodOf(series.range),
    text(Math.min(...present)),
    text(Math.max(...present)),
    text(present.at(-1)!),
  );
}

export function describeRain(series: Series) {
  return t().field.rainSummary(periodOf(series.range), `${numberText(total(series.rain) ?? 0)} mm`);
}

function periodOf(range: Range) {
  return RANGES.find((r) => r.value === range)!.period;
}
