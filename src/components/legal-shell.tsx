import { ArrowLeft,FileText } from "lucide-react";
import type { ReactNode } from "react";
import { BrandLink } from "./brand-link";
import "./legal-shell.css";
export function LegalShell({title,children}:{title:string;children:ReactNode}){
 return <main className="legal-shell"><header><BrandLink/><a href="/"><ArrowLeft size={16} aria-hidden="true"/> Voltar ao início</a></header><article aria-labelledby="legal-title"><div className="legal-kicker"><FileText size={20} aria-hidden="true"/> Documentos da plataforma</div><h1 id="legal-title">{title}</h1><div className="legal-copy">{children}</div><nav aria-label="Documentos"><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a><a href="/cookies">Cookies</a><a href="/privacidade/solicitacoes">Solicitações LGPD</a></nav></article></main>;
}
