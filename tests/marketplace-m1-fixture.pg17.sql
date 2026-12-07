-- Synthetic minimal prerequisites; actual OAuth/channel DDL replayed by workflow.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE TABLE public.stores(id uuid PRIMARY KEY);
CREATE TABLE public.variants(store_id uuid NOT NULL REFERENCES public.stores(id),id uuid NOT NULL,PRIMARY KEY(store_id,id));
CREATE TABLE public.orders(store_id uuid NOT NULL REFERENCES public.stores(id),id uuid NOT NULL,channel text NOT NULL CHECK(channel IN ('online','whatsapp')),PRIMARY KEY(store_id,id));
CREATE FUNCTION public.owns_store(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
INSERT INTO public.stores VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO public.variants VALUES ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011'),('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000022');
