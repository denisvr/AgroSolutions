# Product tour

The application as it ran on Azure in February 2026. Screenshots come from the [recorded demo](https://www.youtube.com/watch?v=s24TW8aGrFE) (13 minutes, in Portuguese).

## The story

A farmer signs in, opens a field and generates 30 days of readings. The platform stores them, evaluates the rules and shows what happened: soil moisture dropped below 30%, and the temperature later crossed 35 °C.

There are no physical sensors. The temperature and rainfall are **real hourly history from Open-Meteo** for the coordinates of the field, with slight noise added. Soil moisture is estimated from them: rain adds water, heat evaporates it.

## Dashboard

![Field dashboard](images/app-dashboard.png)

| Area | What it shows |
|---|---|
| Field status | Overall state, and the rule that caused it |
| Device health | Whether the sensor is still reporting |
| Field risk | A score from 0 to 100, with its main reasons |
| Charts | Soil moisture against the drought limit (30% in the screenshot; today it depends on the crop), temperature and rainfall |
| Active alerts | What fired, when, why and how severe it is |
| Weather | Forecast for the exact coordinates of the field |

The **risk score** combines sensor health, active alerts, soil moisture and the rain forecast. For example, dry soil scores higher when no rain is expected in the next three days. It is calculated in the [dashboard component](../Frontend/agro-frontend/src/app/features/dashboard/pages/overview/overview.page.ts).

## Alerts

![Alert history with active and resolved alerts](images/app-alerts.png)

A complete history of active and resolved alerts, with filters. An alert closes by itself when the condition ends, and can also be resolved individually or all at once. If the condition continues, a new alert is raised later.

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

Each simulation replaces the readings and alerts of the field, so scenarios do not mix. Simulated readings then follow the same path as real ones: storage, outbox, RabbitMQ and rule engine. An alert only appears if the simulated period is long enough for its rule.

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
