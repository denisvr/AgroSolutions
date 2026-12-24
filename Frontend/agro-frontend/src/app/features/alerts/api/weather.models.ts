import type { components } from '../../../api/farm';

type Schemas = components['schemas'];

export type WeatherForecastResponse = Schemas['WeatherForecastResponse'];
export type WeatherDaily = Schemas['WeatherDaily'];
