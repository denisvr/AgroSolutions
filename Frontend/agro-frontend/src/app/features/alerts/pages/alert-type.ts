/** Nomes dos valores de AlertType, no Alerts. */
const TYPES: Record<string, string> = {
  Drought: 'Seca prolongada',
  Waterlogging: 'Solo encharcado',
  NoRain: 'Sem chuva',
  HeatStress: 'Estresse térmico',
  ColdStress: 'Estresse por frio',
  FrostRisk: 'Risco de geada',
  HeavyRain: 'Chuva intensa',
  DiseaseRisk: 'Risco de doença',
  SensorStale: 'Sensor sem leituras',
};

export function alertTypeName(type: string): string {
  return TYPES[type] ?? type;
}
