import { AlertValues } from '../features/alerts/api/alerts.models';
import { alertText } from './alert-text';
import { Language, setLanguage } from './i18n';

const values = (extra: Partial<AlertValues>): AlertValues => ({
  limit: 30,
  measured: 22.5,
  minutes: 1440,
  secondary: null,
  secondaryMin: null,
  secondaryMax: null,
  crop: null,
  ...extra,
});

const ALERTS = {
  Drought: values({ limit: 40, crop: 'PASTO' }),
  Waterlogging: values({ limit: 80, measured: 85, minutes: 720 }),
  HeatStress: values({ limit: 35, measured: 36.25, minutes: 120 }),
  ColdStress: values({ limit: 5, measured: 3, minutes: 60 }),
  HeavyRainReading: values({ limit: 20, measured: 25, minutes: null }),
  HeavyRainWindow: values({ limit: 50, measured: 62, minutes: 60 }),
  NoRain: values({ limit: 1, measured: 0, minutes: 10080 }),
  DiseaseRisk: values({
    limit: 70,
    measured: 75,
    minutes: 720,
    secondary: 25,
    secondaryMin: 20,
    secondaryMax: 32,
  }),
  SensorStale: values({ limit: 24, measured: 24, minutes: null }),
};

const EXPECTED: Record<Language, string[]> = {
  pt: [
    'Umidade do solo abaixo de 40% por 24 h. Medição que abriu o alerta: 22,5%. Limite para Pastagem.',
    'Umidade do solo acima de 80% por 12 h, com risco de encharcamento. Medição que abriu o alerta: 85%.',
    'Temperatura de 35 °C ou mais por 2 h, com risco de estresse por calor. Medição que abriu o alerta: 36,25 °C.',
    'Temperatura de 5 °C ou menos por 1 h, com risco de estresse por frio. Medição que abriu o alerta: 3 °C.',
    'Choveu 25 mm em uma única leitura. O limite é 20 mm.',
    'Choveu 62 mm em 60 minutos. O limite é 50 mm.',
    'Choveu 0 mm em 7 dias, menos que o mínimo de 1 mm.',
    'Umidade do solo de 70% ou mais e temperatura entre 20 e 32 °C por 12 h, com risco de doença. Medição que abriu o alerta: 75% e 25 °C.',
    'O sensor não envia leituras há 24 h ou mais.',
  ],
  en: [
    'Soil moisture below 40% for 24 h. Reading that opened the alert: 22.5%. Limit for Pasture.',
    'Soil moisture above 80% for 12 h, with a risk of waterlogging. Reading that opened the alert: 85%.',
    'Temperature of 35 °C or higher for 2 h, with a risk of heat stress. Reading that opened the alert: 36.25 °C.',
    'Temperature of 5 °C or lower for 1 h, with a risk of cold stress. Reading that opened the alert: 3 °C.',
    '25 mm of rain in a single reading. The limit is 20 mm.',
    '62 mm of rain in 60 minutes. The limit is 50 mm.',
    '0 mm of rain in 7 days, less than the minimum of 1 mm.',
    'Soil moisture of 70% or higher and temperature from 20 to 32 °C for 12 h, with a risk of disease. Reading that opened the alert: 75% and 25 °C.',
    'The sensor has sent no readings for 24 h or more.',
  ],
  es: [
    'Humedad del suelo por debajo de 40% durante 24 h. Medición que abrió la alerta: 22,5%. Límite para Pastura.',
    'Humedad del suelo por encima de 80% durante 12 h, con riesgo de encharcamiento. Medición que abrió la alerta: 85%.',
    'Temperatura de 35 °C o más durante 2 h, con riesgo de estrés por calor. Medición que abrió la alerta: 36,25 °C.',
    'Temperatura de 5 °C o menos durante 1 h, con riesgo de estrés por frío. Medición que abrió la alerta: 3 °C.',
    'Cayeron 25 mm en una sola lectura. El límite es 20 mm.',
    'Cayeron 62 mm en 60 minutos. El límite es 50 mm.',
    'Cayeron 0 mm en 7 días, menos que el mínimo de 1 mm.',
    'Humedad del suelo de 70% o más y temperatura de 20 a 32 °C durante 12 h, con riesgo de enfermedad. Medición que abrió la alerta: 75% y 25 °C.',
    'El sensor no envía lecturas desde hace 24 h o más.',
  ],
  fr: [
    'Humidité du sol sous 40 % pendant 24 h. Mesure qui a ouvert l’alerte : 22,5 %. Limite pour la culture : Pâturage.',
    'Humidité du sol au-dessus de 80 % pendant 12 h, avec un risque d’engorgement. Mesure qui a ouvert l’alerte : 85 %.',
    'Température de 35 °C ou plus pendant 2 h, avec un risque de stress thermique. Mesure qui a ouvert l’alerte : 36,25 °C.',
    'Température de 5 °C ou moins pendant 1 h, avec un risque de stress dû au froid. Mesure qui a ouvert l’alerte : 3 °C.',
    '25 mm de pluie en une seule mesure. La limite est de 20 mm.',
    '62 mm de pluie en 60 minutes. La limite est de 50 mm.',
    '0 mm de pluie en 7 jours, moins que le minimum de 1 mm.',
    'Humidité du sol de 70 % ou plus et température de 20 à 32 °C pendant 12 h, avec un risque de maladie. Mesure qui a ouvert l’alerte : 75 % et 25 °C.',
    'Le capteur n’envoie plus de mesures depuis 24 h ou plus.',
  ],
};

describe('alertText', () => {
  afterEach(() => setLanguage('pt'));

  const sentences = () =>
    Object.entries(ALERTS).map(([name, v]) =>
      alertText({ type: name.replace(/Reading|Window/, ''), message: 'API', values: v }),
    );

  it.each(Object.keys(EXPECTED) as Language[])('writes each type of alert in %s', (code) => {
    setLanguage(code);

    // O francês usa o espaço fino antes de ":" e "%"; aqui ele é comparado como espaço.
    expect(sentences().map((s) => s.replace(/\u202f/g, ' '))).toEqual(EXPECTED[code]);
  });

  it('names the general limit and keeps a crop it does not know', () => {
    setLanguage('en');
    const drought = (crop: string | null) =>
      alertText({ type: 'Drought', message: 'API', values: values({ crop }) });

    expect(drought(null)).toContain('General limit.');
    expect(drought('Sorgo')).toContain('Limit for Sorgo.');
  });

  it('keeps the message of an old alert or of a type it does not know', () => {
    setLanguage('en');

    expect(alertText({ type: 'Drought', message: 'API', values: null })).toBe('API');
    expect(alertText({ type: 'FrostRisk', message: 'API', values: values({}) })).toBe('API');
  });
});
