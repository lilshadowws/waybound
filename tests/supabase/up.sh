#!/usr/bin/env bash
# Starts the real Supabase services (database, sign-in, REST, realtime) on this machine for the multiplayer
# tests, without the Supabase CLI: only Docker is needed. Everything here is a throwaway with test secrets.
#   tests/supabase/up.sh          start, apply supabase/migrations, serve everything on http://127.0.0.1:54321
#   tests/supabase/up.sh down     remove it again
set -euo pipefail
cd "$(dirname "$0")"
# Named by checksum as well, so it is always exactly these
PG=supabase/postgres:17.6.1.136@sha256:f371b5f3f2ac0a05703f33d6e6134515fb2498cab708fb948a0aeb7481467c00
AUTH=supabase/gotrue:v2.200.0@sha256:d802683e59043f37d2e08be01cdbdc496f0003d971b0baff6963060180cc601e
REST=postgrest/postgrest:v14.18@sha256:c7cd7e265a85b05248abf53f4473fcec7e327c282d0bd0cf60f1551996d09fcf
RT=supabase/realtime:v2.190.20@sha256:c03efad6d4911c7e55aeeb295528371a627a3ae6be88a19144f3ed243650c6bc
SECRET=waybound-local-test-secret-that-is-at-least-32-characters
PASS=postgres
names="wb-db wb-auth wb-rest realtime-dev.wb-realtime"
docker rm -f $names >/dev/null 2>&1 || true
[ -f /tmp/wb-gateway.pid ] && kill "$(cat /tmp/wb-gateway.pid)" 2>/dev/null || true
rm -f /tmp/wb-gateway.pid
[ "${1:-}" = down ] && exit 0

docker run -d --name wb-db --network host -v "$PWD/init.sql:/docker-entrypoint-initdb.d/init-scripts/99-waybound.sql:ro" \
  -e POSTGRES_HOST=/var/run/postgresql -e PGPORT=5432 -e POSTGRES_PORT=5432 -e PGPASSWORD=$PASS -e POSTGRES_PASSWORD=$PASS \
  -e PGDATABASE=postgres -e POSTGRES_DB=postgres -e JWT_EXP=3600 \
  $PG postgres -c config_file=/etc/postgresql/postgresql.conf -c log_min_messages=fatal >/dev/null
for i in $(seq 60); do docker exec wb-db pg_isready -q -U postgres -h 127.0.0.1 && break; sleep 1; done

docker run -d --name wb-auth --network host -e GOTRUE_API_HOST=127.0.0.1 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$PASS@127.0.0.1:5432/postgres \
  -e GOTRUE_SITE_URL=http://127.0.0.1:8000 -e GOTRUE_URI_ALLOW_LIST='http://127.0.0.1:8000/**' -e GOTRUE_JWT_SECRET=$SECRET -e GOTRUE_JWT_EXP="${JWT_EXP:-3600}" \
  -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_PASSWORD_MIN_LENGTH=12 -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_RATE_LIMIT_TOKEN_REFRESH=10000 $AUTH >/dev/null
docker run -d --name wb-rest --network host -e PGRST_DB_URI=postgres://authenticator:$PASS@127.0.0.1:5432/postgres -e PGRST_DB_SCHEMAS=public \
  -e PGRST_DB_MAX_ROWS=1000 -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET=$SECRET $REST >/dev/null
docker run -d --name realtime-dev.wb-realtime --network host -e PORT=4000 -e DB_HOST=127.0.0.1 -e DB_PORT=5432 -e DB_USER=supabase_admin -e DB_PASSWORD=$PASS \
  -e DB_NAME=postgres -e DB_AFTER_CONNECT_QUERY='SET search_path TO _realtime' -e DB_ENC_KEY=supabaserealtime -e API_JWT_SECRET=$SECRET \
  -e SECRET_KEY_BASE=waybound-local-test-only-key-base-0123456789-0123456789-0123456789 -e METRICS_JWT_SECRET=$SECRET \
  -e ERL_AFLAGS='-proto_dist inet_tcp' -e GEN_RPC_SOCKET_IP=127.0.0.1 -e CLUSTER_STRATEGIES= -e RLIMIT_NOFILE=10000 -e APP_NAME=realtime \
  -e SEED_SELF_HOST=true -e RUN_JANITOR=true -e DISABLE_HEALTHCHECK_LOGGING=true $RT >/dev/null

SECRET=$SECRET nohup node gateway.mjs > /tmp/wb-gateway.log 2>&1 & echo $! > /tmp/wb-gateway.pid
for i in $(seq 90); do
  curl -sf http://127.0.0.1:9999/health >/dev/null && curl -s -o /dev/null http://127.0.0.1:4000/ && curl -s -o /dev/null http://127.0.0.1:3000/ \
    && [ "$(docker exec wb-db psql -U postgres -h 127.0.0.1 -Atc "select to_regclass('auth.users') is not null and to_regclass('realtime.messages') is not null")" = t ] && break
  sleep 1
done
for f in ../../supabase/migrations/*.sql; do docker exec -i wb-db psql -q -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 --single-transaction < "$f"; done
docker exec wb-db psql -q -U postgres -h 127.0.0.1 -c "notify pgrst, 'reload schema'"
echo "Supabase is up on http://127.0.0.1:54321"
