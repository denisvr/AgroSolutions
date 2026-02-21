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

  scopes: {
    farm: SCOPE,
    alerts: SCOPE,
    sensor: SCOPE,
    users: SCOPE
  }
};

