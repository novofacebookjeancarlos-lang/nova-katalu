import * as React from "react";
import {Reveal} from "./reveal";
import manifest from "./editorial-manifest.json";
type MediaId=keyof typeof manifest;
type FrameProps={mediaId:MediaId;alt:string;sizes:string;ratio?:string|false;className?:string;focus?:string};

// The original STILLFORM responsive Photo component, using the original assets.
function Photo({mediaId,alt,sizes,ratio,className="",focus}:FrameProps){
 const asset=manifest[mediaId],[loaded,setLoaded]=React.useState(false),image=React.useRef<HTMLImageElement>(null);
 React.useEffect(()=>{if(image.current?.complete&&image.current.naturalWidth)setLoaded(true);},[]);
 const srcSet=asset.variants.map(v=>`${v.src} ${v.width}w`).join(", ");
 return <div className={`relative overflow-hidden pm-sf-bone ${className}`} style={ratio===false?undefined:{aspectRatio:ratio??`${asset.width} / ${asset.height}`}}>
  <img ref={image} src={asset.variants.at(-1)!.src} srcSet={srcSet} sizes={sizes} alt={alt} width={asset.width} height={asset.height} loading="lazy" decoding="async" draggable={false} onLoad={()=>setLoaded(true)} className={`absolute inset-0 size-full object-cover transition-opacity duration-700 motion-reduce:transition-none ${loaded?"opacity-100":"opacity-0"}`} style={{objectPosition:focus??"50% 50%"}}/>
 </div>;
}
export function EditorialStatement(){
 return <section aria-labelledby="pm-statement" className="pm-sf-editorial mx-auto max-w-[1600px] px-4 py-28 sm:px-6 md:py-40 lg:px-10">
   <div className="grid gap-x-5 gap-y-10 md:grid-cols-12">
    <p id="pm-statement" className="pm-sf-label text-muted-foreground md:col-span-2 md:pt-4">A marca</p>
    <Reveal className="md:col-span-9"><p className="pm-sf-wide text-balance text-[clamp(1.85rem,4.1vw,4.25rem)] font-extralight leading-[1.08] tracking-[-0.02em]">Criamos poucas peças, em tecidos encorpados, para usar por muito tempo.</p></Reveal>
    <Reveal delay={120} className="md:col-span-4 md:col-start-3 md:mt-10"><Photo mediaId="detail-lambswool" alt="Detalhe da trama de lã e botão do cardigã" ratio="4/5" sizes="(min-width: 768px) 30vw, 100vw"/></Reveal>
    <Reveal delay={200} className="md:col-span-4 md:col-start-8 md:self-end"><p className="border-t border-border pt-5 text-[15px] leading-relaxed text-muted-foreground">Sem estampas por fora. Cada peça é feita para vestir bem e conservar sua forma.</p></Reveal>
   </div>
 </section>;
}
type Frame={mediaId:MediaId;title:string;alt:string;focus?:string;number?:number};
type Spread={layout:"cinematic"|"wide"|"materials"|"pair"|"pair-flip";note?:string;looks:Frame[]};
const spreads:Spread[]=[
 {layout:"cinematic",looks:[{mediaId:"look-moss-rust",title:"Musgo e ferrugem",alt:"Modelo com cardigã de lã sobre a Henley ferrugem",focus:"20% 50%",number:1}]},
 {layout:"pair",note:"A camiseta Heavyweight é a base da coleção: malha de 240 g/m², densa, com corte que conserva sua forma.",looks:[{mediaId:"look-black-tee",title:"Preto, sob luz lateral",alt:"Modelo com camiseta preta",focus:"50% 30%",number:2},{mediaId:"detail-bone-tee",title:"A gola",alt:"Detalhe da gola canelada da camiseta off-white",focus:"50% 40%"}]},
 {layout:"pair-flip",note:"As listras são tecidas no fio, não estampadas.",looks:[{mediaId:"look-stripe-oat",title:"Listras e aveia",alt:"Modelo com camiseta listrada e moletom sobre os ombros",focus:"38% 40%",number:3},{mediaId:"detail-mariner",title:"A trama listrada",alt:"Detalhe da camiseta Mariner"}]},
 {layout:"wide",looks:[{mediaId:"look-oxford-hoodie",title:"Manhã de semana",alt:"Modelo com moletom cinza sobre a camisa Oxford",focus:"80% 60%",number:4}]},
 {layout:"materials",note:"Moletom escovado no avesso. Oxford lavado após a costura. Tecidos escolhidos para envelhecer bem.",looks:[{mediaId:"detail-fleece",title:"Moletom encorpado",alt:"Detalhe do cordão do moletom"},{mediaId:"detail-oxford",title:"Oxford",alt:"Detalhe da gola da camisa Oxford"}]},
];
function FramePhoto({look,ratio,sizes}:{look:Frame;ratio:string;sizes:string}){
 return <Photo mediaId={look.mediaId} alt={look.alt} focus={look.focus} sizes={sizes} ratio={false} className={ratio}/>;
}
function Caption({look,className=""}:{look:Frame;className?:string}){
 return <figcaption className={`mt-4 flex flex-col gap-1 text-[13px] sm:flex-row sm:items-baseline sm:justify-between sm:gap-8 ${className}`}><p className="text-foreground"><span className="pm-sf-label mr-3 text-muted-foreground">{look.number?`Look ${String(look.number).padStart(2,"0")}`:"Detalhe"}</span>{look.title}</p></figcaption>;
}
// Original cinematic, wide, staggered paired and materials layouts.
function SpreadView({spread}:{spread:Spread}){
 const [first,second,third]=spread.looks;if(!first)return null;
 if(spread.layout==="cinematic")return <Reveal as="figure"><FramePhoto look={first} ratio="aspect-[4/5] md:aspect-[16/8]" sizes="100vw"/><Caption look={first} className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-10"/></Reveal>;
 if(spread.layout==="wide")return <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 lg:px-10"><Reveal as="figure" className="md:ml-[calc(100%/12)]"><FramePhoto look={first} ratio="aspect-[4/5] sm:aspect-[3/2]" sizes="(min-width: 1600px) 1450px, (min-width: 768px) 90vw, 100vw"/><Caption look={first}/></Reveal></div>;
 if(spread.layout==="materials"){
  const frames=[first,second,third].filter((look):look is Frame=>Boolean(look));
  return <div className="mx-auto grid w-full max-w-[1600px] gap-x-5 gap-y-12 px-4 sm:px-6 md:grid-cols-12 lg:px-10"><div className="flex flex-col gap-5 md:col-span-4 md:pr-8"><p className="pm-sf-label text-muted-foreground">Os tecidos</p>{spread.note&&<p className="pm-sf-wide text-[clamp(1.35rem,2vw,1.85rem)] font-extralight leading-[1.25] tracking-[-0.01em]">{spread.note}</p>}</div>
    {frames.map((look,i)=><Reveal as="figure" key={look.mediaId} delay={i*140} className={`md:col-span-4 ${i%2?"md:mt-24":""}`}><FramePhoto look={look} ratio="aspect-[4/5]" sizes="(min-width: 768px) 33vw, 100vw"/><Caption look={look}/></Reveal>)}
  </div>;
 }
 const flip=spread.layout==="pair-flip";
 return <div className="mx-auto grid w-full max-w-[1600px] gap-x-5 gap-y-12 px-4 sm:px-6 md:grid-cols-12 lg:px-10">
   <Reveal as="figure" className={`md:col-span-6 md:row-span-2 ${flip?"md:col-start-7":""}`}><FramePhoto look={first} ratio="aspect-[4/5]" sizes="(min-width: 768px) 50vw, 100vw"/><Caption look={first}/></Reveal>
   {spread.note&&<p className={`pm-sf-wide self-end text-[clamp(1.35rem,2vw,1.85rem)] font-extralight leading-[1.25] tracking-[-0.01em] md:row-start-1 ${flip?"md:col-span-4 md:col-start-2":"md:col-span-4 md:col-start-8"}`}>{spread.note}</p>}
   {second&&<Reveal as="figure" delay={160} className={`ml-[22%] md:row-start-2 md:ml-0 md:self-end ${flip?"md:col-span-3 md:col-start-2":"md:col-span-3 md:col-start-9"}`}><FramePhoto look={second} ratio="aspect-[4/5]" sizes="(min-width: 768px) 25vw, 78vw"/><Caption look={second}/></Reveal>}
 </div>;
}
export function EditorialLookbook(){
 return <section id="lookbook" aria-labelledby="pm-lookbook-title" className="pm-sf-editorial pm-sf-ink scroll-mt-16 overflow-hidden">
  <div className="mx-auto grid max-w-[1600px] gap-6 px-4 pb-14 pt-24 sm:px-6 md:grid-cols-12 md:pb-20 md:pt-36 lg:px-10"><p className="pm-sf-label text-muted-foreground md:col-span-12">Coleção 01 · Essenciais</p><h2 id="pm-lookbook-title" className="pm-sf-wide pm-sf-lookbook-title text-[clamp(3rem,9vw,9rem)] font-extralight leading-[0.9] tracking-[-0.035em] md:col-span-8">Lookbook</h2><p className="max-w-[34ch] self-end text-[15px] leading-relaxed text-muted-foreground md:col-span-4 md:justify-self-end">Peças usadas em camadas, sem pressa, sob luz natural.</p></div>
  <div className="flex flex-col gap-24 pb-28 md:gap-40 md:pb-40">{spreads.map(spread=><SpreadView key={spread.looks[0]?.mediaId} spread={spread}/>)}</div>
 </section>;
}
