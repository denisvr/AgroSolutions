# Architecture

The services described here are the current ones. Version 1, delivered for the hackathon, also had a Users service, which [version 2.0 removed](decisions.md#8-remove-the-users-service). The infrastructure is that of version 1 and is no longer online.

## Requirements and how they were met

| Requirement | Solution |
|---|---|
| Farmer sign-in | Microsoft Entra ID |
| Farms and fields with their crop | Farm API and management pages |
| Ingest soil moisture, temperature and rainfall | Sensor Ingestion API, plus a simulator |
| Historical charts and a status per field | A dashboard per field and a map of all of them |
| Alerts, such as moisture below 30% for 24 hours | [Rule engine](alert-engine.md) in the Alerts service |
| Microservices | Three services, split by business capability (four in version 1) |
| Messaging | RabbitMQ with a transactional outbox |
| Kubernetes | Version 1 ran its Users service on a [local cluster](hybrid.md) |
| Observability | [Metrics in Prometheus and traces in Jaeger](observability.md), locally; Grafana in version 1 |
| Automated CI/CD | [GitHub Actions; six Azure DevOps pipelines in version 1](ci-cd.md) |
| *Optional:* weather API | Open-Meteo forecast and history |

Of the other optional items, a NoSQL database and an API gateway were not implemented. Version 1 used serverless for front-end configuration, not for ingestion.

## Components

| Component | Responsibility | Ran on |
|---|---|---|
| [Farm API](../Farm) | Farms, fields and weather forecast, cached for 10 minutes | Container Apps |
| [Sensor Ingestion API](../SensorIngestion) | Validates and stores readings, publishes events, simulates sensors | Container Apps |
| [Alerts API](../Alerts) | Consumes readings, evaluates rules, serves alerts, status and chart data | Container Apps |
| [Web app](../Frontend/agro-frontend) | User interface | Static Web Apps |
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

The code that every API repeats, such as sign-in, error responses, metrics and health checks, lives in [`ServiceDefaults`](../Shared/FIAP.AgroSolutions.ServiceDefaults). Business code is never shared.

## Map

The front end draws the map with Leaflet and the standard tiles of [openstreetmap.org](https://www.openstreetmap.org/copyright), so the browser contacts that site. Without internet access the map stays blank and the list still works.

The map page makes two calls: the farms with their fields to Farm, and `GET /api/fields/status` to Alerts, which returns the status of every field of the signed-in user in a fixed number of queries.

## Errors

Every error uses the standard `application/problem+json` format.

| Status | When |
|---|---|
| 400 | The input is invalid. The response names each field and the reason |
| 401 | There is no valid token |
| 403 | The token does not identify a user |
| 404 | The resource does not exist, or belongs to another user. The APIs do not tell the two apart |
| 500 | An unexpected failure. The details go to the log, not to the response |
| 503 | The weather provider, Open-Meteo, did not answer or sent an unusable answer. Nothing is cached and the existing readings are kept |

Dates and times in responses are UTC and end in `Z`. The weather forecast gives calendar days, such as `2026-12-23`.

Sensor readings that are physically impossible, such as 900 °C, or dated in the future are refused before they are stored. A reading or simulation for a field that does not exist gets a 404.

A sensor that did not get the answer can send the reading again. Values are kept with two decimals, and a reading with the same field, time of measurement and three values as a stored one is that reading: it gets a 200 with it, and nothing is saved or published. A new reading gets a 201. A unique index covers two sends at the same moment. Readings of the same instant with any different value are all kept, because [the sensors of a field share one key](decisions.md#17-give-the-sensors-of-each-field-a-key). The limit: two sensors of one field that measure exactly the same values at the same instant count as one reading.

## Data ownership

Each service owns its database, and no service reads another's tables.

```mermaid
erDiagram
    FARM ||--o{ FIELD : contains
    FIELD ||..o{ KNOWN_FIELD : "copied by events"
    SENSOR_READING ||..|| OUTBOX_MESSAGE : "saved together"
    KNOWN_FIELD ||..o| SENSOR_KEY : "one per field"
    FIELD_STATE ||--o{ RULE_STATE : tracks
    ALERT_RULE ||..o{ RULE_STATE : "by RuleKey"
    ALERT_RULE ||..o{ ALERT : "by RuleKey"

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
    KNOWN_FIELD {
        guid FieldId
        guid OwnerUserId
        bool Deleted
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
    SENSOR_KEY {
        guid FieldId
        binary KeyHash
        datetime LastUsedAtUtc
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
        decimal ClearMargin
        int DurationMinutes
    }
    RULE_STATE {
        guid FieldId
        string RuleKey
        datetime WindowStartUtc
        datetime LastMetAtUtc
        bool AlertActive
    }
    ALERT {
        guid FieldId
        string RuleKey
        datetime TriggeredAtUtc
        datetime ResolvedAtUtc
    }
```

Alerts keeps its own copy of the readings, built from events. It can evaluate rules and draw charts even if Sensor Ingestion is offline. The cost is duplicated data that is eventually consistent.

Sensor Ingestion and Alerts also keep a copy of which fields exist and who owns them. Farm has its own outbox and announces every field created, deleted or given another crop, including the fields of a deleted farm. Sensor Ingestion uses the copy to refuse readings for unknown fields, and Alerts uses the crop for the [drought limit](alert-engine.md#drought-limit-by-crop).

## Messaging

| From | To | Through |
|---|---|---|
| Sensor Ingestion | Alerts | Queue `sensor.readings` |
| Farm | Sensor Ingestion, Alerts | Exchange `farm.fields`, with one queue per service |

- **Publishing:** an event is marked as processed only after RabbitMQ confirms it. A refusal by the broker counts as a failure. While the broker is offline, events wait in the outbox.
- **Consuming:** a message that fails is tried 4 times in about 20 seconds. Then it moves to the dead-letter queue, named after the original with `.dead`, with the error in the `x-error` header. A message that cannot be read goes there directly.
- **Repeated messages:** delivery is at least once. Alerts ignores a reading it already has, and field events are safe to repeat. A simulation clears a field with an event that carries its time (`clearedAtUtc`); Alerts ignores it if it already has a reading received at or after that time. A deletion wins in any order; for the crop the last event wins, so it depends on the order of delivery.
- **Tracing:** the outbox row keeps the trace of the change, and the message carries it in the `traceparent` header. See [Observability](observability.md#traces-from-a-reading-to-its-alert).
- **Dead letters:** Prometheus [raises an alert](observability.md#dead-letters) while any dead-letter queue has messages. After the cause is fixed, a command of the API images, `redeliver <queue>`, sends them back. It is a command and not an endpoint because there is no administrator role. A message is removed from the dead-letter queue only after RabbitMQ confirms the copy.
- **Broker offline:** the services start and keep answering, and reconnect by themselves. Their health checks do not include RabbitMQ.

### When a message fails

No copy of a message is discarded before the next place has confirmed that it has it.

```mermaid
flowchart TB
    db[("Outbox<br/>saved with the data")] --> pub["Publish"]
    pub -- "broker offline, message refused<br/>or no queue received it" --> db
    pub -- "confirmed" --> q[["Queue"]]
    q --> proc{"Processed?"}
    proc -- "yes" --> ack(["Acknowledged"])
    proc -- "no: wait 1, 5 and 15 s,<br/>4 attempts in all" --> proc
    proc -- "still failing,<br/>or cannot be read" --> dead[["Dead-letter queue<br/>with the error"]]
    dead --> alert["Alert in Prometheus<br/>after 1 minute"]
    alert --> fix["Someone fixes the cause"]
    fix -- "redeliver command" --> q
```

While a message waits between attempts, the consumer already holds up to 10 of the queue. If the service stops, the messages not acknowledged return to the queue.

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

The application never handles passwords. Business endpoints require a valid token, while health and metrics endpoints are public. The one exception is a sensor, which has no user to sign in.

### Sensor keys

The owner of a field can create a key for its sensors, which send it in the `X-Sensor-Key` header of `POST /api/readings`. The key sends readings of that field only and works on no other endpoint. It is shown once, when it is created; the database keeps its SHA-256 hash. It stops working when it is replaced or deleted, or when the field is deleted. A request with the header is judged by the key alone, even if it also has a token. See [decision 17](decisions.md#17-give-the-sensors-of-each-field-a-key).

| Endpoint, for the owner of the field | Answer |
|---|---|
| `GET /api/fields/{fieldId}/sensor-key` | `exists`, `createdAtUtc` and `lastUsedAtUtc`, never the key. The last use is written at most once a minute |
| `POST /api/fields/{fieldId}/sensor-key` | 201 with `key` and `createdAtUtc`; replaces the previous key |
| `DELETE /api/fields/{fieldId}/sensor-key` | 204, also when there was no key |

### Development sign-in

For running locally without a tenant, the APIs can accept `Authorization: Development <user ID>` instead of an Entra ID token. There is no password, so it is fenced off: the code exists only in Debug builds, it requires the `Development` environment, and the API refuses to start if the setting is on anywhere else. The front end includes it only in its `local` build. Ownership rules are the same in both modes. See [decision 11](decisions.md#11-add-a-development-only-sign-in).

### Data isolation

A user reaches only their own farms, fields, readings and alerts. Farm filters by the user ID in the token. Alerts and Sensor Ingestion compare it with their copy of the field's owner, through the `[OwnedField]` attribute. An endpoint that lists fields, such as `GET /api/fields/status`, filters that copy by the user ID instead. Anything that belongs to another user gets a 404, as if it did not exist. Only the alert rules are common to everyone.

Each API has an `IsolationTests` class that calls every endpoint as the owner, as another user and without signing in. It compares its list with the endpoints the API declares, so the test fails when a new endpoint is not covered.

## Infrastructure

The platform used 13 Azure resources and a local Kubernetes cluster. See [Azure infrastructure](azure.md) for the resource group and the constraints, and [Making a local service part of the cloud](hybrid.md) for the hybrid connection.

## Original diagrams

These are the diagrams from the original project wiki.

![Original architecture diagram](images/architecture.png)

![Original sequence diagram](images/alert-sequence.png)
