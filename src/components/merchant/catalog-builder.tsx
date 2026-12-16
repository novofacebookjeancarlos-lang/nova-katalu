import { useEffect,useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, RotateCcw, Trash2, Undo2, Redo2 } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea } from "../../ui";
import type { Theme } from "../../lib/catalog";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import { typePairs } from "../../features/storefront/config/identity";
import { themeNames } from "../../features/storefront/config/defaults";
import { availableHomeKinds, blockNames, coreKinds, defaultHomeBlocks, maxHomeBlocks, savedHomeBlocks, visualAreaNames, colorPattern, type CatalogBuilder, type HomeBlock, type HomeKind, type BuilderDevice, type VisualProperties } from "../../features/storefront/config/builder";
import type { SectionId,LayoutSettings } from "../../features/storefront/config/layout-settings";
import { visualAreas, visualControls } from "../../features/storefront/config/builder-visuals";

const numberFields=[["padding","Espaçamento vertical",0,80],["radius","Arredondamento",0,40],["gap","Espaço entre elementos",0,48],["fontSize","Tamanho do texto",12,64],["columns","Produtos por linha",1,5]] as const;
type Snapshot=Pick<LayoutSettings,"builder"|"sections">;
function NumericField({label,value,min,max,commit}:{label:string;value:number|undefined;min:number;max:number;commit:(value:number|undefined)=>void}){
 const [draft,setDraft]=useState(value===undefined?"":String(value));
 useEffect(()=>setDraft(value===undefined?"":String(value)),[value]);
 function finish(){if(!draft.trim()){commit(undefined);return;}const number=Number(draft);if(Number.isInteger(number)&&number>=min&&number<=max)commit(number);else setDraft(value===undefined?"":String(value));}
 return <Field label={label}><Input type="number" min={min} max={max} step={1} placeholder="Padrão" value={draft} onChange={event=>{const next=event.target.value;setDraft(next);if(next==="")commit(undefined);else{const number=Number(next);if(Number.isInteger(number)&&number>=min&&number<=max)commit(number);}}} onBlur={finish}/></Field>;
}
export function CatalogBuilderEditor({theme,updateLayout,selectedElement,onElementChange,previewDevice,onPreviewDeviceChange}:{theme:Theme;updateLayout:UpdateLayoutSettings;selectedElement:string;onElementChange:(area:string)=>void;previewDevice:BuilderDevice;onPreviewDeviceChange:(device:BuilderDevice)=>void}){
 const id=theme.layoutId;
 const builder=theme.settingsByLayout?.[id]?.builder??{};
 const home=savedHomeBlocks(theme)??defaultHomeBlocks(theme);
 const area=selectedElement,setArea=onElementChange,device=previewDevice,setDevice=onPreviewDeviceChange;
 const [past,setPast]=useState<Snapshot[]>([]),[future,setFuture]=useState<Snapshot[]>([]);
 const [selectedBlock,setSelectedBlock]=useState<string>(),[adding,setAdding]=useState<HomeKind>("text");
 const [status,setStatus]=useState("");
 const areas=visualAreas(id);
 const customAreas=home.filter(block=>block.kind==="text");
 const selectedArea=areas.includes(area)||customAreas.some(block=>block.id===area)?area:areas[0]!;
 const properties=builder.styles?.[selectedArea]?.[device]??{};
 const controls=visualControls(id,selectedArea);
 const block=home.find(item=>item.id===selectedBlock)||home.find(item=>item.id===selectedArea);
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
   saveHome([...home,item]);setSelectedBlock(item.id);setArea(item.id);setStatus("Seção adicionada.");
 }
 function duplicate(item:HomeBlock){
   if(item.kind!=="text"||home.length>=maxHomeBlocks)return;
   const copy={...item,id:"text-"+crypto.randomUUID()};
   const next=[...home];next.splice(home.indexOf(item)+1,0,copy);
   const styles={...builder.styles};
   if(styles[item.id])styles[copy.id]={...styles[item.id]};
   apply({builder:{...builder,home:next,styles},sections:next.flatMap(item=>(coreKinds as readonly string[]).includes(item.kind)?[item.kind as SectionId]:[])});
   setSelectedBlock(copy.id);setArea(copy.id);
 }
 function remove(item:HomeBlock){
   const next=home.filter(x=>x.id!==item.id);
   const styles={...builder.styles};
   if(item.kind==="text")delete styles[item.id];
   apply({builder:{...builder,home:next,styles},sections:next.flatMap(x=>(coreKinds as readonly string[]).includes(x.kind)?[x.kind as SectionId]:[])});
   if(selectedBlock===item.id)setSelectedBlock(undefined);setStatus("Seção removida da página inicial.");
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
 return <div className="pt-editor-stack">
   <Card title={"Construtor · "+themeNames[id]} description="As configurações abaixo pertencem somente a este layout. Produtos, categorias, logo e paleta continuam compartilhados.">
     <div className="pt-workspace-actions"><Button type="button" disabled={!past.length} onClick={undo}><Undo2 size={16}/>Desfazer</Button><Button type="button" disabled={!future.length} onClick={redo}><Redo2 size={16}/>Refazer</Button></div>
     <h3 className="pt-editor-legend">Estrutura da página inicial</h3>
     <p className="ui-muted">Adicione, remova e reorganize as seções. O conteúdo das categorias e produtos vem do cadastro da loja.</p>
     <ol className="pt-editor-list">{home.map((item,index)=><li key={item.id} className="pt-editor-list-row pt-builder-row" draggable onDragStart={event=>event.dataTransfer.setData("text/plain",item.id)} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const from=home.findIndex(x=>x.id===event.dataTransfer.getData("text/plain"));if(from>=0)move(from,index-from);}}>
       <Button className="pt-builder-select" type="button" aria-pressed={block?.id===item.id} onClick={()=>{setSelectedBlock(item.id);setArea(item.id);}}>{item.title||blockNames[item.kind]}</Button>
       <div className="pt-editor-order-actions">
         <Button type="button" disabled={!index} aria-label={"Subir "+blockNames[item.kind]} onClick={()=>move(index,-1)}><ArrowUp size={16}/></Button>
         <Button type="button" disabled={index===home.length-1} aria-label={"Descer "+blockNames[item.kind]} onClick={()=>move(index,1)}><ArrowDown size={16}/></Button>
         {item.kind==="text"&&<Button type="button" disabled={home.length>=maxHomeBlocks} aria-label="Duplicar seção de texto" onClick={()=>duplicate(item)}><Copy size={16}/></Button>}
         <Button type="button" aria-label={"Remover "+blockNames[item.kind]} onClick={()=>remove(item)}><Trash2 size={16}/></Button>
       </div>
     </li>)}</ol>
     <div className="pt-editor-form-grid"><Field label="Adicionar seção"><Select value={allowed.includes(adding)?adding:allowed[0]??"text"} onChange={event=>setAdding(event.target.value as HomeKind)}>{allowed.map(kind=><option key={kind} value={kind}>{blockNames[kind]}</option>)}</Select></Field><Button type="button" disabled={home.length>=maxHomeBlocks} onClick={()=>add(allowed.includes(adding)?adding:allowed[0]??"text")}><Plus size={16}/>Adicionar</Button></div>
     {block&&<div className="pt-editor-stack">
       {(["categories","products","shipping","faq","text"] as HomeKind[]).includes(block.kind)&&<Field label="Título da seção"><Input maxLength={120} value={block.title??""} placeholder={blockNames[block.kind]} onChange={event=>editBlock({title:event.target.value})}/></Field>}
       {block.kind==="text"&&<Field label="Conteúdo da seção"><Textarea maxLength={2000} rows={4} value={block.text??""} onChange={event=>editBlock({text:event.target.value})}/></Field>}
       <Button type="button" onClick={()=>{setArea(block.id);}}>Personalizar aparência desta seção</Button>
     </div>}
     <p role="status" className="ui-sr-only">{status}</p>
   </Card>
   <Card title="Elementos e aparência" description="Ajuste o elemento selecionado. O celular pode ter configurações diferentes do computador.">
     <Field label="Elemento"><Select value={selectedArea} onChange={event=>setArea(event.target.value)}>
       {areas.map(key=><option key={key} value={key}>{visualAreaNames[key]}</option>)}
       {customAreas.map(item=><option key={item.id} value={item.id}>{item.title||"Texto personalizado"}</option>)}
     </Select></Field>
     <div className="pt-editor-device-group" role="group" aria-label="Dispositivo da configuração">{(["desktop","mobile"] as const).map(value=><Button key={value} aria-pressed={device===value} onClick={()=>setDevice(value)}>{value==="desktop"?"Computador":"Celular"}</Button>)}</div>
     <p className="ui-muted">No celular, os valores personalizados substituem os do computador. Sem ajuste, vale o padrão do tema.</p>
     <div className="pt-editor-form-grid">
       {(["background","color"] as const).map(key=><div key={key} className="pt-editor-stack">
         <Field label={key==="background"?"Cor de fundo":"Cor do texto"}><Input type="color" value={properties[key]&&colorPattern.test(properties[key]!)?properties[key]!:key==="background"?theme.palette?.surface??"#ffffff":theme.palette?.text??"#171717"} onChange={event=>editStyle(key,event.target.value)}/></Field>
         <Button type="button" disabled={properties[key]===undefined} onClick={()=>editStyle(key,undefined)}>Usar padrão do tema</Button>
       </div>)}
       {numberFields.filter(([key])=>key!=="gap"||controls.gap).filter(([key])=>key!=="columns"||controls.columns).map(([key,label,min,max])=><NumericField key={selectedArea+"-"+device+"-"+key} label={label+(key==="columns"?"":" (px)")} value={properties[key]} min={min} max={max} commit={value=>editStyle(key,value)}/>)}
       <Field label="Fonte do elemento"><Select value={properties.font??""} onChange={event=>editStyle("font",event.target.value||undefined)}><option value="">Padrão do tema</option>{typePairs.map(pair=><option key={pair.id} value={pair.id}>{pair.name}</option>)}</Select></Field>
       <Field label="Alinhamento"><Select value={properties.alignment??""} onChange={event=>{const value=event.target.value;editStyle("alignment",value==="left"||value==="center"||value==="right"?value:undefined);}}><option value="">Padrão</option><option value="left">Esquerda</option><option value="center">Centralizado</option><option value="right">Direita</option></Select></Field>
     </div>
     {controls.hidden&&<label className="ui-choice"><input className="ui-choice-input" type="checkbox" checked={properties.hidden===true} onChange={event=>editStyle("hidden",event.target.checked)}/> Ocultar neste dispositivo</label>}
     <Button type="button" onClick={resetDevice}><RotateCcw size={16}/>Restaurar elemento neste dispositivo</Button>
   </Card>
 </div>;
}
