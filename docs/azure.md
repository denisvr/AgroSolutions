# Azure infrastructure

The goal was to have the whole platform **online**, on a student budget. This page shows what was built, why, and how the pieces connect.

![The 13 Azure resources used by the project](images/azure-resources.png)

## The constraints behind the design

| Constraint | Response |
|---|---|
| The brief required Kubernetes, but there was no budget for a cluster in Azure | One service, Users, runs on a **local** Kubernetes cluster. Everything else runs on Azure Container Apps |
| At first, the subscription did not allow cloud-hosted build agents | I installed an Azure DevOps **agent on my own machine** and ran the first pipelines there |
| A cloud agent cannot reach a local cluster | The same local agent stayed in use to deploy to Kubernetes |
| The cloud front end must call a service at home | A tunnel exposes it, and an Azure Function tells the front end its current address |
| Only one environment was affordable | Development was deployed. Staging and production are written in the pipelines, but disabled |

Azure Container Apps runs on Kubernetes internally, but hides the cluster. That is ideal for low-effort operation, but it would not show that we could work with Kubernetes directly. Using both covered the requirement and allowed a real comparison.

| | Azure Container Apps | Kubernetes |
|---|---|---|
| Deploy unit | Revision | Deployment and pods |
| Cluster operation | Managed by Azure | Ours |
| Public address | Built in | Service plus tunnel |
| Private registry access | Set by the pipeline | `imagePullSecrets` in the manifest |
| Best for | Shipping quickly with a small team | Full control |

## Resource group

Everything lives in one resource group, `rg-agrosolutions-train-dev`, so the environment can be viewed, secured and deleted as a unit.

```mermaid
flowchart TB
    subgraph rg["Resource group: rg-agrosolutions-train-dev"]
        swa["Static Web App<br/>agro-frontend"]

        subgraph cae["Container Apps environment: cae-agrosolutions-dev"]
            farm["agro-farm-dev"]
            ingest["agro-sensor-ingestion-dev"]
            alerts["agro-alerts-dev"]
            mq["agro-rabbitmq-dev"]
            prom["agro-prometheus-dev"]
            graf["agro-grafana-dev"]
        end

        law["Log Analytics workspace<br/>law-agrosolutions-dev"]

        subgraph sql["SQL server: agrosolutions-sql-dev-we"]
            farmdb[("Farm_Dev")]
            ingestdb[("Sensor_Ingestion_Dev")]
            alertsdb[("Alerts_Dev")]
        end
    end

    swa --> farm & ingest & alerts
    farm --> farmdb
    ingest --> ingestdb
    alerts --> alertsdb
```

| Resource | Role | Region |
|---|---|---|
| 3 Container Apps: Farm, Sensor Ingestion, Alerts | The APIs | Spain Central |
| Container App: RabbitMQ | Message broker | Spain Central |
| Container Apps: Prometheus, Grafana | Monitoring | Spain Central |
| Container Apps environment | Shared network boundary for the apps | Spain Central |
| Log Analytics workspace | Log storage | Spain Central |
| SQL server with 3 databases | One database per service | West US 2 |
| Static Web App | Angular app and its configuration function | West Europe |

**Naming** follows `<type>-<project>-<environment>`, such as `cae-agrosolutions-dev`. The pipelines already contain the matching staging and production names.

## How it was built

1. **Foundation.** The resource group, Container Apps environment, SQL server, Static Web App, RabbitMQ and Grafana were created once, outside the pipelines.
2. **Applications.** The pipelines create each API and Prometheus if they do not exist, and update them if they do. The same script works for the first deployment and for the hundredth.
3. **Configuration.** Connection strings and RabbitMQ credentials go from secret pipeline variables to Container App secrets. The app only receives a reference.
4. **Database schema.** Each API applies its own EF Core migrations at startup in development.
5. **Availability.** API replicas are set to a minimum of 1 and a maximum of 2. With zero replicas allowed, idle apps stopped, so I raised the minimum.

The core of a deployment, simplified from [`farm-ci.yml`](../farm-ci.yml):

```bash
az containerapp secret set  -g "$RG" -n "$APP" --secrets "$DB_SECRET_NAME=$DB_CONN_VALUE"

az containerapp update -g "$RG" -n "$APP" \
  --image "$IMAGE" \
  --revision-suffix "$REV_SUFFIX" \
  --min-replicas 1 --max-replicas 2 \
  --set-env-vars "ConnectionStrings__FarmDb=secretref:$DB_SECRET_NAME"
```

## The local side

![Kubernetes deployment steps in Azure DevOps: check kubectl, apply manifests, update the immutable image and wait for the rollout](images/kubernetes-deploy.png)

```mermaid
flowchart LR
    fn["Azure Function<br/>/api/config"] -- "1. current address" --> web["Web app<br/>Azure"]
    web -- "2. HTTPS + JWT" --> ngrok["ngrok tunnel"]
    ngrok --> svc
    subgraph home["My machine"]
        svc["NodePort service"] --> pod["agro-users pod"] --> db[("SQL Server")]
        agent["Azure DevOps agent"] -. "kubectl" .-> pod
    end
```

The tunnel address changes on every restart. It is stored as an application setting and read at runtime, so the front end does not need a new build. The [manifests](../Users/ks8/base) define a namespace, a deployment with probes and a service.

## What I would change

- **Region:** the APIs ran in Spain and the databases in the United States, so every query crossed the Atlantic. They belong in the same region.
- **Infrastructure as code:** no script for the foundation was kept in the repository. When the environment went offline, there was nothing to rebuild it from. I would use Bicep or Terraform.
- **Secrets:** a Key Vault with managed identities would remove connection strings from the pipeline.
