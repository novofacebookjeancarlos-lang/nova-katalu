import {useState} from "react";
import {createRoot} from "react-dom/client";
import { Plus, Package, ShoppingBag, Settings, LayoutDashboard, Store } from "lucide-react";
import {UiIsland,Button,Field,Input,Select,Textarea,Choice,Card,Badge,Notice,Notification,Dialog,Menu,Tabs,Pagination,DataList,PageHeader,SearchField,FilterBar,Stack,Navigation,Skeleton,State,Loading} from "../../src/ui";
import demoCss from "./ui-foundation.css?inline";
import "../../src/styles.css";
const rows=[{id:"1042",client:"Marina Alves",value:"R$ 149,90",state:"Pago"},{id:"1041",client:"Pedro Lima",value:"R$ 89,90",state:"Pendente"},{id:"1040",client:"Ana Souza",value:"R$ 219,00",state:"Pago"}];
function Catalog(){
  const [tab,setTab]=useState("all"),[page,setPage]=useState(1),[dialog,setDialog]=useState<"dialog"|"sheet"|null>(null);
  const [search,setSearch]=useState(""),[filter,setFilter]=useState("all"),[name,setName]=useState(""),[error,setError]=useState(false),[note,setNote]=useState(false);
  const [active,setActive]=useState("Visão geral");
  const shown=rows.filter(r=>(r.client.toLowerCase().includes(search.toLowerCase())||r.id.includes(search))&&(filter==="all"||filter===r.state));
  return <><style>{demoCss}</style><div className="sc-catalog-shell">
    <aside className="sc-catalog-rail pt-nav-shell" aria-label="Navegação de demonstração"><img className="sc-catalog-logo" src="/brand/katalu-horizontal.webp" alt="Katálu"/>
      <Navigation label="Destinos" active={active} onChange={setActive} items={[{id:"Visão geral",label:"Início",icon:<LayoutDashboard aria-hidden="true"/>},{id:"Produtos",label:"Produtos",icon:<Package aria-hidden="true"/>},{id:"Pedidos",label:"Pedidos",icon:<ShoppingBag aria-hidden="true"/>},{id:"Loja",label:"Loja",icon:<Store aria-hidden="true"/>},{id:"Configurações",label:"Mais",icon:<Settings aria-hidden="true"/>}]}/>
    </aside>
    <main className="sc-catalog-main">
      <header className="sc-catalog-brand"><img className="sc-catalog-logo" src="/brand/katalu-horizontal.webp" alt="Katálu"/><Badge tone="info">Ambiente interno</Badge></header>
      <PageHeader title={active} description="Biblioteca de componentes · Dados demonstrativos" action={<Button variant="primary" onClick={()=>setDialog("dialog")}><Plus aria-hidden="true"/>Novo produto</Button>}/>
      <Notification>{note&&<Notice title="Demonstração concluída" tone="success">Nenhuma informação foi enviada ao servidor.</Notice>}</Notification>
      <div className="sc-catalog-metrics"><Card title="Pedidos" density="compact"><strong className="pt-stat-value">128</strong><Badge tone="success">12 novos</Badge></Card><Card title="Vendas" density="compact"><strong className="pt-stat-value">R$ 8.420</strong><Badge tone="info">Mês</Badge></Card><Card title="Produtos" density="compact"><strong className="pt-stat-value">246</strong><Badge>Ativos</Badge></Card></div>
      <Card title="Pedidos recentes" description="Lista responsiva e ações secundárias">
        <FilterBar><SearchField label="Buscar pedidos" placeholder="Nome ou pedido" value={search} onChange={e=>setSearch(e.currentTarget.value)}/><Field label="Status"><Select value={filter} onChange={e=>setFilter(e.currentTarget.value)}><option value="all">Todos</option><option>Pago</option><option>Pendente</option></Select></Field></FilterBar>
        {shown.length?<DataList caption="Pedidos recentes" rows={shown} rowKey={r=>r.id} columns={[{key:"id",label:"Pedido",render:r=>"#"+r.id},{key:"client",label:"Cliente",render:r=>r.client},{key:"value",label:"Valor",render:r=>r.value},{key:"state",label:"Status",render:r=><Badge tone={r.state==="Pago"?"success":"warning"}>{r.state}</Badge>}]}/>:<State kind="empty" title="Nenhum pedido encontrado" description="Altere a busca ou os filtros." action={<Button onClick={()=>{setSearch("");setFilter("all");}}>Limpar filtros</Button>}/>}
        <Pagination page={page} total={4} onChange={setPage}/>
      </Card>
      <div className="sc-catalog-columns">
      <Card title="Campos e controles"><Field label="Nome" hint="Nome visível para o cliente" error={error?"Informe o nome.":undefined}><Input value={name} placeholder="Ex.: Camiseta" onChange={e=>{setName(e.currentTarget.value);setError(false);}}/></Field>
        <Field label="Quantidade"><Input inputMode="numeric" placeholder="0"/></Field><Field label="Categoria"><Select defaultValue="Moda"><option>Moda</option><option>Calçados</option></Select></Field>
        <Field label="Descrição"><Textarea placeholder="Descreva o produto"/></Field><Choice label="Disponível para venda" defaultChecked/><Choice label="Retirada" kind="radio" name="fulfill" defaultChecked/><Choice label="Entrega" kind="radio" name="fulfill"/><Choice label="Publicação ativa" kind="switch" defaultChecked/>
        <Button onClick={()=>{setError(!name.trim());if(name.trim())setNote(true);}}>Validar demonstração</Button>
      </Card>
      <Card title="Estados e navegação"><Tabs label="Estado de demonstração" value={tab} onChange={setTab} items={[{id:"all",label:"Padrão",content:<Notice title="Tudo pronto" tone="success">Informação confirmada na demonstração.</Notice>},{id:"loading",label:"Carregando",content:<Skeleton/>},{id:"empty",label:"Vazio",content:<State kind="empty" title="Sem produtos" description="Cadastre seu primeiro produto."/>},{id:"error",label:"Erro",content:<State kind="error" title="Não foi possível carregar" description="Tente novamente." action={<Button onClick={()=>setTab("all")}>Tentar novamente</Button>}/>}]} />
      <Notice title="Atenção" tone="warning">Revise as informações antes de salvar.</Notice><Notice title="Informação" tone="info">Este catálogo não usa dados reais.</Notice><Notice title="Falha" tone="danger">Não foi possível concluir a demonstração.</Notice>
      <Button busy>Processando</Button><Button variant="danger" onClick={()=>setDialog("sheet")}>Excluir demonstração</Button><Menu label="Mais ações"><Button onClick={()=>setDialog("sheet")}>Abrir opções</Button></Menu><Loading/>
      </Card></div>
      <Dialog title={dialog==="sheet"?"Confirmar ação":"Novo produto"} open={dialog!==null} variant={dialog??"dialog"} onClose={()=>setDialog(null)}>
        <p>Ambiente interno. Nenhum dado real será modificado.</p><Button onClick={()=>setDialog(null)}>Cancelar</Button>
      </Dialog>
    </main>
  </div></>;
}
createRoot(document.getElementById("root")!).render(<UiIsland><Catalog/></UiIsland>);
