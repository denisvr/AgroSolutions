# Security

## Reporting a problem

Please do not open a public issue. Use **Security → Report a vulnerability** on this repository, or contact me through [LinkedIn](https://www.linkedin.com/in/denisvr01). This is a portfolio project maintained by one person, so there is no guaranteed response time.

Only the `main` branch is maintained. The `hackathon-final` tag is kept as history and has known problems that `main` corrects, such as a signed-in user reaching the fields of others.

## What protects the system

| Risk | Protection | Where |
|---|---|---|
| A user reaches the data of another | Every endpoint checks the owner of the field, and a test fails when an endpoint is not covered | [`OwnedFieldAttribute`](Shared/FIAP.AgroSolutions.ServiceDefaults/OwnedFieldAttribute.cs), `IsolationTests` in each API |
| A stolen sensor gives access to the account | A sensor has its own key, valid for one field and only for sending readings; only its SHA-256 hash is stored | [Decision 17](docs/decisions.md#17-give-the-sensors-of-each-field-a-key) |
| Passwords leak | None are stored: Microsoft Entra ID signs users in | [Decision 6](docs/decisions.md#6-delegate-identity-to-microsoft-entra-id) |
| The sign-in without a password reaches production | It is compiled only in Debug builds, and any API where it is wrongly enabled refuses to start | [Decision 11](docs/decisions.md#11-add-a-development-only-sign-in) |
| Invalid data raises false alerts | Impossible values, missing values and future dates are refused | [`ReadingDtos`](SensorIngestion/src/FIAP.AgroSolutions.SensorIngestion.Application/DTOs/ReadingDtos.cs) |

The password in `compose.yaml` is for a local database that is not reachable from outside Docker. It protects nothing else.

## Known limits

- There is no rate limit, for users or for sensor keys.
- Sensor keys do not expire. The owner can replace or remove one at any time.
- Sensor keys travel in a header, so they need HTTPS outside a developer machine.
- Development tools of the front end have reported vulnerabilities whose correction needs the next major version of Angular. The packages that reach the browser have none (`npm audit --omit=dev`, December 2026).

## Automation

[Dependabot](.github/dependabot.yml) proposes minor and patch updates once a month; major versions are decided by hand. [CodeQL](.github/workflows/codeql.yml) analyses the C#, the TypeScript and the workflows on each push and pull request.
