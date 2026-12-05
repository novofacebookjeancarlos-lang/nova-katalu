#!/usr/bin/env bash
# Real logical backup/restore of synthetic PG17 data only. No hosted DB, secrets
# or provider calls. No dump containing rows is uploaded as an Actions artifact.
set -eEuo pipefail
trap 'printf "RECOVERY FAILED at line %s (exit %s)\n" "$LINENO" "$?" >&2' ERR
[[ "$(printenv GITHUB_ACTIONS)" == true ]] || exit 2
for key in DATABASE_URL PGHOST PGSERVICE SUPABASE_DB_URL PGPASSWORD; do
  [[ -z "$(printenv "$key" || true)" ]] || exit 2
done
name="$1"; proof="$2"
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$name")" == none ]]
db() { local database="$1"; shift; docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$database" "$@"; }
db eva_fixture -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
db eva_fixture -Atqc "select current_setting('server_version_num')::int between 170000 and 179999" | grep -qx t
mkdir -p "$proof"
# Use a separate synthetic copy to leave the original test database intact.
docker exec "$name" createdb -U postgres -T eva_fixture eva_recovery_source
trap 'docker exec "$name" rm -f /tmp/eva-recovery.dump >/dev/null 2>&1 || true; docker exec "$name" dropdb -U postgres --if-exists eva_recovery_source >/dev/null 2>&1 || true; docker exec "$name" dropdb -U postgres --if-exists eva_recovered >/dev/null 2>&1 || true' EXIT
db eva_recovery_source <<'SQL'
DO $probe$
DECLARE a uuid; admitted text;
BEGIN
 SELECT account_id INTO STRICT a FROM billing_private.accounts WHERE environment='sandbox';
 UPDATE public.platform_billing_environment SET environment='sandbox' WHERE singleton;
 admitted:=public.billing_admit_asaas('sandbox',a,'eva_recovery_probe_v1','PAYMENT_RECEIVED','pay_eva_recovery_probe_v1');
 IF admitted<>'queued' THEN RAISE EXCEPTION 'RECOVERY_PROBE_ADMISSION_FAILED'; END IF;
 -- Simulate a worker crash with an expired lease. No provider observation is fabricated.
 UPDATE billing_private.jobs SET state='processing', attempts=1,
   last_attempt_at=clock_timestamp()-interval '5 minutes',
   lease_id='fbef0a23-08c0-4dbd-9ee7-bb93ee6f41e8',
   lease_until=clock_timestamp()-interval '1 minute'
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND job_key='eva_recovery_probe_v1';
 IF NOT FOUND THEN RAISE EXCEPTION 'RECOVERY_PROBE_JOB_MISSING'; END IF;
END $probe$;
SQL
# Compare all application/fixture table contents, including Auth, storage metadata,
# stock, orders, financial observations, coverage, queues, and identity sequences.
fingerprint() {
  db "$1" -At -F '|' <<'SQL'
SELECT format($fmt$SELECT %L, count(*), coalesce(md5(string_agg(md5(to_jsonb(t)::text), ',' ORDER BY md5(to_jsonb(t)::text))),md5('')) FROM %I.%I AS t$fmt$,
 n.nspname||'.'||c.relname,n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r','p') AND n.nspname NOT LIKE 'pg_%'
 AND n.nspname <> 'information_schema'
ORDER BY n.nspname COLLATE "C",c.relname COLLATE "C"
\gexec
SELECT 'sequence:'||schemaname||'.'||sequencename,coalesce(last_value::text,'unused')
FROM pg_sequences WHERE schemaname NOT LIKE 'pg_%' ORDER BY schemaname COLLATE "C",sequencename COLLATE "C";
SQL
}
schema() {
  docker exec "$name" pg_dump -U postgres -d "$1" --schema-only |
    sed -E '/^\\(un)?restrict [[:alnum:]]+$/d' |
    python3 -c 'import sys,re; s=sys.stdin.read(); blocks=re.split(r"(?m)(?=^--\n-- Name: )",s); print("\n".join(sorted(blocks)),end="")'
}
# Only the exact associative-AND deparse difference evidenced in CI 47535679235
# (artifact 15938769600) is normalized. Every other SQL byte remains compared.
normalize_known_check() {
 python3 - "$1" <<'PY'
import pathlib,sys
s=pathlib.Path(sys.argv[1]).read_text()
old="    CONSTRAINT store_custom_domains_hostname_check CHECK ((((length(hostname) >= 5) AND (length(hostname) <= 253)) AND (hostname = lower(hostname)) AND (hostname ~ '^(www|loja)\\.[a-z0-9][a-z0-9.-]+[a-z0-9] in the network-isolated container or runner memory;
# retain only checksums and assertions, never a restorable row dump in evidence.
echo "RECOVERY: fingerprint source"
before_data="$(fingerprint eva_recovery_source | sha256sum | cut -d' ' -f1)"
schema eva_recovery_source > "$proof/recovery-source-schema.sql"
db eva_recovery_source -At -F '|' < scripts/reconstrucao/recovery-schema-catalog.sql > "$proof/recovery-source-catalog.tsv"
before_raw="$(sha256sum "$proof/recovery-source-schema.sql" | cut -d' ' -f1)"
before_schema="$(normalize_known_check "$proof/recovery-source-schema.sql" | sha256sum | cut -d' ' -f1)"
echo "RECOVERY: backup source"
docker exec "$name" pg_dump -U postgres -d eva_recovery_source -Fc -f /tmp/eva-recovery.dump
docker exec "$name" createdb -U postgres -T template0 eva_recovered
echo "RECOVERY: restore backup"
docker exec "$name" pg_restore -U postgres -d eva_recovered --exit-on-error --single-transaction /tmp/eva-recovery.dump
db eva_recovered -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
after_data="$(fingerprint eva_recovered | sha256sum | cut -d' ' -f1)"
schema eva_recovered > "$proof/recovery-restored-schema.sql"
db eva_recovered -At -F '|' < scripts/reconstrucao/recovery-schema-catalog.sql > "$proof/recovery-restored-catalog.tsv"
after_raw="$(sha256sum "$proof/recovery-restored-schema.sql" | cut -d' ' -f1)"
after_schema="$(normalize_known_check "$proof/recovery-restored-schema.sql" | sha256sum | cut -d' ' -f1)"
diff -u "$proof/recovery-source-catalog.tsv" "$proof/recovery-restored-catalog.tsv" > "$proof/recovery-catalog.diff" || [[ $? == 1 ]]
diff -u "$proof/recovery-source-schema.sql" "$proof/recovery-restored-schema.sql" > "$proof/recovery-schema.diff" || [[ $? == 1 ]]
printf 'source_raw_schema_sha256\t%s\nrestored_raw_schema_sha256\t%s\n' "$before_raw" "$after_raw" > "$proof/recovery-raw-checksums.tsv"
rm "$proof/recovery-source-schema.sql" "$proof/recovery-restored-schema.sql"
if [[ -s "$proof/recovery-catalog.diff" ]]; then cat "$proof/recovery-catalog.diff"; echo "RECOVERY: catalog object mismatch" >&2; exit 1; fi
if [[ -s "$proof/recovery-schema.diff" ]]; then echo "RECOVERY: dump differs; inspect exact synthetic schema diff artifact"; fi
printf 'source_schema_sha256\t%s\nrestored_schema_sha256\t%s\nsource_data_sha256\t%s\nrestored_data_sha256\t%s\n' "$before_schema" "$after_schema" "$before_data" "$after_data" > "$proof/recovery-comparison.tsv"
[[ "$before_data" == "$after_data" ]] || { echo "RECOVERY: table or sequence fingerprint mismatch" >&2; exit 1; }
[[ "$before_schema" == "$after_schema" ]] || { echo "RECOVERY: schema fingerprint mismatch" >&2; exit 1; }
printf 'schema_sha256\t%s\ndata_sha256\t%s\n' "$after_schema" "$after_data" > "$proof/recovery-checksums.tsv"
db eva_recovered < scripts/reconstrucao/schema-invariants.sql
# Work only on the restored copy. Defer unrelated synthetic work in a rolled
# back transaction so the probe exercises the real claim path deterministically.
db eva_recovered <<'SQL'
BEGIN;
DO $resume$
DECLARE a uuid; job bigint; claimed jsonb; new_lease uuid;
 old_lease uuid:='fbef0a23-08c0-4dbd-9ee7-bb93ee6f41e8';
 coverage_count bigint; observation_count bigint;
BEGIN
 SELECT account_id INTO STRICT a FROM billing_private.accounts WHERE environment='sandbox';
 SELECT id INTO STRICT job FROM billing_private.jobs
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND job_key='eva_recovery_probe_v1'
 AND state='processing' AND lease_id=old_lease AND attempts=1;
 SELECT count(*) INTO coverage_count FROM commercial_private.coverage;
 SELECT count(*) INTO observation_count FROM billing_private.observations;
 UPDATE billing_private.jobs SET next_attempt_at=clock_timestamp()+interval '1 day'
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND id<>job AND state='queued';
 UPDATE billing_private.jobs SET lease_until=clock_timestamp()+interval '1 day'
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND id<>job AND state='processing';
 DELETE FROM billing_private.provider_cooldown WHERE environment='sandbox' AND account_id=a;
 claimed:=public.billing_claim_job('sandbox',a,'payment');
 IF claimed IS NULL OR (claimed->>'id')::bigint IS DISTINCT FROM job OR (claimed->>'attempts')::int<>2
 THEN RAISE EXCEPTION 'RECOVERY_EXPIRED_JOB_NOT_RECLAIMED: %',claimed; END IF;
 new_lease:=(claimed->>'leaseId')::uuid;
 IF new_lease IS NULL OR new_lease=old_lease THEN RAISE EXCEPTION 'RECOVERY_LEASE_NOT_ROTATED'; END IF;
 IF public.billing_finish_job('sandbox',a,job,old_lease,'retry','PAYMENT_RECONCILE') IS DISTINCT FROM false
 OR public.billing_apply_fenced_payment('sandbox',a,job,old_lease,'{}'::jsonb) IS DISTINCT FROM 'lease_lost'
 THEN RAISE EXCEPTION 'RECOVERY_STALE_WORKER_NOT_FENCED'; END IF;
 IF public.billing_finish_job('sandbox',a,job,new_lease,'retry','PAYMENT_RECONCILE') IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'RECOVERY_UNKNOWN_PAYMENT_NOT_REQUEUED'; END IF;
 IF public.billing_admit_asaas('sandbox',a,'eva_recovery_probe_v1','PAYMENT_RECEIVED','pay_eva_recovery_probe_v1')<>'queued'
 OR (SELECT count(*) FROM billing_private.jobs WHERE environment='sandbox' AND account_id=a AND kind='payment' AND job_key='eva_recovery_probe_v1')<>1
 THEN RAISE EXCEPTION 'RECOVERY_REPLAY_DUPLICATED_JOB'; END IF;
 IF NOT EXISTS(SELECT 1 FROM billing_private.jobs WHERE id=job AND state='queued' AND attempts=2 AND lease_id IS NULL)
 OR (SELECT count(*) FROM commercial_private.coverage)<>coverage_count
 OR (SELECT count(*) FROM billing_private.observations)<>observation_count
 THEN RAISE EXCEPTION 'RECOVERY_UNVERIFIED_ECONOMIC_EFFECT'; END IF;
END $resume$;
ROLLBACK;
SQL
printf '%s\n' 'PG17 logical restore, schema and table/sequence checksums, expired financial job recovery, stale lease fencing, unknown payment retry and duplicate admission: PASS (synthetic only)' | tee "$proof/recovery-result.txt"
::text)))"
new="    CONSTRAINT store_custom_domains_hostname_check CHECK (((length(hostname) >= 5) AND (length(hostname) <= 253) AND (hostname = lower(hostname)) AND (hostname ~ '^(www|loja)\\.[a-z0-9][a-z0-9.-]+[a-z0-9] in the network-isolated container or runner memory;
# retain only checksums and assertions, never a restorable row dump in evidence.
echo "RECOVERY: fingerprint source"
before_data="$(fingerprint eva_recovery_source | sha256sum | cut -d' ' -f1)"
schema eva_recovery_source > "$proof/recovery-source-schema.sql"
db eva_recovery_source -At -F '|' < scripts/reconstrucao/recovery-schema-catalog.sql > "$proof/recovery-source-catalog.tsv"
before_schema="$(sha256sum "$proof/recovery-source-schema.sql" | cut -d' ' -f1)"
echo "RECOVERY: backup source"
docker exec "$name" pg_dump -U postgres -d eva_recovery_source -Fc -f /tmp/eva-recovery.dump
docker exec "$name" createdb -U postgres -T template0 eva_recovered
echo "RECOVERY: restore backup"
docker exec "$name" pg_restore -U postgres -d eva_recovered --exit-on-error --single-transaction /tmp/eva-recovery.dump
db eva_recovered -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
after_data="$(fingerprint eva_recovered | sha256sum | cut -d' ' -f1)"
schema eva_recovered > "$proof/recovery-restored-schema.sql"
db eva_recovered -At -F '|' < scripts/reconstrucao/recovery-schema-catalog.sql > "$proof/recovery-restored-catalog.tsv"
after_schema="$(sha256sum "$proof/recovery-restored-schema.sql" | cut -d' ' -f1)"
diff -u "$proof/recovery-source-catalog.tsv" "$proof/recovery-restored-catalog.tsv" > "$proof/recovery-catalog.diff" || [[ $? == 1 ]]
diff -u "$proof/recovery-source-schema.sql" "$proof/recovery-restored-schema.sql" > "$proof/recovery-schema.diff" || [[ $? == 1 ]]
rm "$proof/recovery-source-schema.sql" "$proof/recovery-restored-schema.sql"
if [[ -s "$proof/recovery-catalog.diff" ]]; then cat "$proof/recovery-catalog.diff"; echo "RECOVERY: catalog object mismatch" >&2; exit 1; fi
if [[ -s "$proof/recovery-schema.diff" ]]; then echo "RECOVERY: dump differs; inspect exact synthetic schema diff artifact"; fi
printf 'source_schema_sha256\t%s\nrestored_schema_sha256\t%s\nsource_data_sha256\t%s\nrestored_data_sha256\t%s\n' "$before_schema" "$after_schema" "$before_data" "$after_data" > "$proof/recovery-comparison.tsv"
[[ "$before_data" == "$after_data" ]] || { echo "RECOVERY: table or sequence fingerprint mismatch" >&2; exit 1; }
[[ "$before_schema" == "$after_schema" ]] || { echo "RECOVERY: schema fingerprint mismatch" >&2; exit 1; }
printf 'schema_sha256\t%s\ndata_sha256\t%s\n' "$after_schema" "$after_data" > "$proof/recovery-checksums.tsv"
db eva_recovered < scripts/reconstrucao/schema-invariants.sql
# Work only on the restored copy. Defer unrelated synthetic work in a rolled
# back transaction so the probe exercises the real claim path deterministically.
db eva_recovered <<'SQL'
BEGIN;
DO $resume$
DECLARE a uuid; job bigint; claimed jsonb; new_lease uuid;
 old_lease uuid:='fbef0a23-08c0-4dbd-9ee7-bb93ee6f41e8';
 coverage_count bigint; observation_count bigint;
BEGIN
 SELECT account_id INTO STRICT a FROM billing_private.accounts WHERE environment='sandbox';
 SELECT id INTO STRICT job FROM billing_private.jobs
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND job_key='eva_recovery_probe_v1'
 AND state='processing' AND lease_id=old_lease AND attempts=1;
 SELECT count(*) INTO coverage_count FROM commercial_private.coverage;
 SELECT count(*) INTO observation_count FROM billing_private.observations;
 UPDATE billing_private.jobs SET next_attempt_at=clock_timestamp()+interval '1 day'
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND id<>job AND state='queued';
 UPDATE billing_private.jobs SET lease_until=clock_timestamp()+interval '1 day'
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND id<>job AND state='processing';
 DELETE FROM billing_private.provider_cooldown WHERE environment='sandbox' AND account_id=a;
 claimed:=public.billing_claim_job('sandbox',a,'payment');
 IF claimed IS NULL OR (claimed->>'id')::bigint IS DISTINCT FROM job OR (claimed->>'attempts')::int<>2
 THEN RAISE EXCEPTION 'RECOVERY_EXPIRED_JOB_NOT_RECLAIMED: %',claimed; END IF;
 new_lease:=(claimed->>'leaseId')::uuid;
 IF new_lease IS NULL OR new_lease=old_lease THEN RAISE EXCEPTION 'RECOVERY_LEASE_NOT_ROTATED'; END IF;
 IF public.billing_finish_job('sandbox',a,job,old_lease,'retry','PAYMENT_RECONCILE') IS DISTINCT FROM false
 OR public.billing_apply_fenced_payment('sandbox',a,job,old_lease,'{}'::jsonb) IS DISTINCT FROM 'lease_lost'
 THEN RAISE EXCEPTION 'RECOVERY_STALE_WORKER_NOT_FENCED'; END IF;
 IF public.billing_finish_job('sandbox',a,job,new_lease,'retry','PAYMENT_RECONCILE') IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'RECOVERY_UNKNOWN_PAYMENT_NOT_REQUEUED'; END IF;
 IF public.billing_admit_asaas('sandbox',a,'eva_recovery_probe_v1','PAYMENT_RECEIVED','pay_eva_recovery_probe_v1')<>'queued'
 OR (SELECT count(*) FROM billing_private.jobs WHERE environment='sandbox' AND account_id=a AND kind='payment' AND job_key='eva_recovery_probe_v1')<>1
 THEN RAISE EXCEPTION 'RECOVERY_REPLAY_DUPLICATED_JOB'; END IF;
 IF NOT EXISTS(SELECT 1 FROM billing_private.jobs WHERE id=job AND state='queued' AND attempts=2 AND lease_id IS NULL)
 OR (SELECT count(*) FROM commercial_private.coverage)<>coverage_count
 OR (SELECT count(*) FROM billing_private.observations)<>observation_count
 THEN RAISE EXCEPTION 'RECOVERY_UNVERIFIED_ECONOMIC_EFFECT'; END IF;
END $resume$;
ROLLBACK;
SQL
printf '%s\n' 'PG17 logical restore, schema and table/sequence checksums, expired financial job recovery, stale lease fencing, unknown payment retry and duplicate admission: PASS (synthetic only)' | tee "$proof/recovery-result.txt"
::text)))"
s=s.replace(old+"\n",new+"\n")
sys.stdout.write(s)
PY
}
# All raw schema and data stay in the network-isolated container or runner memory;
# retain only checksums and assertions, never a restorable row dump in evidence.
echo "RECOVERY: fingerprint source"
before_data="$(fingerprint eva_recovery_source | sha256sum | cut -d' ' -f1)"
schema eva_recovery_source > "$proof/recovery-source-schema.sql"
db eva_recovery_source -At -F '|' < scripts/reconstrucao/recovery-schema-catalog.sql > "$proof/recovery-source-catalog.tsv"
before_schema="$(sha256sum "$proof/recovery-source-schema.sql" | cut -d' ' -f1)"
echo "RECOVERY: backup source"
docker exec "$name" pg_dump -U postgres -d eva_recovery_source -Fc -f /tmp/eva-recovery.dump
docker exec "$name" createdb -U postgres -T template0 eva_recovered
echo "RECOVERY: restore backup"
docker exec "$name" pg_restore -U postgres -d eva_recovered --exit-on-error --single-transaction /tmp/eva-recovery.dump
db eva_recovered -Atqc 'select id from eva_isolated.marker' | grep -qx synthetic-only
after_data="$(fingerprint eva_recovered | sha256sum | cut -d' ' -f1)"
schema eva_recovered > "$proof/recovery-restored-schema.sql"
db eva_recovered -At -F '|' < scripts/reconstrucao/recovery-schema-catalog.sql > "$proof/recovery-restored-catalog.tsv"
after_schema="$(sha256sum "$proof/recovery-restored-schema.sql" | cut -d' ' -f1)"
diff -u "$proof/recovery-source-catalog.tsv" "$proof/recovery-restored-catalog.tsv" > "$proof/recovery-catalog.diff" || [[ $? == 1 ]]
diff -u "$proof/recovery-source-schema.sql" "$proof/recovery-restored-schema.sql" > "$proof/recovery-schema.diff" || [[ $? == 1 ]]
rm "$proof/recovery-source-schema.sql" "$proof/recovery-restored-schema.sql"
if [[ -s "$proof/recovery-catalog.diff" ]]; then cat "$proof/recovery-catalog.diff"; echo "RECOVERY: catalog object mismatch" >&2; exit 1; fi
if [[ -s "$proof/recovery-schema.diff" ]]; then echo "RECOVERY: dump differs; inspect exact synthetic schema diff artifact"; fi
printf 'source_schema_sha256\t%s\nrestored_schema_sha256\t%s\nsource_data_sha256\t%s\nrestored_data_sha256\t%s\n' "$before_schema" "$after_schema" "$before_data" "$after_data" > "$proof/recovery-comparison.tsv"
[[ "$before_data" == "$after_data" ]] || { echo "RECOVERY: table or sequence fingerprint mismatch" >&2; exit 1; }
[[ "$before_schema" == "$after_schema" ]] || { echo "RECOVERY: schema fingerprint mismatch" >&2; exit 1; }
printf 'schema_sha256\t%s\ndata_sha256\t%s\n' "$after_schema" "$after_data" > "$proof/recovery-checksums.tsv"
db eva_recovered < scripts/reconstrucao/schema-invariants.sql
# Work only on the restored copy. Defer unrelated synthetic work in a rolled
# back transaction so the probe exercises the real claim path deterministically.
db eva_recovered <<'SQL'
BEGIN;
DO $resume$
DECLARE a uuid; job bigint; claimed jsonb; new_lease uuid;
 old_lease uuid:='fbef0a23-08c0-4dbd-9ee7-bb93ee6f41e8';
 coverage_count bigint; observation_count bigint;
BEGIN
 SELECT account_id INTO STRICT a FROM billing_private.accounts WHERE environment='sandbox';
 SELECT id INTO STRICT job FROM billing_private.jobs
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND job_key='eva_recovery_probe_v1'
 AND state='processing' AND lease_id=old_lease AND attempts=1;
 SELECT count(*) INTO coverage_count FROM commercial_private.coverage;
 SELECT count(*) INTO observation_count FROM billing_private.observations;
 UPDATE billing_private.jobs SET next_attempt_at=clock_timestamp()+interval '1 day'
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND id<>job AND state='queued';
 UPDATE billing_private.jobs SET lease_until=clock_timestamp()+interval '1 day'
 WHERE environment='sandbox' AND account_id=a AND kind='payment' AND id<>job AND state='processing';
 DELETE FROM billing_private.provider_cooldown WHERE environment='sandbox' AND account_id=a;
 claimed:=public.billing_claim_job('sandbox',a,'payment');
 IF claimed IS NULL OR (claimed->>'id')::bigint IS DISTINCT FROM job OR (claimed->>'attempts')::int<>2
 THEN RAISE EXCEPTION 'RECOVERY_EXPIRED_JOB_NOT_RECLAIMED: %',claimed; END IF;
 new_lease:=(claimed->>'leaseId')::uuid;
 IF new_lease IS NULL OR new_lease=old_lease THEN RAISE EXCEPTION 'RECOVERY_LEASE_NOT_ROTATED'; END IF;
 IF public.billing_finish_job('sandbox',a,job,old_lease,'retry','PAYMENT_RECONCILE') IS DISTINCT FROM false
 OR public.billing_apply_fenced_payment('sandbox',a,job,old_lease,'{}'::jsonb) IS DISTINCT FROM 'lease_lost'
 THEN RAISE EXCEPTION 'RECOVERY_STALE_WORKER_NOT_FENCED'; END IF;
 IF public.billing_finish_job('sandbox',a,job,new_lease,'retry','PAYMENT_RECONCILE') IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'RECOVERY_UNKNOWN_PAYMENT_NOT_REQUEUED'; END IF;
 IF public.billing_admit_asaas('sandbox',a,'eva_recovery_probe_v1','PAYMENT_RECEIVED','pay_eva_recovery_probe_v1')<>'queued'
 OR (SELECT count(*) FROM billing_private.jobs WHERE environment='sandbox' AND account_id=a AND kind='payment' AND job_key='eva_recovery_probe_v1')<>1
 THEN RAISE EXCEPTION 'RECOVERY_REPLAY_DUPLICATED_JOB'; END IF;
 IF NOT EXISTS(SELECT 1 FROM billing_private.jobs WHERE id=job AND state='queued' AND attempts=2 AND lease_id IS NULL)
 OR (SELECT count(*) FROM commercial_private.coverage)<>coverage_count
 OR (SELECT count(*) FROM billing_private.observations)<>observation_count
 THEN RAISE EXCEPTION 'RECOVERY_UNVERIFIED_ECONOMIC_EFFECT'; END IF;
END $resume$;
ROLLBACK;
SQL
printf '%s\n' 'PG17 logical restore, schema and table/sequence checksums, expired financial job recovery, stale lease fencing, unknown payment retry and duplicate admission: PASS (synthetic only)' | tee "$proof/recovery-result.txt"
