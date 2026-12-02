import { brandAsset, cardPaymentNames, paymentLabels, paymentNames, socialLabels, socialNames, type FooterSettings } from "../../features/storefront/config/footer";

export function FooterSettingsEditor({value,onChange,whatsapp,onWhatsappChange,catalogMode=false}:{catalogMode?:boolean;value?:FooterSettings;onChange:(value:FooterSettings)=>void;whatsapp?:string;onWhatsappChange:(value:string)=>void}){
  const current=value??{};
  const patch=(fields:Partial<FooterSettings>)=>onChange({...current,...fields});
  const payments=current.payments??(catalogMode?[...paymentNames]:[]);
  const pix=payments.includes("pix");
  const card=cardPaymentNames.some(name=>payments.includes(name));
  const togglePix=(enabled:boolean)=>patch({payments:paymentNames.filter(name=>name==="pix"?enabled:payments.includes(name))});
  const toggleCard=(enabled:boolean)=>patch({payments:paymentNames.filter(name=>name==="pix"?pix:enabled)});
  const texts=[["about","Quem somos"],["privacy","Política de privacidade"],["returns","Trocas e devoluções"],["shipping","Frete e entregas"],["measures","Medidas / guia de tamanhos"],["faq","Perguntas frequentes"]] as const;
  const contacts=[["email","E-mail"],["phone","Telefone"],["address","Endereço comercial"],["hours","Horário de atendimento"],["document","CNPJ / identificação da empresa"]] as const;
  return <div className="store-settings-sections">
    <section className="appearance-card">
      <h2>Meios de pagamento</h2>
      <p>Selecione os meios que sua loja aceita. As logos são exibidas automaticamente no rodapé após salvar.</p>
      <label className="store-payment-choice">
        <input type="checkbox" checked={pix} onChange={e=>togglePix(e.target.checked)}/>
        <img src={brandAsset("pix")} alt="" width={50} height={32}/>
        <span><strong>Pix</strong><small>Exibir a marca do Pix</small></span>
      </label>
      <label className="store-payment-choice">
        <input type="checkbox" checked={card} onChange={e=>toggleCard(e.target.checked)}/>
        <span><strong>Cartão</strong><small>Exibir as bandeiras de cartão no rodapé</small></span>
      </label>
      {card&&<><div className="store-config-card-marks">{cardPaymentNames.map(name=><img key={name} src={brandAsset(name)} alt={paymentLabels[name]} title={paymentLabels[name]}/>)}</div>
        {!cardPaymentNames.every(name=>payments.includes(name))&&<button type="button" className="appearance-quiet" onClick={()=>toggleCard(true)}>Exibir todas as bandeiras de cartão</button>}</>}
      {catalogMode&&<label className="store-payment-choice"><input type="checkbox" checked={current.cashPayment===true} onChange={e=>patch({cashPayment:e.target.checked})}/><span><strong>Dinheiro</strong><small>Permitir pagamento em espécie e solicitação de troco</small></span></label>}
      <p className="store-config-note">{catalogMode?"As opções selecionadas aparecem na sacola e no rodapé. O pagamento é combinado com a loja pelo WhatsApp.":"Esta seleção informa os meios aceitos na vitrine. Na loja virtual, os pagamentos disponíveis no checkout dependem da sua integração."}</p>
    </section>
    {catalogMode&&<section className="appearance-card"><h2>Entrega e retirada</h2><p>Escolha como os clientes poderão receber os pedidos.</p>
      <label className="store-payment-choice"><input type="checkbox" checked={current.delivery!==false} onChange={e=>patch({delivery:e.target.checked})}/><span><strong>Entrega</strong><small>Solicitar endereço completo do comprador</small></span></label>
      <label className="store-payment-choice"><input type="checkbox" checked={current.pickup!==false} onChange={e=>patch({pickup:e.target.checked})}/><span><strong>Retirada na loja</strong><small>Não solicitar endereço do comprador</small></span></label>
      {current.pickup!==false&&<label>Endereço de retirada<input maxLength={500} value={current.pickupAddress??""} placeholder={current.address||"Endereço da loja"} onChange={e=>patch({pickupAddress:e.target.value})}/></label>}
      {current.delivery!==false&&<div className="store-delivery-fee">
        <label className="store-payment-choice"><input type="checkbox" checked={current.chargeDelivery===true} onChange={e=>patch({chargeDelivery:e.target.checked})}/><span><strong>Cobrar taxa de entrega</strong><small>Acrescentar uma taxa fixa ao pedido quando o cliente escolher entrega.</small></span></label>
        {current.chargeDelivery&&<label>Valor da taxa (R$)<input type="number" min="0" max="999999.99" step="0.01" inputMode="decimal" value={current.deliveryFeeCents===undefined?"":current.deliveryFeeCents/100} onChange={e=>{const v=e.target.value;const cents=Math.round(Number(v)*100);if(v==="")patch({deliveryFeeCents:undefined});else if(Number.isSafeInteger(cents)&&cents>=0&&cents<=99999999)patch({deliveryFeeCents:cents});}} placeholder="0,00"/></label>}
        <p className="store-config-note">{current.chargeDelivery?"A taxa é somada automaticamente ao total e ao cálculo do troco.":"Entrega sem cobrança de taxa."} Retirada na loja não tem taxa.</p>
      </div>}
    </section>}
    <section className="appearance-card">
      <h2>Redes sociais</h2><p>Informe o link dos perfis que deseja exibir no rodapé. Campos vazios não aparecem.</p>
      <div className="form-grid">{socialNames.map(name=><label key={name}><span className="store-social-field"><img src={brandAsset(name)} alt="" width={20} height={20}/>{socialLabels[name]}</span><input type="url" placeholder="https://" maxLength={500} value={current.social?.[name]??""} onChange={e=>patch({social:{...current.social,[name]:e.target.value}})}/></label>)}</div>
    </section>
    <section className="appearance-card">
      <h2>WhatsApp e contato</h2>
      <p>Um único número para os contatos da vitrine, rodapé e botão flutuante.</p>
      <label>WhatsApp com DDI<input type="tel" placeholder="5562999999999" maxLength={40} value={whatsapp??""} onChange={e=>onWhatsappChange(e.target.value)}/></label>
      <label className="appearance-choice"><input type="checkbox" checked={current.floatingWhatsapp!==false} onChange={e=>patch({floatingWhatsapp:e.target.checked})}/> Exibir botão flutuante do WhatsApp</label>
      <label>Mensagem inicial do WhatsApp<input maxLength={500} value={current.whatsappMessage??""} onChange={e=>patch({whatsappMessage:e.target.value})}/></label>
      <div className="form-grid">{contacts.map(([key,label])=><label key={key}>{label}<input maxLength={key==="email"?200:key==="phone"?60:key==="document"?80:500} value={current[key]??""} onChange={e=>patch({[key]:e.target.value})}/></label>)}</div>
    </section>
    <section className="appearance-card">
      <h2>Rodapé e informações da loja</h2>
      <label>Cor do rodapé<select value={current.style??"auto"} onChange={e=>patch({style:e.target.value as FooterSettings["style"]})}><option value="auto">Combinar com o layout</option><option value="light">Claro</option><option value="dark">Escuro</option></select></label>
      <p>Os selos de segurança da plataforma e a assinatura Feito com Katálu são automáticos em todas as lojas.</p>
      {texts.map(([key,label])=><label key={key}>{label}<textarea rows={3} maxLength={5000} value={current[key]??""} onChange={e=>patch({[key]:e.target.value})}/></label>)}
    </section>
  </div>;
}
