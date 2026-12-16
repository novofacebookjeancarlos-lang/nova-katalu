import { useState, useRef, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, ClipboardList, CreditCard, Store, Truck, Palette, Package, Tags } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Catalog, Theme } from "../../lib/catalog";
import type { FooterSettings } from "../storefront/config/footer";
import { FooterSettingsEditor } from "../../components/merchant/footer-settings";
import { MerchantIntegrations } from "../commerce/merchant-integrations";
import { setupSteps, validateSetupStep, normalizeBasicTheme } from "./basic-settings";
import { UiIsland, Stack, PageHeader, Button, Input, Badge, InlineNotice, Choice } from "../../ui";

export function BasicStoreSetup({db,catalog,published,saving,save,publish}:{
  db:SupabaseClient;catalog:Catalog;published:boolean;saving:boolean;
  save:(theme:Theme)=>Promise<boolean>;publish:()=>Promise<boolean>;
}){
  const mode=catalog.sales_mode??"catalog";
  const storefront=mode==="storefront";
  const [draft,setDraft]=useState(catalog.theme);
  const [index,setIndex]=useState(0);
  const [finished,setFinished]=useState(false);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const inFlight=useRef(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const step=setupSteps[index];
  const footer=draft.settings?.footer??{};
  const update=(change:Partial<Theme>)=>{setDraft(current=>({...current,...change}));setMessage("");};
  const changeFooter=(change:Partial<FooterSettings>)=>setDraft(current=>({...current,settings:{...current.settings,footer:{...current.settings?.footer,...change}}}));
  const changeShipping=(change:{originPostalCode?:string;allowPickup?:boolean})=>setDraft(current=>({...current,settings:{...current.settings,...change}}));
  function go(next:number){setMessage("");setIndex(next);requestAnimationFrame(()=>heading.current?.focus());}
  async function next(event?:FormEvent){
    event?.preventDefault();
    if(inFlight.current||saving)return;
    const error=validateSetupStep(draft,mode,step.id);
    if(error){setMessage(error);return;}
    inFlight.current=true;setBusy(true);setMessage("");
    try{
      if(step.id==="review"){
        if(published&&!await publish()){setMessage("Os dados foram salvos no rascunho, mas não foi possível atualizar a vitrine. Tente novamente.");return;}
        setFinished(true);return;
      }
      const normalized=normalizeBasicTheme(draft);
      if(!await save(normalized)){
        setMessage("Não foi possível salvar esta etapa. Confira se outra aba alterou a loja.");return;
      }
      if(step.id==="delivery"&&storefront){
        const origin=String(normalized.settings?.originPostalCode??"").replace(/\D/g,"");
        const pickup=normalized.settings?.allowPickup===true;
        const {data:shipping,error:shippingError}=await db.rpc("save_store_shipping_settings_cas",{
          shop:catalog.id,origin_postal_code:origin,allow_pickup:pickup,
          p_expected_origin:catalog.theme.settings?.originPostalCode??"",
          p_expected_pickup:catalog.theme.settings?.allowPickup===true,
        });
        const persisted=shipping as {originPostalCode?:string;allowPickup?:boolean}|null;
        if(shippingError||persisted?.originPostalCode!==origin||persisted?.allowPickup!==pickup){
          setMessage("As informações gerais foram salvas, mas não foi possível confirmar a entrega. Confira os dados e tente novamente.");
          return;
        }
      }
      setDraft(normalized);go(index+1);
    }catch{setMessage("Não foi possível concluir esta etapa. Tente novamente.");}
    finally{inFlight.current=false;setBusy(false);}
  }
  const locked=busy||saving;
  return <UiIsland><Stack>
    <PageHeader title={storefront?"Configurar loja":"Configurar catálogo"} description="Defina as informações essenciais para receber pedidos. Personalize a vitrine e cadastre os produtos depois." action={<Badge tone="info">{storefront?"Loja virtual":"Catálogo · WhatsApp"}</Badge>}/>
    {finished?<section className="ui-card" aria-labelledby="bs-complete-title">
      <span className="pt-workspace-actions"><Check size={24}/></span><h2 id="bs-complete-title">Configuração básica salva</h2>
      <p>{published?"As informações da vitrine foram atualizadas.":"Seus dados foram salvos. Cadastre um produto visível para publicar a vitrine."}</p>
      {storefront&&<><p>Antes de vender online, confirme as conexões do Mercado Pago e do Melhor Envio (se houver envio), os dados de frete e a disponibilidade do checkout.</p>{!draft.settings?.originPostalCode&&!draft.settings?.allowPickup&&<p role="status">Atenção: falta configurar entrega ou retirada. O cliente não poderá finalizar uma compra até você informar essas opções.</p>}<Link className="ui-button" to="/painel" search={{secao:"loja-frete"}}>Configurar frete e retirada <ArrowRight size={15}/></Link></>}
      <div className="pt-form-grid"><Link className="ui-button" to="/painel" search={{secao:"configuracao"}}><Palette size={20}/><span><strong>Logo, banners e aparência</strong><small>Personalizar vitrine</small></span><ArrowRight size={16}/></Link>
      <Link className="ui-button" to="/painel" search={{secao:"categorias"}}><Tags size={20}/><span><strong>Categorias</strong><small>Organizar a loja</small></span><ArrowRight size={16}/></Link>
      <Link className="ui-button" to="/painel" search={{secao:"produtos"}}><Package size={20}/><span><strong>Produtos</strong><small>Cadastrar itens para vender</small></span><ArrowRight size={16}/></Link></div>
      <Button type="button" variant="secondary" onClick={()=>{setFinished(false);go(0);}}>Revisar configuração</Button>
    </section>:<div className="pt-setup-layout">
      <aside className="ui-card pt-setup-rail" aria-label="Etapas da configuração"><div className="pt-setup-heading"><strong>Etapa {index+1} de {setupSteps.length}</strong><span>{Math.round((index+1)/setupSteps.length*100)}%</span></div>
        <progress className="pt-setup-progress" max={setupSteps.length} value={index+1} aria-label="Progresso da configuração"/>
        <ol className="pt-workspace-list">{setupSteps.map((item,i)=><li key={item.id}><Button className="pt-setup-step" type="button" disabled={i>index||locked} aria-current={i===index?"step":undefined} onClick={()=>go(i)}><span className="ui-badge">{i<index?<Check size={15}/>:i+1}</span>{item.label}</Button></li>)}</ol>
        <p>As informações são salvas ao avançar. Você pode voltar a esta página quando quiser.</p>
      </aside>
      <section className="ui-card pt-setup-main" aria-labelledby="bs-step-title">
        <h2 className="ui-card-title" id="bs-step-title" ref={heading} tabIndex={-1}>{step.label}</h2>
        <form className="pt-workspace-form" id="bs-form" onSubmit={event=>void next(event)}>
          {step.id==="identity"&&<><p>Informe como os clientes identificarão e entrarão em contato com sua empresa.</p>
            <fieldset disabled={locked} className="pt-form-fieldset">
              <label className="pt-form-label">Nome da loja<Input required minLength={2} maxLength={120} value={draft.name} onChange={e=>update({name:e.target.value})} autoComplete="organization"/></label>
              <label className="pt-form-label">Segmento (opcional)<Input maxLength={120} value={draft.segment??""} onChange={e=>update({segment:e.target.value})} placeholder="Ex.: moda, beleza, eletrônicos"/></label>
              <label className="pt-form-label">WhatsApp {storefront?"(opcional)":"(obrigatório)"}<Input required={!storefront} type="tel" maxLength={40} autoComplete="tel" value={draft.whatsapp??""} onChange={e=>update({whatsapp:e.target.value})} placeholder="(62) 99999-9999"/><small>{storefront?"Número de atendimento ao cliente.":"Os pedidos do catálogo serão enviados a este número."}</small></label>
              <label className="pt-form-label">E-mail de contato (opcional)<Input type="email" maxLength={200} value={footer.email??""} onChange={e=>changeFooter({email:e.target.value})} autoComplete="email"/></label>
              <label className="pt-form-label">Endereço comercial (opcional)<Input maxLength={500} value={footer.address??""} onChange={e=>changeFooter({address:e.target.value})} autoComplete="street-address"/></label>
              <label className="pt-form-label">Horário de atendimento (opcional)<Input maxLength={500} value={footer.hours??""} onChange={e=>changeFooter({hours:e.target.value})} placeholder="Ex.: segunda a sexta, 9h às 18h"/></label>
            </fieldset></>}
          {step.id==="payment"&&<>{storefront?<><div className="pt-workspace-actions"><CreditCard size={20}/><p>Conecte sua conta Mercado Pago para receber pagamentos online. Se ainda não tiver a conta autorizada, poderá concluir a conexão depois.</p></div><Link className="ui-button" to="/painel" search={{secao:"loja-integracoes"}}>Gerenciar todas as integrações <ArrowRight size={15}/></Link></>:<><div className="pt-workspace-actions"><CreditCard size={20}/><p>O cliente envia o pedido pelo WhatsApp. O pagamento é combinado diretamente com você, sem cobrança online da Katálu.</p></div><fieldset disabled={locked} className="pt-form-fieldset"><FooterSettingsEditor scope="sales" salesSection="payment" catalogMode value={footer} whatsapp={draft.whatsapp} onChange={value=>update({settings:{...draft.settings,footer:value}})} onWhatsappChange={whatsapp=>update({whatsapp})}/></fieldset></>}</>}
          {step.id==="delivery"&&<>{storefront?<><p>Configure o CEP de origem e as opções de retirada. Peso e dimensões ficam na área de frete dos produtos.</p><fieldset className="pt-form-fieldset" disabled={locked}><label className="pt-form-label">CEP de origem<Input inputMode="numeric" maxLength={8} autoComplete="postal-code" value={draft.settings?.originPostalCode??""} onChange={e=>changeShipping({originPostalCode:e.target.value.replace(/\D/g,"").slice(0,8)})} placeholder="Somente números"/></label><Choice label="Permitir retirada na loja" checked={draft.settings?.allowPickup===true} onChange={e=>changeShipping({allowPickup:e.target.checked})}/></fieldset><div className="pt-workspace-actions"><Truck size={20}/><p>{!draft.settings?.originPostalCode&&!draft.settings?.allowPickup?"Entrega ainda não configurada. Você pode salvar e terminar depois.":"Conecte o Melhor Envio para calcular frete; se vender apenas com retirada, a conexão é opcional."}</p></div></>:<><div className="pt-workspace-actions"><Truck size={20}/><p>Combine a entrega ou retirada com o comprador pelo WhatsApp. Se quiser, informe uma taxa fixa.</p></div><fieldset disabled={locked} className="pt-form-fieldset"><FooterSettingsEditor scope="sales" salesSection="delivery" catalogMode value={footer} whatsapp={draft.whatsapp} onChange={value=>update({settings:{...draft.settings,footer:value}})} onWhatsappChange={whatsapp=>update({whatsapp})}/></fieldset></>}</>}
          {step.id==="review"&&<><p>Confira as informações salvas antes de concluir.</p><dl className="pt-form-grid"><div><dt>Modalidade</dt><dd>{storefront?"Loja virtual":"Catálogo"}</dd></div><div><dt>Nome</dt><dd>{draft.name}</dd></div><div><dt>WhatsApp</dt><dd>{draft.whatsapp||"Não informado"}</dd></div><div><dt>Pagamento</dt><dd>{storefront?"Mercado Pago · verificar integração":"Combinado pelo WhatsApp"}</dd></div><div><dt>Entrega</dt><dd>{storefront?(draft.settings?.originPostalCode?"CEP "+draft.settings.originPostalCode:draft.settings?.allowPickup?"Retirada na loja":"Configuração pendente"):"Combinada pelo WhatsApp"}</dd></div></dl><p>{published?"Ao concluir, os dados serão atualizados na vitrine publicada.":"A configuração não publica sua loja antes de você cadastrar um produto visível."}</p></>}
        </form>
        {storefront&&(step.id==="payment"||step.id==="delivery")&&<div className="pt-stack"><MerchantIntegrations db={db} storeId={catalog.id} provider={step.id==="payment"?"mercadopago":"melhorenvio"}/></div>}
        {message&&<p role="alert" className="ui-field-error">{message}</p>}
        <footer className="pt-workspace-actions">{index>0?<Button type="button" variant="secondary" disabled={locked} onClick={()=>go(index-1)}><ArrowLeft size={17}/> Voltar</Button>:<span/>}
          <Button variant="primary" type="submit" form="bs-form" disabled={locked}>{locked?"Salvando…":step.id==="review"?"Concluir configuração":"Salvar e continuar"}{step.id==="review"?<Check size={17}/>:<ArrowRight size={17}/>}</Button></footer>
      </section>
    </div>}
  </Stack></UiIsland>;
}
