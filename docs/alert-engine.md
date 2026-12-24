# Alert engine

The engine answers one question for every reading: **does this field need attention?**

A simple comparison is not enough. "Soil moisture below 30%" can be noise; "below 30% for 24 hours" is a drought. The engine needs memory, it must not flood the farmer with repeated alerts, and it must close an alert when the situation returns to normal.

## What the soil moisture percentage means

`SoilMoisturePercent` is the **percentage of available water** in the soil: 100 is field capacity and 0 is the wilting point. The crop limits below only make sense on this scale.

A sensor that reports volumetric water content must be converted before sending, using the field capacity and wilting point of its soil: `100 × (content − wilting point) / (field capacity − wilting point)`. The system does not convert. Readings outside 0 to 100 are refused.

## Drought limit by crop

A crop can use a fraction *p* of the total available water before water stress starts. The drought limit is what is left: `(1 − p) × 100`.

The values of *p* are from [FAO Irrigation and Drainage Paper 56, chapter 8, Table 22](https://www.fao.org/4/x0490e/x0490e0e.htm), for a crop evapotranspiration of about 5 mm/day.

| Crop (as typed in the field) | Table entry | *p* | Drought limit |
|---|---|---|---|
| Soja | Soybean | 0.50 | 50% |
| Milho | Maize, grain | 0.55 | 45% |
| Algodão | Cotton | 0.65 | 35% |
| Café | Coffee | 0.40 | 60% |
| Feijão | Dry beans | 0.45 | 55% |
| Cana-de-açúcar, Cana | Sugar cane | 0.65 | 35% |
| Milheto | Millet | 0.55 | 45% |
| Pastagem, Pasto | Grazing pasture | 0.60 | 40% |

The crop is free text. Case, accents and surrounding spaces are ignored. Any other crop, or a field whose crop is not yet known, uses the threshold of the drought rule (30%). `GET /api/rule-engine/crop-limits` returns this table (one entry per crop, without the aliases) and that default.

**Only this table comes from a source.** The general 30% limit, the waterlogging, heat, cold, disease and rain limits, the margins, the 6 hour gap, the 24 hour rain interval and the 24 hours of the silent sensor are choices of this project.

Farm announces the crop when a field is created and when its crop changes. A change is used from the next reading.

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
| `Silence` | A field that has sent readings sends none for a period | Silent sensor |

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

Every rule about measured values uses the time the sensor **measured** the value, never the server clock. The exception is the [silent sensor](#silent-sensor), which has no measurement to take a time from. A month of history can therefore be replayed in minutes and still be evaluated against its original timeline.

- **Gaps.** When a reading comes more than 6 hours after the previous one, the data is no longer continuous: a duration starts counting again, and a total below a limit cannot be concluded until the whole window has data. Gaps of up to 6 hours are accepted.
- **Late readings.** A reading measured before the latest one is stored, but the rules are not evaluated and the last known values do not change. Later window totals include it.
- **Missing data.** The engine runs only when a reading arrives, so silence neither opens nor closes an alert of these rules. Silence has its own rule, below.

## Silent sensor

A field that has already had a reading and receives none for 24 hours gets one warning of type `SensorStale`. A check in the Alerts service runs every minute; the first one comes a minute after the start, so that the readings waiting in the queue are processed first.

- It counts from the time the last reading was **received**: a late reading still shows that the sensor is alive.
- There is one alert per silence. Resolved by hand, it does not come back until the sensor returns and goes silent again.
- It closes at the next check after a reading arrives, and records the time that reading was received.
- A field that never had a reading, or was deleted, raises nothing. The open alert of a deleted field is closed.
- A disabled rule does nothing: alerts already open stay as they are.

## How a duration rule behaves

```mermaid
stateDiagram-v2
    [*] --> Normal
    Normal --> Counting: condition met
    Counting --> Normal: condition ends
    Counting --> Counting: gap over 6 h, count restarts
    Counting --> Alerting: held for the whole duration
    Alerting --> Alerting: inside the margin
    Alerting --> Normal: past the margin, alert closed
    Alerting --> ResolvedByHand: user resolves
    ResolvedByHand --> ResolvedByHand: inside the margin
    ResolvedByHand --> Alerting: still met after the interval
    ResolvedByHand --> Normal: past the margin
```

## Margin

A value that hovers around a limit would open and close an alert again and again. A duration rule therefore has a **margin**: while its alert is active, the condition ends only when the value passes the limit by that much. A soybean drought opens below 50% and closes at 55% or more; heat stress opens at 35 °C and closes below 34 °C.

- A reading between the limit and the margin changes nothing: it neither closes the alert nor raises a new one.
- The margin affects neither when an alert opens nor the count before it.
- In the disease rule, the margin applies to moisture only. The temperature leaving 20–32 °C ends the condition.
- Rain rules have no margin.

## Window totals

A window rule adds the rain measured in the last period, including the current reading. A total above a limit is conclusive even if readings are missing. A total below a limit is conclusive only when the data has been continuous for the whole window.

## Opening and closing alerts

- Each rule has at most one open alert per field, so a heavy rain warning and an extreme rain alert can be open together. A unique index guards this.
- An alert is closed by the first reading that shows the condition ended, and records that reading's measured time. The [silent sensor](#silent-sensor) alert is closed by the periodic check instead.
- The rain event rules (heavy and extreme rain) stay open until 24 hours pass since the condition was last met.
- If the user resolves an alert and the condition continues, the rule fires again only after its interval since the last alert: the cooldown, or the duration when there is none.

## State of the rules

`GET /api/rule-engine/state?fieldId=` returns, for each rule already evaluated on the field, and for the silent sensor rule once the field has had a reading:

| Field | Meaning |
|---|---|
| `alertActive` | The rule fired and its condition has not ended, even if the alert was resolved by hand. For the silent sensor: an alert was opened for the current silence |
| `minutesInCondition` | Measured minutes since a duration rule started counting; null when it is not counting |
| `cooldownRemainingMinutes` | Minutes until the rule may open another alert. It has a value only after an alert was resolved by hand, while the condition has not ended and the interval above is running. Otherwise null, also while the alert is open |
| `insufficientData` | True when a window rule cannot tell yet: the data does not cover the whole window and the total does not decide by itself. It tells "not enough data" apart from "condition not met". False for the other rules |

Both times are counted from the latest measurement of the field, like the rules. They are null for the silent sensor. `insufficientData` is worked out from the stored readings, late ones included.

## Configured rules

| Rule | Condition | Time | Closes |
|---|---|---|---|
| Drought | Soil moisture below the crop limit, else < 30% | For 24 h | At the limit + 5 or more |
| Waterlogging | Soil moisture > 80% | For 12 h | At 75% or less |
| Heat stress | Temperature ≥ 35 °C | For 2 h | Below 34 °C |
| Cold stress | Temperature ≤ 5 °C | For 1 h | Above 6 °C |
| Disease risk | Moisture ≥ 70% and 20–32 °C | For 12 h | Below 65%, or temperature outside the range |
| Heavy rain (warning) | One reading with rain ≥ 20 mm | Immediate | 24 h after the last one |
| Extreme rain (critical) | Total rain ≥ 50 mm | 60 min window | 24 h after the total was last reached |
| No rain | Total rain < 1 mm | 7 day window | When it rains 1 mm or more |
| Silent sensor | No reading received | For 24 h | When readings arrive again |

An alert message of a measured rule gives the value of the reading that raised it and the limit used; for drought it also says whether the limit is the crop's or the general one.

The message is in Portuguese. So that a client can write the sentence in another language, an alert also carries the numbers behind it in `values`, stored as one JSON column:

| Field | Meaning |
|---|---|
| `limit` | The limit used |
| `measured` | The value that raised the alert, the `{value}` of the message; the window total in a window rule; the hours of the rule for the silent sensor |
| `minutes` | Duration or window of the rule; null for the one-reading rain rule and the silent sensor |
| `secondary`, `secondaryMin`, `secondaryMax` | The second metric and its range, only in the two-metric rule |
| `crop` | The crop whose own limit was applied, as typed in the field; null with the general limit and outside drought |

`values` is null for alerts created before this field existed.

At every start the seed adds the rules whose key is missing and updates the text of the messages. Limits, margins and whether a rule is enabled are kept: a database created before these values keeps its old limits, without margins. Reset it to get the current ones (`docker compose down --volumes` when running locally).

The application shows them as sentences:

![The alert rules as sentences, each with its severity and when it closes](images/app-rules.png)

## Known issues

- **A working sensor can look silent** when the Alerts consumer is more than 24 hours behind: the check sees only the readings already processed.
- **A field that never had a reading raises nothing**, so a sensor that was never connected goes unnoticed.
- **Open alerts wait for data.** An alert stays open until a later reading shows the condition ended.
- **The drought limit is approximate.** FAO-56 adjusts *p* when evapotranspiration differs from 5 mm/day, and notes that soil type matters. Neither is taken into account, nor is the growth stage of the crop.
- **Waterlogging is not saturation.** On the available water scale, saturated soil is above 100, which is not accepted. The 80% and 70% limits mean very moist soil.
- **Old databases** need a reset to get the current limits, as described above.

## Where to look

- [`AlertEngineService`](../Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/AlertEngineService.cs): evaluation logic
- [`SilentSensorService`](../Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/SilentSensorService.cs): the silent sensor check
- [`CropDroughtLimits`](../Alerts/src/FIAP.AgroSolutions.Alerts.Application/Services/CropDroughtLimits.cs): drought limit by crop
- [`QueueConsumer`](../Shared/FIAP.AgroSolutions.Messaging/QueueConsumer.cs): RabbitMQ consumer, with retries and dead letters
- [`RulesSeeder`](../Alerts/src/FIAP.AgroSolutions.Alerts.Infrastructure/Persistence/Seed/RulesSeeder.cs): initial rules
- [`AlertLifecycleTests`](../Alerts/src/FIAP.AgroSolutions.Alerts.Tests/Scenarios/AlertLifecycleTests.cs): scenarios with the seeded rules
- [`SilentSensorTests`](../Alerts/src/FIAP.AgroSolutions.Alerts.Tests/Scenarios/SilentSensorTests.cs): scenarios of the silent sensor
- [`AlertEngineServiceTests`](../Alerts/src/FIAP.AgroSolutions.Alerts.Tests/Unit/Application/Services/AlertEngineServiceTests.cs): unit tests
