import { Card, Choice, Input, Select, Textarea, Field, Button, Stack } from "../../ui";
import { CreditCard, Truck, Share2, MessageCircle, FileText } from "lucide-react";

import { brandAsset, validTikTok, cardPaymentNames, paymentLabels, paymentNames, socialLabels, socialNames, type FooterSettings } from "../../features/storefront/config/footer";

export function FooterSettingsEditor({value,onChange,whatsapp,onWhatsappChange,catalogMode=false,scope="all",salesSection="all"}:{scope?:"all"|"general"|"sales";salesSection?:"all"|"payment"|"delivery";catalogMode?:boolean;value?:FooterSettings;onChange:(value:FooterSettings)=>void;whatsapp?:string;onWhatsappChange:(value:string)=>void}){

  const current=value??{};
  const patch=(fields:Partial<FooterSettings>)=>onChange({...current,...fields});
  const payments=current.payments??(catalogMode?[...paymentNames]:[]);
  const pix=payments.includes("pix");
  const card=cardPaymentNames.some(name=>payments.includes(name));
  const togglePix=(enabled:boolean)=>patch({payments:paymentNames.filter(name=>name==="pix"?enabled:payments.includes(name))});
  const toggleCard=(enabled:boolean)=>patch({payments:paymentNames.filter(name=>name==="pix"?pix:enabled)});
  const texts=[["about","Quem somos"],["privacy","Política de privacidade"],["returns","Trocas e devoluções"],["shipping","Frete e entregas"],["measures","Medidas / guia de tamanhos"],["faq","Perguntas frequentes"]] as const;
  const contacts=[["email","E-mail"],["phone","Telefone"],["address","Endereço comercial"],["hours","Horário de atendimento"],["document","CNPJ / identificação da empresa"]] as const;
  return <div className={scope==="sales"&&salesSection!=="all"?"pt-stack":"pt-form-grid"}>
    {scope!=="general"&&salesSection!=="delivery"&&<Card>
      <h2 className="ui-card-title"><CreditCard aria-hidden="true"/> Meios de pagamento</h2>
      <p className="ui-muted">Selecione os meios aceitos pela sua loja. As marcas aparecem no rodapé após salvar.</p>
      <div className="pt-payment-options">
        <div className="pt-payment-option">
          <Choice kind="switch" checked={pix} onChange={e=>togglePix(e.target.checked)} label={<><span><strong>Pix</strong><small>Exibir a marca do Pix</small></span><img className="pt-payment-logo" src={brandAsset("pix")} alt="" width={64} height={36}/></>}/>
        </div>
        <div className="pt-payment-option">
          <Choice kind="switch" checked={card} onChange={e=>toggleCard(e.target.checked)} label={<span><strong>Cartão</strong><small>Exibir as bandeiras de cartão no rodapé</small></span>}/>
          {card&&<div className="pt-payment-details">
            <div className="pt-payment-logos" role="group" aria-label="Bandeiras de cartão">{cardPaymentNames.map(name=><span className="pt-payment-brand" key={name}><img className="pt-payment-logo" src={brandAsset(name)} alt={paymentLabels[name]} title={paymentLabels[name]} width={64} height={36}/></span>)}</div>
            {!cardPaymentNames.every(name=>payments.includes(name))&&<Button type="button" onClick={()=>toggleCard(true)}>Exibir todas as bandeiras de cartão</Button>}
          </div>}
        </div>
        {catalogMode&&<div className="pt-payment-option"><Choice kind="switch" checked={current.cashPayment===true} onChange={e=>patch({cashPayment:e.target.checked})} label={<span><strong>Dinheiro</strong><small>Permitir pagamento em espécie e solicitação de troco</small></span>}/></div>}
      </div>
      <p className="ui-muted">{catalogMode?"As opções selecionadas aparecem na sacola e no rodapé. O pagamento é combinado com a loja pelo WhatsApp.":"Esta seleção informa os meios aceitos na vitrine. Na loja virtual, os pagamentos disponíveis no checkout dependem da sua integração."}</p>
    </Card>}
    {scope!=="general"&&catalogMode&&salesSection!=="payment"&&<Card><h2 className="ui-card-title"><Truck aria-hidden="true"/> Entrega e retirada</h2><p>Escolha como os clientes poderão receber os pedidos.</p>
      <Choice kind="switch" checked={current.delivery!==false} onChange={e=>{const enabled=e.target.checked;patch({delivery:enabled});}} label={<><span><strong>Entrega</strong><small>Solicitar endereço completo do comprador</small></span></>}/>
      <Choice kind="switch" checked={current.pickup!==false} onChange={e=>{const enabled=e.target.checked;patch({pickup:enabled});}} label={<><span><strong>Retirada na loja</strong><small>Não solicitar endereço do comprador</small></span></>}/>
      {current.pickup!==false&&<label className="pt-form-label">Endereço de retirada<Input maxLength={500} value={current.pickupAddress??""} placeholder={current.address||"Endereço da loja"} onChange={e=>patch({pickupAddress:e.target.value})}/></label>}
      {current.delivery!==false&&<Stack>
        <Choice kind="switch" checked={current.chargeDelivery===true} onChange={e=>{const enabled=e.target.checked;patch({chargeDelivery:enabled});}} label={<><span><strong>Cobrar taxa de entrega</strong><small>Acrescentar uma taxa fixa ao pedido quando o cliente escolher entrega.</small></span></>}/>
        {current.chargeDelivery&&<label className="pt-form-label">Valor da taxa (R$)<Input type="number" min="0" max="999999.99" step="0.01" inputMode="decimal" value={current.deliveryFeeCents===undefined?"":current.deliveryFeeCents/100} onChange={e=>{const v=e.target.value;const cents=Math.round(Number(v)*100);if(v==="")patch({deliveryFeeCents:undefined});else if(Number.isSafeInteger(cents)&&cents>=0&&cents<=99999999)patch({deliveryFeeCents:cents});}} placeholder="0,00"/></label>}
        <p className="ui-muted">{current.chargeDelivery?"A taxa é somada automaticamente ao total e ao cálculo do troco.":"Entrega sem cobrança de taxa."} Retirada na loja não tem taxa.</p>
      </Stack>}
    </Card>}
    {scope!=="sales"&&<><Card>
      <h2 className="ui-card-title"><Share2 aria-hidden="true"/> Redes sociais</h2><p>Informe o link dos perfis que deseja exibir no rodapé. Campos vazios não aparecem.</p>
      <div className="pt-form-grid">{socialNames.map(name=><label className="pt-form-label" key={name}><span className="pt-workspace-actions"><img src={brandAsset(name)} alt="" width={20} height={20}/>{socialLabels[name]}</span><Input type="url" placeholder="https://" maxLength={500} aria-invalid={name==="tiktok"&&!validTikTok(current.social?.[name])} value={current.social?.[name]??""} onChange={e=>patch({social:{...current.social,[name]:e.target.value}})}/>{name==="tiktok"&&!validTikTok(current.social?.[name])&&<small role="alert">Use um link https://www.tiktok.com/@perfil ou deixe em branco.</small>}</label>)}</div>
    </Card>
    <Card>
      <h2 className="ui-card-title"><MessageCircle aria-hidden="true"/> WhatsApp e contato</h2>
      <p>Um único número para os contatos da vitrine, rodapé e botão flutuante.</p>
      <label className="pt-form-label">WhatsApp com DDI<Input type="tel" placeholder="5562999999999" maxLength={40} value={whatsapp??""} onChange={e=>onWhatsappChange(e.target.value)}/></label>
      <Choice kind="switch" checked={current.floatingWhatsapp!==false} onChange={e=>{const enabled=e.target.checked;patch({floatingWhatsapp:enabled});}} label={<><span><strong>Botão flutuante</strong><small>Exibir o WhatsApp na vitrine</small></span></>}/>
      <label className="pt-form-label">Mensagem inicial do WhatsApp<Input maxLength={500} value={current.whatsappMessage??""} onChange={e=>patch({whatsappMessage:e.target.value})}/></label>
      <div className="pt-form-grid">{contacts.map(([key,label])=><label className="pt-form-label" key={key}>{label}<Input maxLength={key==="email"?200:key==="phone"?60:key==="document"?80:500} value={current[key]??""} onChange={e=>patch({[key]:e.target.value})}/></label>)}</div>
    </Card>
    <Card>
      <h2 className="ui-card-title"><FileText aria-hidden="true"/> Rodapé e informações da loja</h2>
      <label className="pt-form-label">Cor do rodapé<Select value={current.style === "dark" ? "dark" : "light"} onChange={e=>patch({style:e.target.value === "dark" ? "dark" : "light"})}><option value="light">Branco</option><option value="dark">Preto</option></Select></label>
      <p>Os selos de segurança da plataforma e a assinatura Feito com Katálu são automáticos em todas as lojas.</p>
      <div className="pt-form-grid">{texts.map(([key,label])=><label className="pt-form-label" key={key}>{label}<Textarea rows={3} maxLength={5000} value={current[key]??""} onChange={e=>patch({[key]:e.target.value})}/></label>)}</div>
    </Card></>}
  </div>;
}
