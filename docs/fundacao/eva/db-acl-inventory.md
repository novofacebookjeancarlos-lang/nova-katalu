# Inventário de ACL/RLS e funções privilegiadas

Coleta em 04/12/2026 no projeto `kzimrbknxnmczssirguu`, somente SELECT no catálogo. Os indicadores de guarda são buscas textuais, NÃO prova de autorização; uma guarda pode estar fora do ramo relevante ou em função chamada. Fingerprint da definição é para detectar drift, não prova de segurança.

## Funções públicas SECURITY DEFINER acessíveis por ACL

| Função (assinatura) | anon | authenticated | referência a guarda admin | referência identidade/tenant | chave de acesso | SQL dinâmico (heurística) | MD5 definição |
|---|---|---|---|---|---|---|---|
| adjust_catalog_stock(shop uuid, variation uuid, quantity integer, reason text) | false | true | false | true | false | false | e4c7b1a6859b2cd26b6c1b6cdc28e62d |
| cancel_whatsapp_order(shop uuid, order_id uuid) | false | true | false | true | false | false | 7e4fb0bf1a76295a0e939552067f8752 |
| catalog_order_message(shop uuid, order_id uuid, request_key uuid) | true | true | false | false | true | false | 4b0882c9f7dfe1e2407817a2e8bee6a6 |
| catalog_order_receipt(shop uuid, order_id uuid, request_key uuid) | true | true | false | false | true | false | 22b318244a797c4ed05f9deaec079ae8 |
| choose_store_sales_mode(shop uuid, mode text) | false | true | false | true | false | false | b06121b51fc863c048fc801020988975 |
| commerce_connection_status(shop uuid) | false | true | false | true | false | false | 2e30b61d68c337bc0acee110acd0cd82 |
| confirm_whatsapp_order(shop uuid, order_id uuid) | false | true | false | true | false | false | 47f4733a08dda701bc45dc2a1ec4c478 |
| control_account_allowed() | false | true | false | true | false | false | f6f613fce124e7bc7819f8cdf176c2ba |
| control_account_history(search_text text, page_number integer) | false | true | true | false | false | false | fa8d9eb63241e85a5df4abb0df6aa716 |
| control_account_log(target uuid, operation text, reason text, outcome text) | false | true | true | true | false | false | a801198a2d7388ceeddbd1b576eb6587 |
| control_account_security(target uuid, operation text, reason text) | false | true | true | true | false | false | 9992a1f1868e137fdbde34db8442ee9f |
| control_accounts(search_text text, filter_status text, page_number integer) | false | true | true | false | false | false | 7cb23dbc515b46608c1744ad2f8a71cc |
| control_assert_account(target uuid, require_no_store boolean) | false | true | true | true | false | false | ec126ece47323e813ec26c4147ddcff0 |
| control_billing_reconciliation(page_number integer, queue_filter text) | false | true | true | false | false | false | f198421bdaa71c58bbaf1fac5e775d1a |
| control_charges() | false | true | true | false | false | false | f57ab6f53c5716f9ead1d61a3380400c |
| control_delete_empty_store(target uuid, shop uuid, reason text) | false | true | true | true | false | false | c424f1bd5d57ad469ba2e62cf5d6f0ed |
| control_delete_preview(target uuid) | false | true | true | false | false | false | ab654bc8908c211193bd9076e7fc31a1 |
| control_edit_store(shop uuid, display_name text, reason text) | false | true | true | false | false | false | 5e5e133ea108332e84fa9eaee0b1f79e |
| control_finance(start_on date, end_on date, charge_status text, search_slug text, page_number integer) | false | true | true | false | false | false | dfabe366214c2047f4497bd61f378ed6 |
| control_metrics() | false | true | true | false | false | false | fab6d83bc85db3809bb6bfa7079e8713 |
| control_operation_alerts() | false | true | true | false | false | false | dc142f89a22d64ef6cb4e3458a9af6e1 |
| control_operations_overview() | false | true | true | false | false | false | 974bdaddb82ffb0e90e4011931973cf6 |
| control_personalized_trial_campaign() | false | true | true | false | false | false | 7bfc00108252a52ca51436cd4eef5f00 |
| control_r2_matches(object_keys text[]) | false | true | true | false | false | false | 0f8095caa1ade65225caad92cdfc00e5 |
| control_r2_reference_counts(shop_ids uuid[]) | false | true | true | false | false | false | d425b47598cfffffa7c3d646b2b28941 |
| control_refund_state(payment text) | false | true | true | false | false | false | 53839b72511f3165211d7b3a0d2b6648 |
| control_set_personalized_trial_campaign(enable_campaign boolean, reason text) | false | true | true | true | false | false | 0dedb935fc866e9fd637c24004b49d43 |
| control_set_store_courtesy(shop uuid, until_on date, reason text) | false | true | true | true | false | false | 3bc042fb4851b5fa379b3b9e1b3bc532 |
| control_store_courtesy(shop uuid) | false | true | true | false | false | false | 0785abbcca5207922bc37d453967b505 |
| control_store_detail(store_slug text) | false | true | true | false | false | false | faa2aacfc0a1b52df917ccda349292dc |
| control_store_status(shop uuid, suspended boolean, reason text) | false | true | true | true | false | false | 29e1e211ad7088e57286abddd127386b |
| control_stores() | false | true | true | false | false | false | 6f39db5fb7dd83f67fa2d1387efea1ca |
| control_support_note(shop uuid, note text) | false | true | true | true | false | false | 30fc0832431b7d16b07571b62e6cc081 |
| control_support_store(shop uuid) | false | true | true | false | false | false | b3c23fc78175c9e71a050e35e3c08ae5 |
| control_upgrade_overview(shop uuid) | false | true | true | false | false | false | 5de7411edd8458bc6a62250a989e27ec |
| control_upgrade_pilot(shop uuid, requested_kind text, days integer, reason text) | false | true | true | true | false | false | d4627b380242f95d8e78101a855c45da |
| control_usage() | false | true | true | false | false | false | 753a95c3866f2ad92ad584542807978f |
| finish_merchant_purchase(shop uuid, purchase uuid, action text) | false | true | false | true | false | false | 51ac89361c11acf1c8e9b77a6af16b2a |
| has_platform_admin_membership() | false | true | true | true | false | false | aa119255d2c3e9c5b20f43febef6962b |
| has_store_role(shop uuid, accepted_roles text[]) | false | true | false | true | false | false | 2f6eea76bd2bff65ae6676243909c3a3 |
| is_platform_admin() | false | true | true | true | false | false | cf119f003432868b5bbd4616f4401552 |
| katalu_erp_release_marker() | true | true | false | false | false | false | d5870709601b55679e51359035246c17 |
| katalu_upgrades_release_marker() | true | true | false | false | false | false | 81948c0fe0390c6e1818f8bbbbd183c0 |
| merchant_billing_locked() | false | true | false | true | false | false | d6cfcce57cd73cb6f1a3dedb45a6a650 |
| merchant_paid_access(shop uuid) | false | true | false | true | false | false | c43483642a05d5736df6b03cf635bdd8 |
| merchant_plan_limits(shop uuid) | false | true | false | true | false | false | 3f019b3d192e9d84bdc15d27d7f67fa4 |
| owns_media_path(object_name text) | false | true | false | true | false | false | 2aab5e996a31876b0a122a632326d63e |
| owns_store(store uuid) | false | true | false | true | false | false | 7de2777ede8b93fbd79a4ceb66f7cf84 |
| prepare_unlinked_store_for_payment(shop uuid) | false | true | false | true | false | false | e1bbd7c2a0db17c834fed38022a576a6 |
| public_catalog(shop_slug text) | true | true | false | false | false | false | 325be92887b205549f8096a09971a8f6 |
| publish_store(shop uuid) | false | true | false | true | false | false | 27a50bdbbea3fe7e3e28bd0881ef4d4e |
| save_catalog_product(shop uuid, product uuid, category uuid, product_name text, product_description text, product_price integer, photo_urls text[], options jsonb) | false | true | false | true | false | false | 15424de97944c9365d40c25c304c6bc8 |
| save_merchant_purchase(shop uuid, purchase uuid, supplier uuid, invoice text, ordered date, due date, entries jsonb) | false | true | false | true | false | false | f5ef20bfa496d4a220ef3b6d002db5e3 |
| shop_available(store uuid) | true | true | false | false | false | false | 1e5a44a5e8b78d8f98b4cff078eecaca |
| unlock_control_code(p_code text) | false | true | true | true | false | false | 29a50bdaf01e6dbddc14d1447693a7bd |

## Tabelas

Grants são qualquer um dos quatro DML, não equivalem a acesso: USAGE e RLS também contam. Não criar policy genérica em tabela privada.

| Tabela | RLS | policies | anon USAGE | auth USAGE | anon grant | auth grant |
|---|---|---|---|---|---|---|
| control_private.account_blocks | true | 0 | false | false | false | false |
| control_private.account_operations | true | 0 | false | false | false | false |
| control_private.asaas_webhook_retries | true | 0 | false | false | false | false |
| control_private.code_attempts | false | 0 | false | false | false | false |
| control_private.code_config | false | 0 | false | false | false | false |
| control_private.code_sessions | false | 0 | false | false | false | false |
| control_private.media_upload_usage | true | 0 | false | false | false | false |
| control_private.operation_outcomes | true | 0 | false | false | false | false |
| control_private.refund_requests | true | 0 | false | false | false | false |
| control_private.revoked_account_sessions | true | 0 | false | false | false | false |
| control_private.store_courtesies | true | 0 | false | false | false | false |
| legal_private.signup_terms_receipts | true | 0 | false | false | false | false |
| personalized_private.enforced_stores | true | 0 | false | false | false | false |
| public.addon_catalog | true | 2 | true | true | false | true |
| public.admin_events | true | 2 | true | true | false | true |
| public.ai_bulk_batches | true | 1 | true | true | false | false |
| public.ai_bulk_items | true | 1 | true | true | false | false |
| public.ai_config | true | 1 | true | true | false | false |
| public.ai_config_events | true | 1 | true | true | false | false |
| public.ai_ledger | true | 1 | true | true | false | false |
| public.ai_pilot_stores | true | 1 | true | true | false | false |
| public.ai_topup_events | true | 1 | true | true | false | false |
| public.ai_topups | true | 1 | true | true | false | false |
| public.ai_trial_grants | true | 0 | true | true | false | false |
| public.ai_turns | true | 1 | true | true | false | false |
| public.ai_wallets | true | 1 | true | true | false | false |
| public.ai_weekly_credit_exclusions | true | 1 | true | true | false | false |
| public.billing_charges | true | 2 | true | true | false | true |
| public.billing_events | true | 1 | true | true | false | false |
| public.bling_connections | true | 1 | true | true | false | false |
| public.bling_import_previews | true | 1 | true | true | false | false |
| public.bling_oauth_backoff | true | 0 | true | true | false | false |
| public.bling_oauth_states | true | 1 | true | true | false | false |
| public.bling_order_exports | true | 0 | true | true | false | false |
| public.bling_product_links | true | 1 | true | true | false | false |
| public.bling_sync_settings | true | 0 | true | true | false | false |
| public.catalog_expenses | true | 2 | true | true | false | true |
| public.catalog_imports | true | 3 | true | true | false | true |
| public.categories | true | 2 | true | true | false | true |
| public.commerce_connections | true | 1 | true | true | false | false |
| public.commerce_oauth_attempts | true | 1 | true | true | false | false |
| public.customers | true | 5 | true | true | false | true |
| public.erp_accountant_settings | true | 1 | true | true | false | false |
| public.erp_monthly_reports | true | 1 | true | true | false | false |
| public.google_feed_image_checks | true | 1 | true | true | false | false |
| public.google_feed_settings | true | 1 | true | true | false | false |
| public.google_feed_variant_meta | true | 1 | true | true | false | false |
| public.legacy_lifetime_grants | true | 1 | true | true | false | false |
| public.merchant_campaigns | true | 2 | true | true | false | true |
| public.merchant_coupons | true | 2 | true | true | false | true |
| public.merchant_purchases | true | 2 | true | true | false | true |
| public.merchant_suppliers | true | 2 | true | true | false | true |
| public.orders | true | 3 | true | true | false | true |
| public.personalized_contract_state | true | 2 | true | true | false | true |
| public.personalized_contract_terms | true | 2 | true | true | false | true |
| public.personalized_paid_upgrade_requests | true | 1 | true | true | false | false |
| public.personalized_product_photo_usage | true | 2 | true | true | false | true |
| public.personalized_trial_campaign | true | 1 | true | true | false | false |
| public.personalized_trial_campaign_audit | true | 1 | true | true | false | false |
| public.personalized_trials | true | 2 | true | true | false | true |
| public.personalized_usage_counters | true | 2 | true | true | false | true |
| public.personalized_video_cycles | true | 2 | true | true | false | true |
| public.personalized_video_usage | true | 2 | true | true | false | true |
| public.personalized_videos | true | 1 | true | true | false | false |
| public.platform_admins | true | 1 | true | true | false | false |
| public.platform_billing_environment | true | 1 | true | true | false | false |
| public.products | true | 2 | true | true | false | true |
| public.stock_adjustments | true | 2 | true | true | false | true |
| public.store_addon_pilots | true | 2 | true | true | false | true |
| public.store_custom_domains | true | 1 | true | true | false | false |
| public.store_members | true | 2 | true | true | false | true |
| public.storefront_checkout_runtime | true | 1 | true | true | false | false |
| public.storefront_payment_attempts | true | 1 | true | true | false | false |
| public.storefront_payment_events | true | 1 | true | true | false | false |
| public.storefront_rate_events | true | 1 | true | true | false | false |
| public.storefront_shipments | true | 1 | true | true | false | false |
| public.storefront_shipping_products | true | 2 | true | true | false | true |
| public.storefront_shipping_quotes | true | 1 | true | true | false | false |
| public.storefront_stock_reservations | true | 1 | true | true | false | false |
| public.stores | true | 4 | true | true | false | true |
| public.subscriptions | true | 2 | true | true | false | true |
| public.upgrade_email_outbox | true | 1 | true | true | false | false |
| public.variants | true | 2 | true | true | false | true |
