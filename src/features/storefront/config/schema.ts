import { z } from "zod";
import { paymentNames } from "./footer";

const optionalBoolean = z.boolean().optional().catch(undefined);
const optionalText = (max: number) => z.string().max(max).optional().catch(undefined);

export const footerSettings = z.object({
  style: z.enum(["auto","light","dark"]).optional().catch(undefined),
  social: z.object({instagram:optionalText(500),facebook:optionalText(500),youtube:optionalText(500),tiktok:optionalText(500)}).optional().catch(undefined),
  payments: z.array(z.enum(paymentNames)).max(paymentNames.length).optional().catch(undefined),
  chargeDelivery:optionalBoolean,deliveryFeeCents:z.number().int().min(0).max(99999999).optional().catch(undefined),
  cashPayment:optionalBoolean,delivery:optionalBoolean,pickup:optionalBoolean,pickupAddress:optionalText(500),
  floatingWhatsapp: optionalBoolean, showSecurity: optionalBoolean,
  about:optionalText(5000),privacy:optionalText(5000),returns:optionalText(5000),shipping:optionalText(5000),
  measures:optionalText(5000),faq:optionalText(5000),email:optionalText(200),phone:optionalText(60),
  address:optionalText(500),hours:optionalText(500),document:optionalText(80),whatsappMessage:optionalText(500),
}).optional().catch(undefined);

export const storefrontSettings = z.object({
  footer: footerSettings,
  purchaseMode: z.enum(["whatsapp", "both", "bag", "browse"]).optional().catch(undefined),
  showPrice: optionalBoolean,
  showSearch: optionalBoolean,
  showCategories: optionalBoolean,
  showSoldOut: optionalBoolean,
  showPromotion: optionalBoolean,
  addLabel: optionalText(40),
  announcement: optionalText(100),
  pixPercent: z.number().min(0).max(50).optional().catch(undefined),
  installments: z.number().int().min(1).max(24).optional().catch(undefined),
}).optional().catch(undefined);

const visualProps = z.object({
  background:z.string().regex(/^#[a-f0-9]{6}$/i).optional().catch(undefined),
  color:z.string().regex(/^#[a-f0-9]{6}$/i).optional().catch(undefined),
  padding:z.number().int().min(0).max(80).optional().catch(undefined),
  radius:z.number().int().min(0).max(40).optional().catch(undefined),
  gap:z.number().int().min(0).max(48).optional().catch(undefined),
  fontSize:z.number().int().min(12).max(64).optional().catch(undefined),
  columns:z.number().int().min(1).max(5).optional().catch(undefined),
  font:optionalText(40),alignment:z.enum(["left","center","right"]).optional().catch(undefined),hidden:optionalBoolean,
});
export const catalogBuilderOptions = z.object({
  appearance:z.object({font:optionalText(40),radius:z.enum(["sm","md","lg"]).optional().catch(undefined),buttonStyle:z.enum(["solid","outline"]).optional().catch(undefined)}).optional().catch(undefined),
  home:z.array(z.object({id:z.string().max(64),kind:z.enum(["banner","categories","products","middleBanner","bottomBanner","categoryRows","shipping","faq","text"]),title:optionalText(120),text:optionalText(2000)})).max(24).optional().catch(undefined),
  styles:z.record(z.string().max(64),z.object({desktop:visualProps.optional().catch(undefined),mobile:visualProps.optional().catch(undefined)})).optional().catch(undefined),
}).optional().catch(undefined);

export const layoutOptions = z.object({
  builder:catalogBuilderOptions,
  premiumHomeProductIds:z.array(z.string().max(128)).max(12).optional().catch(undefined),
  premiumCategoryOrder:z.array(z.string().max(180)).max(100).optional().catch(undefined),
  columns: z.number().int().min(1).max(5).optional().catch(undefined),
  showRelated: optionalBoolean,
  sections: z.array(z.enum(["banner", "categories", "products"])).max(3)
    .transform(values => [...new Set(values)]).optional().catch(undefined),
  desktopBanners: z.array(z.string().url().max(2048)).max(10).optional().catch(undefined),
  mobileBanners: z.array(z.string().url().max(2048)).max(10).optional().catch(undefined),
  // Explicit per-section V2 slots. Empty string is a meaningful removal.
  heroDesktop: z.union([z.literal(""), z.string().url().max(2048)]).optional().catch(undefined),
  heroMobile: z.union([z.literal(""), z.string().url().max(2048)]).optional().catch(undefined),
  middleDesktop: z.union([z.literal(""), z.string().url().max(2048)]).optional().catch(undefined),
  middleMobile: z.union([z.literal(""), z.string().url().max(2048)]).optional().catch(undefined),
  bottomDesktop: z.union([z.literal(""), z.string().url().max(2048)]).optional().catch(undefined),
  bottomMobile: z.union([z.literal(""), z.string().url().max(2048)]).optional().catch(undefined),
  v2FeaturedCoupon: z.union([z.literal(""), z.string().regex(/^[A-Z0-9_-]{3,32}$/)]).optional().catch(undefined),
  v2TopMessage: optionalText(140),
  v2TopBackground: z.string().regex(/^#[0-9a-f]{6}$/i).optional().catch(undefined),
  v2HeaderBackground: z.string().regex(/^#[0-9a-f]{6}$/i).optional().catch(undefined),
  v2HeaderAccent: z.string().regex(/^#[0-9a-f]{6}$/i).optional().catch(undefined),
  v2DispatchMessage: optionalText(70),
  v2ShowDispatch: optionalBoolean,
  v2ShowPickup: optionalBoolean,
  v2ShowPayment: optionalBoolean,
  v2ShowReturns: optionalBoolean,
  launchTitle: optionalText(80),
  launchSubtitle: optionalText(140),
  categoryTitle: optionalText(80),
  collectionTitle: optionalText(80),
  collectionLinkLabel: optionalText(40),
  showCollectionTiles: optionalBoolean,
  showCategoryRows: optionalBoolean,
  showShippingBlock: optionalBoolean,
  showFaqBlock: optionalBoolean,
  departmentTitle: optionalText(80),
  productsTitle: optionalText(80),
  middleBanner: z.string().url().max(2048).optional().catch(undefined),
  bottomBanner: z.string().url().max(2048).optional().catch(undefined),
}).optional().catch(undefined);
