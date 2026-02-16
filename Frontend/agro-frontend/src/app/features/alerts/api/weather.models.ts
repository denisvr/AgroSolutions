export type WeatherForecastResponse = {
  location: string;
  latitude: number;
  longitude: number;
  current: WeatherCurrent;
  daily: WeatherDaily[];
};

export type WeatherCurrent = {
  timeUtc: string;
  temperatureC: number;
  windSpeedKmh: number;
  precipitationMm: number;
  weatherCode: number;
};

export type WeatherDaily = {
  dateUtc: string;
  tempMaxC: number;
  tempMinC: number;
  precipSumMm: number;
  weatherCodeMax: number;
};
