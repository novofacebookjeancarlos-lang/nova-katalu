import { brandAsset, paymentLabels, paymentNames, socialLabels, socialNames, type FooterSettings } from "../../features/storefront/config/footer";

export function FooterSettingsEditor({value,onChange}:{value?:FooterSettings;onChange:(value:FooterSettings)=>void}){
  const current=value??{};
  const patch=(fields:Partial<FooterSettings>)=>onChange({...current,...fields});
  const texts=[["about","Quem somos"],["privacy","Política de privacidade"],["returns","Trocas e devoluções"],["shipping","Frete e entregas"],["measures","Medidas / guia de tamanhos"],["faq","Perguntas frequentes"]] as const;
  const contacts=[["email","E-mail"],["phone","Telefone"],["address","Endereço comercial"],["hours","Horário de atendimento"],["document","CNPJ / identificação da empresa"]] as const;
  return <section className="appearance-card">
    <h2>Rodapé, contato e políticas</h2>
    <p>Os dados preenchidos aparecem na vitrine após publicar. Deixe em branco o que não deseja exibir.</p>
    <label>Cor do rodapé<select value={current.style??"auto"} onChange={e=>patch({style:e.target.value as FooterSettings["style"]})}><option value="auto">Combinar com o layout</option><option value="light">Claro</option><option value="dark">Escuro</option></select></label>
    <label className="appearance-choice"><input type="checkbox" checked={current.floatingWhatsapp!==false} onChange={e=>patch({floatingWhatsapp:e.target.checked})}/> Botão flutuante do WhatsApp (usa o número em Dados da loja)</label>
    <label>Mensagem inicial do WhatsApp<input maxLength={500} value={current.whatsappMessage??""} onChange={e=>patch({whatsappMessage:e.target.value})}/></label>
    <label className="appearance-choice"><input type="checkbox" checked={current.showSecurity!==false} onChange={e=>patch({showSecurity:e.target.checked})}/> Mostrar informações de segurança</label>
    <h3>Redes sociais</h3><div className="form-grid">{socialNames.map(name=><label key={name}>{socialLabels[name]}<input type="url" placeholder="https://" maxLength={500} value={current.social?.[name]??""} onChange={e=>patch({social:{...current.social,[name]:e.target.value}})}/></label>)}</div>
    <h3>Formas de pagamento aceitas</h3><p>Marque apenas as bandeiras e meios que realmente aceita. A seleção altera a exibição do rodapé, não a configuração do provedor de pagamento.</p>
    <div className="footer-payment-options">{paymentNames.map(name=><label className="appearance-choice" key={name}><input type="checkbox" checked={current.payments?.includes(name)??false} onChange={e=>patch({payments:e.target.checked?[...new Set([...(current.payments??[]),name])]:current.payments?.filter(item=>item!==name)??[]})}/><img src={brandAsset(name)} alt="" width={43} height={28}/>{paymentLabels[name]}</label>)}</div>
    <h3>Contato comercial</h3><div className="form-grid">{contacts.map(([key,label])=><label key={key}>{label}<input maxLength={key==="email"?200:key==="phone"?60:key==="document"?80:500} value={current[key]??""} onChange={e=>patch({[key]:e.target.value})}/></label>)}</div>
    <h3>Informações e políticas da loja</h3>{texts.map(([key,label])=><label key={key}>{label}<textarea rows={3} maxLength={5000} value={current[key]??""} onChange={e=>patch({[key]:e.target.value})}/></label>)}
  </section>;
}
