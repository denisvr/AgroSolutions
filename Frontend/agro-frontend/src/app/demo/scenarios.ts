// Os mesmos cenários e fórmulas do SensorSimulatorService.GenerateBurstAsync.
import { round2 } from './engine';

export interface Sample {
  measuredAt: number;
  soilMoisturePercent: number;
  temperatureC: number;
  rainMm: number;
}

const DAY = 24 * 60 * 60_000;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

export function burst(
  scenario: string,
  count: number,
  stepSeconds: number,
  now: number,
  random: () => number = Math.random,
): Sample[] {
  scenario = scenario.trim().toLowerCase();
  const step = stepSeconds * 1000;
  const start = now - step * (count - 1);
  const noise = (min: number, max: number) => min + (max - min) * random();
  const baseMoisture = scenario === 'drought' ? 28 : scenario === 'waterlogging' ? 85 : 65;
  const baseTemp = scenario === 'heat' ? 36 : scenario === 'cold' ? 4 : 26;
  const stormEvery = Math.max(1, Math.floor((3 * DAY) / step));

  const values = (i: number): [number, number, number] => {
    switch (scenario) {
      case 'drought':
        return [
          clamp(baseMoisture + noise(-2, 2), 5, 29.5),
          clamp(baseTemp + noise(-1, 1), 20, 40),
          0,
        ];
      case 'waterlogging':
        return [
          clamp(baseMoisture + noise(-2, 2), 75, 95),
          clamp(baseTemp + noise(-1, 1), 20, 35),
          clamp(noise(0, 3), 0, 10),
        ];
      case 'heat':
        return [
          clamp(baseMoisture + noise(-2, 2), 40, 70),
          clamp(baseTemp + noise(-0.5, 1.5), 34, 40),
          clamp(noise(0, 2), 0, 5),
        ];
      // Uma tempestade a cada 3 dias, a última agora, para o alerta estar aberto.
      case 'heavyrain':
        return [
          clamp(baseMoisture + noise(-2, 2), 50, 90),
          clamp(baseTemp + noise(-1, 1), 20, 35),
          (count - 1 - i) % stormEvery === 0 ? 55 + noise(0, 20) : clamp(noise(0, 0.5), 0, 0.5),
        ];
      case 'disease':
        return [
          clamp(80 + noise(-3, 3), 70.1, 95),
          clamp(26 + noise(-2, 2), 20, 32),
          clamp(noise(0, 2), 0, 5),
        ];
      case 'norain':
        return [
          clamp(baseMoisture + noise(-3, 3), 40, 70),
          clamp(26 + noise(-2, 2), 20, 35),
          0,
        ];
      default:
        return [
          clamp(baseMoisture + noise(-4, 4), 20, 90),
          clamp(baseTemp + noise(-3, 3), 5, 40),
          clamp(noise(0, 0.5), 0, 0.5),
        ];
    }
  };

  return Array.from({ length: count }, (_, i) => {
    const [moisture, temperature, rain] = values(i);
    return {
      measuredAt: start + step * i,
      soilMoisturePercent: round2(moisture),
      temperatureC: round2(temperature),
      rainMm: round2(rain),
    };
  });
}
