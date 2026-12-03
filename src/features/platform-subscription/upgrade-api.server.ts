import { adminDb, asaas, asaasEnvironment, type Charge } from "../../lib/asaas.server.ts";
import { assertBillingEnvironment } from "./billing-environment.server.ts";
import { ensureUpgradeProvider, type UpgradeContract } from "./upgrade-provider.server.ts";
import { upgradeKinds, type UpgradeKind } from "./upgrade-policy.ts";
import { findRenewalInvoice } from "./plan-account.ts";
import { processUpgradeCancellation } from "./upgrade-cancellation.server.ts";
import { loadPixPayment } from "./pix-payment.server.ts";

const reply = (status: number, data: object) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const saleEnabled = (mode: string) => mode === "sandbox" && process.env.ENABLE_UPGRADE_BILLING === "true";
const columns = "id,store_id,kind,monthly_cents,customer_ref,provider_id,creating_since,provider_environment,first_due_on,status,cancel_at_period_end,paid_until,renewal_due_on,grace_until,cancellation_requested_at,cancellation_confirmed_at";
type StoredContract = UpgradeContract & { paid_until: string | null; renewal_due_on: string | null; grace_until: string | null; cancellation_requested_at:string|null; cancellation_confirmed_at:string|null };
type Catalog = { kind: UpgradeKind; name: string; monthly_cents: number | null; feature_enabled: boolean; public_sale_enabled: boolean };
function isKind(value: unknown): value is UpgradeKind {
  return upgradeKinds.some(kind => kind === value);
}
async function context(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return null;
  const db = adminDb(), mode = asaasEnvironment();
  await assertBillingEnvironment(db, mode);
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user?.email_confirmed_at) return null;
  const { data: store, error } = await db.from("stores").select("id,onboarding_step")
    .eq("owner_id",auth.user.id).limit(1).maybeSingle();
  if (error) throw error;
  if (!store) return null;
  const { data: eligible, error: accessError } = await db.rpc("store_access_allowed",{shop:store.id});
  if (accessError) throw accessError;
  return { db, mode, store, eligible: eligible === true && store.onboarding_step >= 6 };
}
type Context = NonNullable<Awaited<ReturnType<typeof context>>>;
async function openContract(ctx: Context, kind: UpgradeKind) {
  const { data,error } = await ctx.db.from("subscriptions").select(columns)
    .eq("store_id",ctx.store.id).eq("kind",kind).neq("status","canceled").maybeSingle();
  if (error) throw error;
  return data as StoredContract | null;
}
async function loadCatalog(ctx: Context) {
  const { data,error } = await ctx.db.from("addon_catalog").select("kind,name,monthly_cents,feature_enabled,public_sale_enabled");
  if (error) throw error;
  return (data ?? []) as Catalog[];
}
export async function upgradeOverview(request: Request) {
  try {
    const ctx = await context(request);
    if (!ctx) return reply(401,{message:"Entre na sua conta."});
    const params = new URL(request.url).searchParams;
    if (params.has("payment")) {
      const payment = params.get("payment"), kind = params.get("kind");
      if (!isKind(kind) || !payment || !/^pay_[a-zA-Z0-9_]+$/.test(payment)) return reply(400,{message:"Cobrança inválida."});
      const contract = await openContract(ctx,kind);
      if (!contract || contract.provider_environment !== ctx.mode) return reply(404,{message:"Contrato indisponível."});
      const {data,error} = await ctx.db.from("billing_charges").select("status").eq("store_id",ctx.store.id)
        .eq("entitlement_id",contract.id).eq("provider_payment_id",payment).maybeSingle();
      if(error) throw error;
      return reply(200,{status:data?.status ?? "pending"});
    }
    const catalog = await loadCatalog(ctx);
    const upgrades = await Promise.all(catalog.map(async item => {
      const contract = await openContract(ctx,item.kind);
      const { data: allowed,error } = await ctx.db.rpc("upgrade_entitlement_allowed",{shop:ctx.store.id,requested_kind:item.kind});
      if (error) throw error;
      const sameMode = !contract || contract.provider_environment === ctx.mode;
      const available = ctx.eligible && sameMode && saleEnabled(ctx.mode) && item.feature_enabled && item.public_sale_enabled && item.monthly_cents !== null;
      return {
        kind:item.kind,name:item.name,monthlyCents:contract?.monthly_cents ?? item.monthly_cents,
        status:contract?.status ?? null,allowed:allowed === true,
        paidUntil:contract?.paid_until ?? null,renewalDue:contract?.renewal_due_on ?? null,
        graceUntil:contract?.grace_until ?? null,cancelAtPeriodEnd:contract?.cancel_at_period_end ?? false,
        canContract:available && (!contract || (contract.status === "pending" && !contract.provider_id && !contract.cancel_at_period_end && contract.monthly_cents === item.monthly_cents)),
        canInvoice:saleEnabled(ctx.mode) && sameMode && !!contract?.provider_id && !contract.cancel_at_period_end,
        canCancel:saleEnabled(ctx.mode) && sameMode && !!contract?.provider_id && !contract.cancellation_confirmed_at,
        cancellationPending:!!contract?.cancellation_requested_at && !contract.cancellation_confirmed_at,
      };
    }));
    return reply(200,{upgrades,sandbox:ctx.mode==="sandbox"});
  } catch { return reply(503,{message:"Não foi possível consultar os upgrades."}); }
}
async function ensureProvider(ctx: Context, contract: StoredContract) {
  if (contract.provider_environment !== ctx.mode) throw new Error("Ambiente divergente.");
  const scope = () => ctx.db.from("subscriptions").update({creating_since:new Date().toISOString()})
    .eq("id",contract.id).eq("store_id",ctx.store.id).eq("kind",contract.kind)
    .eq("provider_environment",ctx.mode).eq("monthly_cents",contract.monthly_cents)
    .eq("status","pending").eq("cancel_at_period_end",false).is("provider_id",null).is("creating_since",null);
  return ensureUpgradeProvider(contract,{
    request:asaas,
    claim:async()=>{
      const { data,error } = await scope().select("id").maybeSingle();
      if(error) throw error;
      return !!data;
    },
    bind:async(providerId)=>{
      const { error } = await ctx.db.from("subscriptions").update({provider_id:providerId,creating_since:null})
        .eq("id",contract.id).eq("store_id",ctx.store.id).eq("kind",contract.kind)
        .eq("provider_environment",ctx.mode).is("provider_id",null).eq("status","pending");
      if(error) throw error;
      const saved = await openContract(ctx,contract.kind);
      if(saved?.id!==contract.id || saved.provider_id!==providerId) throw new Error("Vínculo em conciliação.");
    },
  });
}
async function invoice(provider: string, cents: number) {
  const all: Charge[] = [];
  for(let offset=0;offset<500;offset+=100){
    const page=await asaas<{data:Charge[];hasMore:boolean}>(`/subscriptions/${encodeURIComponent(provider)}/payments?limit=100&offset=${offset}`);
    if(!Array.isArray(page.data) || typeof page.hasMore!=="boolean" ||
       (page.hasMore && page.data.length===0) || page.data.some(p=>p.subscription!==provider))
      throw new Error("Faturas inconclusivas.");
    all.push(...page.data);
    if(!page.hasMore){
      const pending=findRenewalInvoice(all);
      return pending ? loadPixPayment(pending.id,provider,cents) : null;
    }
  }
  throw new Error("Faturas em conciliação.");
}
export async function upgradeAction(request: Request) {
  if(new URL(request.url).searchParams.get("upgrades")!=="1") return reply(404,{message:"Operação indisponível."});
  try {
    const ctx=await context(request);
    if(!ctx) return reply(401,{message:"Entre na sua conta."});
    // Deliberadamente restrito ao Sandbox até aceite de cancelamento e validação real.
    if(!saleEnabled(ctx.mode)) return reply(403,{message:"Contratação de upgrades indisponível neste ambiente."});
    const body=await request.json().catch(()=>null);
    if(!body || !isKind(body.kind) || !["contract","invoice","cancel"].includes(body.action))
      return reply(400,{message:"Operação inválida."});
    const kind:UpgradeKind=body.kind;
    let contract=await openContract(ctx,kind);
    if(body.action==="cancel"){
      if(body.confirmCancellation!==true || !contract?.provider_id || contract.provider_environment!==ctx.mode) return reply(409,{message:"Confirme o cancelamento."});
      const {error}=await ctx.db.rpc("request_upgrade_cancellation",{shop:ctx.store.id,contract:contract.id});
      if(error)throw error;
      await processUpgradeCancellation(ctx.db,{...contract,provider_id:contract.provider_id});
      return reply(200,{message:"Recorrência encerrada. O período já pago permanece disponível."});
    }
    const item=(await loadCatalog(ctx)).find(a=>a.kind===kind);
    if(body.action==="contract" && (!ctx.eligible || !item?.feature_enabled || !item.public_sale_enabled || item.monthly_cents===null))
      return reply(409,{message:"Upgrade ainda não disponível."});
    if(body.action==="contract"){
      if(!Number.isSafeInteger(body.expectedMonthlyCents) || body.expectedMonthlyCents!==item?.monthly_cents ||
         (contract && (contract.monthly_cents!==body.expectedMonthlyCents || contract.status!=="pending" || contract.cancel_at_period_end)))
        return reply(409,{message:"Contrato ou preço mudou. Atualize antes de contratar."});
      const { data:id,error }=await ctx.db.rpc("reserve_upgrade_contract",{shop:ctx.store.id,requested_kind:kind});
      if(error) throw error;
      contract=await openContract(ctx,kind);
      if(!contract || contract.id!==id || contract.monthly_cents!==body.expectedMonthlyCents)
        return reply(409,{message:"Preço atualizado. Nenhuma cobrança foi solicitada."});
    }
    if(!contract || contract.provider_environment!==ctx.mode || contract.cancel_at_period_end ||
       (body.action==="invoice" && !contract.provider_id))
      return reply(409,{message:"Contrato indisponível ou em conciliação."});
    const provider=await ensureProvider(ctx,contract);
    const pix=await invoice(provider,contract.monthly_cents);
    return reply(200,{pix,message:pix?"":"Nenhuma mensalidade em aberto. Consulte o estado do upgrade."});
  } catch { return reply(503,{message:"Não foi possível confirmar a operação. Consulte o contrato antes de tentar novamente."}); }
}
