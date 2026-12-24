const SCOPE = [
  'api://a58b98d5-4077-4d24-b63f-43f11118f68a/api_access'
];


export const environment = {
  production: true,

  // Placeholders: nothing is deployed. Put the addresses of the real APIs here before a deployment.
  api: {
    farm: 'https://farm.example.com',
    alerts: 'https://alerts.example.com',
    sensor: 'https://sensor.example.com'
  },

  scopes: {
    farm: SCOPE,
    alerts: SCOPE,
    sensor: SCOPE
  }
};
