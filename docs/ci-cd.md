# CI/CD

From a branch to a running container: how code was versioned, built, tagged and deployed during the hackathon.

Today, [`ci.yml`](../.github/workflows/ci.yml) builds and tests every service and the front end on each pull request, using GitHub Actions. It also starts the whole system with Docker Compose, checks it and runs the end-to-end test. It does not deploy. [`demo.yml`](../.github/workflows/demo.yml) publishes the [demonstration page](running-locally.md#the-demonstration-page), a static site with no services, on GitHub Pages. The rest of this page describes **version 1**, on Azure DevOps. Those pipelines deployed to an environment that is no longer online, so version 2.0 removed them. The links below open them in the `hackathon-final` tag.

- [Branching: GitFlow with release candidates](#branching-gitflow-with-release-candidates)
- [Pipelines](#pipelines)
- [Image tags: mutable and immutable](#image-tags-mutable-and-immutable)
- [Following one deployment](#following-one-deployment)
- [Build agents](#build-agents)
- [What ran and what was only prepared](#what-ran-and-what-was-only-prepared)

## Branching: GitFlow with release candidates

```mermaid
gitGraph
    commit id: "start"
    branch develop
    commit id: "dev"
    branch feature/alerts
    commit id: "rule engine"
    commit id: "tests"
    checkout develop
    merge feature/alerts id: "PR + CI"
    branch release/1.0
    commit id: "fix" tag: "rc"
    checkout main
    merge release/1.0 tag: "latest"
    checkout develop
    merge release/1.0
```

| Branch | Purpose | Image tag | Environment |
|---|---|---|---|
| `feature/*` | One change, merged through a pull request | none | none |
| `develop` | Integration | `dev` | Development |
| `release/*` | **Release candidate**, validated before going live | `rc` | Staging, then production |
| `main` | What is in production | `latest` | none, it records the release |

A release candidate freezes a version. It is tested in staging while `develop` keeps moving, and production receives **the same image** that was approved, not a new build of the same code.

## Pipelines

Each deployable part has its own Azure DevOps pipeline, triggered only when its folder changes. A front-end fix does not rebuild the backend.

![Six pipelines with successful last runs, taking between 1m41s and 7m20s](images/azure-pipelines.png)

| Pipeline | File | Target |
|---|---|---|
| Farm | [`farm-ci.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/farm-ci.yml) | Azure Container Apps |
| Sensor Ingestion | [`sensor-ingestion-ci.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/sensor-ingestion-ci.yml) | Azure Container Apps |
| Alerts | [`alerts-ci.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/alerts-ci.yml) | Azure Container Apps |
| Prometheus | [`prometheus-ci.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/prometheus-ci.yml) | Azure Container Apps |
| Front end | [`frontend-ci.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/frontend-ci.yml) | Azure Static Web Apps |
| Users | [`azure-pipelines.yml`](https://github.com/denisvr/AgroSolutions/blob/hackathon-final/azure-pipelines.yml) | Local Kubernetes |

The API pipelines for Azure have four stages:

```mermaid
flowchart LR
    subgraph ci["1. CI"]
        direction TB
        tags["Compute tags"] --> build["Restore + build"] --> test["Test + coverage"] --> push["Build + push image"]
    end
    subgraph dev["2. DEV"]
        direction TB
        secrets["Set secrets"] --> update["Create or update<br/>Container App"] --> verify["Report active<br/>revision + image"]
    end
    subgraph stg["3. STAGING"]
        s["Deploy build-id<br/>release/* only"]
    end
    subgraph prod["4. PROD"]
        p["Deploy the same<br/>build-id"]
    end
    ci -- develop --> dev
    ci -. "release/*" .-> stg -.-> prod
```

- **Pull requests** build and test only. They never publish an image, which keeps the registry clean.
- **Migrations** run automatically in development and staging, but are off by default for production.
- **Approvals** are meant to be set on the Azure DevOps environments, not in YAML, so changing the code cannot bypass them.

## Image tags: mutable and immutable

Every image is pushed to Docker Hub with two tags:

| Tag | Example | Changes? | Answers |
|---|---|---|---|
| Mutable | `dev`, `rc`, `latest` | Moves with every build | What is current in this environment? |
| Immutable | `build-121` | Never reused | Which exact build is this? |

![Docker Hub tags for the Farm image: build-121, dev, build-115, build-113 and build-110](images/docker-hub-tags.png)

Development uses the mutable tag for simplicity. Staging, production and the local Kubernetes cluster use the immutable one, where knowing exactly what is running matters. To roll back, deploy an older `build-<id>`; nothing needs to be rebuilt.

## Following one deployment

A real run from 23 February 2026, traceable end to end:

![Azure DevOps run farm-ci-20260223.5 with CI and Deploy DEV completed, and STAGING and PROD skipped](images/pipeline-run.png)

| Step | Evidence |
|---|---|
| Pull request | Merged PR 82 into `develop` |
| Commit | [`44b713e`](https://github.com/denisvr/AgroSolutions/commit/44b713e) in this repository, `322a893` in the original history |
| Pipeline run | `farm-ci-20260223.5`, build ID 121, 3m 32s |
| Tests | 9 of 9 passed |
| Image | `denisvr/agro-farm:build-121`, also tagged `dev` |
| Azure revision | Named by the pipeline as `<date>-b<build id>`: `20260223-b121` |

The build ID appears in the pipeline, the image and the revision. Starting from a running container, you can reach the commit that produced it.

## Build agents

The agents changed as the project's limits changed, and the history of the YAML files shows it:

| Period | Builds | Kubernetes deployment |
|---|---|---|
| 5 to 10 February | **Self-hosted**, on my machine | None yet |
| From 10 February | Microsoft-hosted Ubuntu | None yet |
| From 19 February | Microsoft-hosted Ubuntu | **Self-hosted**, on my machine |

At first, the subscription did not allow hosted agents, so I installed the Azure DevOps agent locally rather than wait. Later, the local agent became the right tool for another job: deploying to a cluster that the cloud cannot reach.

```mermaid
flowchart LR
    subgraph cloud["Microsoft-hosted agent"]
        b["Build + push image"]
    end
    b --> hub[("Docker Hub")]
    subgraph onprem["Self-hosted agent, my machine"]
        apply["kubectl apply<br/>manifests"] --> set["kubectl set image<br/>build tag"]
        set --> roll["kubectl rollout status"]
    end
    hub --> apply
```

The agent connects **out** to Azure DevOps, so no inbound port is opened. The last step waits for the rollout, so a failed deployment fails the pipeline.

## Secrets

Connection strings and tokens are secret pipeline variables. In Azure, connection strings become Container App secrets, referenced by name. Azure access uses workload identity federation, so no cloud password is stored.

## What ran and what was only prepared

| Capability | Status |
|---|---|
| Feature branches, pull requests, `develop` | Used throughout the project |
| Build, test, image and deployment to development | Ran on every merge that touched the service |
| Deployment to local Kubernetes | Ran |
| `release/*`, staging and production | Written in YAML and disabled with `enableStagingProd: 'false'`. No release branch was created |
| Helm and semantic versions, shown in the diagram below | Not implemented; `kubectl` and build numbers were used |

There was one environment because of cost, not design: enabling the rest needs the Azure resources, their secrets, the approvals and that switch.

![Original CI/CD diagram from the project wiki, showing the target process](images/ci-cd.png)
