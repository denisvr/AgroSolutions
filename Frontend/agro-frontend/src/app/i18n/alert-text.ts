import { AlertValues } from '../features/alerts/api/alerts.models';
import { cropName } from './crops';
import { locale, t } from './i18n';

/** Como o motor escreve os números: até duas casas. */
const number = (value: number) => value.toLocaleString(locale(), { maximumFractionDigits: 2 });

type Alert = { type: string; message: string; values?: AlertValues | null };

/** A frase do alerta no idioma da tela. Sem os valores (alerta antigo) ou de tipo desconhecido, a da API. */
export function alertText({ type, message, values }: Alert): string {
  if (!values) return message;

  const { limit, measured, minutes, secondary, secondaryMin, secondaryMax, crop } = values;
  const text = t().alertMessages;
  const percent = (value: number) => t().formats.percent(number(value));
  const degrees = (value: number) => `${number(value)} °C`;
  const rain = (value: number) => `${number(value)} mm`;
  const hours = number((minutes ?? 0) / 60);

  switch (type) {
    case 'Drought':
      return text.drought(percent(limit), hours, percent(measured), crop ? cropName(crop) : null);
    case 'Waterlogging':
      return text.waterlogging(percent(limit), hours, percent(measured));
    case 'HeatStress':
      return text.heat(degrees(limit), hours, degrees(measured));
    case 'ColdStress':
      return text.cold(degrees(limit), hours, degrees(measured));
    case 'HeavyRain':
      return minutes == null
        ? text.rainReading(rain(measured), rain(limit))
        : text.rainWindow(rain(measured), number(minutes), rain(limit));
    case 'NoRain':
      return text.noRain(rain(measured), number((minutes ?? 0) / 1440), rain(limit));
    case 'DiseaseRisk':
      return secondary == null || secondaryMin == null || secondaryMax == null
        ? message
        : text.disease(
            percent(limit),
            number(secondaryMin),
            degrees(secondaryMax),
            hours,
            percent(measured),
            degrees(secondary),
          );
    case 'SensorStale':
      return text.silent(number(limit));
    default:
      return message;
  }
}
