# Alert engine

The engine answers one question for every reading: **does this field need attention?**

A simple comparison is not enough. "Soil moisture below 30%" can be noise; "below 30% for 24 hours" is a drought. The engine needs memory, and it must not flood the farmer with repeated alerts.

## A hybrid design

- **Parameters live in the database:** metric, operator, threshold, duration, cooldown, severity and message.
- **Behaviour lives in code:** each rule kind is an evaluation strategy.

Thresholds can change without a deployment, while the logic stays typed, testable and easy to debug.

| Kind | Fires when | Used for |
|---|---|---|
| `ThresholdDuration` | A condition holds for a period | Drought, waterlogging, heat, cold |
| `ThresholdInstantCooldown` | A limit is crossed, then waits before firing again | Heavy rain |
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
    loop Every 5 s when idle
        P->>D: Read pending messages (up to 50)
        P->>Q: Publish to sensor.readings
        P->>D: Mark as processed
    end
    Q->>A: Deliver event
    A->>E: Process reading
    E->>B: Load rules and field state
    E->>B: Save reading, state and any alerts
    A-->>Q: Acknowledge
```

## How a duration rule behaves

```mermaid
stateDiagram-v2
    [*] --> Normal
    Normal --> Counting: condition met
    Counting --> Normal: condition ends
    Counting --> Alerting: held long enough
    Alerting --> Normal: condition ends
    Alerting --> Counting: alert resolved, condition continues
```

Durations use the time the sensor **measured** the value, not when it arrived. A month of history can therefore be replayed in minutes and still be evaluated against its original timeline.

While an alert of the same type is active for a field, the engine does not create another one.

## Configured rules

| Rule | Condition | Intended duration | Seeded for the demo |
|---|---|---|---|
| Drought | Soil moisture < 30% | 24 h | 2 min |
| Waterlogging | Soil moisture > 80% | 12 h | 2 min |
| Heat stress | Temperature ≥ 35 °C | 2 h | 2 min |
| Cold stress | Temperature ≤ 5 °C | 1 h | 60 min |
| Disease risk | Moisture ≥ 70% and 20–32 °C | 12 h | 2 min |
| Heavy rain | Rain ≥ 20 mm | Immediate | 1 min cooldown |
| Extreme rain | Rain ≥ 50 mm | 60 min window | Threshold missing, see below |
| No rain | Total rain < 1 mm | 7 days, from its key | 10 min window |

![Configured rules in the application](images/app-rule-engine.png)

## Known issues

- **Extreme rain** has no threshold in the seed data, so it defaults to 0 and is always met once the window has three readings. The screenshot shows it as `GreaterOrEqual 0`.
- **Demo durations** are shorter than the rule names say.
- **Failed messages** are rejected without being requeued. This avoids endless retries but loses the message; a dead-letter queue is the right fix.
- **Offline sensor detection** exists in code but is disabled, because its alerts had no automatic resolution.

## Where to look

- [`AlertEngineService`](../Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/AlertEngineService.cs): evaluation logic
- [`SensorReadingConsumer`](../Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/Consumers/SensorReadingConsumer.cs): RabbitMQ consumer
- [`RulesSeeder`](../Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/Persistence/Seed/RulesSeeder.cs): initial rules
- [`AlertEngineServiceTests`](../Alerts/src/FIAP.AgroSolutions.Alerts.Tests/Unit/Application/Services/AlertEngineServiceTests.cs): unit tests
