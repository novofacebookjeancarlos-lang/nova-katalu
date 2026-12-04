#!/usr/bin/env bash
# GoTrue and PostgreSQL in an internal Docker network; no exposed ports, no production credentials.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || exit 2
[ -z "${DATABASE_URL:-}${PGHOST:-}${SUPABASE_URL:-}${SUPABASE_DB_URL:-}" ] || exit 2
network="eva-auth-${GITHUB_RUN_ID:?}-${GITHUB_RUN_ATTEMPT:?}"
db="$network-db"; auth="$network-auth"
cleanup(){ docker rm -f "$auth" "$db" >/dev/null 2>&1 || true; docker network rm "$network" >/dev/null 2>&1 || true; }
trap cleanup EXIT
docker network create --internal "$network" >/dev/null
docker run --rm -d --network "$network" --network-alias eva-db --name "$db" -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=eva_auth postgres:17-bookworm >/dev/null
for i in $(seq 1 60); do docker exec "$db" pg_isready -U postgres -d eva_auth >/dev/null 2>&1 && break; sleep 1; done
docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d eva_auth <<'SQL'
CREATE SCHEMA auth;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
SQL
export EVA_AUTH_FIXTURE_KEY="$(openssl rand -hex 48)"
docker run --rm -d --network "$network" --network-alias eva-auth --name "$auth" \
 -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://eva-auth:9999 \
 -e GOTRUE_SITE_URL=http://eva-auth:9999 -e GOTRUE_DB_DRIVER=postgres \
 -e GOTRUE_DB_DATABASE_URL='postgres://postgres:fixture-only@eva-db:5432/eva_auth?sslmode=disable' \
 -e DB_NAMESPACE=auth -e GOTRUE_DB_NAMESPACE=auth -e GOTRUE_JWT_SECRET="$EVA_AUTH_FIXTURE_KEY" \
 -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
 -e GOTRUE_JWT_ISSUER=http://eva-auth:9999 -e GOTRUE_JWT_EXP=3600 -e GOTRUE_DISABLE_SIGNUP=false \
 -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_EXTERNAL_PHONE_ENABLED=false \
 -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
 supabase/gotrue:v2.199.0 >/dev/null
harness="$(cd "$(dirname "$0")" && pwd)"
docker run --rm --network "$network" --cap-drop ALL --security-opt no-new-privileges -e EVA_AUTH_FIXTURE_KEY -v "$harness:/harness:ro" node:24-bookworm node /harness/auth-local.test.mjs
# Count only; do not print real or synthetic user IDs or tokens.
docker exec "$db" psql -X -qAt -U postgres -d eva_auth -c 'select count(*) from auth.sessions' | grep -qx 0
echo 'GoTrue database session removal after global logout: PASS'
