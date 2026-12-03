import { money } from "../../lib/brand";
import { catalogMonthlyCents } from "../platform-subscription/catalog-price";
import * as Dialog from "@radix-ui/react-dialog";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { useEffect, useState } from "react";
import { isIsolatedPlanPreview } from "../platform-subscription/personalized-pricing/preview-state";
import { PlanBuilderCard, personalizedPreviewEnabled } from "../platform-subscription/personalized-pricing";
import { ArrowRight, Check, ChevronDown, Plus, X } from "lucide-react";

const signup = "/acesso?modo=cadastro";
const rows = [
  ["Vitrine personalizada", "Incluída", "Incluída"],
  ["Produtos e categorias", "Incluídos", "Incluídos"],
  ["Como o cliente pede", "Sacola e WhatsApp", "Checkout online, conforme disponibilidade"],
  ["Fotos e variações", "Incluídas", "Incluídas"],
  ["Acompanhamento no painel", "Incluído", "Incluído"],
  ["Configuração de pagamento e entrega", "Combinados com o cliente", "Conforme disponibilidade"],
];
const questions = [
  ["Como publico minha loja?", "Crie sua conta, configure sua vitrine e conclua as etapas disponíveis no painel."],
  ["Posso alterar o visual depois?", "Sim. No painel você pode mudar cores, layout e imagens da sua loja e publicar as alterações."],
  ["Posso receber pedidos pelo WhatsApp?", "Sim. No catálogo, o cliente monta a sacola e encaminha o pedido para o WhatsApp da loja."],
  ["Onde posso ver as opções de layout?", "Abra uma das cinco lojas de demonstração ou use a prévia na tela de Aparência do painel."],
  ["Posso cadastrar produtos com variações?", "Sim. Você pode organizar fotos, opções e preço por produto e variação."],
];

export function Plans() {
  const [expanded, setExpanded] = useState(false);
  const [isolatedPreview, setIsolatedPreview] = useState(false);
  const [commercial,setCommercial]=useState(false),[trial,setTrial]=useState(false);
  useEffect(()=>{const c=new AbortController();fetch("/api/billing/account?plans=1",{signal:c.signal}).then(r=>r.ok?r.json():null).then(x=>{setCommercial(x?.personalized===true);setTrial(x?.trialAvailable===true);}).catch(()=>{});return()=>c.abort();},[]);
  useEffect(() => { setIsolatedPreview(isIsolatedPlanPreview(window.location.search)); }, []);
  const [guide,setGuide]=useState(false);
  return <section className="kl-plan-band" id="planos"><div className="kl-container kl-section kl-plans" data-builder={personalizedPreviewEnabled||commercial||isolatedPreview?true:undefined}>
    <div className="kl-section-intro" data-reveal><h2>Escolha como quer vender.</h2><p>Compare o catálogo com pedidos pelo WhatsApp e a modalidade de loja virtual.</p></div>
    {personalizedPreviewEnabled||commercial ? <>{trial&&<p>30 dias grátis para novos clientes. Sem pagamento inicial.</p>}<PlanBuilderCard continueHref={signup}/></> : isolatedPreview ? <PlanBuilderCard/> : <>
    <div className="kl-table-wrap" data-reveal>
      <table>
        <caption className="sr-only">Comparação entre catálogo público e loja virtual</caption>
        <thead><tr><th scope="col">Recursos</th><th scope="col">Catálogo público · {money(catalogMonthlyCents)}/mês</th><th scope="col">Loja virtual</th></tr></thead>
        <tbody>{rows.slice(0, 3).map(([label, ...cells]) => <PlanRow key={label} label={label} cells={cells} />)}</tbody>
        <tbody id="plan-details" hidden={!expanded}>
          {rows.slice(3).map(([label, ...cells]) => <PlanRow key={label} label={label} cells={cells} />)}
        </tbody>
      </table>
    </div>
    <div className="kl-plan-actions">
      <button className="kl-expand" type="button" aria-expanded={expanded} aria-controls="plan-details"
        onClick={() => setExpanded(!expanded)}>{expanded ? "Recolher comparativo" : "Ver comparativo completo"} <ChevronDown size={18} aria-hidden="true" /></button>
      <Dialog.Root open={guide} onOpenChange={setGuide}><Dialog.Trigger asChild><RippleButton className="kl-expand" type="button" rippleColor="#245edb">Qual opção escolher?</RippleButton></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="kl-guide-overlay"/><Dialog.Content className="kl-guide"><div className="kl-guide-content"><div className="kl-guide-head"><Dialog.Title>Como você quer vender?</Dialog.Title><Dialog.Close asChild><button type="button" aria-label="Fechar guia"><X size={20} aria-hidden="true"/></button></Dialog.Close></div><Dialog.Description>Escolha a modalidade que combina com a operação da sua loja.</Dialog.Description><div className="kl-guide-choice"><h3>Receber pedidos pelo WhatsApp</h3><p>Escolha o catálogo para compartilhar o link da sua vitrine e combinar pagamento e entrega com o cliente.</p></div><div className="kl-guide-choice"><h3>Vender com checkout online</h3><p>A opção de loja virtual é voltada a quem precisa receber pedidos por checkout. Consulte a disponibilidade no painel.</p></div><a className="kl-button kl-button-dark" href={signup}>Criar conta <ArrowRight size={17} aria-hidden="true"/></a></div></Dialog.Content></Dialog.Portal></Dialog.Root>
    </div>
    </>}
  </div></section>;
}

function PlanRow({ label, cells }: { label: string; cells: string[] }) {
  return <tr><th scope="row">{label}</th>{cells.map((text, i) => <td key={i}>
    {text.startsWith("Incluíd") && <Check size={15} aria-hidden="true" />}{text}
  </td>)}</tr>;
}

export function CommercialSections() {
  const [more, setMore] = useState(false);
  return <>
    <section className="kl-container kl-section kl-faq" id="perguntas">
      <div className="kl-section-intro"><h2>Perguntas frequentes</h2></div>
      <div>
        {questions.map(([question, answer], i) => <details key={question} hidden={i > 2 && !more}>
          <summary>{question}<Plus aria-hidden="true" size={19} /></summary><p>{answer}</p>
        </details>)}
        <button className="kl-expand" type="button" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Mostrar menos perguntas" : "Ver mais perguntas"} <ChevronDown size={18} aria-hidden="true" /></button>
      </div>
    </section>
    <section className="kl-container kl-ending">
      <h2>Coloque sua loja no ar.</h2>
      <a className="kl-button kl-button-mint" href={signup}>Criar minha loja <ArrowRight aria-hidden="true" size={19} /></a>
    </section>
  </>;
}
