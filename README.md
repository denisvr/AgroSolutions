<div align="center">

# 🌱 AgroSolutions

**An event-driven smart-farming platform that turns field sensor readings into actionable alerts.**

![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![Angular 21](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-event--driven-FF6600?logo=rabbitmq&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-hybrid-326CE5?logo=kubernetes&logoColor=white)
![Prometheus and Grafana](https://img.shields.io/badge/Prometheus%20%2B%20Grafana-observability-E6522C?logo=prometheus&logoColor=white)
![Azure](https://img.shields.io/badge/Azure-Container%20Apps-0078D4)

[Product tour](docs/product-tour.md) · [Architecture](docs/architecture.md) · [Alert engine](docs/alert-engine.md) · [Azure](docs/azure.md) · [Hybrid cloud](docs/hybrid.md) · [CI/CD](docs/ci-cd.md) · [Observability](docs/observability.md) · [Decisions](docs/decisions.md) · [Demo video 🇧🇷](https://www.youtube.com/watch?v=s24TW8aGrFE)

</div>

![Dashboard of a soybean field showing an attention status, a risk score of 52, 30 days of soil moisture, temperature and rain charts, two active alerts and the weather forecast](docs/images/app-dashboard.png)

<div align="center"><sub>The live application in February 2026, showing 30 days of real weather data for Petrolina, Brazil. The engine raised drought and heat stress alerts.</sub></div>

## The challenge

A traditional farming cooperative makes field decisions from experience, without real-time data. The result is wasted water and lower yields. The brief: design and build the MVP of an IoT platform that collects sensor data, shows what is happening in each field and warns the farmer when something needs attention.

It had to use microservices, messaging, Kubernetes, observability and automated CI/CD. This was the final project of my postgraduate degree in **.NET Systems Architecture at FIAP**, Brazil, built in four weeks and **graded 90/100**.

## The solution at a glance

| | |
|---|---|
| **Backend** | 4 independent .NET 10 microservices, each with its own database |
| **Messaging** | RabbitMQ with a transactional outbox |
| **Alerting** | Hybrid rule engine: 4 evaluation strategies in code, 8 rules configured in the database |
| **Front end** | Angular 21 dashboard with charts, alert management and a view into the rule engine |
| **Identity** | Microsoft Entra ID, OAuth 2.0 / OpenID Connect |
| **Cloud** | 13 Azure resources, plus one service on a local Kubernetes cluster |
| **Delivery** | 6 Azure DevOps pipelines, from pull request to running container |
| **Observability** | OpenTelemetry → Prometheus → Grafana |

## Architecture

```mermaid
flowchart LR
    farmer(["👩‍🌾 Farmer"]) --> web["Angular app<br/>Static Web Apps"]

    web --> users
    web --> farm
    web --> ingest
    web --> alerts

    subgraph local["Local Kubernetes"]
        users["Users API"] --> usersdb[("Users DB")]
    end

    subgraph azure["Azure Container Apps + Azure SQL"]
        farm["Farm API"] --> farmdb[("Farm DB")]
        ingest["Sensor Ingestion API"] --> ingestdb[("Ingestion DB<br/>+ outbox")]
        ingestdb -- "outbox publisher" --> mq[["RabbitMQ"]]
        mq --> alerts["Alerts API<br/>+ rule engine"]
        alerts --> alertsdb[("Alerts DB")]
    end
```

Around this core, **Microsoft Entra ID** signs users in, **Open-Meteo** supplies forecasts and historical weather, and **Prometheus and Grafana** monitor the services running in Azure.

Sensor ingestion never waits for rule evaluation. Readings are stored, published as events and evaluated independently, so a traffic burst or an outage in Alerts does not stop data coming in.

**[Explore the architecture →](docs/architecture.md)**

## Built within real limits

We wanted everything online, but had a student budget. That shaped the architecture:

- **No budget for a Kubernetes cluster in Azure.** Most of the platform runs on Azure Container Apps. One service runs on a local Kubernetes cluster, which met the course requirement.
- **No hosted build agents at first.** I ran the first pipelines on an agent installed on my own machine, and later kept it to deploy to the local cluster.
- **One affordable environment.** Development was fully deployed. Staging and production are written in the pipelines, but were never enabled.

We still wanted **100% of the APIs online**, so I exposed the local one through a tunnel. The front end discovers its address at runtime, and the user never notices that one service runs at home. **[See how it works →](docs/hybrid.md)**

![The 13 Azure resources of the project in one resource group](docs/images/azure-resources.png)

**[See how the Azure environment was built →](docs/azure.md)**

## What I would point out in a code review

**1. No reading is saved without its event.** The reading and its outbox message share one database commit; a background worker publishes them afterwards. The history is deduplicated by `ReadingId`, since delivery is at least once.
[`ReadingService`](SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/Services/ReadingService.cs) · [`OutboxPublisher`](SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Infrastructure/Outbox/OutboxPublisher.cs) · [`ReadingsQuery`](Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/Queries/ReadingsQuery.cs)

**2. The rule engine understands time.** "Below 30% for 24 hours" needs memory, not just a comparison. The engine keeps a state per field and rule, tracks when a condition started and avoids repeating active alerts.
[`AlertEngineService`](Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/AlertEngineService.cs) · [How it works](docs/alert-engine.md)

**3. The cloud front end finds a service on my machine.** The Users API ran on local Kubernetes behind a tunnel whose address changes. The app asks a small Azure Function for that address at runtime, so no rebuild is needed.
[`api/config`](Frontend/agro-frontend/api/config/index.js) · [`RuntimeConfigService`](Frontend/agro-frontend/src/app/core/config/runtime-config.service.ts) · [How it works](docs/hybrid.md)

**4. Every deployment can be traced to a build.** Images carry an environment tag and an immutable build tag, Azure revisions include the build number, and the API pipelines end by reporting what is actually running.
[`farm-ci.yml`](farm-ci.yml) · [How it works](docs/ci-cd.md)

## From commit to cloud

```mermaid
flowchart LR
    feat["feature/*"] -- "pull request<br/>build + test" --> develop
    develop -- "dev + build-id" --> hub[("Docker Hub")]
    release["release/*<br/>release candidate"] -. "rc + build-id" .-> hub
    develop -.-> release
    hub --> dev["DEV<br/>Azure Container Apps"]
    hub --> k8s["Local Kubernetes"]
    hub -.-> stg["STAGING"] -.-> prod["PROD"]
```

<div align="center"><sub>Solid lines ran during the project. Dotted lines are written in the pipelines but were not enabled.</sub></div>

- **GitFlow with release candidates:** a version is validated in staging, and the same image goes to production.
- **Two tags per image:** a mutable one for the environment (`dev`, `rc`, `latest`) and an immutable one for the build (`build-121`).
- **One pipeline per service:** a change in one service does not rebuild the others.

![A pipeline run with CI and Deploy DEV completed, and STAGING and PROD skipped](docs/images/pipeline-stages.png)

This run can be followed end to end: PR 82 → commit [`322a893`](https://github.com/denisvr/AgroSolutions/commit/322a893) → 9 tests passed → image `build-121` → development.

**[Follow the full delivery process →](docs/ci-cd.md)**

## Watching it run

![Grafana dashboard with requests per service, 95th percentile latency, active requests, 332 events processed in 10 minutes, success rate and error status](docs/images/grafana-dashboard.png)

<div align="center"><sub>Grafana during the demo, while the platform processed a simulated month of readings.</sub></div>

**[Explore observability →](docs/observability.md)**

## Decisions and trade-offs

| Decision | Gained | Paid |
|---|---|---|
| Microservices, one database each | Independent deployment and evolution | More infrastructure than an MVP strictly needs |
| Transactional outbox | A saved reading always has its event recorded | Up to 5 seconds of extra latency when idle |
| Rule parameters in the database, behaviour in code | Thresholds change without a deployment | New rule types still need code |
| Container Apps for most services, Kubernetes for one | Low cost and effort, plus hands-on Kubernetes | Two deployment models to maintain |
| Entra ID instead of custom login | No passwords stored | Running it requires an Entra tenant |

**[Read the decision records →](docs/decisions.md)**

## From the course to the code

| Studied | Applied |
|---|---|
| Clean Architecture, SOLID | `Api`, `Application`, `Domain` and `Infrastructure` projects in every service |
| Microservices, messaging | Four services, RabbitMQ, transactional outbox |
| ASP.NET Core, EF Core | REST APIs, migrations, SQL Server |
| Software quality | 27 xUnit tests, with in-memory SQLite for persistence |
| Docker, Kubernetes | One Dockerfile per API, [manifests](Users/ks8/base), rollout from the pipeline |
| Azure DevOps | Multi-stage YAML, environments, self-hosted agent |
| Serverless | Azure Function for runtime configuration |
| Monitoring | OpenTelemetry, Prometheus, Grafana, health checks |

## Run the tests

You need the .NET 10 SDK and, for the front end, Node.js 24:

```bash
dotnet test Farm/FIAP.AgroSolutions.Farm.slnx
dotnet test SensorIngestion/FIAP.AgroSolutions.SensorIngestion.slnx
dotnet test Alerts/FIAP.AgroSolutions.Alerts.slnx
cd Frontend/agro-frontend && npm ci && npm test -- --watch=false
```

[GitHub Actions](.github/workflows/ci.yml) builds and tests every service and the front end on each pull request.

Running the whole platform also needs SQL Server, RabbitMQ and your own Entra ID app registrations. See [Running locally](docs/running-locally.md).

## Status and what comes next

The [`hackathon-final`](../../tree/hackathon-final) tag marks the code **as delivered**. Version 2.0 is in progress on `main`. The Azure environment is no longer online, so the screenshots come from the recorded demo. The UI and code comments are in Portuguese.

Looking at it now, these are the gaps I would close first:

- **Authorization:** Alerts and SensorIngestion check that a user is signed in, but not that they own the field.
- **Failed messages** are discarded. They need a dead-letter queue, and publishing needs broker confirms.
- **The extreme rain rule** was seeded without its 50 mm threshold.
- **The Kubernetes liveness probe** depends on the database, so a database outage restarts a healthy container.
- **Tests:** Users has none, and the front end only covers application startup.
- **Reproducibility:** there is no infrastructure as code, and the Grafana dashboard was not versioned.

After that: a one-command local environment and dependency updates.

## About me

I'm **Denis Silva**, a .NET developer with 12 years of experience.

This was submitted by a team of four. I designed the architecture and wrote nearly all of the code in this repository: 84 of the 85 non-merge commits are mine. The history came unchanged from Azure DevOps, so you can follow how it was built.

[LinkedIn](https://www.linkedin.com/in/denisvr01) · [GitHub](https://github.com/denisvr) · [Docker Hub](https://hub.docker.com/u/denisvr)
