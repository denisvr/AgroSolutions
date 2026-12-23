# Alert engine

The engine answers one question for every reading: **does this field need attention?**

A simple comparison is not enough. "Soil moisture below 30%" can be noise; "below 30% for 24 hours" is a drought. The engine needs memory, it must not flood the farmer with repeated alerts, and it must close an alert when the situation returns to normal.

## A hybrid design

- **Parameters live in the database:** metric, operator, threshold, duration, cooldown, severity and message.
- **Behaviour lives in code:** each rule kind is an evaluation strategy.

Thresholds can change without a deployment, while the logic stays typed, testable and easy to debug.

| Kind | Fires when | Used for |
|---|---|---|
| `ThresholdDuration` | A condition holds for a period | Drought, waterlogging, heat, cold |
| `ThresholdInstantCooldown` | A limit is crossed by one reading | Heavy rain |
| `WindowSumThreshold` | The total over a time window meets a condition | Extreme rain, no rain |
| `DualMetricDuration` | Two metrics hold together for a period | Disease risk |

## From reading to alert

```mermaid
sequenceDiagram
    autonumber
    participant S as Sensor
    participant I as Sensor Ingestion API
    participant D as Ingestion DB
    participant P as Outbox publisher
    participant Q as RabbitMQ
    participant A as Alerts consumer
    participant E as Rule engine
    participant B as Alerts DB

    S->>I: POST /api/readings
    I->>D: Reading + outbox message (one commit)
    I-->>S: 201 Created
    loop Every second when idle
        P->>D: Read pending messages (up to 50)
        P->>Q: Publish to sensor.readings
        Q-->>P: Confirm
        P->>D: Mark as processed
    end
    Q->>A: Deliver event
    A->>E: Process reading
    E->>B: Load rules and field state
    E->>B: Save reading, state, and alerts opened or closed
    A-->>Q: Acknowledge
```

## Time is measured time

Every rule uses the time the sensor **measured** the value, never the server clock. A month of history can therefore be replayed in minutes and still be evaluated against its original timeline.

- **Gaps.** When a reading comes more than 6 hours after the previous one, the data is no longer continuous: a duration starts counting again, and a total below a limit cannot be concluded until the whole window has data. Gaps of up to 6 hours are accepted.
- **Late readings.** A reading measured before the latest one is stored, but the rules are not evaluated and the last known values do not change. Later window totals include it.
- **Missing data.** The engine runs only when a reading arrives, so silence neither opens nor closes an alert.

## How a duration rule behaves

```mermaid
stateDiagram-v2
    [*] --> Normal
    Normal --> Counting: condition met
    Counting --> Normal: condition ends
    Counting --> Counting: gap over 6 h, count restarts
    Counting --> Alerting: held for the whole duration
    Alerting --> Normal: condition ends, alert closed
    Alerting --> ResolvedByHand: user resolves
    ResolvedByHand --> Alerting: still met after the interval
    ResolvedByHand --> Normal: condition ends
```

## Window totals

A window rule adds the rain measured in the last period, including the current reading. A total above a limit is conclusive even if readings are missing. A total below a limit is conclusive only when the data has been continuous for the whole window.

## Opening and closing alerts

- Each rule has at most one open alert per field, so a heavy rain warning and an extreme rain alert can be open together. A unique index guards this.
- An alert is closed by the first reading that shows the condition ended, and records that reading's measured time.
- The rain event rules (heavy and extreme rain) stay open until 24 hours pass since the condition was last met.
- If the user resolves an alert and the condition continues, the rule fires again only after its interval since the last alert: the cooldown, or the duration when there is none.

## Configured rules

| Rule | Condition | Time | Closes |
|---|---|---|---|
| Drought | Soil moisture < 30% | For 24 h | When moisture recovers |
| Waterlogging | Soil moisture > 80% | For 12 h | When moisture drops |
| Heat stress | Temperature ≥ 35 °C | For 2 h | When it cools |
| Cold stress | Temperature ≤ 5 °C | For 1 h | When it warms |
| Disease risk | Moisture ≥ 70% and 20–32 °C | For 12 h | When either ends |
| Heavy rain (warning) | One reading with rain ≥ 20 mm | Immediate | 24 h after the last one |
| Extreme rain (critical) | Total rain ≥ 50 mm | 60 min window | 24 h after the total was last reached |
| No rain | Total rain < 1 mm | 7 day window | When it rains 1 mm or more |

The rules are seeded only into an empty table. A database created before these values keeps its old rules: reset it (`docker compose down --volumes` when running locally).

The screenshot shows the rules of version 1, with shorter demo values and no threshold for extreme rain.

![Configured rules in the application](images/app-rule-engine.png)

## Known issues

- **A silent sensor raises no alert.** Version 1 had a disabled offline check, which was removed.
- **Open alerts wait for data.** An alert stays open until a later reading shows the condition ended.
- **Old databases** need a reset to get the current rules, as described above.

## Where to look

- [`AlertEngineService`](../Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/AlertEngineService.cs): evaluation logic
- [`QueueConsumer`](../Shared/FIAP.AgroSolutions.Messaging/QueueConsumer.cs): RabbitMQ consumer, with retries and dead letters
- [`RulesSeeder`](../Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/Persistence/Seed/RulesSeeder.cs): initial rules
- [`AlertLifecycleTests`](../Alerts/src/FIAP.AgroSolutions.Alerts.Tests/Scenarios/AlertLifecycleTests.cs): scenarios with the seeded rules
- [`AlertEngineServiceTests`](../Alerts/src/FIAP.AgroSolutions.Alerts.Tests/Unit/Application/Services/AlertEngineServiceTests.cs): unit tests
