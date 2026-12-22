# Running locally

> These steps are derived from the project configuration and have not been tested end to end since the original environment was shut down. A one-command setup is planned.

## Requirements

- .NET 10 SDK
- Node.js and npm
- SQL Server LocalDB, or another SQL Server set through `ConnectionStrings`
- Docker, for RabbitMQ
- A Microsoft Entra ID tenant with your own app registrations, because every business endpoint requires a token

## Steps

1. Start RabbitMQ:

   ```bash
   docker run -d -p 5672:5672 -p 15672:15672 rabbitmq:3-management
   ```

2. In each API, set `ConnectionStrings`, `AzureAd` and `SwaggerOAuth`.
3. In the front end, set your client and tenant in `src/app/core/auth/msal-config.ts` and your scopes in the environment file.
4. Start each API. Database migrations run on startup.

   ```bash
   dotnet run --project Farm/src/FIAP.AgroSolutions.Farm.Api
   dotnet run --project SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Api
   dotnet run --project Alerts/src/FIAP.AgroSolutions.Alerts.Api
   dotnet run --project Users/src/FIAP.AgroSolutions.Users.Api
   ```

5. Start the front end and open `http://localhost:4200`:

   ```bash
   cd Frontend/agro-frontend
   npm ci
   npm start
   ```

| API | Address |
|---|---|
| Farm | `http://localhost:5268` |
| Sensor Ingestion | `http://localhost:5266` |
| Alerts | `http://localhost:5036` |
| Users | `http://localhost:5233` |

## Main endpoints

| Service | Endpoint | Purpose |
|---|---|---|
| Farm | `GET/POST /api/farms`, `GET/PUT/DELETE /api/farms/{farmId}` | Manage farms |
| Farm | `POST /api/farms/{farmId}/fields`, `GET/PUT/DELETE /api/fields/{fieldId}` | Manage fields |
| Farm | `GET /api/weather/field/{fieldId}` | Forecast for a field |
| Sensor Ingestion | `GET/POST /api/readings` | Read and send readings |
| Sensor Ingestion | `POST /api/simulate/burst`, `POST /api/simulate/weather-history` | Simulate sensors |
| Alerts | `GET /api/alerts`, `POST /api/alerts/{alertId}/resolve` | List and resolve alerts |
| Alerts | `GET /api/fields/{fieldId}/status` | Status of a field |
| Alerts | `GET /api/rule-engine/rules`, `GET /api/rule-engine/state` | Inspect the rule engine |
| Users | `POST /api/users/login`, `GET /api/users/me` | Record a login, read the profile |
