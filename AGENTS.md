# Repository guide for AI agents

Factual map of the repository, for code assistants and automated reviewers.

## What this is

An event-driven smart-farming MVP: .NET 10 microservices, an Angular 21 front end, RabbitMQ and SQL Server. It was a postgraduate final project, delivered in February 2026. The `hackathon-final` tag is the unmodified delivery; later commits add documentation and the work on version 2.0.

## Layout

| Path | Content |
|---|---|
| `Farm/`, `SensorIngestion/`, `Alerts/` | One solution per service, with `Api`, `Application`, `Domain` and `Infrastructure` projects |
| `Shared/FIAP.AgroSolutions.ServiceDefaults/` | Sign-in, error responses, CORS, Swagger, metrics and health checks, used by every API |
| `Shared/FIAP.AgroSolutions.Testing/` | Runs an API in memory for HTTP tests |
| `Frontend/agro-frontend/` | Angular app |
| `Observability/Prometheus/` | Prometheus image and configuration |
| `.github/workflows/ci.yml` | Current CI: builds and tests every service and the front end |
| `docs/` | Architecture, Azure infrastructure, hybrid connection of version 1, decisions, alert engine, CI/CD, observability |

## Key code

| Topic | File |
|---|---|
| Transactional outbox | `SensorIngestion/src/*.Application/Services/ReadingService.cs`, `SensorIngestion/src/*.Infrastructure/Outbox/` |
| Rule engine | `Alerts/src/*.Application/Services/AlertEngineService.cs` |
| Message consumer | `Alerts/src/*.Infrastructure/Consumers/SensorReadingConsumer.cs` |
| Ownership checks | `Farm/src/*.Api/Security/UserContext.cs` |

## Commands

```bash
dotnet test Farm/FIAP.AgroSolutions.Farm.slnx
dotnet test SensorIngestion/FIAP.AgroSolutions.SensorIngestion.slnx
dotnet test Alerts/FIAP.AgroSolutions.Alerts.slnx
cd Frontend/agro-frontend && npm ci && npm run build && npm test -- --watch=false
```

Tests need no external services. Run the solutions one after the other: they share the `Shared/` build output.

Docker images build from the repository root: `docker build -f Farm/src/FIAP.AgroSolutions.Farm.Api/Dockerfile .`

## Conventions

- Code comments and UI text are in Portuguese; documentation is in English.
- Invalid input is rejected with validation attributes on request DTOs and action parameters. Errors use the `application/problem+json` format.
- `Shared/` holds only what every service uses. Business code is not shared.
- Services do not share databases. They communicate through the `sensor.readings` queue.
- There is no user service. Identity comes from Entra ID tokens. The Users service, its Kubernetes manifests and its Azure Function exist only in the `hackathon-final` tag.
- Nothing is deployed today. The original Azure DevOps pipelines are also only in that tag.
- Known limitations are listed in the README.
