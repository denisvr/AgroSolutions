<div align="center">

# 🌱 AgroSolutions

**An event-driven smart-farming platform that turns field sensor readings into actionable alerts.**

[![CI](https://github.com/denisvr/AgroSolutions/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/denisvr/AgroSolutions/actions/workflows/ci.yml)
![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![Angular 21](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-event--driven-FF6600?logo=rabbitmq&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-hybrid-326CE5?logo=kubernetes&logoColor=white)
![OpenTelemetry](https://img.shields.io/badge/OpenTelemetry-metrics%20%2B%20traces-E6522C?logo=opentelemetry&logoColor=white)
![Azure](https://img.shields.io/badge/Azure-Container%20Apps-0078D4)

[Product tour](docs/product-tour.md) · [Architecture](docs/architecture.md) · [Alert engine](docs/alert-engine.md) · [Azure](docs/azure.md) · [Hybrid cloud](docs/hybrid.md) · [CI/CD](docs/ci-cd.md) · [Observability](docs/observability.md) · [Performance](docs/performance.md) · [Decisions](docs/decisions.md) · [Demo video 🇧🇷](https://www.youtube.com/watch?v=s24TW8aGrFE)

</div>

![Dashboard of one field: farm, field and period selectors, the simulation, the state and its reason, five cards with numbers and three charts](docs/images/app-dashboard.png)

<details>
<summary><b>See it work, in 18 seconds:</b> a storm is simulated, the engine opens the alerts, and the map shows them</summary>

![Animation: a field in normal state, the simulation of heavy rain, the field turning critical, the list of alerts, the map and the rules](docs/images/demo.gif)

</details>

<table>
<tr>
<td width="43%"><a href="docs/images/app-map.png"><img src="docs/images/app-map.png" alt="Map page: three fields need attention, each with its reason, and their places on the map"></a></td>
<td width="43%"><a href="docs/images/app-alerts.png"><img src="docs/images/app-alerts.png" alt="Open alerts of every field, critical first, each with its reason and a button to resolve it"></a></td>
<td width="14%"><a href="docs/images/app-phone.png"><img src="docs/images/app-phone.png" alt="The dashboard on a phone, in the dark theme"></a></td>
</tr>
</table>

<div align="center">

**[Try the screens in your browser](https://denisvr.github.io/AgroSolutions/)** · no installation, no sign-in

<sub>⚠️ Only a demonstration, to look at: the data is made up, and an imitation inside the page answers instead of the services.<br>The queue, the databases and the full path of a reading are <b>not</b> there. For the real system, <a href="#run">run it with one command</a>.</sub>

</div>

<div align="center"><sub>In the images, version 2.0 running locally with simulated readings. The engine raised the alerts. More in the <a href="docs/product-tour.md">product tour</a>.</sub></div>

## The challenge

A traditional farming cooperative makes field decisions from experience, without real-time data. The result is wasted water and lower yields. The brief: design and build the MVP of an IoT platform that collects sensor data, shows what is happening in each field and warns the farmer when something needs attention.

It had to use microservices, messaging, Kubernetes, observability and automated CI/CD. This was the final project of my postgraduate degree in **.NET Systems Architecture at FIAP**, Brazil, built in four weeks and **graded 90/100**.

## The solution at a glance

| | |
|---|---|
| **Backend** | 3 independent .NET 10 microservices, each with its own database |
| **Messaging** | RabbitMQ with a transactional outbox |
| **Alerting** | Hybrid rule engine: 5 evaluation strategies in code, 9 rules configured in the database |
| **Front end** | Angular 21: a dashboard per field, opening on the one that needs attention, with numbers, charts, forecast, readings and simulation; a map of all the fields, alerts, farms with a map to pick locations, and the rules in plain words. In Portuguese, English, Spanish and French |
| **Identity** | Microsoft Entra ID, OAuth 2.0 / OpenID Connect |
| **Cloud** | Version 1 ran on 13 Azure resources, plus a fourth service on a local Kubernetes cluster |
| **Delivery** | GitHub Actions today; version 1 used 6 Azure DevOps pipelines, from pull request to running container |
| **Performance** | [Measured](docs/performance.md) at 100 readings per second on one computer: 95% answered within 13 ms, and 95% of alerts visible within 3.9 s of the reading |
| **Observability** | OpenTelemetry: traces in Jaeger, from a reading to its alert, and metrics in Prometheus. Version 1 had Grafana dashboards |

## Architecture

```mermaid
flowchart LR
    farmer(["👩‍🌾 Farmer"]) --> web["Angular app"]

    web --> farm
    web --> ingest
    web --> alerts

    farm["Farm API"] --> farmdb[("Farm DB<br/>+ outbox")]
    farmdb -- "fields" --> mq
    ingest["Sensor Ingestion API"] --> ingestdb[("Ingestion DB<br/>+ outbox")]
    ingestdb -- "readings" --> mq[["RabbitMQ"]]
    mq -- "fields" --> ingest
    mq -- "readings, fields" --> alerts["Alerts API<br/>+ rule engine"]
    alerts --> alertsdb[("Alerts DB")]
```

Around this core, **Microsoft Entra ID** signs users in, **Open-Meteo** supplies forecasts and historical weather, and **Prometheus and Grafana** monitored the services in Azure.

Sensor ingestion never waits for rule evaluation. Readings are stored, published as events and evaluated independently, so a traffic burst or an outage in Alerts does not stop data coming in.

**[Explore the architecture →](docs/architecture.md)**

### What happens when you simulate a drought

There are no physical sensors, so the dashboard has a simulator. It is not a shortcut: the readings it creates take the same path as those of a real sensor, through the outbox, RabbitMQ and the rule engine.

```mermaid
sequenceDiagram
    autonumber
    actor F as Farmer
    participant W as Dashboard
    participant I as Sensor Ingestion
    participant Q as RabbitMQ
    participant A as Alerts + rule engine

    F->>W: Simulate sensor, Drought
    W->>I: POST /api/simulate/burst
    Note over I: Delete the old readings and<br/>write a "cleared" event,<br/>in one commit
    loop Each simulated reading
        Note over I: Save the reading and<br/>its event in one commit
    end
    I-->>W: 202 Accepted
    par In the background, already during the loop
        I->>Q: Publish the events of the outbox, in order
        Q-->>I: Confirm
        Q->>A: "Cleared" event: start the field again
        Q->>A: Each reading: save, evaluate the rules
        Note over A: Moisture below the limit<br/>of the crop for 24 h:<br/>open the alert
    and After 1, 3, 6 and 10 seconds
        W->>A: Load the state, charts and alerts
        A-->>W: The field needs attention, and why
    end
    W-->>F: Warning, with its reason
```

A month of readings is evaluated in seconds because the rules use the time each value was **measured**, not the clock. **[See the path of one reading →](docs/alert-engine.md#from-reading-to-alert)** · **[See what happens when a message fails →](docs/architecture.md#when-a-message-fails)**

## Version 1.0 and version 2.0

Both live in this history: the [`hackathon-final`](../../tree/hackathon-final) tag is version 1.0 as delivered, and `main` is version 2.0. After the course I went back to the project with one goal: a system that does what it promises, without growing.

| | Version 1.0, February 2026 | Version 2.0 |
|---|---|---|
| **To run it** | Azure, a tunnel and a local Kubernetes cluster | One command, without an Azure account |
| **Services** | 4: Farm, Sensor Ingestion, Alerts, Users | 3: Users only kept a login history that nothing read |
| **Access** | A signed-in user could reach the fields of others | Each user reaches only their own fields; tests prove it for each API |
| **Sensors** | Sent readings with the token of a farmer | Have a key of their own, valid for one field |
| **Messages** | A failure could lose one | Confirmed, retried, kept in a dead-letter queue that raises an alert, and sent back with a command |
| **Silent sensor** | The check was turned off | An alert after 24 hours without readings |
| **Drought rule** | One limit for every crop | A limit per crop, from FAO-56 |
| **Alerts** | Stayed open until someone resolved them | Also close by themselves, once the value is safely back |
| **Front end** | A dashboard of numbers and a page per kind of data | A dashboard that opens on the field that needs attention and says why, a map of every field, and each rule in plain words |
| **Languages** | Portuguese | Portuguese, English, Spanish and French, chosen in the app |
| **Tracing** | Metrics only | One reading can be followed from its arrival to its alert |
| **Pipelines** | 6 in Azure DevOps | 1 in GitHub Actions |

| Non-blank lines | Version 1 | Version 2.0 |
|---|---:|---:|
| C# | 5,013 | 5,274 |
| Front end | 6,277 | 8,527 |
| YAML | 2,880 | 364 |
| Tests, C# and front end | 1,101 | 8,079 |

<div align="center"><sub>Same filter for both. The front end of version 2.0 includes 1,835 lines of texts in four languages. Not counted: EF Core migrations and, in version 2.0, 1,634 lines of API types generated from the OpenAPI documents. Removing the Users service and the pipelines of the old Azure environment explains most of the drop in YAML.</sub></div>

## What I got wrong, and what I would do today

Going back to a finished project shows what the deadline hid.

| What I did | What it cost | What I do now |
|---|---|---|
| Split an MVP into four services, because the brief asked for microservices | Four databases, six pipelines and copies of the same startup code, for one small team | For a real MVP I would consider a [modular monolith](docs/decisions.md#1-split-the-system-into-four-services) first. Version 2.0 removed the service that nothing needed |
| Marked an event as sent without waiting for the broker | After a failure at the wrong moment, the rules never saw that reading, and nothing said so | Broker confirms, retries and a dead-letter queue, with tests that [stop a real RabbitMQ](Shared/FIAP.AgroSolutions.Messaging.Tests/BrokerOutageTests.cs) |
| Checked that the user was signed in, not that the field was theirs | Any user could reach the data of another | An owner check on every endpoint, and a test that fails when a new endpoint is left out |
| Wrote pipelines for staging and production that were never enabled | Configuration to maintain that proved nothing | Only what runs is in the repository |
| Showed a risk score with weights I had made up | It could contradict the rule engine | One source of decisions: the [rules](docs/alert-engine.md), each with its limit and reason in plain sight |
| Turned off the check for silent sensors, because its alerts never closed | A dead sensor looked like a quiet field | An alert after 24 hours of silence, which [closes when the readings return](docs/alert-engine.md#silent-sensor) |

## Version 1: built within real limits

This is the story of the hackathon delivery. We wanted everything online, but had a student budget. That shaped the architecture:

- **No budget for a Kubernetes cluster in Azure.** Most of the platform ran on Azure Container Apps. A fourth service, Users, ran on a local Kubernetes cluster, which met the course requirement.
- **No hosted build agents at first.** I ran the first pipelines on an agent installed on my own machine, and later kept it to deploy to the local cluster.
- **One affordable environment.** Development was fully deployed. Staging and production are written in the pipelines, but were never enabled.

We still wanted **100% of the APIs online**, so I exposed the local one through a tunnel. The front end discovered its address at runtime, and the user never noticed that one service ran at home. **[See how it works →](docs/hybrid.md)**

Version 2.0 removes the Users service. It only recorded a login history that nothing read, while Entra ID already handles identity. **[See the decision →](docs/decisions.md#8-remove-the-users-service)**

![The 13 Azure resources of the project in one resource group](docs/images/azure-resources.png)

**[See how the Azure environment was built →](docs/azure.md)**

## What I would point out in a code review

**1. No reading is saved without its event.** The reading and its outbox message share one database commit; a background worker publishes them afterwards and waits for the broker to confirm. Delivery is at least once, so Alerts ignores a reading it has already processed, and a message that keeps failing goes to a dead-letter queue. Repeating the tests on CI showed that the RabbitMQ client sometimes reports a refused message as confirmed, which would lose it; [`PublishConfirms`](Shared/FIAP.AgroSolutions.Messaging/PublishConfirms.cs) closes that gap.
[`ReadingService`](SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/Services/ReadingService.cs) · [`OutboxPublisher`](Shared/FIAP.AgroSolutions.Messaging/Outbox/OutboxPublisher.cs) · [`QueueConsumer`](Shared/FIAP.AgroSolutions.Messaging/QueueConsumer.cs) · [`Tests with a real RabbitMQ`](Shared/FIAP.AgroSolutions.Messaging.Tests)

**2. The rule engine understands time.** "Below the limit of this crop for 24 hours" needs memory, not just a comparison. The engine keeps a state per field and rule, tracks when a condition started, avoids repeating active alerts and closes them once the value is safely back. Drought limits by crop come from [FAO-56](docs/alert-engine.md#drought-limit-by-crop), and each alert says why it was raised.
[`AlertEngineService`](Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/AlertEngineService.cs) · [How it works](docs/alert-engine.md)

**3. Every deployment could be traced to a build.** In version 1, images carried an environment tag and an immutable build tag, Azure revisions included the build number, and the API pipelines ended by reporting what was actually running.
[`farm-ci.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/farm-ci.yml) · [How it works](docs/ci-cd.md)

## Version 1: from commit to cloud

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

This run can be followed end to end: PR 82 → commit [`44b713e`](https://github.com/denisvr/AgroSolutions/commit/44b713e) → 9 tests passed → image `build-121` → development.

**[Follow the full delivery process →](docs/ci-cd.md)**

## Watching it run

![One trace in Jaeger, 825 ms long: the POST of a reading in Sensor Ingestion, its publication, and its processing in Alerts](docs/images/trace-reading-to-alert.png)

<div align="center"><sub>Version 2.0, running locally: one reading, from the request to the alert, across two services and a queue.</sub></div>

![Grafana dashboard with requests per service, 95th percentile latency, active requests, 332 events processed in 10 minutes, success rate and error status](docs/images/grafana-dashboard.png)

<div align="center"><sub>Version 1: Grafana during the demo, while the platform processed a simulated month of readings.</sub></div>

**[Explore observability →](docs/observability.md)**

## Decisions and trade-offs

| Decision | Gained | Paid |
|---|---|---|
| Microservices, one database each | Independent deployment and evolution | More infrastructure than an MVP strictly needs |
| Transactional outbox | A saved reading always has its event recorded | About a second of extra latency when idle |
| Rule parameters in the database, behaviour in code | Thresholds change without a deployment | New rule types still need code |
| Version 1: Container Apps for most services, Kubernetes for one | Low cost and effort, plus hands-on Kubernetes | Two deployment models to maintain |
| Entra ID instead of custom login | No passwords stored | Real sign-in requires an Entra tenant; running locally uses a development-only sign-in |
| Public demonstration with an imitated back end | Anyone can try the screens, at no cost | It shows nothing of the services, and a copy of the rules has to follow the engine |

**[Read the decision records →](docs/decisions.md)**

## From the course to the code

| Studied | Applied |
|---|---|
| Clean Architecture, SOLID | `Api`, `Application`, `Domain` and `Infrastructure` projects in every service |
| Microservices, messaging | Four services in version 1, three today; RabbitMQ, transactional outbox |
| ASP.NET Core, EF Core | REST APIs, migrations, SQL Server |
| Software quality | xUnit tests for the rules, the persistence and the HTTP API of each service, with in-memory SQLite; messaging tests with a real RabbitMQ |
| Docker, Kubernetes | One Dockerfile per API, [manifests](https://github.com/denisvr/AgroSolutions/tree/hackathon-final/Users/ks8/base) and pipeline rollout in version 1 |
| Azure DevOps | Multi-stage YAML, environments and a self-hosted agent in version 1 |
| Serverless | [Azure Function](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/Frontend/agro-frontend/api/config/index.js) for runtime configuration, in version 1 |
| Monitoring | OpenTelemetry metrics and traces, Prometheus, Jaeger, health checks; Grafana in version 1 |

## Run

With Docker, one command starts the whole system: SQL Server, RabbitMQ, the three APIs and the web app. No Azure account is needed.

```bash
docker compose up --build
```

On Windows, double-clicking `start.cmd` does the same and opens the browser. Without it, open `http://localhost:4200` and sign in as Ana or Bruno. This sign-in has no password and works only in development builds. To also see traces and metrics, run `docker compose --env-file observability.env up --build`. Addresses, API calls, reset and how to use your own Entra ID are in [Running locally](docs/running-locally.md).

## Run the tests

You need the .NET 10 SDK and, for the front end, Node.js 24. The first command starts RabbitMQ in a container, so it needs Docker:

```bash
dotnet test Shared/FIAP.AgroSolutions.Shared.slnx
dotnet test Farm/FIAP.AgroSolutions.Farm.slnx
dotnet test SensorIngestion/FIAP.AgroSolutions.SensorIngestion.slnx
dotnet test Alerts/FIAP.AgroSolutions.Alerts.slnx
cd Frontend/agro-frontend && npm ci && npm test -- --watch=false
```

Three end-to-end tests drive the running system in a browser: a simulated drought until its alert is resolved, a farm and a field placed on the map, and the choice of language. See [Running locally](docs/running-locally.md#end-to-end-tests).

[GitHub Actions](.github/workflows/ci.yml) builds and tests every service and the front end on each pull request and each push to `main`. It also starts the whole system with Docker Compose for a short smoke check and the end-to-end tests. [Another workflow](.github/workflows/demo.yml) tests and publishes the [demonstration page](docs/running-locally.md#the-demonstration-page).

## Status and what comes next

The [`hackathon-final`](../../tree/hackathon-final) tag marks the code **as delivered**, except for a database password that was removed. Version 2.0 is on `main`. The system itself is not deployed: only the [demonstration page](https://denisvr.github.io/AgroSolutions/) is public, and it has no services behind it. The Azure environment is no longer online, so the screenshots of version 1 come from the recorded demo. The code comments are in Portuguese.

Not verified yet in version 2.0: the English, Spanish and French texts by a native speaker, sign-in with a real Entra ID tenant, Apple Silicon, and a screen reader.

What to expect about security is in [SECURITY.md](SECURITY.md).

The main gap is reproducibility: there is no infrastructure as code, and the Grafana dashboard of version 1 was not versioned.

## About me

I'm **Denis Silva**, a .NET developer with 12 years of experience.

This was submitted by a team of four. I designed the architecture and wrote nearly all of the code in this repository: 84 of the 85 non-merge commits are mine. The history came from Azure DevOps, so you can follow how it was built. Only that password and personal data were removed from it, which changed the commit IDs.

[LinkedIn](https://www.linkedin.com/in/denisvr01) · [GitHub](https://github.com/denisvr) · [Docker Hub](https://hub.docker.com/u/denisvr)

## License

[MIT](LICENSE)
