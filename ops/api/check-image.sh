#!/bin/bash
set -euo pipefail

image=${1:?expected local image}
dir=$(mktemp -d "$PWD/.api-check.XXXXXXXX")
project="kps-check-$(openssl rand -hex 8)"
compose=(docker compose -p "$project" -f apps/api/compose.yaml -f apps/api/compose.ci.yaml)
cleanup() {
    docker rm -f "$project" "$project-worker" >/dev/null 2>&1 || :
    "${compose[@]}" down -v
    rm -rf "$dir"
}
trap cleanup EXIT

# Disposable credentials for an isolated Compose project only.
export API_PG_PASSWORD API_VALKEY_PASSWORD MIGRATOR_PASSWORD POSTGRES_PASSWORD WORKER_PASSWORD
WORKER_PASSWORD=$(openssl rand -hex 32)
printf %s "$WORKER_PASSWORD" > "$dir/worker"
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
sql "create role cli; $(<ops/storage/cli.sql)"
for role in api worker cli; do
    [[ $(sql "select has_database_privilege('$role','kps','CREATE')
        or has_schema_privilege('$role','app','CREATE')
        or has_schema_privilege('$role','public','CREATE')") == f ]]
done
for role in api worker; do
    [[ $(sql "select has_any_column_privilege('$role','app.ownership_decisions','SELECT,INSERT,UPDATE,REFERENCES')
        or has_table_privilege('$role','app.ownership_decisions','DELETE,TRUNCATE,TRIGGER,MAINTAIN')") == f ]]
done
sql "set role cli;
    select id, first_name, last_name, email, registered_at, deletion_requested_at from app.accounts limit 0;
    select id, name from app.settlements limit 0;
    select * from app.ownership_requests limit 0;
    update app.ownership_requests set status = status, decided_at = decided_at where false;
    insert into app.ownership_decisions (request_id, admin_id, action, reason, decided_at)
    select request_id, admin_id, action, reason, decided_at from app.ownership_decisions where false"
[[ $(sql "select has_table_privilege('cli','app.ownership_decisions','SELECT')
    and not has_any_column_privilege('cli','app.ownership_decisions','UPDATE')
    and not has_table_privilege('cli','app.ownership_decisions','DELETE,TRUNCATE')
    and not has_any_column_privilege('cli','app.accounts','INSERT,UPDATE')
    and not has_column_privilege('cli','app.accounts','yandex_id','SELECT')
    and not has_function_privilege('cli','app.cleanup()','EXECUTE')") == t ]]
[[ $(sql "select has_function_privilege('worker','app.cleanup()','EXECUTE')
    and not has_function_privilege('api','app.cleanup()','EXECUTE')
    and not has_table_privilege('api','app.accounts','DELETE,TRUNCATE')") == t ]]
for relation in app.accounts app.security_events app.settlements app.ownership_requests; do
    [[ $(sql "select has_any_column_privilege('worker','$relation','SELECT,INSERT,UPDATE,REFERENCES')
        or has_table_privilege('worker','$relation','DELETE,TRUNCATE,TRIGGER,MAINTAIN')") == f ]]
done
for relation in app.settlements app.ownership_requests; do
    [[ $(sql "select has_table_privilege('api','$relation','SELECT')
        and not has_any_column_privilege('api','$relation','REFERENCES')
        and not has_table_privilege('api','$relation','DELETE,TRUNCATE,TRIGGER,MAINTAIN')") == t ]]
done
[[ $(sql "select not has_any_column_privilege('api','app.settlements','INSERT,UPDATE')
    and bool_and(
        has_column_privilege('api',attrelid,attnum,'INSERT') =
            (attname in ('number','account_id','settlement_id','code','cadastral_number'))
        and has_column_privilege('api',attrelid,attnum,'UPDATE') = (attname='closed_at'))
    from pg_attribute
    where attrelid='app.ownership_requests'::regclass and attnum>0 and not attisdropped") == t ]]
"${run[@]}" -d --name "$project" -p 127.0.0.1::3000 \
    -v "${project}_valkey-socket:/run/valkey:ro" \
    -v "$dir/api-pg:/run/secrets/api-pg:ro" -v "$dir/api-valkey:/run/secrets/api-valkey:ro" \
    "$image" dist/server.js --mode web
docker exec "$project" /nodejs/bin/node -e "if(require('fs').existsSync('/run/secrets/migrator')) process.exit(1)"
addr=$(docker port "$project" 3000/tcp)
for path in v1/ping health/ready; do
    response=$(curl -fsS --retry 10 --retry-all-errors --retry-delay 1 --max-time 3 \
        -o "$dir/body" -w '%{http_code}:%header{cache-control}' "http://$addr/api/$path")
    [[ $response == '200:no-store' ]]
    jq -es '. == [{"status":"ok"}]' "$dir/body"
done
[[ $(curl -sS -o /dev/null -w '%{http_code}' -X POST "http://$addr/api/v1/deletion") == 404 ]]
if "${run[@]}" --rm --network=none "$image" dist/server.js -m unknown 2>"$dir/error"; then exit 1; fi
grep -q 'Допустимые режимы' "$dir/error"
sql "insert into app.accounts(yandex_id, deletion_requested_at) values ('expired', now() - interval '25 hours')"
"${run[@]}" -d --name "$project-worker" --network=none \
    -v "$dir/worker:/run/secrets/worker:ro" "$image" dist/server.js -m worker
wait_for_cleanup() {
    for _ in {1..20}; do
        if [[ $(sql "select count(*) from app.accounts where yandex_id='expired'") == 0 ]]; then return 0; fi
        sleep 1
    done
    return 1
}
wait_for_cleanup
docker logs "$project-worker" | grep '^cleanup ok .*accounts_deleted.*1'
docker exec "$project-worker" /nodejs/bin/node -e \
    "require('net').connect(3000,'127.0.0.1').on('connect',()=>process.exit(1)).on('error',e=>process.exit(e.code==='ECONNREFUSED'?0:1))"
docker kill "$project-worker"
sql "insert into app.accounts(yandex_id, deletion_requested_at) values ('expired', now() - interval '25 hours')"
docker start "$project-worker"
wait_for_cleanup
