-- Compare stable pre-existing business fields only. Intentionally added schema/metadata excluded.
SELECT jsonb_build_object(
 'users',(SELECT jsonb_agg(jsonb_build_array(id,email) ORDER BY id) FROM auth.users),
 'stores',(SELECT jsonb_agg(jsonb_build_array(id,owner_id,slug,draft,onboarding_step) ORDER BY id) FROM public.stores),
 'products',(SELECT jsonb_agg(jsonb_build_array(id,store_id,name,price_cents,visible,photos) ORDER BY id) FROM public.products),
 'variants',(SELECT jsonb_agg(jsonb_build_array(id,store_id,product_id,label,stock) ORDER BY id) FROM public.variants),
 'orders',(SELECT jsonb_agg(jsonb_build_array(id,store_id,channel,status,buyer,total_cents,items,request_id) ORDER BY id) FROM public.orders),
 'subscriptions',(SELECT jsonb_agg(jsonb_build_array(id,store_id,provider_id,status,paid_until,kind) ORDER BY id) FROM public.subscriptions),
 'charges',(SELECT jsonb_agg(jsonb_build_array(provider_payment_id,store_id,amount_cents,due_on,status,entitlement_id) ORDER BY provider_payment_id) FROM public.billing_charges)
);
