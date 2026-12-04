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
ready=0
for i in $(seq 1 60); do
 if docker exec -e PGPASSWORD=fixture-only "$db" psql -h 127.0.0.1 -U postgres -d eva_auth -Atqc 'SELECT 1' 2>/dev/null | grep -qx 1; then ready=1; break; fi
 sleep 1
done
[ "$ready" = 1 ]
docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d eva_auth <<'SQL'
CREATE ROLE supabase_auth_admin LOGIN PASSWORD 'fixture-auth-only';
CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
GRANT CREATE ON DATABASE eva_auth TO supabase_auth_admin;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO supabase_auth_admin;
ALTER ROLE supabase_auth_admin IN DATABASE eva_auth SET search_path=auth,public,extensions;
SQL
export EVA_AUTH_FIXTURE_KEY="$(openssl rand -hex 48)"
docker run --rm -d --network "$network" --network-alias eva-auth --name "$auth" \
 -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://eva-auth:9999 \
 -e GOTRUE_SITE_URL=http://eva-auth:9999 -e GOTRUE_DB_DRIVER=postgres \
 -e GOTRUE_DB_DATABASE_URL='postgres://supabase_auth_admin:fixture-auth-only@eva-db:5432/eva_auth?sslmode=disable' \
 -e DB_NAMESPACE=auth -e GOTRUE_DB_NAMESPACE=auth -e GOTRUE_JWT_SECRET="$EVA_AUTH_FIXTURE_KEY" \
 -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
 -e GOTRUE_JWT_ISSUER=http://eva-auth:9999 -e GOTRUE_JWT_EXP=3600 -e GOTRUE_DISABLE_SIGNUP=false \
 -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_EXTERNAL_PHONE_ENABLED=false \
 -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
 supabase/gotrue:v2.199.0 >/dev/null
harness="$(cd "$(dirname "$0")" && pwd)"
if ! docker run --rm --network "$network" --cap-drop ALL --security-opt no-new-privileges -e EVA_AUTH_FIXTURE_KEY -v "$harness:/harness:ro" node:24-bookworm node /harness/auth-local.test.mjs; then
  # Only allowlisted error classes; never print raw GoTrue logs, payloads or token values.
  docker logs "$auth" 2>&1 | python3 -c 'import re,sys,collections; s=sys.stdin.read(); labels=["SQLSTATE [0-9A-Z]{5}","permission denied","does not exist","violates not-null constraint","failed to send","database error","connection refused","invalid JWT","duplicate key","no schema has been selected","failed to sign","undefined function"]; print("Sanitized auth diagnostic:",{p:len(re.findall(p,s,re.I)) for p in labels if re.search(p,s,re.I)})'
  exit 1
fi
# Count only; do not print real or synthetic user IDs or tokens.
docker exec "$db" psql -X -qAt -U postgres -d eva_auth -c 'select count(*) from auth.sessions' | grep -qx 1
docker exec "$db" psql -X -qAt -U postgres -d eva_auth -c "select count(*) from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id where s.aal::text='aal2' and f.factor_type::text='totp' and f.status::text='verified'" | grep -qx 1
echo 'GoTrue real session-factor linkage and global logout of previous sessions: PASS'
