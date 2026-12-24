# Handoff: AgroSolutions 2.0

State on 24 December 2026. Working note for whoever continues; delete it when version 2.0 is finished. For the layout, commands and conventions, read [AGENTS.md](../AGENTS.md).

## Goal

Version 2.0 is a portfolio project: **simpler, more correct and easy to run**. A few things done well are better than many half done. It is finished when:

- one command runs everything without an Azure account, with a sign-in that cannot work in production (done);
- tests prove that one user cannot reach another's data (done);
- CI builds and tests every pull request (written, blocked: see below);
- there is less code and less YAML than in version 1, with the numbers published (pending);
- the README describes only what exists.

## Now

- `main` has steps 1 to 10. **Step 11a, the map page, is in [PR 14](https://github.com/denisvr/AgroSolutions/pull/14)**, branch `feat/map-screen`, reviewed and waiting for Denis to approve the merge.
- Last local run: 180 back-end tests (Alerts 83, Farm 44, Sensor Ingestion 42, Shared 11) and 34 front-end tests pass.
- **GitHub Actions does not start any job** because of account billing. Only Denis can fix it. Until then, run every test locally.
- Never tested: sign-in with a real Entra ID tenant, Apple Silicon, CI on GitHub, and the pages in a browser set to a Brazilian time zone.

## Next

1. Merge PR 14, after Denis approves.
2. **Field page** (Angular), which replaces the dashboard (`overview.page.ts`, 1,314 lines). Generate the API types instead of writing them by hand. Do not carry over these faults:
   - failed calls become empty lists, so an error looks like "no data";
   - changing the field while a reload is running can show data of the previous one;
   - a field without readings appeared with risk 100;
   - errors are read from `error.message`, but the APIs answer with `problem+json`.
3. **Alerts page**, replacing the current one. Then remove PrimeFlex once no page uses it, and add one end-to-end test.
4. **Finish:** trace one reading from arrival to alert across the services, update the README, and publish code and YAML numbers against `hackathon-final`.

Numbers so far, for step 4: YAML went from 3,218 to 226 lines. C# without tests and migrations was 5,951 lines in the tag; measure it again at the end, with the same filter for both.

## Small findings, not fixed

- Dead code: the root file `file`, the three `.http` files, and `loginRequest`, `getClaims` and `consumeReturnUrl` in the front end.
- An Open-Meteo failure becomes a 500 in Farm (`WeatherQueryService`).
- Chart buckets longer than 60 minutes are grouped as 60 (`SensorsQueryService.TruncateToBucket`, in Alerts).
- `DatabaseInitializer` in Sensor Ingestion logs through Serilog, which is not configured.
- Swagger does not accept the development sign-in.
- `prometheus.yml`, `environment.prod.ts` and the CORS settings still name Azure hosts that no longer exist.

## How we work

- Talk to Denis in Portuguese. Documentation and commits are in English.
- One branch and one pull request per step. **Denis decides every merge.**
- A fix comes with a test that failed before it. Documentation changes in the same pull request.
- State only what was verified, and say what was not tested.
- Three models share the work, all at medium effort:
  - **Claude Opus 5.6** plans, reviews, tests in the browser and opens the pull request.
  - **Claude Sonnet 5.6** implements, as a subagent (since step 8).
  - **Codex Sol** (`gpt-6.2-sol`) reviews the diff independently, read-only, when the Codex CLI is available. If it is not, say so in the pull request. Opus checks each finding before acting on it.
- Ask before making the repository public, creating paid resources or touching accounts. Never move the `hackathon-final` tag, and never add the course material in `../docs`.
- Decided: keep three microservices without Users, Angular with PrimeNG, Leaflet with OpenStreetMap. Out of scope: Kubernetes or infrastructure as code without a real environment, API gateway, MediatR, MassTransit, Aspire, and AI or a DSL in the rule engine.

## Traps

- Build the solutions one after the other, since they share the `Shared/` output. Tests can then run in parallel with `--no-build`.
- `npm install` drops two `@emnapi/*` entries from the lock file. Keep them, or `npm ci` fails on Node 24.
- `docker compose up --wait` returns before the APIs are ready; allow a few seconds.
- Preserve the line endings and BOM of existing files.
- On this machine, containers named `supabase_*` belong to another project. Do not stop Docker or prune.
