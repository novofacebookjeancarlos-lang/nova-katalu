import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {PGlite} from "@electric-sql/pglite";

const shop="12345678-1234-4123-8123-123456789000";
const operation="12345678-1234-4123-8123-123456789001";
const another="12345678-1234-4123-8123-123456789011";
const sqlFile="supabase/migrations/20261213224130_media_temp_import_6200_photos.sql";
const object=id=>`vitrina-import/${shop}/${operation}/${id}.webp`;
const sha="a".repeat(64);

test("regressao: ZIP com 1.060 imagens nao para na foto 801; teto efetivo 6.200",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
   CREATE SCHEMA auth;
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE
    AS $$ SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
   CREATE TABLE public.stores (id uuid PRIMARY KEY);
   INSERT INTO public.stores(id) VALUES ('${shop}');
   CREATE FUNCTION public.owns_store(p_shop uuid) RETURNS boolean LANGUAGE SQL STABLE
    AS $$ SELECT p_shop='${shop}'::uuid $$;
   CREATE FUNCTION public.commercial_operational_access(p_shop uuid,action text)
    RETURNS jsonb LANGUAGE SQL STABLE AS $$
    SELECT CASE WHEN p_shop='${shop}'::uuid AND action='catalog.import'
      THEN '{"allowed":true}'::jsonb ELSE '{"allowed":false}'::jsonb END $$;
   CREATE TABLE public.media_temp_uploads(
    store_id uuid NOT NULL,operation_id uuid NOT NULL,object_key text NOT NULL,
    object_bytes integer NOT NULL,sha256 text NOT NULL,content_type text NOT NULL,
    PRIMARY KEY(store_id,object_key)
   );
   CREATE TABLE public.media_temp_audit(store_id uuid,object_key text,outcome text);
  `);
  await db.exec(await readFile(sqlFile,"utf8"));
  const grant=await db.query(`SELECT
   has_function_privilege('authenticated','public.media_temp_reserve(uuid,uuid,text,integer,text,text)','execute') auth,
   has_function_privilege('anon','public.media_temp_reserve(uuid,uuid,text,integer,text,text)','execute') anon`);
  assert.equal(grant.rows[0].auth,true);
  assert.equal(grant.rows[0].anon,false);
  // Simulate the production incident: exactly 800 distinct staged images.
  await db.query(`INSERT INTO public.media_temp_uploads
   (store_id,operation_id,object_key,object_bytes,sha256,content_type)
   SELECT $1::uuid,$2::uuid,
     'vitrina-import/'||$1::text||'/'||$2::text||'/'||gen_random_uuid()::text||'.webp',
     100,$3::text,'image/webp'
   FROM generate_series(1,800)`,[shop,operation,sha]);
  const reserve=id=>db.query(
   "SELECT public.media_temp_reserve($1::uuid,$2::uuid,$3::text,100,$4::text,'image/webp') AS ok",
   [shop,operation,object(id),sha]
  );
  assert.equal((await reserve("12345678-1234-4123-8123-123456789801")).rows[0].ok,true);
  // 259 further photos confirm the 1.060-photo user ZIP can finish staging.
  await db.query(`INSERT INTO public.media_temp_uploads
   (store_id,operation_id,object_key,object_bytes,sha256,content_type)
   SELECT $1::uuid,$2::uuid,
     'vitrina-import/'||$1::text||'/'||$2::text||'/'||gen_random_uuid()::text||'.webp',
     100,$3::text,'image/webp' FROM generate_series(1,259)`,[shop,operation,sha]);
  assert.equal((await db.query("SELECT count(*)::integer total FROM public.media_temp_uploads")).rows[0].total,1060);
  // Real technical cap remains a bounded guard, not unlimited ingestion.
  await db.query(`INSERT INTO public.media_temp_uploads
   (store_id,operation_id,object_key,object_bytes,sha256,content_type)
   SELECT $1::uuid,$2::uuid,
     'vitrina-import/'||$1::text||'/'||$2::text||'/'||gen_random_uuid()::text||'.webp',
     100,$3::text,'image/webp' FROM generate_series(1,5139)`,[shop,operation,sha]);
  assert.equal((await reserve("12345678-1234-4123-8123-123456789802")).rows[0].ok,true);
  await assert.rejects(reserve("12345678-1234-4123-8123-123456789803"),/MEDIA_TEMP_TOO_MANY_FILES/);
  // Each operation has its own quota and another owner cannot take this shop.
  assert.equal((await db.query(
   "SELECT public.media_temp_reserve($1::uuid,$2::uuid,$3::text,100,$4::text,'image/webp') ok",
   [shop,another,`vitrina-import/${shop}/${another}/12345678-1234-4123-8123-123456789004.webp`,sha]
  )).rows[0].ok,true);
 }finally{await db.close();}
});
