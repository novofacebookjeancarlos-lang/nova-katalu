-- PROPOSTA DE TRANSIÇÃO, NÃO EXECUTAR NO SUPABASE OFICIAL.
-- Requer PostgreSQL 17 descartável com migrações antigas e revisão Eva/Roberto.
-- Tolerância de 5 segundos de lock; rollback completo caso guardião falhe.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE x record;
BEGIN
 SELECT i.indisvalid,i.indisready,i.indislive,pg_get_indexdef(i.indexrelid) AS definition
 INTO x FROM pg_index i WHERE i.indexrelid='public.subscriptions_legacy_store_unique'::regclass;
 IF NOT FOUND OR NOT x.indisvalid OR NOT x.indisready OR NOT x.indislive OR
  x.definition NOT LIKE '%ON public.subscriptions USING btree (store_id)%'
 THEN RAISE EXCEPTION 'LEGACY_UNIQUE_UNEXPECTED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND tablename='subscriptions'
  AND indexname='subscriptions_one_base_plan' AND indexdef LIKE '%WHERE (kind = ''plan''%')
 THEN RAISE EXCEPTION 'BASE_PLAN_UNIQUENESS_UNVERIFIED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_indexes WHERE schemaname='public' AND tablename='subscriptions'
  AND indexname='subscriptions_one_open_upgrade' AND indexdef LIKE '%status <> ''canceled''%')
 THEN RAISE EXCEPTION 'OPEN_UPGRADE_UNIQUENESS_UNVERIFIED'; END IF;
 -- Single migration controlled by Eva/Roberto after mapping SQL dependencies.
END $$;
-- Maintains one plan per store, one not-canceled addon per kind and preserves closed history.
-- The existing indexes are intentionally left in place as the replacement guarantees.
DROP INDEX public.subscriptions_legacy_store_unique;
COMMIT;
