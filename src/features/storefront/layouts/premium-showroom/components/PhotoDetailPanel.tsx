import { motion } from "motion/react";
import { ArrowLeft, ChevronLeft, ChevronRight, ShoppingBag } from "lucide-react";
import type { CSSProperties, Ref } from "react";
import type { Colorway, Product } from "../data/products";
import { formatPrice, pad2 } from "../lib/util";
import { FrontBackToggle, type Side } from "./FrontBackToggle";
import { RoundButton } from "./ui";

interface Props {
  product: Product;
  color: Colorway;
  side: Side;
  hasBack: boolean;
  index: number;
  count: number;
  infoTop: number;
  delay: number;
  heading: Ref<HTMLHeadingElement>;
  onSide(side: Side): void;
  onColor(id: string): void;
  onPrev(): void;
  onNext(): void;
  onClose(): void;
  onAvailability(): void;
}

export function PhotoDetailPanel({
  product, color, side, hasBack, index, count, infoTop, delay, heading,
  onSide, onColor, onPrev, onNext, onClose, onAvailability,
}: Props) {
  return <motion.div className="sr-photo-detail" style={{"--sr-photo-info-top":infoTop+"px"} as CSSProperties}
    initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{delay,duration:0.24}}>
    <div className="sr-photo-detail-nav">
      <button type="button" className="sr-photo-return" onClick={onClose}><ArrowLeft size={16} aria-hidden/>Voltar à arara</button>
      <div className="sr-photo-pager">
        <RoundButton label="Peça anterior" disabled={index===0} onClick={onPrev}><ChevronLeft size={16}/></RoundButton>
        <span aria-hidden>{pad2(index+1)} / {pad2(count)}</span>
        <RoundButton label="Próxima peça" disabled={index===count-1} onClick={onNext}><ChevronRight size={16}/></RoundButton>
      </div>
    </div>
    <h2 id="detail-title" ref={heading} tabIndex={-1}>{product.title}</h2>
    {product.price!==null&&<p className="sr-photo-detail-price">{formatPrice(product.price)}</p>}
    <div className="sr-photo-detail-controls">
      {hasBack&&<FrontBackToggle side={side} onChange={onSide}/>}
      {product.colors.length>1?<fieldset className="sr-photo-colors">
        <legend>Cor: {color.name}</legend>
        {product.colors.map(c=><button key={c.id} type="button" aria-label={"Cor: "+c.name} aria-pressed={c.id===color.id} onClick={()=>onColor(c.id)} className="sr-photo-swatch"><span style={{background:c.hex}}/></button>)}
      </fieldset>:<p className="sr-photo-color">Cor: {color.name}</p>}
    </div>
    <button type="button" aria-haspopup="dialog" className="sr-photo-cta" onClick={onAvailability}><ShoppingBag size={18} aria-hidden/>Ver disponibilidade</button>
    {product.details.length>0&&<div className="sr-photo-description">{product.details.map(d=><p key={d}>{d}</p>)}</div>}
  </motion.div>;
}
