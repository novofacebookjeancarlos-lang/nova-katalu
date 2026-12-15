import { ArrowLeft,FileText } from "lucide-react";
import type { ReactNode } from "react";
import {useLocation} from "@tanstack/react-router";
import { BrandLink } from "./brand-link";
import "./legal-shell.css";
export function LegalShell({title,children}:{title:string;children:ReactNode}){
 const pathname=useLocation({select:location=>location.pathname});
 return <main className="legal-shell"><header><BrandLink/><a href="/"><ArrowLeft size={16} aria-hidden="true"/> Voltar ao início</a></header><article aria-labelledby="legal-title"><div className="legal-kicker"><FileText size={20} aria-hidden="true"/> Documentos da plataforma</div><h1 id="legal-title">{title}</h1><div className="legal-copy">{children}</div><nav aria-label="Documentos"><a href="/termos" aria-current={pathname==="/termos"?"page":undefined}>Termos</a><a href="/privacidade" aria-current={pathname==="/privacidade"?"page":undefined}>Privacidade</a><a href="/cookies" aria-current={pathname==="/cookies"?"page":undefined}>Cookies</a><a href="/privacidade/solicitacoes" aria-current={pathname==="/privacidade/solicitacoes"?"page":undefined}>Solicitações LGPD</a></nav></article></main>;
}
