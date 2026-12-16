import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, RotateCcw, Trash2, Undo2, Redo2 } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "../../ui";
import { ActionMenu } from "../../ui/patterns/layout";
import type { Theme } from "../../lib/catalog";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import { typePairs } from "../../features/storefront/config/identity";
import { themeNames } from "../../features/storefront/config/defaults";
import { availableHomeKinds, blockNames, coreKinds, defaultHomeBlocks, maxHomeBlocks, savedHomeBlocks, visualAreaNames, colorPattern, type CatalogBuilder, type HomeBlock, type HomeKind, type BuilderDevice, type VisualProperties } from "../../features/storefront/config/builder";
import type { SectionId,LayoutSettings } from "../../features/storefront/config/layout-settings";
import { visualAreas, visualControls } from "../../features/storefront/config/builder-visuals";

const numberFields=[["padding","Espaço em cima e embaixo",0,80],["radius","Formato dos cantos",0,40],["gap","Distância entre itens",0,48],["fontSize","Tamanho das letras",12,64],["columns","Produtos por linha",1,5]] as const;
const presets={padding:[["Sem espaço",0],["Pequeno",12],["Médio",24],["Grande",48]],radius:[["Reto",0],["Leve",8],["Redondo",20],["Bem redondo",40]],gap:[["Juntos",0],["Perto",8],["Médio",16],["Separados",32]],fontSize:[["Pequenas",14],["Médias",18],["Grandes",24],["Bem grandes",32]],columns:[["1",1],["2",2],["3",3],["4",4],["5",5]]} as const;
type Snapshot=Pick<LayoutSettings,"builder"|"sections">;
function VisualChoice({label,kind,value,commit}:{label:string;kind:keyof typeof presets;value:number|undefined;commit:(value:number|undefined)=>void}){
 const options=presets[kind] as readonly (readonly [string,number])[];
 const values=options.map(item=>item[1]);
 return <Field label={label}><Select value={value===undefined?"":String(value)} onChange={event=>commit(event.target.value===""?undefined:Number(event.target.value))}>
   <option value="">Padrão da loja</option>{value!==undefined&&!values.includes(value)&&<option value={value}>Personalizado</option>}{options.map(([name,n])=><option key={n} value={n}>{name}</option>)}
 </Select></Field>;
}
export function CatalogBuilderEditor({theme,updateLayout,selectedElement,onElementChange,previewDevice,onPreviewDeviceChange,tab,onTabChange}:{theme:Theme;updateLayout:UpdateLayoutSettings;selectedElement:string;onElementChange:(area:string)=>void;previewDevice:BuilderDevice;onPreviewDeviceChange:(device:BuilderDevice)=>void;tab:"home"|"style";onTabChange:(tab:"home"|"style")=>void}){
 const id=theme.layoutId;
 const builder=theme.settingsByLayout?.[id]?.builder??{};
 const home=savedHomeBlocks(theme)??defaultHomeBlocks(theme);
 const area=selectedElement,setArea=onElementChange,device=previewDevice,setDevice=onPreviewDeviceChange;
 const [past,setPast]=useState<Snapshot[]>([]),[future,setFuture]=useState<Snapshot[]>([]);
 const [adding,setAdding]=useState<HomeKind>("text");
 const [status,setStatus]=useState("");
 const areas=visualAreas(id);
 const customAreas=home.filter(block=>block.kind==="text");
 const selectedArea=areas.includes(area)||customAreas.some(block=>block.id===area)?area:areas[0]!;
 const properties=builder.styles?.[selectedArea]?.[device]??{};
 const controls=visualControls(id,selectedArea);
 const block=home.find(item=>item.id===selectedArea);
 const allowed=availableHomeKinds(id).filter(kind=>kind==="text"||!home.some(item=>item.kind===kind));
 function snapshot():Snapshot{return {builder:theme.settingsByLayout?.[id]?.builder,sections:theme.settingsByLayout?.[id]?.sections};}
 function apply(patch:Snapshot){const previous=snapshot();if(JSON.stringify({...previous,...patch})===JSON.stringify(previous))return;setPast(old=>[...old.slice(-39),previous]);setFuture([]);updateLayout(id,patch);}
 function undo(){const previous=past.at(-1);if(!previous)return;setFuture(old=>[snapshot(),...old]);setPast(old=>old.slice(0,-1));updateLayout(id,previous);}
 function redo(){const next=future[0];if(!next)return;setPast(old=>[...old,snapshot()]);setFuture(old=>old.slice(1));updateLayout(id,next);}
 function save(next:CatalogBuilder){apply({builder:next});}
 function saveHome(next:HomeBlock[]){
   const sections=next.flatMap(item=>(coreKinds as readonly string[]).includes(item.kind)?[item.kind as SectionId]:[]);
   apply({builder:{...builder,home:next},sections});
 }
 function move(index:number,offset:number){
   const next=[...home],to=index+offset;
   if(to<0||to>=next.length)return;
   [next[index],next[to]]=[next[to]!,next[index]!];saveHome(next);setStatus("Ordem atualizada.");
 }
 function add(kind:HomeKind){
   if(home.length>=maxHomeBlocks||!allowed.includes(kind))return;
   const item:HomeBlock=kind==="text"?{id:"text-"+crypto.randomUUID(),kind,title:"Nova seção",text:"Escreva o conteúdo desta seção."}:{id:kind,kind};
   saveHome([...home,item]);setArea(item.id);setStatus("Seção adicionada.");
 }
 function duplicate(item:HomeBlock){
   if(item.kind!=="text"||home.length>=maxHomeBlocks)return;
   const copy={...item,id:"text-"+crypto.randomUUID()};
   const next=[...home];next.splice(home.indexOf(item)+1,0,copy);
   const styles={...builder.styles};
   if(styles[item.id])styles[copy.id]={...styles[item.id]};
   apply({builder:{...builder,home:next,styles},sections:next.flatMap(item=>(coreKinds as readonly string[]).includes(item.kind)?[item.kind as SectionId]:[])});
   setArea(copy.id);
 }
 function remove(item:HomeBlock){
   const next=home.filter(x=>x.id!==item.id);
   const styles={...builder.styles};
   if(item.kind==="text")delete styles[item.id];
   apply({builder:{...builder,home:next,styles},sections:next.flatMap(x=>(coreKinds as readonly string[]).includes(x.kind)?[x.kind as SectionId]:[])});
   if(selectedArea===item.id)setArea("header");setStatus("Seção removida da página inicial.");
 }
 function editBlock(patch:Partial<HomeBlock>){if(block)saveHome(home.map(item=>item.id===block.id?{...item,...patch}:item));}
 function editStyle<K extends keyof VisualProperties>(key:K,value:VisualProperties[K]|undefined){
   if(properties[key]===value)return;const next={...properties};if(value===undefined)delete next[key];else next[key]=value;
   save({...builder,styles:{...builder.styles,[selectedArea]:{...builder.styles?.[selectedArea],[device]:next}}});
 }
 function resetDevice(){
   const styles={...builder.styles},next={...styles[selectedArea]};delete next[device];
   if(Object.keys(next).length)styles[selectedArea]=next;else delete styles[selectedArea];
   save({...builder,styles});
 }
 return <div className="pt-editor-stack pt-builder">
   <div className="pt-editor-device-group" role="group" aria-label="O que deseja editar">{([["home","Organizar página"],["style","Mudar aparência"]] as const).map(([value,label])=><Button key={value} className="pt-editor-device" aria-pressed={tab===value} onClick={()=>onTabChange(value)}>{label}</Button>)}</div>
   <div hidden={tab!=="home"} className="pt-editor-stack"><Card title={"Página inicial · "+themeNames[id]} description="Escolha as partes da sua página e a ordem em que aparecem.">
     <div className="pt-workspace-actions"><Button type="button" disabled={!past.length} onClick={undo}><Undo2 size={16}/>Desfazer</Button><Button type="button" disabled={!future.length} onClick={redo}><Redo2 size={16}/>Refazer</Button></div>
     <p className="ui-muted">Use as setas para mudar a ordem. Toque no nome para editar.</p>
     <ol className="pt-editor-list">{home.map((item,index)=><li key={item.id} className="pt-editor-list-row pt-builder-row" draggable onDragStart={event=>event.dataTransfer.setData("text/plain",item.id)} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const from=home.findIndex(x=>x.id===event.dataTransfer.getData("text/plain"));if(from>=0)move(from,index-from);}}>
       <Button className="pt-builder-select" type="button" aria-pressed={block?.id===item.id} onClick={()=>{setArea(item.id);}}>{item.title||blockNames[item.kind]}</Button>
       <div className="pt-editor-order-actions">
         <Button type="button" disabled={!index} aria-label={"Subir "+blockNames[item.kind]} onClick={()=>move(index,-1)}><ArrowUp size={16}/></Button>
         <Button type="button" disabled={index===home.length-1} aria-label={"Descer "+blockNames[item.kind]} onClick={()=>move(index,1)}><ArrowDown size={16}/></Button>
         {item.kind==="text"?<ActionMenu label={"Mais ações de "+(item.title||blockNames[item.kind])}><Button type="button" disabled={home.length>=maxHomeBlocks} onClick={()=>duplicate(item)}><Copy size={16} aria-hidden="true"/>Duplicar</Button><Button type="button" onClick={()=>remove(item)}><Trash2 size={16} aria-hidden="true"/>Remover</Button></ActionMenu>:<Button type="button" aria-label={"Remover "+blockNames[item.kind]} onClick={()=>remove(item)}><Trash2 size={16}/></Button>}
       </div>
     </li>)}</ol>
     <div className="pt-builder-add"><Field label="Adicionar à página"><Select value={allowed.includes(adding)?adding:allowed[0]??"text"} onChange={event=>setAdding(event.target.value as HomeKind)}>{allowed.map(kind=><option key={kind} value={kind}>{blockNames[kind]}</option>)}</Select></Field><Button type="button" disabled={home.length>=maxHomeBlocks} onClick={()=>add(allowed.includes(adding)?adding:allowed[0]??"text")}><Plus size={16}/>Adicionar</Button></div>
     {block&&<div className="pt-editor-stack">
       {(["categories","products","shipping","faq","text"] as HomeKind[]).includes(block.kind)&&<Field label="Título que aparece na loja"><Input maxLength={120} value={block.title??""} placeholder={blockNames[block.kind]} onChange={event=>editBlock({title:event.target.value})}/></Field>}
       {block.kind==="text"&&<Field label="Escreva seu texto"><Textarea maxLength={2000} rows={4} value={block.text??""} onChange={event=>editBlock({text:event.target.value})}/></Field>}
       <Button type="button" onClick={()=>{setArea(block.id);onTabChange("style");}}>Mudar cores e aparência</Button>
     </div>}
     <p role="status" className="ui-sr-only">{status}</p>
   </Card></div>
   <div hidden={tab!=="style"} className="pt-editor-stack"><Card title="Mude o visual" description="Escolha uma parte da loja. Veja as mudanças ao lado ou na prévia.">
     <Field label="Qual parte quer mudar?"><Select value={selectedArea} onChange={event=>setArea(event.target.value)}>
       {areas.map(key=><option key={key} value={key}>{visualAreaNames[key]}</option>)}
       {customAreas.map(item=><option key={item.id} value={item.id}>{item.title||"Texto personalizado"}</option>)}
     </Select></Field>
     <div className="pt-editor-device-group" role="group" aria-label="Dispositivo da configuração">{(["desktop","mobile"] as const).map(value=><Button key={value} className="pt-editor-device" aria-pressed={device===value} onClick={()=>setDevice(value)}>{value==="desktop"?"Computador":"Celular"}</Button>)}</div>
     <p className="pt-editor-note">{device==="mobile"?"Você está mudando o visual no celular.":"Você está mudando o visual no computador."}</p>
     <div className="pt-builder-colors">
       {(["background","color"] as const).map(key=><div className="pt-builder-color" key={key}>
         <Field label={key==="background"?"Cor do fundo":"Cor das letras"}><Input className="pt-builder-swatch" type="color" value={properties[key]&&colorPattern.test(properties[key]!)?properties[key]!:key==="background"?theme.palette?.surface??"#ffffff":theme.palette?.text??"#171717"} onChange={event=>editStyle(key,event.target.value)}/></Field>
         {properties[key]!==undefined&&<Button type="button" className="pt-builder-reset" onClick={()=>editStyle(key,undefined)}><RotateCcw size={16}/>Voltar à cor original</Button>}
       </div>)}
     </div>
     <details className="pt-editor-disclosure">
       <summary>Tamanho, formato e espaçamento</summary>
       <div className="pt-builder-properties">
        {numberFields.filter(([key])=>key!=="gap"||controls.gap).filter(([key])=>key!=="columns"||controls.columns).map(([key,label])=><VisualChoice key={selectedArea+"-"+device+"-"+key} kind={key} label={label} value={properties[key]} commit={value=>editStyle(key,value)}/>)}
        <Field label="Estilo das letras"><Select value={properties.font??""} onChange={event=>editStyle("font",event.target.value||undefined)}><option value="">Padrão da loja</option>{typePairs.map(pair=><option key={pair.id} value={pair.id}>{pair.name}</option>)}</Select></Field>
        <Field label="Posição do texto"><Select value={properties.alignment??""} onChange={event=>{const value=event.target.value;editStyle("alignment",value==="left"||value==="center"||value==="right"?value:undefined);}}><option value="">Padrão da loja</option><option value="left">Esquerda</option><option value="center">Meio</option><option value="right">Direita</option></Select></Field>
       </div>
       <details className="pt-builder-fine-tune"><summary>Ajustar com mais precisão</summary><div className="pt-builder-properties">
         {numberFields.filter(([key])=>key!=="gap"||controls.gap).filter(([key])=>key!=="columns"||controls.columns).map(([key,label,min,max])=><div className="pt-editor-stack" key={key}><Field label={label}><Input className="pt-builder-range" type="range" min={min} max={max} step={1} value={properties[key]??Math.round((min+max)/2)} onChange={event=>editStyle(key,Number(event.target.value))}/></Field><small className="pt-editor-note">{properties[key]===undefined?"Padrão da loja":properties[key]}</small></div>)}
       </div></details>
     </details>
     {controls.hidden&&<label className="ui-choice"><input className="ui-choice-input" type="checkbox" checked={properties.hidden===true} onChange={event=>editStyle("hidden",event.target.checked)}/> Esconder nesta versão da loja</label>}
     <Button type="button" className="pt-builder-reset" disabled={!Object.keys(properties).length} onClick={resetDevice}><RotateCcw size={16}/>Voltar ao visual original</Button>
   </Card></div>
 </div>;
}
