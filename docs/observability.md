# Observability

The APIs publish metrics and traces. Both can be seen locally; no service is deployed today.

## Running it locally

One command, in PowerShell or in Bash, starts the system with Jaeger and Prometheus:

```bash
docker compose --env-file observability.env up --build
```

| What | Address |
|---|---|
| Traces, in Jaeger | `http://localhost:16686` |
| Metrics, in Prometheus | `http://localhost:9090` |

To stop everything, including these two, use `docker compose --env-file observability.env down`; add `--volumes` to also delete the databases. Without the file, `docker compose up` starts neither and the APIs export nothing. Jaeger keeps the traces in memory, so they are lost when it stops.

## Traces: from a reading to its alert

A trace follows one reading across the services:

```mermaid
flowchart LR
    post["POST /api/readings<br/>Sensor Ingestion"] --> outbox["outbox<br/>TraceParent"]
    outbox --> publish["publish sensor.readings"]
    publish -- "traceparent header" --> process["process sensor.readings<br/>Alerts"]
    process -. event .-> alert["alert opened / closed"]
```

![One trace in Jaeger, 825 ms long: the POST of a reading in Sensor Ingestion, its publication, and its processing in Alerts](images/trace-reading-to-alert.png)

*One heavy rain reading in the local setup. The gap before the publication is the outbox waiting for its next check. When idle it checks every second; the wait is longer when it is busy or the broker is unavailable.*

- The outbox row stores the trace in which the event was written, because it is published later by a background worker. The publication continues that trace and sends the W3C `traceparent` header with the message. Its span ends when the broker confirms, and is marked as an error when the publication fails or no queue receives the message.
- The processing span covers every attempt. It is marked as an error when the message goes to the dead-letter queue.
- A message without the header, or with a malformed one, is processed as usual and starts its own trace.
- Alerts records an event on the processing span once an opened or closed alert is saved, with the rule key and the field ID.
- Field events from Farm are traced the same way, to Sensor Ingestion and Alerts.

Requests to `/health` and `/metrics` are left out. Payloads, user IDs and tokens are not added to spans; query string values are redacted by the instrumentation. Database calls have no spans of their own.

The APIs export with OTLP only when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.

A simulation sends all its readings in one request, so they all belong to the same trace.

## Metrics

- OpenTelemetry instruments ASP.NET Core and the .NET runtime in every API, plus outgoing HTTP calls. Each API exposes `/metrics`.
- Prometheus scrapes the three APIs and RabbitMQ every 15 seconds. See [`prometheus.yml`](../Observability/Prometheus/prometheus.yml). The configuration and the alert rule are built into the image.

## Dead letters

A message that keeps failing is moved to a dead-letter queue, named after its queue with `.dead`, and stays there. RabbitMQ publishes the depth of each queue at `/metrics/detailed?family=queue_coarse_metrics`, which Prometheus scrapes in a job of its own, because `/metrics` only gives totals.

The rule `DeadLetters`, in [`alerts.yml`](../Observability/Prometheus/alerts.yml), fires when a `.dead` queue has held a message for 1 minute. It shows in Prometheus at `http://localhost:9090/alerts`. There is no Alertmanager, so nothing is sent to anyone.

To act on it:

1. Find the cause. The `x-error` header of the message has the error; it can be read in the RabbitMQ management page, `http://localhost:15672`, and the log of the consumer has the details.
2. Fix it.
3. [Send the messages back](running-locally.md#dead-letters).

The rule has a test, which is not part of CI:

```bash
docker run --rm --entrypoint promtool -v "$PWD/Observability/Prometheus:/rules" -w /rules prom/prometheus:v3.13.7 test rules alerts.test.yml
```

## Version 1

Version 1 ran on Azure Container Apps with Prometheus and Grafana, and had metrics but no traces. The local setup has no Grafana.

![Grafana dashboard during the demo](images/grafana-dashboard.png)

The screenshot was taken while the platform processed a simulated month of readings. The right-hand peaks are the simulation; **332 events** had been processed in the previous 10 minutes, with no errors reported.

| Panel | Question |
|---|---|
| Requests per service | Where is the traffic? |
| Latency p95 | Are users waiting? |
| Active requests | Is work piling up? |
| Success rate, error status | Is anything failing? |
| Events processed | Is the asynchronous side keeping up? |

The last panel matters most. In an event-driven system the APIs can look healthy while events are stuck, so HTTP metrics alone are not enough. The Prometheus configuration of version 1 had its own [pipeline](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/prometheus-ci.yml).

## Health checks

| Endpoint | Checks | Meant for |
|---|---|---|
| `/health/live` | The process responds | Restarting a stuck container |
| `/health/ready` | The database is reachable | Deciding whether to send traffic |

## Lessons learned

- **Liveness must not depend on the database.** In version 1, the Kubernetes manifest for Users pointed both probes at `/health`, which checks the database. When the database was down, Kubernetes restarted a container that was perfectly healthy. The liveness probe should have used `/health/live`.
- **Dashboards are code.** The Grafana dashboard was built in the UI and was lost with the environment. Only the screenshots remain; next time it goes in the repository.
- **Metrics are not enough.** They show that something is slow, not where one reading spent its time. Version 2.0 added traces.
