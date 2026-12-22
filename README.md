# AgroSolutions

**A smart-farming platform that turns field sensor readings into actionable alerts.**

Farmers register their farms and fields, sensors report soil moisture, temperature and rainfall, and an event-driven rule engine decides when a field needs attention: drought, waterlogging, heat stress, disease risk and more.

`.NET 10` · `ASP.NET Core` · `EF Core` · `SQL Server` · `RabbitMQ` · `Angular 21` · `Microsoft Entra ID` · `OpenTelemetry` · `Prometheus` · `Docker` · `Kubernetes` · `Azure Container Apps` · `Azure DevOps`

[Watch the demo (Portuguese)](https://www.youtube.com/watch?v=s24TW8aGrFE) · [Architecture and decisions](docs/architecture.md) · [Container images](https://hub.docker.com/u/denisvr)

> **Project status.** This is the final project of my postgraduate degree in .NET Systems Architecture at FIAP (Brazil), delivered in February 2026 and graded 90/100. The code is published as it was delivered; the [`hackathon-final`](../../tree/hackathon-final) tag marks that exact state. The cloud environment is no longer online. Code comments and the UI are in Portuguese.

## Architecture

![Architecture diagram: an Angular front end on Azure Static Web Apps calls three APIs on Azure Container Apps and a Users API on a local Kubernetes cluster](docs/images/architecture.png)

| Service | Responsibility | Ran on |
|---|---|---|
| [Farm](Farm) | Farms, fields and weather forecast (Open-Meteo, cached for 10 minutes) | Azure Container Apps |
| [SensorIngestion](SensorIngestion) | Validates and stores readings, publishes events, simulates sensors | Azure Container Apps |
| [Alerts](Alerts) | Consumes readings, runs the rule engine, serves alerts and field status | Azure Container Apps |
| [Users](Users) | User profile and login history | Local Kubernetes, exposed through ngrok |
| [Frontend](Frontend/agro-frontend) | Dashboard, farm management, alerts and rule engine views | Azure Static Web Apps |
| [Prometheus](Observability/Prometheus) | Scrapes the three cloud APIs and RabbitMQ | Container image |

Each service has its own database, solution, Docker image and pipeline, and is split into `Api`, `Application`, `Domain` and `Infrastructure` projects.

### From reading to alert

![Sequence diagram: a reading is stored with an outbox message, published to RabbitMQ, consumed by the Alerts service and evaluated by the rule engine](docs/images/alert-sequence.png)

## Engineering highlights

- **Transactional outbox.** A reading and its event are saved in the same database commit, so a reading is never stored without its event being recorded. A background worker publishes pending events to RabbitMQ.
  [`ReadingService`](SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/Services/ReadingService.cs) · [`OutboxPublisher`](SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/Outbox/OutboxPublisher.cs)
- **Data-driven rule engine.** Rules are database rows, not `if` statements. Four rule kinds cover sustained conditions, instant triggers with cooldown, sums over a time window and two combined metrics.
  [`AlertEngineService`](Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/AlertEngineService.cs) · [`RulesSeeder`](Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/Persistence/Seed/RulesSeeder.cs)
- **Tolerates duplicate messages in the history.** Readings are stored once per `ReadingId`, so redelivery does not distort rainfall totals.
  [`ReadingsQuery`](Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/Queries/ReadingsQuery.cs)
- **Centralised identity.** The front end signs in with Microsoft Entra ID (OAuth 2.0 / OpenID Connect) and every business endpoint requires a JWT.
- **Built to be operated.** Services expose Prometheus metrics and separate liveness and readiness health checks.
- **One pipeline per service.** Build, test, publish an image with an immutable build tag, deploy, then check which revision is live.
  [`farm-ci.yml`](farm-ci.yml)

## Key decisions

| Decision | Why | Trade-off |
|---|---|---|
| Microservices with a database each | Domains evolve and deploy independently | More infrastructure than an MVP strictly needs |
| RabbitMQ between ingestion and alerts | Absorbs bursts; ingestion does not wait for rule evaluation | Alerts are eventually consistent |
| Outbox instead of publishing directly | Avoids "saved but never announced" | Up to 5 seconds of extra latency when idle |
| Azure Container Apps for most services | Containers without operating a cluster | Less control than Kubernetes |
| Kubernetes for the Users service | Meets the brief and exercises hybrid cloud and on-premises delivery | Depends on a local machine and a tunnel |

The full reasoning is in [docs/architecture.md](docs/architecture.md).

## From the course to the code

| Topic studied | Where it shows up |
|---|---|
| Clean Architecture, SOLID | Layered projects and dependency inversion in every service |
| Microservices | Four services split by business capability |
| ASP.NET Core APIs, EF Core | REST APIs, migrations, SQL Server persistence |
| Software quality | xUnit tests, with SQLite in memory for repositories |
| Messaging | RabbitMQ and the outbox |
| Docker and Kubernetes | One Dockerfile per API; [manifests](Users/ks8/base) for the Users service |
| DevOps, Azure DevOps | Multi-stage YAML pipelines and a self-hosted agent |
| Serverless | [Azure Function](Frontend/agro-frontend/api/config) serving runtime configuration to the front end |
| Monitoring | OpenTelemetry metrics, Prometheus, health checks |

## Running it

### Tests

Requires the .NET 10 SDK only.

```bash
dotnet test Farm/FIAP.AgroSolutions.Farm.slnx
dotnet test SensorIngestion/FIAP.AgroSolutions.SensorIngestion.slnx
dotnet test Alerts/FIAP.AgroSolutions.Alerts.slnx
```

### Full application

This needs SQL Server, RabbitMQ, Node.js and **your own Microsoft Entra ID app registrations**, because every endpoint is authenticated. A one-command local setup is the first item on the roadmap.

1. Start RabbitMQ: `docker run -d -p 5672:5672 -p 15672:15672 rabbitmq:3-management`
2. Set `ConnectionStrings`, `AzureAd` and `SwaggerOAuth` for each API. The defaults use SQL Server LocalDB, except for Users.
3. Set the matching client, tenant and scopes in the front end.
4. Run each API with `dotnet run --project <Api project>`. Migrations are applied on startup.
5. In `Frontend/agro-frontend`, run `npm ci` and `npm start`, then open `http://localhost:4200`.

| API | Local address |
|---|---|
| Farm | `http://localhost:5268` |
| SensorIngestion | `http://localhost:5266` |
| Alerts | `http://localhost:5036` |
| Users | `http://localhost:5233` |

## Known limitations

This was a time-boxed MVP. These are the gaps I would close before calling it production-ready:

- **Authorization:** the Farm API filters by owner, but Alerts and SensorIngestion only check that the user is signed in.
- **Messaging:** failed messages are discarded because there is no dead-letter queue, and publishing does not use broker confirms.
- **Rules:** several durations are shortened to 2 minutes for the demo, although their labels still say 12h or 24h. The "extreme rain" rule is seeded without its 50 mm threshold.
- **Tests:** Users has no tests, and the front end only has the default Angular spec, which fails.
- **Delivery:** staging and production stages exist but are disabled. There is no infrastructure as code, and the Grafana dashboards were not versioned.

## Roadmap

1. One-command local environment with Docker Compose
2. Fix the limitations above, starting with authorization and the dead-letter queue
3. GitHub Actions and dependency updates
4. Infrastructure as code and versioned Grafana dashboards

## About

I'm **Denis Silva**, a .NET developer with 12 years of experience.

The project was submitted by a team of four. I designed the architecture and wrote nearly all the code in this repository: 84 of the 85 non-merge commits are mine. The history was imported unchanged from Azure DevOps, so you can follow how it was built.

[LinkedIn](https://www.linkedin.com/in/denisvr01) · [GitHub](https://github.com/denisvr)
