-- PROPOSTA NÃO APLICADA: depende de revisão do coordenador.
-- Salvar somente settings do frete no JSONB de rascunho, sem sobrescrever
-- outras configurações editadas em paralelo e sem publicar automaticamente.
-- Migrar MerchantShipping.saveSettings para esta RPC SOMENTE após aprovação,
-- com testes de RLS, concorrência e confirmação posterior de publicação.
CREATE OR REPLACE FUNCTION public.save_store_shipping_settings(
  shop uuid, origin_postal_code text, allow_pickup boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  target public.stores%rowtype;
  settings jsonb;
BEGIN
  SELECT * INTO target FROM public.stores WHERE id=shop FOR UPDATE;
  IF NOT FOUND OR (select auth.uid()) IS DISTINCT FROM target.owner_id THEN
    RAISE EXCEPTION 'Loja indisponível';
  END IF;
  IF target.suspended_at IS NOT NULL THEN
    RAISE EXCEPTION 'Loja suspensa: configuração indisponível';
  END IF;
  IF target.sales_mode<>'storefront' THEN
    RAISE EXCEPTION 'Configure uma Loja Virtual antes de habilitar o frete';
  END IF;
  IF allow_pickup IS NULL OR origin_postal_code IS NULL OR
     (origin_postal_code <> '' AND origin_postal_code !~ '^[0-9]{8}$') OR
     (origin_postal_code = '' AND allow_pickup = false) THEN
    RAISE EXCEPTION 'CEP de origem ou retirada inválidos';
  END IF;

  -- Row lock serializes two partial settings updates for this tenant; the
  -- UPDATE modifies only draft.settings, never draft.name/banner or published.
  UPDATE public.stores
  SET draft=jsonb_set(
    COALESCE(draft,'{}'::jsonb),'{settings}',
    (CASE WHEN jsonb_typeof(draft->'settings')='object'
      THEN draft->'settings' ELSE '{}'::jsonb END)
      || jsonb_build_object('originPostalCode',origin_postal_code,
                            'allowPickup',allow_pickup),true
  )
  WHERE id=shop AND suspended_at IS NULL
  RETURNING draft->'settings' INTO settings;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loja indisponível'; END IF;
  RETURN settings;
END
$function$;

REVOKE ALL ON FUNCTION public.save_store_shipping_settings(uuid,text,boolean)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_store_shipping_settings(uuid,text,boolean)
  TO authenticated;

-- Rollout: update client and database in a coordinated release; until the RPC
-- is deployed the branch must not be merged to production.

-- Homologação em DB isolado:
-- 1. Usuário da loja A não altera settings de B.
-- 2. Duas alterações paralelas (ex.: nome da loja e CEP) preservam ambas.
-- 3. Update de settings não altera published nem efetua cobrança.
-- 4. Payload com CEP incorreto falha sem modificar draft.
-- 5. Depois de publish_store autorizado, published.settings reflete o draft.
-- 6. Não habilitar client-side chamada direta antes da aprovação do coordenador.
