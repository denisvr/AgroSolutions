#!/usr/bin/env bash
# Runs the load test once per rate, in readings per second: LoadTests/run.sh 50 100 200
# Deletes its own containers and databases at the end. See docs/performance.md.
set -euo pipefail
cd "$(dirname "$0")/.."

compose() { docker compose -f compose.yaml -f LoadTests/compose.yaml "$@"; }
trap 'compose --profile load down --volumes >/dev/null 2>&1' EXIT

compose up --detach --build sqlserver rabbitmq farm sensor-ingestion alerts
for rate in "${@:-100}"; do
  echo "== $rate readings per second"
  RATE=$rate compose run --rm k6
done
