#!/usr/bin/env bash
# Runs the pinned synthetic probe inside the deployed staging API container.
set -Eeuo pipefail
export LC_ALL=C
[[ $(id -u) -eq 0 && $(hostname -s) == ip-172-31-17-155 ]] || { echo 'BLOCKED unexpected host/user' >&2; exit 2; }
script=/home/abi/geops-spec06-spec07-authenticated-smoke.mjs
[[ -f $script && ! -L $script ]] || { echo 'BLOCKED smoke script missing' >&2; exit 2; }
[[ $(sha256sum "$script" | cut -d' ' -f1) == 357a5fd98bc1e065929b08b6bd1efb6d500eb9683f72648ce96c521aa14e7a81 ]] || { echo 'BLOCKED smoke script hash' >&2; exit 2; }
project=geops-spec02-staging
api=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=geops-api)
db=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=geops-db)
[[ $api =~ ^[0-9a-f]{12,64}$ && $db =~ ^[0-9a-f]{12,64}$ ]] || { echo 'BLOCKED staging containers' >&2; exit 2; }
[[ $(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$api") == 37d54b384c2d2aeb23c17a5dac34538092e958ae ]] || { echo 'BLOCKED API revision' >&2; exit 2; }
[[ $(docker inspect --format '{{.State.Health.Status}}' "$api") == healthy && $(docker inspect --format '{{.State.Health.Status}}' "$db") == healthy ]] || { echo 'BLOCKED unhealthy service' >&2; exit 2; }
[[ $(docker ps --format '{{.Names}}' | { grep -Ec 'commercial.*worker|worker.*commercial' || true; }) -eq 0 ]] || { echo 'BLOCKED worker active' >&2; exit 2; }
docker exec -i "$api" sh -c \
  'export DATABASE_URL="postgresql://geops_stage:$(cat /run/secrets/db_password)@geops-db:5432/geops_dev"; exec node --input-type=module -' \
  < "$script"
