do $m$
declare d text; updated text;
begin
 d:=pg_get_functiondef('public.normalize_storefront_footer(jsonb)'::regprocedure);
 if position('''deliveryFeeCents''' in d)=0 then
 updated:=replace(d,'''cashPayment'',case',E'''chargeDelivery'',case when jsonb_typeof(value->''chargeDelivery'')=''boolean'' then value->''chargeDelivery'' end,\n    ''deliveryFeeCents'',case when jsonb_typeof(value->''deliveryFeeCents'')=''number'' and value->>''deliveryFeeCents'' ~ ''^[0-9]{1,8}$'' then value->''deliveryFeeCents'' end,\n    ''cashPayment'',case');
 if updated=d then raise exception 'Footer normalization changed'; end if;
 execute updated;
 end if;
 d:=pg_get_functiondef('public.submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb)'::regprocedure);
 if position('delivery_fee integer' in d)=0 then
 updated:=replace(d,'visible_price boolean;','visible_price boolean; delivery_fee integer:=0;');
 updated:=replace(updated,'if needs and tender<total then',E'if fulfillment=''delivery'' and cfg->''chargeDelivery''=''true''::jsonb then\n delivery_fee:=coalesce((cfg->>''deliveryFeeCents'')::integer,0);\n end if;\n total:=total+delivery_fee;\n if needs and tender<total then');
 updated:=replace(updated,'''payment'',method,''fulfillment'',fulfillment','''delivery_fee_cents'',delivery_fee,''payment'',method,''fulfillment'',fulfillment');
 updated:=replace(updated,'set catalog_checkout=normalized where','set catalog_checkout=normalized, shipping_cents=delivery_fee, total_cents=total where');
 if position('total_cents=total' in updated)=0 or position('total:=total+delivery_fee' in updated)=0 or position('delivery_fee_cents' in updated)=0 then raise exception 'Checkout function changed'; end if;
 execute updated;
 end if;
end $m$;;
