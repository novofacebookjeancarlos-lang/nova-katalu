#!/usr/bin/env bash
# Executed as independent shell by pg-integrated.sh after candidate SQL is installed.
# Backup and restore every schema in the same isolated PG17 container.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true && -z "${DATABASE_URL:-}${PGHOST:-}${PGSERVICE:-}${SUPABASE_DB_URL:-}" ]] || exit 2
name="${1:?container}"; work="${2:?temporary workspace}"
[[ "$name" = eva-integrated-pg-* && -d "$work" ]] || exit 2
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" = none ]] || exit 2
[[ "$(docker exec "$name" psql -X -qAt -U postgres -d eva_fixture -c 'select id from eva_isolated.marker')" = synthetic-only ]] || exit 2
proof="$work/integrated-recovery"; mkdir -m 700 "$proof"
restored=eva_restore
run_db(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" "${@:2}"; }
# Compare the original metadata scope plus every integrated domain and synthetic Auth/Storage.
for script in schema-fingerprint.sql schema-object-fingerprint.sql fixture-fingerprint.sql; do
 sed -E "s/nspname IN \\([^)]*\\)/nspname NOT IN ('pg_catalog','information_schema','extensions') AND nspname NOT LIKE 'pg_%'/;s/schemaname IN \\([^)]*\\)/schemaname NOT IN ('pg_catalog','information_schema','extensions') AND schemaname NOT LIKE 'pg_%'/" "scripts/fundacao/$script" > "$proof/$script"
done
docker exec "$name" pg_dump -U postgres -Fc eva_fixture > "$proof/candidate.dump"
sha256sum "$proof/candidate.dump" > "$proof/checksum"
sha256sum -c "$proof/checksum" >/dev/null
docker exec "$name" createdb -U postgres "$restored"
docker exec -i "$name" pg_restore -U postgres --exit-on-error -d "$restored" < "$proof/candidate.dump"
for database in eva_fixture "$restored"; do
  prefix="$proof/$database"
  run_db "$database" -At -F '|' < "$proof/schema-fingerprint.sql" > "$prefix.schema"
  run_db "$database" -At -F '|' < "$proof/schema-object-fingerprint.sql" > "$prefix.objects"
  run_db "$database" -At < "$proof/fixture-fingerprint.sql" > "$prefix.data"
  run_db "$database" -At -F '|' -c "select schemaname,sequencename,last_value,start_value,min_value,max_value,increment_by,cycle from pg_sequences where schemaname not in ('pg_catalog','information_schema') order by 1,2" > "$prefix.sequences"
  run_db "$database" -At -F '|' -c "select pg_get_expr(conbin,conrelid) from pg_constraint where conname='store_custom_domains_hostname_check'" > "$prefix.expr"
  {
    run_db "$database" -At -F '|' -c "select convalidated,condeferrable,condeferred,contype,connoinherit,conkey from pg_constraint where conname='store_custom_domains_hostname_check' and connamespace='public'::regnamespace"
    run_db "$database" -At -F '|' -c "select a.atttypid::regtype,coll.collname,coll.collprovider,coll.collcollate,coll.collctype,coll.collversion from pg_attribute a join pg_collation coll on coll.oid=a.attcollation where a.attrelid='public.store_custom_domains'::regclass and a.attname='hostname'"
    run_db "$database" -At -F '|' -c "select pg_describe_object(d.refclassid,d.refobjid,d.refobjsubid),d.deptype from pg_depend d join pg_constraint c on c.oid=d.objid where d.classid='pg_constraint'::regclass and c.conname='store_custom_domains_hostname_check' order by 1,2"
    run_db "$database" -At -F '|' -c "select datcollate,datctype,datlocprovider from pg_database where datname=current_database()"
  } > "$prefix.constraint-meta"
  expr="$(cat "$prefix.expr")"
  run_db "$database" -At -F '|' -c "select hostname,($expr) from (values ('www.example.com'),('loja.example.com'),('www.a-b.com.br'),('www.Example.com'),('example.com'),('www.-example.com'),('www.example.com.'),('www.a'),('www.a..b'),('www.'||repeat('a',250))) t(hostname) order by hostname" > "$prefix.hostcases"
done
cmp "$proof/eva_fixture.data" "$proof/eva_restore.data"
cmp "$proof/eva_fixture.sequences" "$proof/eva_restore.sequences"
if cmp -s "$proof/eva_fixture.schema" "$proof/eva_restore.schema" && cmp -s "$proof/eva_fixture.objects" "$proof/eva_restore.objects"; then
 echo 'Integrated candidate raw schema restore PASS'
else
 cp "$proof/eva_fixture.schema" "$proof/schema.predump"; cp "$proof/eva_restore.schema" "$proof/schema.after"
 cp "$proof/eva_fixture.objects" "$proof/objects.predump"; cp "$proof/eva_restore.objects" "$proof/objects.after"
 node scripts/fundacao/restore-equivalence.mjs "$proof"
fi
# Recreate only the synthetic live admin session, then re-run all negative MFA
# checks against the restored candidate (including revoked service-role access).
run_db "$restored" -c "INSERT INTO auth.sessions(id,user_id,aal,not_after,factor_id) VALUES ('60000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','aal2',now()+interval '1 hour','80000000-0000-4000-8000-000000000003')"
run_db "$restored" < scripts/fundacao/pg-totp-negative.sql
echo 'INTEGRATED CANDIDATE recovery: schema, data, sequences, restored MFA and revoked service role PASS'
