import {useActionLock} from "../../ui/vitrina/primitives";
// Platform support is light-DOM chrome; retain its established scoped placement.
import "../../ui/vitrina/merchant-operations.css";
import { useEffect,useState,type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UiIsland, PageHeader, Stack, InlineNotice } from "../../ui";
import type {Campaign,Coupon} from './types';
import {CampaignForm,CouponForm} from './forms';
import {MarketingLists} from './lists';

export function Marketing({db,shop,storefrontHref}:{db:SupabaseClient;shop:string;storefrontHref:string}){
 const [campaigns,setCampaigns]=useState<Campaign[]>([]);const [coupons,setCoupons]=useState<Coupon[]>([]);
 const [campaign,setCampaign]=useState<Partial<Campaign>>();const [coupon,setCoupon]=useState<Partial<Coupon>>();
 const lock=useActionLock();const [operation,setOperation]=useState("");const [copied,setCopied]=useState<string>();
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 async function load(){const [a,b]=await Promise.all([db.from("merchant_campaigns").select("*").eq("store_id",shop).order("created_at",{ascending:false}).limit(100),db.from("merchant_coupons").select("*").eq("store_id",shop).order("created_at",{ascending:false}).limit(100)]);if(a.error||b.error)throw a.error??b.error;setCampaigns(a.data??[]);setCoupons(b.data??[]);}
 useEffect(()=>{setLoading(true);void load().catch(()=>setError("Não foi possível carregar o marketing.")).finally(()=>setLoading(false));},[db,shop]);
 async function run(action:()=>Promise<void>,message:string,key:string){if(busy||!lock.acquire())return;setOperation(key);setBusy(true);setError("");setNotice("");try{await action();await load();setNotice(message);}catch{setError("Não foi possível salvar. Confira as datas, o código e os valores.");}finally{lock.release();setBusy(false);}}
 function saveCampaign(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!campaign)return;void run(async()=>{const payload={store_id:shop,name:campaign.name?.trim(),message:campaign.message??"",active:campaign.active??false,starts_at:campaign.starts_at??new Date().toISOString(),ends_at:campaign.ends_at??null};const r=campaign.id?await db.from("merchant_campaigns").update(payload).eq("store_id",shop).eq("id",campaign.id):await db.from("merchant_campaigns").insert(payload);if(r.error)throw r.error;setCampaign(undefined);},"Campanha salva.","campaign");}
 function saveCoupon(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!coupon)return;if(!Number.isSafeInteger(coupon.value)||Number(coupon.value)<=0){setError("Informe o valor do desconto.");return;}void run(async()=>{const payload={store_id:shop,campaign_id:coupon.campaign_id??null,code:coupon.code?.trim().toUpperCase(),kind:coupon.kind??"percent",value:coupon.value,minimum_cents:coupon.minimum_cents??0,max_uses:coupon.max_uses??null,first_purchase_only:coupon.first_purchase_only??false,starts_at:coupon.starts_at??new Date().toISOString(),ends_at:coupon.ends_at??null,active:coupon.active??true};const r=coupon.id?await db.from("merchant_coupons").update(payload).eq("store_id",shop).eq("id",coupon.id):await db.from("merchant_coupons").insert(payload);if(r.error)throw r.error;setCoupon(undefined);},"Cupom salvo.","coupon");}
 async function share(c:Campaign){if(!lock.acquire())return;setOperation("share:"+c.id);setCopied(undefined);setBusy(true);setError("");try{const url=new URL(storefrontHref,window.location.origin);url.searchParams.set("utm_source","katalu");url.searchParams.set("utm_medium","campaign");url.searchParams.set("utm_campaign",c.id);await navigator.clipboard.writeText([c.message,url.href,...coupons.filter(x=>x.campaign_id===c.id&&x.active).map(x=>"Cupom: "+x.code)].filter(Boolean).join("\n"));setCopied(c.id);setNotice("Mensagem e link copiados. Envie apenas a clientes que aceitaram receber ofertas.");}catch{setError("Não foi possível copiar o link.");}finally{lock.release();setBusy(false);}}
 return <div data-marketing-workspace=""><UiIsland><section aria-label="Marketing">
  <Stack>
   <PageHeader title="Campanhas e cupons" description="Crie ofertas, organize campanhas e compartilhe descontos. Cupons são aplicados no checkout online."/>
   {notice&&<InlineNotice tone="success">{notice}</InlineNotice>}
   {error&&!campaign&&!coupon&&<InlineNotice tone="danger">{error}</InlineNotice>}
   <MarketingLists campaigns={campaigns} coupons={coupons} loading={loading} busy={busy} operation={operation} copied={copied} error={error}
    newCampaign={()=>{setError("");setCampaign({active:false});setCoupon(undefined);}}
    newCoupon={()=>{setError("");setCoupon({kind:"percent",active:true});setCampaign(undefined);}}
    editCampaign={c=>{setError("");setCampaign(c);setCoupon(undefined);}}
    editCoupon={c=>{setError("");setCoupon(c);setCampaign(undefined);}} share={c=>void share(c)}/>
  </Stack>
  {campaign&&<CampaignForm draft={campaign} onChange={setCampaign} onSave={saveCampaign} onClose={()=>{setCampaign(undefined);setError("");}} busy={busy} error={error}/>}
  {coupon&&<CouponForm draft={coupon} campaigns={campaigns} onChange={setCoupon} onSave={saveCoupon} onClose={()=>{setCoupon(undefined);setError("");}} busy={busy} error={error}/>}
 </section></UiIsland></div>;
}
