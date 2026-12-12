-- Distinct orders, one physical unit, two channels; real candidate RPC.
INSERT INTO public.orders(id,store_id,channel,status,buyer,total_cents,items,request_id)
VALUES('93000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','whatsapp','requested','Fixture buyer A',3000,'[]','93000000-0000-4000-8000-000000000003'),
('93000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','online','requested','Fixture buyer B',3000,'[]','93000000-0000-4000-8000-000000000004');
