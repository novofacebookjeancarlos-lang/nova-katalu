import { useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, Plus, X } from "lucide-react";

const signup = "/acesso?modo=cadastro";
const steps = [
  ["Crie sua conta", "Escolha como você quer vender."],
  ["Monte a vitrine", "Adicione produtos e personalize a aparência."],
  ["Compartilhe o link", "Divulgue o catálogo e acompanhe os pedidos no painel."],
];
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

function Plans() {
  const [expanded, setExpanded] = useState(false);
  const guide = useRef<HTMLDialogElement>(null);
  return <section className="kl-container kl-section kl-plans" id="planos">
    <div className="kl-section-intro" data-reveal><h2>Escolha como quer vender.</h2></div>
    <div className="kl-table-wrap" data-reveal>
      <table>
        <caption className="sr-only">Comparação entre catálogo público e loja virtual</caption>
        <thead><tr><th scope="col">Recursos</th><th scope="col">Catálogo público</th><th scope="col">Loja virtual</th></tr></thead>
        <tbody>{rows.slice(0, 3).map(([label, ...cells]) => <PlanRow key={label} label={label} cells={cells} />)}</tbody>
        <tbody id="plan-details" hidden={!expanded}>
          {rows.slice(3).map(([label, ...cells]) => <PlanRow key={label} label={label} cells={cells} />)}
        </tbody>
      </table>
    </div>
    <div className="kl-plan-actions">
      <button className="kl-expand" type="button" aria-expanded={expanded} aria-controls="plan-details"
        onClick={() => setExpanded(!expanded)}>{expanded ? "Recolher comparativo" : "Ver comparativo completo"} <ChevronDown size={18} aria-hidden="true" /></button>
      <button className="kl-expand" type="button" onClick={() => guide.current?.showModal()}>Qual opção escolher?</button>
    </div>
    <dialog ref={guide} className="kl-guide" aria-labelledby="kl-guide-title" onClick={event => {
      if (event.target === event.currentTarget) guide.current?.close();
    }}>
      <div className="kl-guide-content">
        <div className="kl-guide-head"><h2 id="kl-guide-title">Como você quer vender?</h2>
          <button type="button" aria-label="Fechar guia" onClick={() => guide.current?.close()}><X size={20} aria-hidden="true" /></button>
        </div>
        <h3>Receber pedidos pelo WhatsApp</h3>
        <p>Escolha o catálogo para compartilhar o link da sua vitrine e combinar pagamento e entrega com o cliente.</p>
        <h3>Vender com checkout online</h3>
        <p>A opção de loja virtual é voltada a quem precisa receber pedidos por checkout. Consulte a disponibilidade no painel.</p>
        <a className="kl-button kl-button-dark" href={signup}>Criar conta <ArrowRight size={17} aria-hidden="true" /></a>
      </div>
    </dialog>
  </section>;
}

function PlanRow({ label, cells }: { label: string; cells: string[] }) {
  return <tr><th scope="row">{label}</th>{cells.map((text, i) => <td key={i}>
    {text.startsWith("Incluíd") && <Check size={15} aria-hidden="true" />}{text}
  </td>)}</tr>;
}

export function CommercialSections() {
  const [more, setMore] = useState(false);
  return <>
    <section className="kl-container kl-section" id="como-funciona">
      <div className="kl-section-intro" data-reveal><h2>Do cadastro ao link da sua loja.</h2></div>
      <ol className="kl-steps" data-reveal>{steps.map(([title, text], i) => <li key={title}><span aria-hidden="true">{i + 1}</span>
        <h3>{title}</h3><p>{text}</p></li>)}</ol>
    </section>
    <Plans />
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
