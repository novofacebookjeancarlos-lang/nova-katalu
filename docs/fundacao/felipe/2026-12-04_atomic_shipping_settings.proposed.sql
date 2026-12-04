-- PROPOSTA NÃO APLICADA: depende de revisão do coordenador.
-- Salvar somente settings do frete no JSONB de rascunho, sem sobrescrever
-- outras configurações editadas em paralelo e sem publicar automaticamente.
-- Migrar MerchantShipping.saveSettings para esta RPC SOMENTE após aprovação,
-- com testes de RLS, concorrência e confirmação posterior de publicação.
CREATE OR REPLACE FUNCTION public.save_store_shipping_settings(
  shop uuid, origin_postal_code text, allow_pickup boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  settings jsonb;
BEGIN
  IF NOT public.owns_store(shop) THEN
    RAISE EXCEPTION 'Loja indisponível';
  END IF;
  IF allow_pickup IS NULL OR origin_postal_code IS NULL OR
     (origin_postal_code <> '' AND origin_postal_code !~ '^[0-9]{8}$') OR
     (origin_postal_code = '' AND allow_pickup = false) THEN
    RAISE EXCEPTION 'CEP de origem ou retirada inválidos';
  END IF;

  UPDATE public.stores
  SET draft = jsonb_set(
    COALESCE(draft, '{}'::jsonb), '{settings}',
    (CASE WHEN jsonb_typeof(draft->'settings') = 'object'
      THEN draft->'settings' ELSE '{}'::jsonb END)
      || jsonb_build_object(
        'originPostalCode', origin_postal_code,
        'allowPickup', allow_pickup
      ),
    true
  )
  WHERE id = shop
  RETURNING draft->'settings' INTO settings;

  IF NOT FOUND THEN RAISE EXCEPTION 'Loja indisponível'; END IF;
  RETURN settings;
END
$function$;

REVOKE ALL ON FUNCTION public.save_store_shipping_settings(
 uuid,text,boolean
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_store_shipping_settings(
 uuid,text,boolean
) TO authenticated;

-- Homologação em DB isolado:
-- 1. Usuário da loja A não altera settings de B.
-- 2. Duas alterações paralelas (ex.: nome da loja e CEP) preservam ambas.
-- 3. Update de settings não altera published nem efetua cobrança.
-- 4. Payload com CEP incorreto falha sem modificar draft.
-- 5. Depois de publish_store autorizado, published.settings reflete o draft.
-- 6. Não habilitar client-side chamada direta antes da aprovação do coordenador.
