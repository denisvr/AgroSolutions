# Product tour

The pages of the application. Except for the map, the screenshots show version 1 on Azure in February 2026 and come from the [recorded demo](https://www.youtube.com/watch?v=s24TW8aGrFE) (13 minutes, in Portuguese).

## The story

A farmer signs in, opens a field and generates 30 days of readings. The platform stores them, evaluates the rules and shows what happened: soil moisture dropped below 30%, and the temperature later crossed 35 °C.

There are no physical sensors. The temperature and rainfall are **real hourly history from Open-Meteo** for the coordinates of the field, with slight noise added. Soil moisture is estimated from them: rain adds water, heat evaporates it.

## Map

![Map of the fields](images/app-map.jpg)

Added in version 2.0. It is the home page, and answers one question: which field needs attention now?

- Each field has one state, worst first: **critical**, **warning** (an open alert), **no data** (no reading ever, or none received in the last 24 hours) and **normal**.
- A list, sorted by state and then by name, gives the first active alert, soil moisture against the drought limit of the crop, and how long ago the last reading arrived.
- The map marks each field at its own coordinates, or else at those of its farm. Fields at the same point share a marker.
- Selecting a row moves the map close to the field; selecting a marker finds the row. From there its field page opens.

If the state cannot be loaded, fields appear as unavailable, never as normal. The page does not refresh by itself.

## Field page

![Field page of a soybean field: attention state, one drought alert, and 30 days of soil moisture against the crop limit](images/app-field.png)

| Area | What it shows |
|---|---|
| Header | A choice of field and of period (24 hours, 7 days or 30 days), when the data was loaded, refresh and simulate |
| State | The same state as on the map, the last reading, soil moisture against the drought limit, temperature, and the rain in the period |
| Active alerts | Severity, message and when each one started, critical first, with a link to the alerts of this field |
| Charts | Soil moisture with the drought limit, temperature and rainfall. Hours without readings are left empty. The same values are available in a table |
| Forecast | Current weather and the next 5 days from Open-Meteo, with the rain expected in 3 days |

Each area loads on its own and shows its own error, so a failed call never looks like missing data. A field without readings shows "no data" and dashes, never zeros.

The version 1 dashboard also had a risk score, trends, minimum and maximum values and written "insights". They are gone: their weights were invented in the front end and competed with the [rule engine](alert-engine.md).

## Alerts

![Open alerts of every field, each with its severity, type, field, farm and a button to resolve it](images/app-alerts.png)

| View | What it shows |
|---|---|
| All fields (`/alerts`) | The open alerts of every field, critical first and then newest, each with its field and farm |
| One field (`/alerts?fieldId=...`) | Open alerts, resolved ones or both, 50 at a time, and a button that resolves the open ones listed, after a confirmation |

Each alert gives its severity, type, message and when it started; a resolved one also says when. An alert closes by itself when the condition ends, and can also be resolved by hand. Resolving does not change the field: if the condition continues, a new reading can raise the alert again after the interval of the rule (see [Alert engine](alert-engine.md#opening-and-closing-alerts)).

## Rule engine

![Configured rules with kind, metric, condition, duration and state](images/app-rule-engine.png)

This page makes the engine transparent. It lists the configured rules and, for a selected field, the current state of each one. The screenshot shows the rules of version 1; see [Alert engine](alert-engine.md) for the current ones.

## Other pages

- **Farms:** create and edit farms and fields, with their crop and coordinates.
- **Sensor:** raw readings, including the delay between measurement and arrival. Useful for troubleshooting.

## Simulation scenarios

| Scenario | Purpose |
|---|---|
| Weather history | Replays real weather for up to 60 days |
| `drought`, `norain` | Dry conditions |
| `heavyrain`, `waterlogging` | Excess water |
| `heat` | Sustained high temperature |
| `disease` | Warm and moist conditions that favour disease |
| `normal` | Healthy baseline |

The field page offers weather history (30 days), `drought`, `heavyrain` and `disease`; the others are available through the [API](running-locally.md#calling-an-api). Each simulation replaces the readings and alerts of the field, so scenarios do not mix. Readings are processed in the background: the page refreshes a few times and then asks you to use its refresh button if some are still missing. Weather history with a step above one hour gives each reading the rain of the hours skipped. Simulated readings then follow the same path as real ones: storage, outbox, RabbitMQ and rule engine. An alert only appears if the simulated period is long enough for its rule.

## Video guide

| Time | Topic |
|---|---|
| [0:07](https://www.youtube.com/watch?v=s24TW8aGrFE&t=7s) | Architecture |
| [1:01](https://www.youtube.com/watch?v=s24TW8aGrFE&t=61s) | Pipelines |
| [2:10](https://www.youtube.com/watch?v=s24TW8aGrFE&t=130s) | Azure resources |
| [2:44](https://www.youtube.com/watch?v=s24TW8aGrFE&t=164s) | Prometheus and Grafana |
| [4:22](https://www.youtube.com/watch?v=s24TW8aGrFE&t=262s) | Kubernetes |
| [4:50](https://www.youtube.com/watch?v=s24TW8aGrFE&t=290s) | Sign-in and dashboard |
| [5:19](https://www.youtube.com/watch?v=s24TW8aGrFE&t=319s) | Simulations and alerts |
| [11:07](https://www.youtube.com/watch?v=s24TW8aGrFE&t=667s) | Rule engine |
