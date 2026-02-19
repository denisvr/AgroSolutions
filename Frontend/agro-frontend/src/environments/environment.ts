// export const environment = {
//   production: false,
//   api: {
//     farm:   'https://agro-farm-dev.gentletree-a7b11eb7.spaincentral.azurecontainerapps.io',
//     alerts: 'https://agro-alerts-dev.gentletree-a7b11eb7.spaincentral.azurecontainerapps.io',
//     sensor: 'https://agro-sensor-ingestion-dev.gentletree-a7b11eb7.spaincentral.azurecontainerapps.io'
//   }
// };

const SCOPE = [
  'api://a58b98d5-4077-4d24-b63f-43f11118f68a/api_access'
];

export const environment = {
  production: false,

  api: {
    farm: 'http://localhost:5268',
    alerts: 'http://localhost:5036',
    sensor: 'http://localhost:5266',
    users: 'http://localhost:5233'
  },

  // scopes (sempre apontam pro "resource" da API no Entra)
  scopes: {
    farm: SCOPE,
    alerts: SCOPE,
    sensor: SCOPE,
    users: SCOPE
  }
};

