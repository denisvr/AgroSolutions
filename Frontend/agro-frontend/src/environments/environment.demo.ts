// Demonstração estática: ".invalid" é um domínio reservado, então nada chega a um servidor.
export const environment = {
  production: true,

  api: {
    farm: 'https://demo.invalid/farm',
    alerts: 'https://demo.invalid/alerts',
    sensor: 'https://demo.invalid/sensor',
  },

  scopes: {
    farm: [] as string[],
    alerts: [] as string[],
    sensor: [] as string[],
  },
};
