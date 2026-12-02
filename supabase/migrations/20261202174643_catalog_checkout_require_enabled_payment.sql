do $m$ declare d text; begin
 d:=pg_get_functiondef('public.submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb)'::regprocedure);
 if position('or not coalesce((' in d)=0 then
 d:=replace(d,'if method is null or not (','if method is null or not coalesce((');
 d:=replace(d,') then raise exception ''Selecione uma forma de pagamento disponível'';', '),false) then raise exception ''Selecione uma forma de pagamento disponível'';');
 execute d;
 end if;
end $m$;