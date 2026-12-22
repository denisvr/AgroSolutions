# Architecture

## Requirements and how they were met

| Requirement | Solution |
|---|---|
| Farmer sign-in | Microsoft Entra ID, with login history in the Users service |
| Farms and fields with their crop | Farm API and management pages |
| Ingest soil moisture, temperature and rainfall | Sensor Ingestion API, plus a simulator |
| Historical charts and a status per field | Angular dashboard |
| Alerts, such as moisture below 30% for 24 hours | [Rule engine](alert-engine.md) in the Alerts service |
| Microservices | Four services, split by business capability |
| Messaging | RabbitMQ with a transactional outbox |
| Kubernetes | Users service on a local cluster |
| Observability | [Prometheus and Grafana](observability.md) |
| Automated CI/CD | [Six Azure DevOps pipelines](ci-cd.md) |
| *Optional:* weather API | Open-Meteo forecast and history |

Of the other optional items, a NoSQL database and an API gateway were not implemented. Serverless was used for front-end configuration, not for ingestion.

## Components

| Component | Responsibility | Ran on |
|---|---|---|
| [Farm API](../Farm) | Farms, fields and weather forecast, cached for 10 minutes | Container Apps |
| [Sensor Ingestion API](../SensorIngestion) | Validates and stores readings, publishes events, simulates sensors | Container Apps |
| [Alerts API](../Alerts) | Consumes readings, evaluates rules, serves alerts, status and chart data | Container Apps |
| [Users API](../Users) | User profile and login history | Kubernetes |
| [Web app](../Frontend/agro-frontend) | User interface | Static Web Apps |
| [Runtime config](../Frontend/agro-frontend/api/config) | Tells the web app where the Users API is | Azure Functions |
| RabbitMQ | Durable `sensor.readings` queue | Container Apps |
| [Prometheus](../Observability/Prometheus), Grafana | Metrics and dashboard | Container Apps |

## Inside a service

```mermaid
flowchart TB
    api["<b>Api</b><br/>Controllers, authentication, health, metrics"]
    app["<b>Application</b><br/>Use cases, DTOs, interfaces"]
    domain["<b>Domain</b><br/>Entities, enums"]
    infra["<b>Infrastructure</b><br/>EF Core, RabbitMQ, external APIs"]
    api --> app
    api --> infra
    infra --> app
    app --> domain
```

Business logic depends on interfaces, and `Infrastructure` implements them. That is why the rule engine can be unit tested without a database or a broker.

## Data ownership

Each service owns its database, and no service reads another's tables.

```mermaid
erDiagram
    FARM ||--o{ FIELD : contains
    SENSOR_READING ||..|| OUTBOX_MESSAGE : "saved together"
    FIELD_STATE ||--o{ RULE_STATE : tracks
    ALERT_RULE ||..o{ RULE_STATE : "by RuleKey"
    USER ||--o{ LOGIN_HISTORY : has

    FARM {
        guid Id
        guid OwnerUserId
        string Name
        decimal Latitude
        decimal Longitude
    }
    FIELD {
        guid Id
        guid FarmId
        string Crop
    }
    SENSOR_READING {
        guid Id
        guid FieldId
        decimal SoilMoisturePercent
        decimal TemperatureC
        decimal RainMm
        datetime MeasuredAtUtc
    }
    OUTBOX_MESSAGE {
        guid Id
        string Payload
        datetime ProcessedAtUtc
        int AttemptCount
    }
    ALERT_RULE {
        string RuleKey
        enum Kind
        decimal ThresholdValue
        int DurationMinutes
    }
    RULE_STATE {
        guid FieldId
        string RuleKey
        datetime WindowStartUtc
        bool AlertActive
    }
```

Alerts keeps its own copy of the readings, built from events. It can evaluate rules and draw charts even if Sensor Ingestion is offline. The cost is duplicated data that is eventually consistent.

## Security

```mermaid
sequenceDiagram
    participant U as Farmer
    participant W as Web app
    participant E as Microsoft Entra ID
    participant A as APIs

    U->>W: Open application
    W->>E: Sign in with OpenID Connect
    E-->>W: Access token (JWT)
    W->>A: Request + bearer token
    A->>A: Validate issuer, audience and signature
    A-->>W: Response
```

The application never handles passwords. Business endpoints require a valid token, while health and metrics endpoints are public.

**Known gap:** the Farm API filters data by owner, but Alerts and Sensor Ingestion only check that the caller is signed in.

## Cloud resources

![The 13 Azure resources used by the project](images/azure-resources.png)

| Resource | Count | Region |
|---|---|---|
| Container Apps: 3 APIs, RabbitMQ, Prometheus, Grafana | 6 | Spain Central |
| Container Apps environment | 1 | Spain Central |
| Log Analytics workspace | 1 | Spain Central |
| Azure SQL server and databases | 1 + 3 | West US 2 |
| Static Web App | 1 | West Europe |

The APIs and their databases were in different continents, which adds latency to every query. That is acceptable for a demo, but in production they belong in the same region.

## Hybrid connectivity

```mermaid
flowchart LR
    web["Web app<br/>Azure"] -- "1. GET /api/config" --> fn["Azure Function"]
    fn -- "2. current address" --> web
    web -- "3. HTTPS" --> ngrok["ngrok tunnel"]
    ngrok --> svc["Kubernetes service"] --> pod["Users API pod"]
```

The tunnel address changes on every restart. It is stored as a setting and read at runtime, so the front end does not need a new build.

## Original diagrams

These are the diagrams from the original project wiki.

![Original architecture diagram](images/architecture.png)

![Original sequence diagram](images/alert-sequence.png)
