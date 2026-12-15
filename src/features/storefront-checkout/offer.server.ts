import { adminDb } from "../../lib/asaas.server";
import { normalizePublicOffer } from "./offer-contract";

/**
 * Read-only public offer projection. The merchant chooses an existing coupon.
 * The canonical checkout RPC alone calculates and approves any discount.
 */
export async function handlePublicStoreOffer(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const noOffer = () => Response.json({ offer: null }, { headers });
  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  if (!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug)) return noOffer();
  try {
    const db = adminDb();
    const { data: store, error } = await db.from("stores")
      .select("id,published,sales_mode,suspended_at,checkout_delivery_mode").eq("slug", slug).maybeSingle();
    if (error || !store || store.suspended_at || store.sales_mode !== "storefront" || store.checkout_delivery_mode === "whatsapp" || !store.published)
      return noOffer();
    const theme = store.published as { layoutId?: unknown; settingsByLayout?: { vitrine2?: { v2FeaturedCoupon?: unknown } } };
    if (theme.layoutId !== "vitrine2") return noOffer();
    const code = theme.settingsByLayout?.vitrine2?.v2FeaturedCoupon;
    if (typeof code !== "string" || !/^[A-Z0-9_-]{3,32}$/.test(code)) return noOffer();
    const { data: coupon, error: couponError } = await db.from("merchant_coupons")
      .select("id,code,kind,value,minimum_cents,first_purchase_only,max_uses,active,starts_at,ends_at,campaign_id")
      .eq("store_id", store.id).eq("code", code).maybeSingle();
    if (couponError || !coupon || !coupon.active) return noOffer();
    const now = Date.now();
    if (Date.parse(coupon.starts_at) > now ||
        (coupon.ends_at && Date.parse(coupon.ends_at) <= now)) return noOffer();

    if (coupon.campaign_id) {
      const { data: campaign, error: campaignError } = await db.from("merchant_campaigns")
        .select("active,starts_at,ends_at")
        .eq("store_id", store.id).eq("id", coupon.campaign_id).maybeSingle();
      if (campaignError || !campaign || !campaign.active ||
          Date.parse(campaign.starts_at) > now ||
          (campaign.ends_at && Date.parse(campaign.ends_at) <= now)) return noOffer();
    }

    // Same conservative usage policy as storefront_coupon_discount (pending orders count).
    if (coupon.max_uses != null) {
      const { count, error: countError } = await db.from("orders")
        .select("id", { count: "exact", head: true })
        .eq("store_id", store.id).eq("merchant_coupon_id", coupon.id);
      if (countError || count == null || count >= coupon.max_uses) return noOffer();
    }

    const offer = normalizePublicOffer({
      code: coupon.code, kind: coupon.kind, value: coupon.value,
      minimumCents: Number(coupon.minimum_cents),
      firstPurchaseOnly: coupon.first_purchase_only,
    });
    return Response.json({ offer }, { headers });
  } catch {
    // Never turn a failed verification into an offer.
    return noOffer();
  }
}
