# Decision records

The main technical decisions, written in English from the original wiki, the code and the recorded presentation. The "today" notes are a later review.

## 1. Split the system into four services

- **Context:** managing farms, receiving readings and evaluating rules change for different reasons and have different load.
- **Decision:** Farm, Sensor Ingestion, Alerts and Users, each with its own database and pipeline.
- **Consequence:** they deploy and fail independently, but there is more to operate, and data is duplicated between services.
- **Update:** version 2.0 has three services. See [decision 8](#8-remove-the-users-service).
- **Today:** the brief required microservices. For a real MVP with one team, I would consider a modular monolith first.

## 2. Communicate through events

- **Context:** sensors send data in bursts, and rule evaluation is slower than storing a reading.
- **Decision:** publish readings to RabbitMQ and evaluate them asynchronously.
- **Consequence:** ingestion stays fast and Alerts can catch up after an outage. Alerts appear with a short delay, which is fine for conditions measured in hours.

## 3. Use a transactional outbox

- **Context:** saving a reading and publishing an event are two operations; a crash between them would lose the event.
- **Decision:** save both in one commit and publish from a background worker.
- **Consequence:** events are delivered at least once, so the consumer must tolerate duplicates. An idle worker adds a short delay.
- **Update:** version 1 marked an event as processed as soon as it was sent. Version 2.0 waits for the broker to confirm it. See [decision 10](#10-tell-the-other-services-which-fields-exist).

## 4. Keep rule parameters in the database and behaviour in code

- **Context:** thresholds vary by crop and region, but a fully configurable rule language would be a project of its own.
- **Decision:** four evaluation strategies in code, configured by database rows.
- **Consequence:** tuning needs no deployment; a new type of rule does.

## 5. Use Container Apps, with one service on Kubernetes

- **Context:** the goal was to have everything online. The brief required Kubernetes, but there was no budget for a cluster in Azure.
- **Decision:** run most services on Azure Container Apps and Users on a local cluster.
- **Consequence:** the project shows both a managed and a self-managed platform, joined by a self-hosted agent and a tunnel. The Users service depends on a local machine. See [Azure infrastructure](azure.md).
- **Update:** this describes version 1. The service on Kubernetes was removed in [decision 8](#8-remove-the-users-service).

## 6. Delegate identity to Microsoft Entra ID

- **Context:** the brief asked for sign-in with e-mail and password.
- **Decision:** use Entra ID with OpenID Connect instead of storing credentials.
- **Consequence:** no passwords to protect, and token validation is standard. Running the project requires an Entra tenant.
- **Update:** version 2.0 can run locally without one. See [decision 11](#11-add-a-development-only-sign-in).

## 7. Give each service its own pipeline

- **Context:** all services live in one repository.
- **Decision:** one pipeline per service, triggered by path.
- **Consequence:** builds are fast and isolated, but the YAML is largely repeated.
- **Update:** version 2.0 removed these pipelines, because the environment they deployed to is no longer online. A single [GitHub Actions workflow](../.github/workflows/ci.yml) builds and tests every service, with one job each. There is no automated deployment today.

## 8. Remove the Users service

- **Context:** the service stored a name, an e-mail and a login history with IP address and browser. Nothing read the history, and there were no roles or permissions. It required a database, a Kubernetes deployment, a tunnel, an Azure Function and two pipelines.
- **Decision:** remove it in version 2.0. Entra ID handles identity, and Farm already identifies the owner of the data by the user ID in the token.
- **Consequence:** three services, less personal data stored and less to run locally. Login history is no longer recorded. If the application needs roles or preferences, that will be a new decision.
- **Version 1:** the code remains in the [`hackathon-final`](https://github.com/denisvr/AgroSolutions/tree/hackathon-final/Users) tag, and [its story](hybrid.md) is still told.

## 9. Share technical code, not business code

- **Context:** the startup code of the three services was almost the same 240 lines, and the copies had started to differ.
- **Decision:** one small library, `ServiceDefaults`, with what every API uses. Each service keeps its own domain, database and message contracts.
- **Consequence:** a change to sign-in or error handling is made once. The services now share a build dependency, so Docker images are built from the repository root.

## 10. Tell the other services which fields exist

- **Context:** Sensor Ingestion and Alerts received a field ID but could not tell whether the field existed or whose it was. Messages that failed were discarded.
- **Decision:** Farm publishes an event when a field is created or deleted, and the other two services keep a small copy: field, owner and whether it was deleted. The alternative, asking Farm on every request, would stop readings whenever Farm is offline. With a second publisher, the outbox and the consumer moved to a small shared library, with broker confirms, retries and a dead-letter queue.
- **Consequence:** readings for unknown fields are refused. A new field takes a moment to be known by the other services, and until then its readings are refused too. Messages in a dead-letter queue wait for someone to look at them; nothing sends them back automatically.

## 11. Add a development-only sign-in

- **Context:** trying the project required an Entra tenant and app registrations, so few people could run it.
- **Decision:** `docker compose up` starts everything with a sign-in that has no password and two fixed users, Ana and Bruno. In the APIs it is compiled only in Debug builds and also requires the `Development` environment; turning it on anywhere else stops the API from starting. The front end includes it only in the `local` build. A local identity server was the alternative; it would add a container and its configuration just to try the project.
- **Consequence:** anyone with Docker can run it and check that users do not see each other's data. It does not exercise the Entra ID flow, and the containers run Debug builds of the APIs. Its ports are published on `127.0.0.1` only.

## 12. Evaluate alerts on measured time and let each simulation start over

- **Context:** rules ignored gaps in the data, alerts never closed, one alert per type hid the extreme rain alert behind the heavy rain warning, and simulations mixed with the readings already in the field.
- **Decision:** rules use only measured time. A gap over 6 hours breaks continuity, late readings are only stored, and each rule opens and closes its own alert. A simulation first deletes the readings of the field and sends `SensorReadingsCleared` through the readings queue, so Alerts deletes its readings, state and alerts in the same order.
- **Consequence:** the seeded rules use real durations, so a demonstration needs a simulation that spans them. A simulation erases the alert history of the field. While a sensor is silent, only the [silent sensor alert](alert-engine.md#silent-sensor) opens. See [Alert engine](alert-engine.md).

## 13. Take the drought limit from the crop and close alerts with a margin

- **Context:** every crop used the same 30% drought limit, with no source and no definition of the percentage. A value near a limit opened and closed alerts repeatedly, and messages did not say what had been measured.
- **Decision:** soil moisture means percentage of available water. Drought limits for eight crops come from FAO-56, Table 22, and live in code; other crops keep the threshold of the rule. Farm includes the crop in the field event and announces it when it changes. Duration rules close only past a margin, and messages give the value and the limit.
- **Consequence:** the other services depend on the order of the field events for the crop. Changing a crop limit needs a deployment. The limits ignore evapotranspiration, soil type and growth stage, and the margins are a project choice. See [Alert engine](alert-engine.md).

## 14. Draw the map with Leaflet and OpenStreetMap, with points for fields

- **Context:** the home page has to show where the fields that need attention are. A field has only a pair of coordinates, and nothing is deployed that could hold a map service key.
- **Decision:** Leaflet with the OpenStreetMap standard tiles, which need no account or key. Each field is a point, not a boundary: no boundary data exists, and collecting it would need drawing tools.
- **Consequence:** the browser contacts openstreetmap.org, whose tile usage policy is meant for light use and offers no guarantee of service. A heavier or commercial use would need another tile provider. The map does not show the size or shape of a field.

## 15. Generate the front-end types from the APIs and drop the risk score

- **Context:** the front end declared the API types by hand, so a change in an API showed up only when a page broke. The dashboard also computed a risk score whose weights had no source and could contradict the rule engine.
- **Decision:** a test in each API compares its OpenAPI document with a committed copy, and `openapi-typescript` generates the types from the copies. The field page shows what the rules decided and no score of its own.
- **Consequence:** changing an API means updating two generated files, and CI fails otherwise. Only the types are generated; the URLs and query parameters are still written by hand.

## 16. Trace a reading through the outbox and the queue

- **Context:** metrics showed each API, but not what happened to one reading. The outbox publishes from a background worker, so the trace of the request would end at the database.
- **Decision:** store the `traceparent` with the outbox message, send it as a header, and create the publish and process spans with a small `ActivitySource` in the messaging library, which the RabbitMQ client in use does not provide. Export with OTLP only when an endpoint is configured. Jaeger and Prometheus are an optional Compose profile.
- **Consequence:** one trace goes from the request to the alert, at the cost of a column in two databases. A simulation puts all its readings in one large trace. Database calls have no spans.

## 17. Give the sensors of each field a key

- **Context:** readings were sent with the token of the farmer, so a device in the field would have held access to everything the farmer can do, and there is no user service to register devices in.
- **Decision:** one key per field, 32 random bytes, sent in `X-Sensor-Key` and accepted only by `POST /api/readings`. Only its SHA-256 hash is stored: a random 256-bit key cannot be guessed, so it needs no salt or slow hash.
- **Consequence:** all the sensors of a field share the key, and replacing it means updating all of them. A lost key cannot be read again, only replaced. The key does not expire, and travels in a header, so it needs HTTPS outside a developer machine. There is no rate limit per key.

## 18. Translate in the front end, from values kept with each alert

- **Context:** the app was only in Portuguese, and the sentence of an alert was written by the rule engine and stored. A farmer can change language at any time, so a stored sentence cannot follow.
- **Decision:** the engine also stores the numbers behind each alert, and the front end writes the sentence. The texts are one typed TypeScript file per language, with no translation library: a missing text fails the build, and the language changes without a reload. Known crops are shown in the chosen language and stored in Portuguese, the name the engine compares.
- **Consequence:** the four languages travel in the bundle, and a new alert type needs a sentence in each one. Alerts from before this change, and types the front end does not know, show the Portuguese sentence. Error details from the API are not translated.

## 19. Notice a silent sensor with a periodic check

- **Context:** the engine runs only when a reading arrives, so a dead sensor looked like a quiet field. Version 1 had a check for this, turned off because its alerts never closed.
- **Decision:** a check in Alerts runs every minute and is the only owner of this alert: it opens it after 24 hours without readings and closes it when they return. It is the only rule that uses the server clock, because silence has no measured time. The limit is a rule in the database, like the others.
- **Consequence:** the Alerts service must stay on; one that scales to zero would not notice the silence. The alert closes up to a minute after the sensor returns. If the service is far behind, a working sensor can look silent.

## 20. Recognise a reading by its content

- **Context:** a sensor that loses the answer sends the reading again. It was stored twice, and its rain counted twice.
- **Decision:** a reading with the same field, time and values as a stored one is the same reading, guarded by a unique index. An ID created by the sensor was the alternative, but it would change what every sensor sends.
- **Consequence:** sending again is always safe. Two sensors of one field that measure exactly the same values at the same instant count as one reading.

## 21. Keep one consumer for the rule engine

- **Context:** the [load test](performance.md) showed that the API accepts 400 readings per second, but the engine evaluates about 100, because one consumer works in order.
- **Decision:** keep it. The target is 100 readings per second, and the queue absorbs bursts above it. Splitting the queue by field is the known next step.
- **Consequence:** above the limit, alerts are late, not lost.

## 22. Publish a demonstration with an imitated back end

- **Context:** seeing the app required Docker and several minutes. Hosting the three services, SQL Server and RabbitMQ would cost money, or depend on free plans that can stop at any time.
- **Decision:** publish only the front end, on GitHub Pages. A separate build configuration answers the API calls from memory, with invented data. A notice on every page, which cannot be closed, says that it is only a demonstration and what is missing. The other builds contain none of this code.
- **Consequence:** the page shows the screens, not the architecture. The alert rules exist a second time, in a simplified copy. A test compares it with answers recorded from the real engine, so changing the engine or its rules means recording them again.
