import { Configuration, LogLevel } from '@azure/msal-browser';

export const msalConfig: Configuration = {
  auth: {
    clientId: 'dfe8a33f-d9ae-4505-ae38-89e362fc092c',
    authority: 'https://login.microsoftonline.com/3c36e56d-9df7-4fbc-93b3-31f748e2f975',
    redirectUri: window.location.origin,
    postLogoutRedirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: 'localStorage'
  },
  system: {
    loggerOptions: {
      loggerCallback: (_level, message) => console.log(message),
      logLevel: LogLevel.Info,
      piiLoggingEnabled: false
    }
  }
};

export const loginRequest = {
  scopes: ['openid', 'profile', 'email']
};
