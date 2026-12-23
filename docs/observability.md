# Observability

![Grafana dashboard during the demo](images/grafana-dashboard.png)

The screenshot was taken while the platform processed a simulated month of readings. The right-hand peaks are the simulation; **332 events** had been processed in the previous 10 minutes, with no errors reported.

```mermaid
flowchart LR
    subgraph services["Azure Container Apps"]
        farm["Farm /metrics"]
        ingest["Sensor Ingestion /metrics"]
        alerts["Alerts /metrics"]
        mq["RabbitMQ :15692/metrics"]
    end
    prom["Prometheus<br/>every 15 s"] -- scrape --> farm & ingest & alerts & mq
    graf["Grafana"] -- query --> prom
```

## What the dashboard answers

| Panel | Question |
|---|---|
| Requests per service | Where is the traffic? |
| Latency p95 | Are users waiting? |
| Active requests | Is work piling up? |
| Success rate, error status | Is anything failing? |
| Events processed | Is the asynchronous side keeping up? |

The last panel matters most here. In an event-driven system the APIs can look healthy while events are stuck, so HTTP metrics alone are not enough.

## Implementation

- **Metrics:** OpenTelemetry instruments ASP.NET Core and the .NET runtime in every API, plus outgoing HTTP calls. Each API exposes `/metrics`.
- **Labels:** Prometheus relabels long Azure host names into short service names such as `agro-farm`. See [`prometheus.yml`](../Observability/Prometheus/prometheus.yml).
- **Packaging:** the configuration is built into a Prometheus image. In version 1, it had its own [pipeline](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/prometheus-ci.yml).

## Health checks

| Endpoint | Checks | Meant for |
|---|---|---|
| `/health/live` | The process responds | Restarting a stuck container |
| `/health/ready` | The database is reachable | Deciding whether to send traffic |

## Lessons learned

- **Liveness must not depend on the database.** In version 1, the Kubernetes manifest for Users pointed both probes at `/health`, which checks the database. When the database was down, Kubernetes restarted a container that was perfectly healthy. The liveness probe should have used `/health/live`.
- **Dashboards are code.** The Grafana dashboard was built in the UI and was lost with the environment. Only the screenshots remain; next time it goes in the repository.
- **Tracing is the next step.** Metrics show that something is slow. Distributed traces would follow one reading from the API, through RabbitMQ, to its alert.
