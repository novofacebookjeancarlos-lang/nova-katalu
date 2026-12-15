import { Check, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Info, LoaderCircle, Palette, Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import {MotionSwitch} from "../../ui/vitrina/motion/switch";
import {AnimatedBackground} from "../../ui/vitrina/motion/animated-background";
import {LoadingState} from "../../ui/vitrina/dashboard";
import "./design-system.css";

/** This gallery reads the same CSS tokens rendered by every production module. */
const colors = [
  { label: "Ação primária", token: "blue" },
  { label: "Navegação", token: "rail" },
  { label: "Títulos", token: "ink" },
  { label: "Texto de apoio", token: "muted" },
  { label: "Fundo", token: "canvas" },
  { label: "Linhas", token: "line" },
  { label: "Sucesso", token: "success" },
  { label: "Aviso", token: "warning" },
  { label: "Erro", token: "danger" },
] as const;

export function DesignSystem() {
  const [resolvedColors,setResolvedColors]=useState<Record<string,string>>({});
  useEffect(()=>{
    const scope=document.querySelector('[data-kind="control"][data-admin-appearance="tailadmin"]');
    const style=getComputedStyle(scope??document.documentElement);
    setResolvedColors(Object.fromEntries(colors.map(({token})=>[token,style.getPropertyValue("--vt-"+token).trim()])));
  },[]);
  const [enabled,setEnabled]=useState(true);
  const [segment,setSegment]=useState("Todos");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [status, setStatus] = useState<"neutral" | "success" | "error">("neutral");
  const [text, setText] = useState("");
  const [category, setCategory] = useState("Todos");

  return <div className="design-gallery">
    <header className="design-gallery-intro">
      <div className="design-gallery-emblem"><Palette size={26} aria-hidden="true" /></div>
      <div><p>Biblioteca interna da plataforma</p><h2>Design system Katálu</h2>
        <span>Componentes, tokens, densidade e estados usados nas experiências do lojista, do Control e do catálogo.</span></div>
    </header>
    <section className="design-gallery-panel" aria-labelledby="design-gallery-colors">
      <div className="design-gallery-panel-head"><h3 id="design-gallery-colors">Cores de interface</h3><small>Tokens CSS compartilhados</small></div>
      <div className="design-gallery-swatches">{colors.map(({ label, token }) =>
        <div key={token} className="design-gallery-swatch">
          <span style={{ backgroundColor: `var(--vt-${token})` }} aria-hidden="true" />
          <strong>{label}</strong><small>{resolvedColors[token] || "Token compartilhado"}</small><code>--vt-{token}</code>
        </div>)}</div>
    </section>
    <section className="design-gallery-panel" aria-labelledby="design-gallery-type">
      <div className="design-gallery-panel-head"><h3 id="design-gallery-type">Hierarquia tipográfica</h3><small>Sem serifas no painel</small></div>
      <div className="design-gallery-typography">
        <div><small>Título de página • 30–32 px</small><h2>Painel da sua loja</h2></div>
        <div><small>Título de seção • 20 px</small><h3>Informações do produto</h3></div>
        <div><small>Texto principal • 15 px</small><p>Gerencie informações, pedidos e produtos com clareza e consistência.</p></div>
        <div><small>Texto secundário • 13 px</small><p className="design-gallery-muted">As informações complementares devem ser legíveis e tranquilas.</p></div>
      </div>
    </section>
    <section className="design-gallery-panel" aria-labelledby="design-gallery-actions">
      <div className="design-gallery-panel-head"><h3 id="design-gallery-actions">Ações e interação</h3><small>Min. 44 px • foco visível</small></div>
      <div className="design-gallery-actions">
        <RippleButton type="button" className="design-gallery-primary" onClick={() => setDialogOpen(true)}><Plus size={17} aria-hidden="true" /> Abrir diálogo</RippleButton>
        <RippleButton type="button" className="design-gallery-secondary" onClick={() => setStatus("success")}><Check size={16} aria-hidden="true" /> Confirmar exemplo</RippleButton>
        <button type="button" className="design-gallery-quiet" onClick={() => setStatus("error")}>Exibir estado de erro <ChevronRight size={16} aria-hidden="true" /></button>
        <button type="button" className="design-gallery-primary" disabled><LoaderCircle size={17} aria-hidden="true" /> Salvando…</button>
      </div>
      <div className="design-gallery-state-grid" aria-live="polite">
        <div className="design-gallery-state" data-state="neutral"><Info size={18} aria-hidden="true" /> Informação para o lojista</div>
        <div className="design-gallery-state" data-state="success"><CircleCheck size={18} aria-hidden="true" /> Alteração concluída</div>
        <div className="design-gallery-state" data-state="warning"><CircleHelp size={18} aria-hidden="true" /> Verifique os campos</div>
        <div className="design-gallery-state" data-state="error"><CircleAlert size={18} aria-hidden="true" /> Não foi possível salvar</div>
      </div>
      <p className="design-gallery-demo-message" role="status">{status === "success" ? "Exemplo confirmado — nenhuma informação real foi modificada." :
        status === "error" ? "Exemplo de erro — nenhum dado foi afetado." :
        "Ações desta biblioteca são apenas demonstrativas."}</p>
    </section>
    <section className="design-gallery-panel" aria-labelledby="design-gallery-fields">
      <div className="design-gallery-panel-head"><h3 id="design-gallery-fields">Formulários e filtros</h3><small>Labels persistentes e feedback</small></div>
      <div className="design-gallery-fields">
        <label>Nome da loja<input value={text} onChange={event => setText(event.target.value)} placeholder="Ex.: Ateliê Aurora" maxLength={100}/><small>{text.length} de 100 caracteres</small></label>
        <label>Categoria<select value={category} onChange={event => setCategory(event.target.value)}><option>Todos</option><option>Moda</option><option>Acessórios</option><option>Casa</option></select></label>
        <label>Buscar produtos<div className="design-gallery-search"><Search size={18} aria-hidden="true" /><input type="search" placeholder="Nome ou código" /></div></label>
      </div>
    </section>
    <section className="design-gallery-panel" aria-labelledby="design-gallery-data">
      <div className="design-gallery-panel-head"><h3 id="design-gallery-data">Tabelas e estados vazios</h3><small>Sem dados reais</small></div>
      <div className="design-gallery-demo-table" role="region" aria-label="Tabela demonstrativa de produtos" tabIndex={0}><table><thead><tr><th scope="col">Produto</th><th scope="col">Estoque</th><th scope="col">Situação</th></tr></thead>
        <tbody><tr><th scope="row">Produto de demonstração</th><td>12 unidades</td><td><span className="design-gallery-pill">Ativo</span></td></tr>
        <tr><th scope="row">Outra opção</th><td>0 unidades</td><td><span className="design-gallery-pill" data-state="warning">Esgotado</span></td></tr></tbody>
      </table></div>
      <div className="design-gallery-empty"><Search size={22} aria-hidden="true" /><strong>Nenhum resultado encontrado</strong><p>Altere os filtros ou faça uma nova busca.</p></div>
    </section>
    <section className="design-gallery-panel"><div className="design-gallery-panel-head"><h3>Seleções e carregamento</h3><small>Componentes reais do painel</small></div><div className="design-gallery-interactions"><MotionSwitch checked={enabled} onChange={setEnabled}>Ativar opção de demonstração</MotionSwitch><div className="ctrl-report-segments vitrina-segments" role="group" aria-label="Filtro de exemplo"><AnimatedBackground activeId={segment}>{["Todos","Ativos","Pendentes"].map(id=><button type="button" key={id} data-id={id} aria-pressed={segment===id} onClick={()=>setSegment(id)}>{id}</button>)}</AnimatedBackground></div><LoadingState label="Exemplo de carregamento"/></div></section>
    {dialogOpen && <WorkspaceDrawer title="Diálogo de demonstração" description="Exemplo interativo; nenhuma informação real é modificada." busy={false} onClose={() => setDialogOpen(false)}>
      <p className="design-gallery-dialog-copy">Este componente usa o mesmo comportamento acessível dos diálogos administrativos.</p>
      <footer className="design-gallery-actions"><button className="design-gallery-secondary" type="button" onClick={() => setDialogOpen(false)}>Cancelar</button>
        <button className="design-gallery-primary" type="button" onClick={() => {setStatus("success");setDialogOpen(false);}}>Confirmar</button>
      </footer>
    </WorkspaceDrawer>}
  </div>;
}
