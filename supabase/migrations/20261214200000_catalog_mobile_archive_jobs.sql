-- Parallel opt-in mobile ZIP import. Existing browser import and its RPC remain untouched.
-- ZIP bytes and all images are stored only in Cloudflare R2. The database holds
-- job status and multipart receipt metadata, NEVER archive bytes or ZIP content.
CREATE TABLE public.catalog_archive_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL,
 original_name text NOT NULL CHECK(length(original_name) BETWEEN 1 AND 255),
 size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 157286400),
 archive_key text NOT NULL UNIQUE CHECK(archive_key ~ '^vitrina-zip-import/[0-9a-f-]{36}/[0-9a-f-]{36}[.]zip$'),
 multipart_id text NOT NULL,
 parts jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(parts)='array'),
 status text NOT NULL DEFAULT 'uploading' CHECK(status IN ('uploading','queued','scanning','photos','products','completed','failed')),
 photo_cursor integer NOT NULL DEFAULT 0 CHECK(photo_cursor>=0),
 product_cursor integer NOT NULL DEFAULT 0 CHECK(product_cursor>=0),
 photo_total integer NOT NULL DEFAULT 0 CHECK(photo_total>=0 AND photo_total<=6200),
 product_total integer NOT NULL DEFAULT 0 CHECK(product_total>=0 AND product_total<=1000),
 archive_digest text CHECK(archive_digest IS NULL OR archive_digest ~ '^[a-f0-9]{64}$'),
 error_code text CHECK(error_code IS NULL OR length(error_code)<=100),
 cleanup_pending boolean NOT NULL DEFAULT false,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 20),
 lease_token uuid,
 lease_until timestamptz NOT NULL DEFAULT '-infinity'::timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 completed_at timestamptz
);
CREATE UNIQUE INDEX catalog_archive_one_active_per_shop ON public.catalog_archive_jobs(store_id)
 WHERE status IN ('uploading','queued','scanning','photos','products');
CREATE INDEX catalog_archive_retention ON public.catalog_archive_jobs(updated_at) WHERE status IN ('uploading','failed','completed');
ALTER TABLE public.catalog_archive_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalog_archive_jobs FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.catalog_archive_jobs TO service_role;
-- Only the service-role server may mutate progress. Upload part acknowledgements
-- are serialized under a row lock so independent browser requests cannot lose receipts.
CREATE OR REPLACE FUNCTION public.catalog_archive_record_part(
 p_job uuid,p_number integer,p_etag text,p_bytes integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.catalog_archive_jobs%ROWTYPE; current jsonb; expected integer;
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'CATALOG_ARCHIVE_SERVICE_ONLY' USING errcode='42501'; END IF;
 SELECT * INTO j FROM public.catalog_archive_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.status<>'uploading' OR p_number IS NULL OR p_number NOT BETWEEN 1 AND 30
 OR p_etag IS NULL OR length(p_etag) NOT BETWEEN 1 AND 128
 OR p_bytes IS NULL OR p_bytes<1 THEN
   RAISE EXCEPTION 'CATALOG_ARCHIVE_INVALID_PART' USING errcode='22023';
 END IF;
 expected:=least(5242880,j.size_bytes-(p_number-1)*5242880);
 IF expected<=0 OR p_bytes<>expected THEN
   RAISE EXCEPTION 'CATALOG_ARCHIVE_SIZE_INVALID' USING errcode='22023';
 END IF;
 IF jsonb_array_length(j.parts)<p_number-1 THEN
   RAISE EXCEPTION 'CATALOG_ARCHIVE_PART_ORDER' USING errcode='22023';
 END IF;
 current:=jsonb_build_object('number',p_number,'etag',p_etag);
 IF jsonb_array_length(j.parts)=p_number-1 THEN
  UPDATE public.catalog_archive_jobs SET parts=j.parts||jsonb_build_array(current),
   updated_at=clock_timestamp() WHERE id=p_job;
 ELSE
  UPDATE public.catalog_archive_jobs SET parts=jsonb_set(j.parts,ARRAY[(p_number-1)::text],current),
   updated_at=clock_timestamp() WHERE id=p_job;
 END IF;
 RETURN current;
END $$;
REVOKE ALL ON FUNCTION public.catalog_archive_record_part(uuid,integer,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.catalog_archive_record_part(uuid,integer,text,integer) TO service_role;

-- Reuse the existing canonical 100-product transactional import. Never
-- duplicate the stock, commercial rights, limit or idempotency authorities.
-- A privileged queue consumer may act after the browser session expires, but
-- the job/owner/store binding and current contract are rechecked in this txn.
CREATE OR REPLACE FUNCTION public.catalog_archive_commit_batch(
 p_job uuid,p_digest text,p_categories text[],p_products jsonb,p_category_photos jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.catalog_archive_jobs%ROWTYPE; result boolean;
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'CATALOG_ARCHIVE_SERVICE_ONLY' USING errcode='42501'; END IF;
 SELECT * INTO j FROM public.catalog_archive_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.status<>'products' OR j.lease_token IS NULL
  OR j.lease_until<=clock_timestamp() OR
  NOT EXISTS(SELECT 1 FROM public.stores s WHERE s.id=j.store_id AND
   s.owner_id=j.owner_id AND s.suspended_at IS NULL)
 THEN RAISE EXCEPTION 'CATALOG_ARCHIVE_JOB_DENIED' USING errcode='42501'; END IF;
 PERFORM set_config('request.jwt.claim.sub',j.owner_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',j.owner_id::text,'role','authenticated')::text,true);
 result:=public.commercial_import_catalog_atomic(j.store_id,p_digest,p_categories,p_products,p_category_photos);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.catalog_archive_commit_batch(uuid,text,text[],jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.catalog_archive_commit_batch(uuid,text,text[],jsonb,jsonb) TO service_role;
),
 multipart_id text NOT NULL,
 parts jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(parts)='array'),
 status text NOT NULL DEFAULT 'uploading' CHECK(status IN ('uploading','queued','scanning','photos','products','completed','failed')),
 photo_cursor integer NOT NULL DEFAULT 0 CHECK(photo_cursor>=0),
 product_cursor integer NOT NULL DEFAULT 0 CHECK(product_cursor>=0),
 photo_total integer NOT NULL DEFAULT 0 CHECK(photo_total>=0 AND photo_total<=6200),
 product_total integer NOT NULL DEFAULT 0 CHECK(product_total>=0 AND product_total<=1000),
 archive_digest text CHECK(archive_digest IS NULL OR archive_digest ~ '^[a-f0-9]{64}$'),
 error_code text CHECK(error_code IS NULL OR length(error_code)<=100),
 cleanup_pending boolean NOT NULL DEFAULT false,
 lease_token uuid,
 lease_until timestamptz NOT NULL DEFAULT '-infinity'::timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 completed_at timestamptz
);
CREATE UNIQUE INDEX catalog_archive_one_active_per_shop ON public.catalog_archive_jobs(store_id)
 WHERE status IN ('uploading','queued','scanning','photos','products');
CREATE INDEX catalog_archive_retention ON public.catalog_archive_jobs(updated_at) WHERE status IN ('uploading','failed','completed');
ALTER TABLE public.catalog_archive_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalog_archive_jobs FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.catalog_archive_jobs TO service_role;
-- Only the service-role server may mutate progress. Upload part acknowledgements
-- are serialized under a row lock so independent browser requests cannot lose receipts.
CREATE OR REPLACE FUNCTION public.catalog_archive_record_part(
 p_job uuid,p_number integer,p_etag text,p_bytes integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.catalog_archive_jobs%ROWTYPE; current jsonb; expected integer;
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'CATALOG_ARCHIVE_SERVICE_ONLY' USING errcode='42501'; END IF;
 SELECT * INTO j FROM public.catalog_archive_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.status<>'uploading' OR p_number IS NULL OR p_number NOT BETWEEN 1 AND 30
 OR p_etag IS NULL OR length(p_etag) NOT BETWEEN 1 AND 128
 OR p_bytes IS NULL OR p_bytes<1 THEN
   RAISE EXCEPTION 'CATALOG_ARCHIVE_INVALID_PART' USING errcode='22023';
 END IF;
 expected:=least(5242880,j.size_bytes-(p_number-1)*5242880);
 IF expected<=0 OR p_bytes<>expected THEN
   RAISE EXCEPTION 'CATALOG_ARCHIVE_SIZE_INVALID' USING errcode='22023';
 END IF;
 IF jsonb_array_length(j.parts)<p_number-1 THEN
   RAISE EXCEPTION 'CATALOG_ARCHIVE_PART_ORDER' USING errcode='22023';
 END IF;
 current:=jsonb_build_object('number',p_number,'etag',p_etag);
 IF jsonb_array_length(j.parts)=p_number-1 THEN
  UPDATE public.catalog_archive_jobs SET parts=j.parts||jsonb_build_array(current),
   updated_at=clock_timestamp() WHERE id=p_job;
 ELSE
  UPDATE public.catalog_archive_jobs SET parts=jsonb_set(j.parts,ARRAY[(p_number-1)::text],current),
   updated_at=clock_timestamp() WHERE id=p_job;
 END IF;
 RETURN current;
END $$;
REVOKE ALL ON FUNCTION public.catalog_archive_record_part(uuid,integer,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.catalog_archive_record_part(uuid,integer,text,integer) TO service_role;

-- Reuse the existing canonical 100-product transactional import. Never
-- duplicate the stock, commercial rights, limit or idempotency authorities.
-- A privileged queue consumer may act after the browser session expires, but
-- the job/owner/store binding and current contract are rechecked in this txn.
CREATE OR REPLACE FUNCTION public.catalog_archive_commit_batch(
 p_job uuid,p_digest text,p_categories text[],p_products jsonb,p_category_photos jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.catalog_archive_jobs%ROWTYPE; result boolean;
BEGIN
 IF current_setting('request.jwt.claim.role',true) IS DISTINCT FROM 'service_role'
 THEN RAISE EXCEPTION 'CATALOG_ARCHIVE_SERVICE_ONLY' USING errcode='42501'; END IF;
 SELECT * INTO j FROM public.catalog_archive_jobs WHERE id=p_job FOR UPDATE;
 IF NOT FOUND OR j.status<>'products' OR j.lease_token IS NULL
  OR j.lease_until<=clock_timestamp() OR
  NOT EXISTS(SELECT 1 FROM public.stores s WHERE s.id=j.store_id AND
   s.owner_id=j.owner_id AND s.suspended_at IS NULL)
 THEN RAISE EXCEPTION 'CATALOG_ARCHIVE_JOB_DENIED' USING errcode='42501'; END IF;
 PERFORM set_config('request.jwt.claim.sub',j.owner_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',j.owner_id::text,'role','authenticated')::text,true);
 result:=public.commercial_import_catalog_atomic(j.store_id,p_digest,p_categories,p_products,p_category_photos);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.catalog_archive_commit_batch(uuid,text,text[],jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.catalog_archive_commit_batch(uuid,text,text[],jsonb,jsonb) TO service_role;
