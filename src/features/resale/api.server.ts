import { validPartnerCode } from "./partner-code.server.ts";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { adminDb, asaasEnvironment } from "../../lib/asaas.server.ts";
import { publicDb } from "../../lib/supabase.ts";
import { normalizeStoreSlug, validChosenStoreSlug } from "../../lib/host-routing.ts";
import { readBoundedJson, RequestBodyTooLarge } from "../../lib/bounded-json.server.ts";
import { accountContext } from "../platform-subscription/billing-durable-queue.server.ts";
import { validBillingIdentity } from "../platform-subscription/billing-document.ts";
import { resalePayment, type ResaleOrder } from "./payment.server.ts";

function reply(status: number, body: Record<string,unknown>) {
  return Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
}

function registrationFields(body: Record<string,unknown>) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const slug = typeof body.slug === "string" ? body.slug : normalizeStoreSlug(name);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (name.length < 2 || name.length > 100 || !validChosenStoreSlug(slug) ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      password.length < 8 || new TextEncoder().encode(password).length > 72) return null;
  return {name,slug,email,password};
}

async function createResaleUser(db: SupabaseClient, email: string, password: string, slug: string, name: string) {
  // Admin creation does not run a password sign-in. Supabase Auth enforces
  // Turnstile for password grants; the browser completes that grant once.
  const created = await db.auth.admin.createUser({
    email,password,email_confirm:true,app_metadata:{resale_registration:slug,resale_store_name:name},
  });
  if (created.error) {
    if (["email_exists","user_already_exists"].includes(created.error.code ?? "")) return null;
    throw created.error;
  }
  return created.data.user;
}

async function register(db: SupabaseClient, body: Record<string,unknown>) {
  if (!validPartnerCode(body.code)) return reply(403,{message:"Código de acesso inválido."});
  const fields = registrationFields(body);
  if (!fields) return reply(400,{message:"Confira nome, endereço, e-mail e senha da loja."});
  const {name,slug,email,password} = fields;
  const existing = await db.from("stores").select("owner_id").eq("slug",slug).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return reply(409,{message:"Esse endereço já está em uso. Se a loja é sua, clique em Já cadastrei uma loja."});
  const user = await createResaleUser(db,email,password,slug,name);
  if (!user) return reply(409,{message:"Esse e-mail já está cadastrado. Clique em Já cadastrei uma loja ou utilize outro e-mail."});
  const store = await db.rpc("commercial_set_store_identity",{p_actor:user.id,p_name:name,p_slug:slug});
  if (store.error?.code === "23505") return reply(409,{message:"O endereço foi reservado por outra loja. Fale com o suporte para retomar o cadastro."});
  if (store.error || !store.data?.storeId) throw Error("RESALE_IDENTITY");
  return reply(200,{slug});
}

async function findOrder(db: SupabaseClient, store: string) {
  const result = await db.from("resale_lifetime_orders").select("*").eq("store_id",store).maybeSingle<ResaleOrder>();
  if (result.error) throw result.error;
  return result.data;
}

async function openPanel(user: User, token: string, store: string, order: ResaleOrder | null, db: SupabaseClient) {
  const access = await publicDb(token)?.rpc("merchant_paid_access",{shop:store});
  if (order?.state !== "paid" || access?.error || access?.data !== true || !user.email) {
    return reply(409,{message:"A licença ainda não está ativa. Confira a contratação."});
  }
  const login = await db.auth.admin.generateLink({type:"magiclink",email:user.email});
  if (login.error || !login.data.properties.hashed_token) throw Error("RESALE_PANEL_SESSION");
  return reply(200,{token:login.data.properties.hashed_token});
}

async function createOrder(
  db: SupabaseClient, store: string, owner: string, mode: ResaleOrder["mode"],
  environment: ResaleOrder["environment"], account: string,
) {
  const result = await db.from("resale_lifetime_orders").insert({
    store_id:store,owner_id:owner,environment,account_id:account,
    mode,amount_cents:mode === "catalog" ? 7990 : 9700,
  });
  if (result.error && result.error.code !== "23505") throw result.error;
  const order = await findOrder(db,store);
  if (!order) throw Error("RESALE_ORDER_UNAVAILABLE");
  return order;
}

async function payOrder(db: SupabaseClient, user: User, shop: string, body: Record<string,unknown>, existing: ResaleOrder | null) {
  const identity = {
    name:typeof body.billingName === "string" ? body.billingName : "",
    cpfCnpj:typeof body.cpfCnpj === "string" ? body.cpfCnpj : "",
    email:user.email ?? "",
  };
  if (!validBillingIdentity(identity)) return reply(400,{message:"Informe nome e CPF ou CNPJ de quem paga."});
  const mode = body.mode;
  if (mode !== "catalog" && mode !== "storefront") return reply(400,{message:"Escolha Catálogo ou Loja Virtual."});
  const environment = asaasEnvironment();
  const account = await accountContext(db,environment,true);
  const order = existing ?? await createOrder(db,shop,user.id,mode,environment,account);
  validateOrder(order,user.id,environment,account);
  if (mode !== order.mode) return reply(409,{message:"Já existe uma cobrança para a modalidade selecionada anteriormente."});
  return reply(200,{...await resalePayment(db,order,identity),slug:user.app_metadata.resale_registration,mode:order.mode,amountCents:order.amount_cents});
}

function validateOrder(order: ResaleOrder, actor: string, environment: string, account: string) {
  if (order.environment !== environment || order.account_id !== account || order.owner_id !== actor) {
    throw Error("BILLING_IDENTITY_MISMATCH");
  }
}

async function checkout(db: SupabaseClient, user: User, token: string, body: Record<string,unknown>) {
  const slug = user.app_metadata.resale_registration;
  const shop = await db.from("stores").select("id").eq("owner_id",user.id)
    .eq("slug",slug).is("suspended_at",null).maybeSingle();
  if (shop.error) throw shop.error;
  if (!shop.data && body.action === "resume") {
    // Recover an account that Auth created but whose first store setup failed.
    // Only the authenticated resale owner with immutable registration metadata
    // can resume the same shop. The canonical SQL validates the identity.
    const name = user.app_metadata.resale_store_name;
    if (typeof name !== "string" || !validChosenStoreSlug(slug)) {
      return reply(409,{message:"Cadastro incompleto. Entre em contato com o suporte."});
    }
    const recovered = await db.rpc("commercial_set_store_identity",{
      p_actor:user.id,p_name:name,p_slug:slug,
    });
    if (recovered.error || !recovered.data?.storeId) {
      return reply(503,{message:"Não foi possível concluir a preparação da loja. Tente continuar novamente."});
    }
    return reply(200,{state:"new",slug});
  }
  if (!shop.data) return reply(409,{message:"Retome o cadastro da loja para continuar."});
  const order = await findOrder(db,shop.data.id);
  if (body.action === "enter") return openPanel(user,token,shop.data.id,order,db);
  if (body.action === "pay") return payOrder(db,user,shop.data.id,body,order);
  if (!order) return reply(200,{state:"new",slug});
  const environment = asaasEnvironment();
  validateOrder(order,user.id,environment,await accountContext(db,environment,false));
  return reply(200,{...await resalePayment(db,order),slug,mode:order.mode,amountCents:order.amount_cents});
}

export async function resalePost(request: Request) {
  if (process.env.KATALU_RESALE_ENABLED !== "true") return reply(503,{message:"O cadastro de revenda está temporariamente indisponível."});
  let action = "";
  try {
    const value = await readBoundedJson(request,4096);
    if (!value || typeof value !== "object" || Array.isArray(value)) return reply(400,{message:"Solicitação inválida."});
    const body = value as Record<string,unknown>;
    action = typeof body.action === "string" ? body.action : "";
    const db = adminDb();
    if (body.action === "register") return await register(db,body);
    if (!["pay","status","enter","resume"].includes(String(body.action))) return reply(400,{message:"Solicitação inválida."});
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401,{message:"Entre com o login cadastrado para a loja."});
    const session = await db.auth.getUser(token);
    if (session.error || !session.data.user?.app_metadata.resale_registration) return reply(401,{message:"Conta de revenda inválida."});
    const allowed = await publicDb(token)?.rpc("control_account_allowed");
    if (allowed?.error || allowed?.data !== true) return reply(403,{message:"Conta indisponível."});
    return await checkout(db,session.data.user,token,body);
  } catch (error) {
    if (error instanceof RequestBodyTooLarge) return reply(413,{message:"Solicitação muito grande."});
    if (error instanceof SyntaxError) return reply(400,{message:"Solicitação inválida."});
    if (action === "register" || action === "resume") {
      return reply(503,{message:"Não foi possível concluir o cadastro agora. Se você já criou a conta, use Já cadastrei uma loja para continuar."});
    }
    // Preserve financial safeguards: the merchant must not retry a charge
    // just because a provider call failed after submission.
    return reply(503,{message:"Não foi possível concluir agora. Se você já pagou, aguarde a confirmação antes de tentar novamente."});
  }
}
