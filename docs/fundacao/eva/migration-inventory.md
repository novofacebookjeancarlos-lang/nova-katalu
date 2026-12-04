# Inventário de migrações — EVA

Base Git `b976c0f821c559b7ad1d2e4eb842b3004447890c`; Supabase `kzimrbknxnmczssirguu`; coleta 04/12/2026. 104 arquivos e 87 registros. Apenas SELECT. Correspondências por nome/versão/grupo são hipóteses de histórico, não prova de equivalência do DDL. Não classificar como ausente sem comparar statements e schema final.

| Arquivo | Registro remoto | Nome remoto | Correspondência |
|---|---|---|---|
| 20261130185431_202611300001_core.sql | 20261130185431 | 202611300001_core | ID + nome |
| 20261130185437_202611300002_billing.sql | 20261130185437 | 202611300002_billing | ID + nome |
| 20261130185446_202611300003_orders.sql | 20261130185446 | 202611300003_orders | ID + nome |
| 20261130185454_202611300004_product_editor.sql | 20261130185454 | 202611300004_product_editor | ID + nome |
| 20261130192202_202611300005_media.sql | 20261130192202 | 202611300005_media | ID + nome |
| 20261130192756_202611300006_control.sql | 20261130192756 | 202611300006_control | ID + nome |
| 20261130210708_202611300007_variant_media.sql | 20261130210708 | 202611300007_variant_media | ID + nome |
| 20261130221402_202611300008_product_identifiers.sql | 20261130221402 | 202611300008_product_identifiers | ID + nome |
| 20261130221518_202611300009_confirm_whatsapp_order.sql | 20261130221518 | 202611300009_confirm_whatsapp_order | ID + nome |
| 20261130222145_202611300010_import_catalog.sql | 20261130222145 | 202611300010_import_catalog | ID + nome |
| 20261130222741_202611300011_catalog_offers.sql | 20261130222741 | 202611300011_catalog_offers | ID + nome |
| 20261201010332_public_catalog_category.sql | 20261201010332 | public_catalog_category | ID + nome |
| 20261201110229_202612010002_cancel_whatsapp_order.sql | 20261201110229 | 202612010002_cancel_whatsapp_order | ID + nome |
| 20261201111420_202612010003_customers_and_sales_summary.sql | 20261201111420 | 202612010003_customers_and_sales_summary | ID + nome |
| 20261201111934_202612010004_order_contacts_and_margin.sql | 20261201111934 | 202612010004_order_contacts_and_margin | ID + nome |
| 20261201113538_202612010005_store_sales_mode.sql | 20261201113538 | 202612010005_store_sales_mode | ID + nome |
| 20261201202212_one_store_and_inclusive_expiry.sql | 20261201202212 | one_store_and_inclusive_expiry | ID + nome |
| 20261201202227_inclusive_billing_coverage.sql | 20261201202227 | inclusive_billing_coverage | ID + nome |
| 20261201202230_asaas_customer_creation_guard.sql | 20261201202230 | asaas_customer_creation_guard | ID + nome |
| 20261201202234_control_metrics.sql | 20261201202234 | control_metrics | ID + nome |
| 20261201202237_choose_sales_mode.sql | 20261201202237 | choose_sales_mode | ID + nome |
| 20261201203033_store_members_foundation.sql | 20261201203033 | store_members_foundation | ID + nome |
| 20261201203038_commerce_oauth_foundation.sql | 20261201203038 | commerce_oauth_foundation | ID + nome |
| 20261201204335_oauth_refresh_guard.sql | 20261201204335 | oauth_refresh_guard | ID + nome |
| 20261201214539_choose_plan_during_checkout.sql | 20261201214539 | choose_plan_during_checkout | ID + nome |
| 20261202090424_storefront_themes.sql | 20261202090424 | storefront_themes | ID + nome |
| 20261202120003_control_mfa.sql | 20261202120003 | control_mfa | ID + nome |
| 20261202120004_asaas_environment.sql | 20261202120004 | asaas_environment | ID + nome |
| 20261202120005_billing_runtime_guard.sql | 20261202120005 | billing_runtime_guard | ID + nome |
| 20261202120006_control_environment.sql | 20261202120006 | control_environment | ID + nome |
| 20261202120007_fk_indexes.sql | 20261202120007 | fk_indexes | ID + nome |
| 20261202120008_paid_regularization.sql | 20261202120008 | paid_regularization | ID + nome |
| 20261202120009_storefront_checkout_foundation.sql | 20261202120009 | storefront_checkout_foundation | ID + nome |
| 20261202120010_storefront_payment_state.sql | 20261202120010 | storefront_payment_state | ID + nome |
| 20261202120011_storefront_rate_limit.sql | 20261202120011 | storefront_rate_limit | ID + nome |
| 20261202120012_shipping_address.sql | 20261202120012 | shipping_address | ID + nome |
| 20261202120013_oauth_environment.sql | 20261202120013 | oauth_environment | ID + nome |
| 20261202120014_catalog_category_images.sql | 20261202153438 | catalog_category_images | nome / versão renomeada |
| 20261202120015_expand_product_limits.sql | 20261202153441 | expand_product_limits | nome / versão renomeada |
| 20261202164721_storefront_footer_settings.sql | 20261202164721 | storefront_footer_settings | ID + nome |
| 20261202172751_catalog_customer_and_finance.sql | 20261202172751 | catalog_customer_and_finance | ID + nome |
| 20261202173730_catalog_order_short_codes.sql | 20261202173730 | catalog_order_short_codes | ID + nome |
| 20261202174505_catalog_checkout_preferences.sql | 20261202174505 | catalog_checkout_preferences | ID + nome |
| 20261202174643_catalog_checkout_require_enabled_payment.sql | 20261202174643 | catalog_checkout_require_enabled_payment | ID + nome |
| 20261202174931_catalog_fixed_delivery_fee.sql | 20261202174931 | catalog_fixed_delivery_fee | ID + nome |
| 20261202193000_control_fixed_code_session_authorization.sql | 20261202192951 | control_fixed_code_session_authorization | nome / versão renomeada |
| 20261202195000_control_analytics.sql | 20261202194716 | control_platform_usage_store_detail_and_finance | renomeação temática (candidata) |
| 20261202213000_ai_workspace_foundation.sql | 20261202215932 | ai_workspace_foundation | nome / versão renomeada |
| 20261202215000_fix_catalog_order_phone_ambiguity.sql | 20261202214531 | fix_catalog_order_phone_ambiguity | nome / versão renomeada |
| 20261202215500_ai_topups_control.sql | 20261202221332 | ai_topups_control | nome / versão renomeada |
| 20261202232000_ai_metered_credits.sql | 20261202232910 | ai_metered_credits | nome / versão renomeada |
| 20261202234000_ai_confirmed_actions.sql | 20261202235134 | ai_confirmed_actions | nome / versão renomeada |
| 20261202234500_ai_financial_report.sql | 20261202235138 | ai_financial_report | nome / versão renomeada |
| 20261202235000_ai_versioned_pricing.sql | 20261202235621 | ai_versioned_pricing | nome / versão renomeada |
| 20261203000100_ai_weekly_credit_exclusions.sql | 20261203102040 | ai_weekly_credit_exclusions | nome / versão renomeada |
| 20261203090000_ai_studio_and_minimum.sql | 20261203111036 | ai_studio_and_minimum | nome / versão renomeada |
| 20261203121000_billing_contract_identity.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203121100_billing_plan_scope_ai.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203121200_billing_plan_scope_control.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203121300_billing_multi_contract.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203121350_billing_cancel_columns.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203121400_billing_upgrade_coverage.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203121500_billing_upgrade_server_access.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203121600_billing_cancel_and_pilots.sql | 20261203140859 | upgrades_release_20261203_billing_8_versioned_migrations | grupo candidato |
| 20261203122000_custom_domains.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203123000_bulk_ai.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203124000_google_feed.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203130000_merchant_purchase_marketing.sql | 20261203124843 | 20261203130000_merchant_purchase_marketing | nome / versão renomeada |
| 20261203130001_storefront_shipments.sql | 20261203124854 | 20261203130001_storefront_shipments | nome / versão renomeada |
| 20261203130002_control_product_thumbnail.sql | 20261203135044 | control_product_thumbnail | nome / versão renomeada |
| 20261203131000_upgrades_release_guard.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203132000_erp_exports.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203133000_erp_release_guard.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203134000_accountant_monthly.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203135000_bling_pilot.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203135050_upgrade_email_outbox.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203135100_erp_full_release_guard.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203135200_control_thumbnail_plan_scope.sql | 20261203140930 | upgrades_release_20261203_features_11_versioned_migrations | grupo candidato |
| 20261203145202_personalized_plans_inactive_foundation.sql | 20261203145202 | personalized_plans_inactive_foundation | ID + nome |
| 20261203152613_personalized_unified_operational.sql | 20261203152613 | personalized_unified_operational | ID + nome |
| 20261203153457_personalized_paid_plan_upgrade.sql | 20261203153457 | personalized_paid_plan_upgrade | ID + nome |
| 20261203160000_control_p0_accounts.sql | 20261203154847 | control_p0_accounts | nome / versão renomeada |
| 20261203163000_control_p0_completion.sql | 20261203160700 | control_p0_completion | nome / versão renomeada |
| 20261203163100_control_p0_dependency_fix.sql | 20261203160731 | control_p0_dependency_fix | nome / versão renomeada |
| 20261203164000_personalized_trial_lifecycle.sql | 20261203162026 | personalized_trial_lifecycle | nome / versão renomeada |
| 20261203170000_control_p1_operations.sql | 20261203161532 | control_p1_operations | nome / versão renomeada |
| 20261203171000_plan_usage_control_details.sql | 20261203164409 | plan_usage_control_details | nome / versão renomeada |
| 20261203172800_allow_classico_storefront_layout.sql | 20261203172729 | allow_classico_storefront_layout | nome / versão renomeada |
| 20261203181435_storefront_color_palettes.sql | 20261203181435 | storefront_color_palettes | ID + nome |
| 20261203190000_ai_one_time_trial.sql | 20261203190037 | 20261203190000_ai_one_time_trial | nome / versão renomeada |
| 20261203190352_signup_terms_receipt.sql | 20261203190352 | signup_terms_receipt | ID + nome |
| 20261203220000_ai_personalized_access.sql | 20261203215848 | 20261203220000_ai_personalized_access | nome / versão renomeada |
| 20261204125002_store_scoped_custom_domain_preview.sql | 20261204125002 | store_scoped_custom_domain_preview | ID + nome |
| 20261204130000_bling_automatic_sync.sql | 20261204121912 | bling_automatic_sync | nome / versão renomeada |
| 20261204141011_google_site_verification.sql | 20261204141011 | google_site_verification | ID + nome |
| 20261204150000_public_order_and_media_guards.sql | 20261204122944 | public_order_and_media_guards | nome / versão renomeada |
| 20261204150100_close_public_order_rpc.sql | 20261204123129 | close_public_order_rpc | nome / versão renomeada |
| 20261204160000_control_operational_media_insights.sql | 20261204123835 | control_operational_media_insights | nome / versão renomeada |
| 20261204160000_preserve_checkout_delivery_settings.sql | 20261204133203 | preserve_checkout_delivery_settings | nome / versão renomeada |
| 20261204170000_bling_oauth_backoff.sql | 20261204145501 | bling_oauth_backoff | nome / versão renomeada |
| 20261204170000_control_billing_reconciliation_queue.sql | 20261204124602 | control_billing_reconciliation_queue | nome / versão renomeada |
| 20261204180000_storefront_payment_attempt_integrity.sql | 20261204125634 | storefront_payment_attempt_integrity | nome / versão renomeada |
| 20261204180100_control_code_outcomes.sql | 20261204125724 | control_code_outcomes | nome / versão renomeada |
| 20261204190000_storefront_transparent_pix.sql | 20261204152003 | storefront_transparent_pix | nome / versão renomeada |

## Histórico remoto sem candidato
Nenhum sem candidato; isso não comprova cobertura semântica.

## Versões duplicadas
- supabase/migrations/20261204160000_control_operational_media_insights.sql
- supabase/migrations/20261204160000_preserve_checkout_delivery_settings.sql
- supabase/migrations/20261204170000_bling_oauth_backoff.sql
- supabase/migrations/20261204170000_control_billing_reconciliation_queue.sql

Não alterar histórico até comparar a reconstrução em banco isolado, incluindo objetos substituídos, grants, triggers, constraints e mudanças diretas. Nenhum repair aplicado. Histórico remoto contém statements para todos os 87 registros; grupos de 8/11 contêm um statement agregado cada.
