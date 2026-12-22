# CI/CD

Each deployable part has its own Azure DevOps pipeline, triggered only when its folder changes. A front-end fix does not rebuild the backend.

![Six pipelines with successful last runs, taking between 1m41s and 7m20s](images/azure-pipelines.png)

| Pipeline | File | Target |
|---|---|---|
| Farm | [`farm-ci.yml`](../farm-ci.yml) | Azure Container Apps |
| Sensor Ingestion | [`sensor-ingestion-ci.yml`](../sensor-ingestion-ci.yml) | Azure Container Apps |
| Alerts | [`alerts-ci.yml`](../alerts-ci.yml) | Azure Container Apps |
| Prometheus | [`prometheus-ci.yml`](../prometheus-ci.yml) | Azure Container Apps |
| Front end | [`frontend-ci.yml`](../frontend-ci.yml) | Azure Static Web Apps |
| Users | [`azure-pipelines.yml`](../azure-pipelines.yml) | Local Kubernetes |

## What happens on a merge

```mermaid
flowchart TB
    subgraph ci["CI stage"]
        tags["Compute tags<br/>and revision suffix"] --> build["Restore + build"]
        build --> test["Run tests<br/>publish results"]
        test --> push["Build and push image"]
    end

    push --> hub[("Docker Hub")]

    subgraph dev["Deploy DEV: automatic"]
        secrets["Update registry credentials<br/>and secrets"] --> update["Create or update<br/>Container App"]
        update --> verify["Report active revision,<br/>image and scale"]
    end

    subgraph later["Written, but disabled"]
        stg["Deploy STAGING<br/>release/*"]
        prod["Deploy PROD"]
    end

    hub --> secrets
    hub -.-> stg
    stg -.-> prod
```

Pull requests build and test only. They never publish an image.

The disabled stages were designed to promote the **same immutable image** from staging to production, with approvals intended on each environment, so production would run exactly what was validated.

## Image tags

| Source | Moving tag | Immutable tag |
|---|---|---|
| `develop` | `dev` | `build-<id>` |
| `release/*` | `rc` | `build-<id>` |
| `main` | `latest` | `build-<id>` |

The moving tag says **where** an image belongs; the immutable tag says **which build** it is. Azure revisions follow the same idea, for example `20260223-b121`, so a running container leads back to its build, and any previous build can be redeployed.

## Deploying to a cluster inside my network

A cloud-hosted agent cannot reach a Kubernetes cluster on a local machine. The Users pipeline is split in two:

```mermaid
flowchart LR
    subgraph cloud["Microsoft-hosted agent"]
        b["Build, test, push image"]
    end
    b --> hub[("Docker Hub")]
    subgraph onprem["Self-hosted agent, local machine"]
        apply["kubectl apply<br/>manifests"] --> set["kubectl set image<br/>immutable tag"]
        set --> roll["kubectl rollout status"]
    end
    hub --> apply
```

The self-hosted agent connects **out** to Azure DevOps, so no inbound port is opened. The last step waits for the rollout to finish, so a failed deployment fails the pipeline.

## Secrets

Connection strings and tokens are secret pipeline variables. In Azure, connection strings are stored as Container App secrets and referenced by name, not written as plain environment variables. Azure access uses workload identity federation, so there is no stored cloud password.

## Original design

![Original CI/CD diagram](images/ci-cd.png)

This diagram, from the project wiki, shows the **target** process. What was delivered differs:

- Staging and production stages exist in YAML but are disabled; only the development environment was deployed.
- Users is deployed with `kubectl`, not Helm.
- Images use build numbers, not semantic versions.

The YAML files are kept for reference. They do not run on GitHub.
