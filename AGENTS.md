# Repository guide for AI agents

Factual map of the repository, for code assistants and automated reviewers.

## What this is

An event-driven smart-farming MVP: .NET 10 microservices, an Angular 21 front end, RabbitMQ and SQL Server. It was a postgraduate final project, delivered in February 2026. The `hackathon-final` tag is the delivery, with a database password removed; personal data was also removed from the history; later commits add documentation and the work on version 2.0.

## Layout

| Path | Content |
|---|---|
| `Farm/`, `SensorIngestion/`, `Alerts/` | One solution per service, with `Api`, `Application`, `Domain` and `Infrastructure` projects |
| `Shared/FIAP.AgroSolutions.ServiceDefaults/` | Sign-in, error responses, CORS, Swagger, metrics, traces and health checks, used by every API |
| `Shared/FIAP.AgroSolutions.Messaging/` | Outbox publisher, queue consumer, queue names and the field event, used by the services that publish or consume |
| `Shared/FIAP.AgroSolutions.Testing/` | Runs an API in memory for HTTP tests |
| `Frontend/agro-frontend/` | Angular app |
| `compose.yaml` | Runs the whole system locally, without Azure; `start.cmd` starts it on Windows and opens the browser |
| `Observability/Prometheus/` | Prometheus image and configuration |
| `.github/workflows/ci.yml` | Current CI: builds and tests every service and the front end, and smoke-checks `docker compose up` |
| `LoadTests/` | k6 load test, run on a separate copy of the system by `run.sh`; results in `docs/performance.md` |
| `docs/` | Architecture, Azure infrastructure, hybrid connection of version 1, decisions, alert engine, CI/CD, observability, performance |

## Key code

| Topic | File |
|---|---|
| Transactional outbox | `SensorIngestion/src/*.Application/Services/ReadingService.cs`, `Farm/src/*.Infrastructure/Persistence/FarmDbContext.cs`, `Shared/FIAP.AgroSolutions.Messaging/Outbox/` |
| Rule engine | `Alerts/src/*.Application/Services/AlertEngineService.cs` |
| Silent sensor alert | `Alerts/src/*.Application/Services/SilentSensorService.cs`, `*.Infrastructure/Monitoring/SilentSensorMonitor.cs` |
| Resent readings | `SensorIngestion/src/*.Application/Services/ReadingService.cs`, unique index in `*.Infrastructure/Persistence/IngestionDbContext.cs` |
| Message consumer, retries and dead letters | `Shared/FIAP.AgroSolutions.Messaging/QueueConsumer.cs`, `Alerts/src/*.Infrastructure/Consumers/SensorReadingHandler.cs` |
| Traces | `Shared/FIAP.AgroSolutions.Messaging/MessagingTelemetry.cs` (message spans), `Shared/FIAP.AgroSolutions.ServiceDefaults/ServiceDefaults.cs` (setup and export) |
| Copy of the fields in other services | `Shared/FIAP.AgroSolutions.Messaging/Fields/KnownField.cs` |
| Dashboard entry (`/dashboard`, the home page) | `Frontend/agro-frontend/src/app/features/dashboard/`: `home-field.ts` picks the field to open (the last one of the session in `core/last-field.ts`, else the worst) |
| Map page (`/map`) | `Frontend/agro-frontend/src/app/features/map/`: rules in `map-model.ts`; Leaflet is used by `field-map.component.ts` and `shared/location-picker.component.ts`, with the common setup in `shared/leaflet.ts` |
| Field dashboard (`/fields/:id`) | `Frontend/agro-frontend/src/app/features/field/`: chart, rule and reading logic in the `*-model.ts` files; sensor key in `sensor-key.component.ts`; only `time-chart.component.ts` uses chart.js |
| Other pages | `Frontend/agro-frontend/src/app/features/`: `alerts/pages/` (`/alerts`, or `/alerts?fieldId=` for one field), `farm/farms.page.ts` (`/farms`), `rule-engine/rules.page.ts` (`/rules`) |
| Demonstration page | `Frontend/agro-frontend/src/app/demo/`: `demo-api.interceptor.ts` answers the API calls, `engine.ts` copies the rules, `store.ts` holds the data; tests in `e2e-demo/`; published by `.github/workflows/demo.yml` |
| End-to-end tests | `Frontend/agro-frontend/e2e/`: Playwright tests against the compose system, also run by CI |
| Texts and languages | `Frontend/agro-frontend/src/app/i18n/`: `pt.ts` (reference), `en.ts`, `es.ts`, `fr.ts`, typed so a missing key fails the build; to add a language, add its file and an entry in `LANGUAGES` in `i18n.ts` |
| Shared by the pages | `Frontend/agro-frontend/src/app/shared/` (field state, rule sentences, request state, error messages, auto refresh), global styles and tokens in `src/styles.scss`, open alerts and the menu count in `src/app/core/open-alerts.ts` |
| API types in the front end | `Frontend/agro-frontend/openapi/*.json` (copies of each API's OpenAPI document) and `src/app/api/*.ts` (generated from them; do not edit) |
| Development sign-in | `Shared/FIAP.AgroSolutions.ServiceDefaults/DevelopmentSignIn.cs`, `Frontend/agro-frontend/src/app/core/auth/auth.providers.local.ts` |
| Sensor keys | `SensorIngestion/src/*.Api/Authentication/SensorKeyAuthentication.cs`, `*.Application/Services/SensorKeyService.cs` |
| Dead letters | `Shared/FIAP.AgroSolutions.Messaging/RedeliverCommand.cs`, `Observability/Prometheus/alerts.yml` |
| Ownership checks | `Shared/FIAP.AgroSolutions.ServiceDefaults/OwnedFieldAttribute.cs`, `UserIdentity.cs`; proved by `IsolationTests.cs` in each API |

## Commands

```bash
docker compose up --build        # the whole system on http://localhost:4200
docker compose down              # stop; the databases stay in a volume
docker compose down --volumes    # stop and delete the data
docker compose --env-file observability.env up --build    # the same, with Jaeger and Prometheus
dotnet test Shared/FIAP.AgroSolutions.Shared.slnx
dotnet test Farm/FIAP.AgroSolutions.Farm.slnx
dotnet test SensorIngestion/FIAP.AgroSolutions.SensorIngestion.slnx
dotnet test Alerts/FIAP.AgroSolutions.Alerts.slnx
cd Frontend/agro-frontend && npm ci && npm run api:check && npm run build && npm test -- --watch=false
cd Frontend/agro-frontend && npm run e2e   # needs the system up; uses the installed Chrome (E2E_CHANNEL=msedge for Edge)
cd Frontend/agro-frontend && npm run build:demo && npm run e2e:demo   # the demonstration page; no system needed

# after changing what an API accepts or returns
UPDATE_OPENAPI=1 dotnet test Farm/FIAP.AgroSolutions.Farm.slnx                  # or SensorIngestion, Alerts
cd Frontend/agro-frontend && npm run api:types
```

The `Shared` tests start RabbitMQ in a container, so they need Docker. The others need no external services. Run the solutions one after the other: they share the `Shared/` build output.

API Docker images build from the repository root: `docker build -f Farm/src/FIAP.AgroSolutions.Farm.Api/Dockerfile .` The front-end image builds from `Frontend/agro-frontend`.

The development sign-in is compiled only in Debug. To also check the Release behaviour: `dotnet test Farm/FIAP.AgroSolutions.Farm.slnx -c Release`.

## Conventions

- Code comments are in Portuguese and documentation is in English. UI text goes only in `src/app/i18n/`, in every language; a test fails on accented text outside it.
- Invalid input is rejected with validation attributes on request DTOs and action parameters. Errors use the `application/problem+json` format.
- `Shared/` holds technical code and the one event that several services receive (`FieldChanged`). Business rules are not shared.
- Services do not share databases. They communicate through RabbitMQ; `Topology.cs` lists every queue and exchange.
- An action with a `fieldId` parameter needs `[OwnedField]` in Alerts and Sensor Ingestion. An action that lists data of several fields filters by `User.GetUserId()` instead. Add every new endpoint to `IsolationTests`.
- Dates in API responses are UTC and end in `Z`.
- The front end does not write response types by hand. After changing a DTO or an endpoint, update the OpenAPI copy and the generated types (see Commands) and commit both. A test in each API fails when the copy is out of date, and `npm run api:check` when the types are.
- Messages can arrive more than once, so every message handler must be safe to repeat.
- The development sign-in (two users, no password) must never work outside development: keep its API code inside `#if DEBUG` and its front-end code out of every build except `local`.
- There is no user service. Identity comes from Entra ID tokens, or from the development sign-in when running locally. The Users service, its Kubernetes manifests and its Azure Function exist only in the `hackathon-final` tag.
- No service is deployed today. Only the demonstration page is public (https://denisvr.github.io/AgroSolutions/, `demo.yml`): static, with invented data. It must always say on every page that it is only a demonstration.
- The demonstration code (`src/app/demo/`) stays out of every build except `demo`. After changing the engine, its rules or the simulator, update `engine.ts`, `scenarios.ts` and `rules.json` too; `recorded.json` holds answers of the real engine and is never edited to make a test pass.
- The original Azure DevOps pipelines are also only in that tag.
- Known limitations are listed in the README.

## How we work

- Talk to the owner in Portuguese. Documentation and commits are in English.
- Finished and tested work goes straight to `main`; a pull request is optional. The history defines the versions: the `hackathon-final` tag is 1.0, `main` is 2.0.
- No personal data in code, documents, images, commit messages or pull requests. Commit with the GitHub noreply address.
- A fix comes with a test that failed before it. Documentation changes together with the code.
- State only what was verified, and say what was not tested.
- Three models share the work, all at medium effort:
  - **Claude Opus 5.6** plans, reviews and tests in the browser.
  - **Claude Sonnet 5.6** implements, as a subagent.
  - **Codex Sol** (`gpt-6.2-sol`) reviews the diff independently, read-only, when the Codex CLI is available. If it is not, say so. Opus checks each finding before acting on it.
- The repository is public: everything pushed is visible at once. Ask before creating paid resources or touching accounts. Never move the `hackathon-final` tag, and never add the course material in `../docs`.
- Decided: keep three microservices without Users, Angular with PrimeNG, Leaflet with OpenStreetMap. Out of scope: Kubernetes or infrastructure as code without a real environment, API gateway, MediatR, MassTransit, Aspire, and AI or a DSL in the rule engine.

## Traps

- Never call `WaitForConfirms` or `WaitForConfirmsOrDie` outside `PublishConfirms`: RabbitMQ.Client 6.8.1 sometimes reports a refused message as confirmed, and the message is lost.
- GitHub Actions runs because the repository is public. If it becomes private again, account billing blocks every job.
- Build the solutions one after the other. Tests can then run in parallel with `--no-build`.
- `npm install` drops two `@emnapi/*` entries from the lock file. Keep them, or `npm ci` fails on Node 24.
- `docker compose up --wait` returns before the APIs are ready; allow a few seconds.
- Preserve the line endings and BOM of existing files.
- On the owner's machine, containers named `supabase_*` belong to another project. Do not stop Docker or prune.
