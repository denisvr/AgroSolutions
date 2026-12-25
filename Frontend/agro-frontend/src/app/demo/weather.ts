// Previsão inventada: a mesma para o mesmo talhão no mesmo dia.
import type { components } from '../api/farm';

type Forecast = components['schemas']['WeatherForecastResponse'];

const DAY = 24 * 60 * 60_000;
const oneDecimal = (v: number) => Math.round(v * 10) / 10;

export function forecast(
  location: string,
  latitude: number,
  longitude: number,
  now: number,
): Forecast {
  const today = Math.floor(now / DAY);
  const wave = (i: number, k: number) =>
    (Math.sin((today + i) * k + latitude * 7 + longitude * 3) + 1) / 2;

  const daily = Array.from({ length: 5 }, (_, i) => {
    const rain = oneDecimal(Math.max(0, wave(i, 2.3) - 0.55) * 30);
    const code = rain > 0 ? 61 : 1;
    return {
      dateUtc: new Date((today + i) * DAY).toISOString().slice(0, 10),
      tempMaxC: oneDecimal(29 + wave(i, 1.1) * 5),
      tempMinC: oneDecimal(18 + wave(i, 1.7) * 4),
      precipSumMm: rain,
      weatherCodeMax: code,
    };
  });

  return {
    location,
    latitude,
    longitude,
    current: {
      timeUtc: new Date(now).toISOString(),
      temperatureC: oneDecimal((daily[0].tempMinC + daily[0].tempMaxC) / 2),
      windSpeedKmh: oneDecimal(5 + wave(0, 3.1) * 15),
      precipitationMm: 0,
      weatherCode: daily[0].weatherCodeMax,
    },
    daily,
  };
}
