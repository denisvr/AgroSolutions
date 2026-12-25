# Running locally

One command starts SQL Server, RabbitMQ, the three APIs and the front end. No Azure account is needed.

```bash
docker compose up --build
```

Then open `http://localhost:4200` and choose a user.

On Windows, `start.cmd` does it with a double click: it opens Docker Desktop if needed, starts the system, waits for the APIs and opens the browser. It does not rebuild after a change in the code; for that, run `.\start.cmd --build`. For an icon on the desktop, create a shortcut to the file and keep the file in the repository folder. Opening Docker Desktop from the script has not been tested; starting the system with Docker already open has.

To also see traces and metrics, in Jaeger and Prometheus, see [Observability](observability.md#running-it-locally):

```bash
docker compose --env-file observability.env up --build
```

## Requirements

- Docker with Docker Compose. Tested with Docker Desktop on Windows (x86-64). Not tested on Apple Silicon.
- Ports 4200, 5266, 5268, 5036 and 15672 free. With observability on, also 16686 and 9090.
- Internet access, to download images and packages on the first build, for the weather data from Open-Meteo and for the map tiles from openstreetmap.org.

## The two users

The sign-in of this setup has no password. It exists to try the system, and to see that one user cannot reach the other's data.

| User | ID | Sample data |
|---|---|---|
| Ana | `11111111-1111-4111-8111-111111111111` | Fazenda Santa Clara and Sítio Boa Esperança |
| Bruno | `22222222-2222-4222-8222-222222222222` | Fazenda Horizonte and Estância Bela Vista |

It cannot be turned on in production:

- The code exists only in Debug builds of the APIs. The Docker images are Release by default, and `compose.yaml` asks for Debug.
- It also requires the `Development` environment.
- If the `DevelopmentSignIn` setting is on and either condition is not met, the API refuses to start.
- The front end includes it only in the `local` build configuration.

Every port is published on `127.0.0.1` only. Do not change that: anyone who can reach an API can sign in as either user.

## Addresses

| What | Address |
|---|---|
| Web app | `http://localhost:4200` (use `localhost`: the APIs do not accept requests from `127.0.0.1:4200`) |
| Farm API | `http://localhost:5268` |
| Sensor Ingestion API | `http://localhost:5266` |
| Alerts API | `http://localhost:5036` |
| RabbitMQ management | `http://localhost:15672`, user `guest`, password `guest` |

SQL Server is not published to the host.

## Calling an API

Send the header `Authorization: Development <user ID>`:

```bash
ANA='Authorization: Development 11111111-1111-4111-8111-111111111111'
FIELD=e1a2b3c4-1111-4a6b-8c9d-01a2b3c4d101

curl -H "$ANA" http://localhost:5268/api/farms
curl -H "$ANA" -X POST "http://localhost:5266/api/simulate/burst?fieldId=$FIELD&count=49&stepSeconds=1800&scenario=drought"
curl -H "$ANA" http://localhost:5036/api/fields/$FIELD/status
```

The simulation replaces the readings and alerts of the field. With `onlyIfEmpty=true`, the burst simulation instead runs only on a field without readings in Sensor Ingestion and never clears it; otherwise it answers 409. It sends 49 dry readings, 30 minutes apart, which span the 24 hours of the drought rule; after a few seconds the status shows the alert.

These lines are for a Bash shell. A new field, including the sample ones on the first start, takes a moment to be known by Sensor Ingestion and Alerts; until then they answer 404.

Each API also serves Swagger at `/swagger`. To call it as one of these users, choose **Authorize** and, under **Development**, type the whole header value, such as `Development 11111111-1111-4111-8111-111111111111`. The other entry signs in with Entra ID.

## Sending readings as a sensor

A sensor does not sign in as a farmer: it sends the key of its field. Create the key as the owner, then use it, with `ANA` and `FIELD` as above:

```bash
KEY=$(curl -s -H "$ANA" -X POST http://localhost:5266/api/fields/$FIELD/sensor-key | sed 's/.*"key":"\([^"]*\)".*/\1/')

curl -H "X-Sensor-Key: $KEY" -H 'Content-Type: application/json' http://localhost:5266/api/readings \
  -d "{\"fieldId\":\"$FIELD\",\"soilMoisturePercent\":22.5,\"temperatureC\":31,\"rainMm\":0,\"measuredAtUtc\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}"
```

Sending the same reading again (same field, `measuredAtUtc` and values) answers 200 with the stored one instead of 201, and saves nothing. So two sensors of one field that measure exactly the same values at the same instant count as one reading.

The key is shown only in the answer that creates it. Creating another one replaces it, and `DELETE` on the same address removes it.

## Dead letters

A message that keeps failing waits in a dead-letter queue. After fixing the cause, send the messages of a queue back:

```bash
docker compose run --rm alerts redeliver sensor.readings
```

The queues are `sensor.readings`, `sensor-ingestion.fields` and `alerts.fields`; give the name without `.dead`. The command moves the messages that are waiting when it starts, prints how many, and exits without starting an API. A message that fails again returns to the dead-letter queue. The `farm` and `sensor-ingestion` images have the same command.

A message sent back arrives after newer ones. A reading that is older than the last one processed is only stored by Alerts. An old field event can put back a crop that has since changed, and a reading from before a simulation returns to the field. The event that clears a field for a simulation is ignored when Alerts already has a reading of that field received at or after the clear; the older readings and alerts of the field then stay.

## Stopping and resetting

```bash
docker compose stop              # stop
docker compose down              # stop and remove the containers
docker compose down --volumes    # the same, and delete the data
```

The databases are in the `sqlserver-data` volume, so only the last command deletes them. After that, the next start creates the databases and the sample data again. Until it is reset this way, a database created by an earlier version keeps its old alert rules, without the margins and the current messages, and its sample fields have no coordinates of their own, so on the map they share the point of their farm. Messages still waiting in RabbitMQ, and its dead letters, are not kept by `down`.

Containers created before the volume existed hold their databases inside them, so the first `up` with the current `compose.yaml` replaces them with the sample data.

After changing code, run `docker compose up --build` again.

## End-to-end tests

With the system up, in another terminal (Node.js 24):

```bash
cd Frontend/agro-frontend
npm ci
npm run e2e
```

It downloads no browser: it uses the installed Google Chrome. Without Chrome, set `E2E_CHANNEL=msedge` to use Microsoft Edge (in PowerShell, `$env:E2E_CHANNEL = 'msedge'`). There are three tests. The first signs in as Ana, simulates a drought on the field `Talhão 01 - Soja`, resolves the alert and checks that Bruno cannot see the field; it replaces the readings and alerts of that field. The second creates a farm and a field on the map and deletes the farm. The third changes the language.

On failure, `npx playwright show-report e2e/playwright-report` opens the report.

## The demonstration page

[denisvr.github.io/AgroSolutions](https://denisvr.github.io/AgroSolutions/) shows the same screens as a static page, and says so at the top of every one. **It is not the system.** Inside the browser, an interceptor answers the calls the screens make to the APIs:

| | Demonstration page | Real system (this guide) |
|---|---|---|
| Screens | The same | The same |
| Services, RabbitMQ, SQL Server | None | All of them |
| Simulation | Readings are created in the page, about a second after the click | Readings go through the outbox, the queue and the rule engine |
| Alert rules | A simplified copy in TypeScript | The engine in the Alerts service |
| Weather forecast | Made up | Open-Meteo |
| Weather history simulation, silent sensor alert, sensor keys that work, sign-in | Not there | There |
| Data | Starts over when the page reloads | Stored |

The copy of the rules is tested against seven simulations recorded from the real engine (`src/app/demo/recorded.json`): it must open and close the same alerts. To run the page:

```bash
cd Frontend/agro-frontend
npm ci
npx ng serve -c demo
```

It opens at `http://localhost:4200/AgroSolutions/`, so stop the system first or add `--port 4300`. `npm run build:demo`, then `npm run e2e:demo`, tests it in a browser as it is published.

## Main endpoints

| Service | Endpoint | Purpose |
|---|---|---|
| Farm | `GET/POST /api/farms`, `GET/PUT/DELETE /api/farms/{farmId}` | Manage farms |
| Farm | `POST /api/farms/{farmId}/fields`, `GET/PUT/DELETE /api/fields/{fieldId}` | Manage fields |
| Farm | `GET /api/weather/field/{fieldId}` | Forecast for a field |
| Sensor Ingestion | `GET/POST /api/readings` | Read and send readings |
| Sensor Ingestion | `GET/POST/DELETE /api/fields/{fieldId}/sensor-key` | Manage the key of the sensors |
| Sensor Ingestion | `POST /api/simulate/burst`, `POST /api/simulate/weather-history` | Simulate sensors |
| Alerts | `GET /api/alerts`, `POST /api/alerts/{alertId}/resolve` | List and resolve alerts |
| Alerts | `GET /api/fields/status`, `GET /api/fields/{fieldId}/status` | Status of all your fields, or of one |
| Alerts | `GET /api/rule-engine/rules`, `GET /api/rule-engine/crop-limits`, `GET /api/rule-engine/state` | Inspect the rule engine |

## Alternative: your own Entra ID

> These steps are derived from the project configuration and have not been tested end to end since the original environment was shut down.

This runs the services directly, with real sign-in. You need the .NET 10 SDK, Node.js 24, SQL Server (the default connection strings use LocalDB), Docker for RabbitMQ, and a Microsoft Entra ID tenant with your own app registrations.

1. Start RabbitMQ:

   ```bash
   docker run -d -p 127.0.0.1:5672:5672 -p 127.0.0.1:15672:15672 rabbitmq:3-management
   ```

2. In each API, set `ConnectionStrings`, `AzureAd` and `SwaggerOAuth`.
3. In the front end, set your client and tenant in `src/app/core/auth/msal-config.ts`, and your API scope in `auth.providers.ts` and `msal-interceptor-config.ts` (same folder) and in `src/environments/environment.ts`.
4. Start each API. Database migrations run on startup.

   ```bash
   dotnet run --project Farm/src/FIAP.AgroSolutions.Farm.Api
   dotnet run --project SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api
   dotnet run --project Alerts/src/FIAP.AgroSolutions.Alerts.Api
   ```

5. Start the front end and open `http://localhost:4200`:

   ```bash
   cd Frontend/agro-frontend
   npm ci
   npm start
   ```

The sample farms belong to the two development users, so an account from your tenant starts empty.
