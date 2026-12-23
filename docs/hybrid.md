# Making a local service part of the cloud

> This page describes **version 1**, the hackathon delivery. Version 2.0 [removed the Users service](decisions.md#8-remove-the-users-service), so the code linked here is in the `hackathon-final` tag.

We wanted **100% of the APIs online**. Three of the four were, on Azure Container Apps. The fourth, Users, had to run on Kubernetes to meet the course requirement, and there was no budget for a cluster in Azure. So it ran on Kubernetes on my own machine.

The challenge: make a service at home behave like any other cloud API, for a front end hosted in Azure, without rebuilding that front end each time something changed.

```mermaid
flowchart LR
    subgraph azure["Azure"]
        web["Angular app<br/>Static Web Apps"]
        fn["Azure Function<br/>/api/config"]
        apis["Farm, Sensor Ingestion<br/>and Alerts APIs"]
    end
    subgraph home["My machine"]
        svc["Service<br/>NodePort 30583"] --> pod["Users API<br/>pod"] --> db[("SQL Server")]
    end
    web --> apis
    web -- "where is Users?" --> fn
    web -- "HTTPS + JWT" --> tunnel["ngrok<br/>public address"]
    tunnel --> svc
```

Three pieces make it work.

## 1. A public address for a local cluster

[ngrok](https://ngrok.com) opens a tunnel from a public HTTPS address to the Kubernetes service on port 30583. My machine starts the connection, so there is no inbound port to open.

![ngrok forwarding a public address to localhost:30583, with a successful login request from the web application](images/ngrok-tunnel.png)

The two top requests are a real sign-in: the browser's cross-origin check (`OPTIONS`), then `POST /api/users/login`, answered with `200 OK` by the pod at home.

## 2. An address that can change at any time

On the free plan, the tunnel got a new address whenever it restarted. Angular normally fixes API addresses at build time, so every restart would have meant a new build and deployment.

Instead, the address is an application setting in Azure:

![The USERS_API_BASE_URL setting of the Static Web App](images/users-api-setting.png)

A small Azure Function returns it, and the front end reads it at runtime:

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant E as Microsoft Entra ID
    participant F as Azure Function
    participant N as ngrok
    participant U as Users API (Kubernetes)

    B->>E: Sign in
    E-->>B: Return to the application
    B->>F: GET /api/config
    F-->>B: usersApiBaseUrl
    Note over B: Use this address for the Users API
    B->>E: Get token for the Users API
    E-->>B: JWT
    B->>N: POST /api/users/login + JWT
    N->>U: Forward
    U->>U: Validate token, store login history
    U-->>B: 200 OK
```

**After a restart:** change one setting, reload the page, done. The response is sent with `no-store`, so browsers never keep an old address.

If the local machine is off, sign-in still works. The failed call is ignored, and only the login history is lost.

## 3. Deploying to a cluster the cloud cannot reach

A Microsoft-hosted agent can build the image, but it cannot run `kubectl` against my machine. A **self-hosted Azure DevOps agent** does that part. It listens for jobs, applies the manifests, sets the new image and waits for the rollout.

![Deployment steps: check kubectl, apply manifests, update the immutable image and wait for the rollout](images/kubernetes-deploy.png)

The result in the cluster:

![kubectl get all in the agrosolutions namespace: pod running, NodePort service on 30583 and deployment 1/1](images/kubectl-get-all.png)

The replica sets are the deployment history: each new image creates one, and Kubernetes keeps the old ones for rollback.

**An honest detail:** the pod had restarted 119 times. The liveness probe calls `/health`, which checks the database, so Kubernetes restarts the container whenever the database is unavailable. That is the most likely cause, and the reason I would point it to `/health/live`.

## Where to look

| Piece | File |
|---|---|
| Azure Function | [`api/config/index.js`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/Frontend/agro-frontend/api/config/index.js) |
| Reading the address | [`runtime-config.service.ts`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/Frontend/agro-frontend/src/app/core/config/runtime-config.service.ts) |
| Calling the Users API | [`users.service.ts`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/Frontend/agro-frontend/src/app/features/users/api/users.service.ts) |
| Kubernetes manifests | [`Users/ks8/base`](https://github.com/denisvr/AgroSolutions/tree/hackathon-final/Users/ks8/base) |
| Pipeline | [`azure-pipelines.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/azure-pipelines.yml) |

## Limits of this approach

It was the right solution for a demo, not for production. The service depends on one machine and one tunnel. In production, Users would run on the same platform as the other APIs, and the address would be fixed.

One improvement in the code: the configuration and the sign-in are initialized in parallel. If the configuration arrives late, the login record is skipped. Loading the configuration first would fix it.
