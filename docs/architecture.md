# Architecture and decisions

This page is an English adaptation of the original project wiki, written in February 2026. Where the original design and the delivered code differ, the difference is noted.

## Context

The goal was an MVP that collects sensor readings from fields, evaluates agronomic rules and raises alerts that help farmers decide what to do. The brief required microservices, messaging, Kubernetes, observability and CI/CD.

![Architecture diagram](images/architecture.png)

## Decisions

### Services split by business capability

Farm, SensorIngestion, Alerts and Users each own their data and deploy on their own. Ingestion and rule evaluation have different load profiles, so keeping them apart lets each one scale and fail independently.

### Asynchronous communication

SensorIngestion publishes to the durable `sensor.readings` queue and Alerts consumes it. Ingestion does not wait for rule evaluation, and messages wait in the queue if Alerts is unavailable.

### Transactional outbox

Writing to a database and to a broker are two operations that can fail separately. The reading and its event are therefore stored in one commit. A background worker reads pending events in batches of 50 and publishes them.

Delivery is **at least once**: if the worker stops between publishing and marking an event as processed, the event is sent again. Alerts stores each reading once per `ReadingId` for that reason.

### Rules as data

| Rule kind | Behaviour | Example |
|---|---|---|
| `ThresholdDuration` | Condition must hold for a period | Soil moisture below 30% for 24h |
| `ThresholdInstantCooldown` | Fires immediately, then waits | Rainfall of 20 mm or more |
| `WindowSumThreshold` | Aggregates a time window | Accumulated rain below 1 mm |
| `DualMetricDuration` | Two metrics must hold together | High moisture and 20–32 °C, favouring disease |

The engine keeps a state per field and rule, so it knows when a condition started and when the rule last fired. The seeded durations are shortened so that alerts can be shown in a demo.

![Alert sequence diagram](images/alert-sequence.png)

### Azure Container Apps, plus one service on Kubernetes

Container Apps runs containers with scaling and revisions without a cluster to manage, which suits an MVP. The Users service runs on a local Kubernetes cluster to meet the brief and to exercise a hybrid setup: a self-hosted Azure DevOps agent deploys it, and ngrok exposes it to the cloud front end.

Because the tunnel address changes, the front end reads the Users API address at runtime from a small Azure Function instead of baking it into the build.

### Microsoft Entra ID

Authentication is delegated to Entra ID, so the application stores no passwords. The front end obtains a token through MSAL and the APIs validate it. Users records the profile and login history.

### Observability

The APIs export ASP.NET Core and runtime metrics (plus outgoing HTTP calls in all but Users) through OpenTelemetry, and Prometheus scrapes them. Grafana was used for dashboards, but they were not kept in the repository.

## Delivery

![CI/CD diagram](images/ci-cd.png)

Every image gets a mutable tag for its environment and an immutable tag with the build number, which supports traceability and rollback.

The diagram shows the **target design**. In the delivered version:

- the `develop` branch deployed automatically to the development environment;
- staging and production stages were written but disabled;
- the Users service is deployed with `kubectl`, not Helm.

The YAML files at the repository root are the original Azure DevOps pipelines, kept for reference. They do not run on GitHub.
