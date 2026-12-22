#!/bin/bash
set -euo pipefail

image=${1:?expected local image}
dir=$(mktemp -d "$PWD/.api-check.XXXXXXXX")
project="kps-check-$(openssl rand -hex 8)"
compose=(docker compose -p "$project" -f apps/api/compose.yaml -f apps/api/compose.ci.yaml)
cleanup() {
    docker rm -f "$project" >/dev/null 2>&1 || :
    "${compose[@]}" down -v
    rm -rf "$dir"
}
trap cleanup EXIT

# Disposable credentials for an isolated Compose project only.
export API_PG_PASSWORD API_VALKEY_PASSWORD MIGRATOR_PASSWORD POSTGRES_PASSWORD
API_PG_PASSWORD=$(openssl rand -hex 32)
API_VALKEY_PASSWORD=$(openssl rand -hex 32)
MIGRATOR_PASSWORD=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 32)
printf %s "$API_PG_PASSWORD" > "$dir/api-pg"
printf %s "$API_VALKEY_PASSWORD" > "$dir/api-valkey"
printf %s "$MIGRATOR_PASSWORD" > "$dir/migrator"
chmod 644 "$dir"/*
"${compose[@]}" up -d --wait --wait-timeout 90

run=(docker run --read-only --cap-drop=ALL --security-opt=no-new-privileges
    -v "${project}_pg-socket:/run/postgresql:ro")
sql() {
    PGPASSWORD=$POSTGRES_PASSWORD "${compose[@]}" exec -T -e PGPASSWORD postgres \
        psql -XAt -v ON_ERROR_STOP=1 -U postgres -d kps -c "$1"
}
for pass in 1 2; do
    "${run[@]}" --rm -v "$dir/migrator:/run/secrets/migrator:ro" "$image" dist/migrate.js
    journal=$(sql 'SELECT id, hash FROM drizzle.__drizzle_migrations ORDER BY id')
    [[ -n $journal ]]
    if [[ $pass == 2 ]]; then [[ $journal == "$first" ]]; fi
    first=$journal
done
[[ $(sql "SELECT has_database_privilege('api','kps','CREATE') OR has_schema_privilege('api','app','CREATE') OR has_schema_privilege('api','public','CREATE')") == f ]]
"${run[@]}" -d --name "$project" -p 127.0.0.1::3000 \
    -v "${project}_valkey-socket:/run/valkey:ro" \
    -v "$dir/api-pg:/run/secrets/api-pg:ro" -v "$dir/api-valkey:/run/secrets/api-valkey:ro" \
    "$image" dist/server.js
docker exec "$project" /nodejs/bin/node -e "if(require('fs').existsSync('/run/secrets/migrator')) process.exit(1)"
addr=$(docker port "$project" 3000/tcp)
for path in v1/ping health/ready; do
    response=$(curl -fsS --retry 10 --retry-all-errors --retry-delay 1 --max-time 3 \
        -o "$dir/body" -w '%{http_code}:%header{cache-control}' "http://$addr/api/$path")
    [[ $response == '200:no-store' ]]
    jq -es '. == [{"status":"ok"}]' "$dir/body"
done
