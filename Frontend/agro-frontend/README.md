# AgroSolutions web app

Angular 21 with PrimeNG. The easiest way to run it is with the whole system: see [Running locally](../../docs/running-locally.md).

```bash
npm ci
npm run build
npm test -- --watch=false
```

`npm start` serves the app with Entra ID sign-in, which needs your own tenant. The sign-in without a password exists only in the `local` build, used by `compose.yaml`.

Each page has its folder in `src/app/features`. The map page (`features/map`) is the first one rewritten for version 2.0: its rules are in `map-model.ts`, and only `field-map.component.ts` knows Leaflet.
