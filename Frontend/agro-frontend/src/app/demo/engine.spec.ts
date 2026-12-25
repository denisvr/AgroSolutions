import { FieldData, Reading, emptyData, fieldStatus, ingest, ruleStates, series } from './engine';
import recorded from './recorded.json';

// A prova de que a imitação decide como o motor real. O JS tem milissegundos; a gravação, 100 ns.
const at = (iso: string | null) => (iso === null ? null : Date.parse(iso));
const text = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
const ms = (iso: string | null) => text(at(iso));

describe('demo engine, against what the real engine answered', () => {
  it.each(recorded.map((entry) => [entry.scenario, entry.crop, entry] as const))(
    '%s on %s',
    (_scenario, crop, entry) => {
      const field = emptyData();
      entry.readings.forEach(([measured, moisture, temperature, rain], i) => {
        const measuredAt = Date.parse(measured as string);
        const reading: Reading = {
          id: String(i),
          measuredAt,
          receivedAt: measuredAt,
          soilMoisturePercent: moisture as number,
          temperatureC: temperature as number,
          rainMm: rain as number,
        };
        ingest(field, reading, crop);
      });

      const alerts = [...field.alerts]
        .sort((a, b) => a.triggeredAt - b.triggeredAt)
        .map(({ type, severity, message, values, triggeredAt, resolvedAt }) => ({
          type,
          severity,
          message,
          triggeredAtUtc: text(triggeredAt),
          resolvedAtUtc: text(resolvedAt),
          values,
        }));
      expect(alerts).toEqual(
        entry.alerts.map((a) => ({
          ...a,
          triggeredAtUtc: ms(a.triggeredAtUtc),
          resolvedAtUtc: ms(a.resolvedAtUtc),
        })),
      );

      const byKey = <T extends { ruleKey: string }>(list: T[]) =>
        [...list].sort((a, b) => a.ruleKey.localeCompare(b.ruleKey));
      const rules = ruleStates(field).map((r) => ({
        ruleKey: r.ruleKey,
        alertActive: r.alertActive,
        windowStartUtc: r.windowStartUtc,
        lastTriggeredAtUtc: r.lastTriggeredAtUtc,
        insufficientData: r.insufficientData,
      }));
      expect(byKey(rules)).toEqual(
        byKey(entry.rules).map((r) => ({
          ...r,
          windowStartUtc: ms(r.windowStartUtc),
          lastTriggeredAtUtc: ms(r.lastTriggeredAtUtc),
        })),
      );

      const status = fieldStatus('field', field, crop, 0);
      expect({
        status: status.status,
        lastSoilMoisturePercent: status.lastSoilMoisturePercent,
        lastTemperatureC: status.lastTemperatureC,
        droughtLimitPercent: status.droughtLimitPercent,
      }).toEqual(entry.status);

      const { fromUtc, toUtc, bucketMinutes } = entry.series;
      const result = series('field', field.readings, at(fromUtc)!, at(toUtc)!, bucketMinutes);
      expect(result.points).toEqual(
        entry.series.points.map((p) => ({ ...p, bucketStartUtc: ms(p.bucketStartUtc) })),
      );
    },
  );
});

// O que a gravação não exercita: a interrupção de 6 h e o intervalo para repetir um alerta.
describe('demo engine, gap and repeat', () => {
  const HOUR = 3_600_000;
  const dry = (field: FieldData, hour: number) =>
    ingest(
      field,
      {
        id: String(hour),
        measuredAt: hour * HOUR,
        receivedAt: hour * HOUR,
        soilMoisturePercent: 20,
        temperatureC: 25,
        rainMm: 0,
      },
      'Soja',
    );
  const droughts = (field: FieldData) => field.alerts.filter((a) => a.ruleKey === 'DroughtV1');

  it('starts counting again after more than 6 hours without readings', () => {
    const field = emptyData();
    // Sete horas entre a 20a e a 27a: a condição recomeça na 27a.
    for (const hour of [0, 6, 12, 18, 20, 27, 33, 39, 45]) dry(field, hour);
    expect(droughts(field)).toEqual([]);

    dry(field, 51);
    expect(droughts(field)).toHaveLength(1);
  });

  it('opens a resolved alert again only after the duration of the rule', () => {
    const field = emptyData();
    for (let hour = 0; hour <= 24; hour += 6) dry(field, hour);
    droughts(field)[0].resolvedAt = 24 * HOUR;

    for (let hour = 30; hour <= 42; hour += 6) dry(field, hour);
    expect(droughts(field)).toHaveLength(1);

    dry(field, 48);
    expect(droughts(field)).toHaveLength(2);
  });
});
