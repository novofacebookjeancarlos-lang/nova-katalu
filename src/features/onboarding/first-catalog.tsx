import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "@tanstack/react-router";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import {LoadingState} from "../../ui/vitrina/dashboard";
import { ArrowRight, Store, Globe, CheckCircle2, LoaderCircle } from "lucide-react";
import { useSession } from "../../lib/session";
import { normalizeStoreSlug, publicStoreDomain, storeAddress, validStoreSlug } from "../../lib/host-routing";
import "../auth/access.css";
import { parsePlanId, type PlanOption } from "../platform-subscription/plan-account";
import { BrandLink } from "../../components/brand-link";

export function FirstCatalog() {
  const reduce=useReducedMotion();
  const { db, session } = useSession();
  const [existing, setExisting] = useState<boolean | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const slug = normalizeStoreSlug(name);

  useEffect(() => {
    if (!db || !session) return;
    let current = true;
    void db.from("stores").select("id").eq("owner_id", session.user.id).limit(1)
      .then(({ data, error: lookupError }) => {
        if (!current) return;
        if (lookupError) setError("Não foi possível verificar seu catálogo. Atualize a página.");
        else setExisting((data?.length ?? 0) > 0);
      });
    return () => { current = false; };
  }, [db, session]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !session || busy || existing !== false) return;
    if (slug.length < 3 || !validStoreSlug(slug)) {
      setError("Escolha um nome de marca válido, com pelo menos três caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { data: created, error: insertError } = await db.from("stores").insert({
        owner_id: session.user.id, slug, draft: { name: name.trim() },
      }).select("id").single();
      if (insertError) throw insertError;
      if (parsePlanId(session.user.user_metadata?.signup_plan) === "storefront") {
        const response = await fetch("/api/billing/account?plans=1");
        if (!response.ok) throw new Error("Não foi possível consultar a modalidade.");
        const { plans } = await response.json() as { plans: PlanOption[] };
        if (plans.some(plan => plan.id === "storefront" && plan.available)) {
          const { error: modeError } = await db.rpc("choose_store_sales_mode", { shop: created.id, mode: "storefront" });
          if (modeError) throw modeError;
        }
      }
      window.location.replace("/painel");
    } catch {
      // Um timeout pode ocorrer depois do INSERT: antes de pedir novo cadastro,
      // consulte se o catálogo já foi criado para esta conta.
      const { data: recovered } = await db.from("stores").select("id")
        .eq("owner_id", session.user.id).limit(1).maybeSingle();
      if (recovered) window.location.replace("/painel");
      else setError("Não foi possível iniciar seu catálogo. Confira se o endereço está disponível.");
    } finally {
      setBusy(false);
    }
  }

  if (!db) return <main className="ka-auth"><p role="alert">Banco indisponível.</p></main>;
  if (session === undefined || (session && existing === null && !error))
    return <main className="ka-auth onboarding-loading"><LoadingState label="Preparando seu cadastro"/></main>;
  if (!session) return <Navigate to="/acesso" search={{ modo: "entrar" }} replace />;
  if (existing) return <Navigate to="/painel" replace />;

  return <main className="ka-auth">
    <aside className="access-rail" aria-label="Apresentação da plataforma">
      <BrandLink href="/" className="access-brand" tone="dark" />
      <div className="access-rail-content">
        <p>Seu catálogo começa com a sua marca.</p>
        <div className="access-graphic" aria-hidden="true"><div className="access-window"><img src="/landing/colecoes.webp" alt="" width={960} height={600}/></div><div className="access-device"><img src="/landing/product-mobile.webp" alt="" width={320} height={738}/></div></div>
      </div>
      <a className="access-home" href="/">Voltar ao site</a>
    </aside>
    <section className="access-main">
      <nav className="access-nav" aria-label="Navegação">
        <BrandLink href="/" className="access-brand access-mobile-brand" />
        <span>Pré-configuração</span>
      </nav>
      <motion.div className="access-content onboarding-first" initial={reduce?false:{y:15}} animate={{y:0}} transition={{duration:reduce?0:.4}}><div className="onboarding-first-steps" aria-label="Primeiro cadastro"><span><CheckCircle2 size={15}/> Conta criada</span><span aria-current="step"><Store size={15}/> Sua marca</span></div>
        <header className="access-heading">
          <span className="access-symbol"><Store aria-hidden="true" /></span>
          <h1>Comece pelo seu catálogo</h1>
          <p>Escolha o nome que aparece no seu catálogo.</p>
        </header>
        <form className="access-fields" onSubmit={create}>
          <label>Nome da sua marca
            <input autoComplete="organization" required maxLength={100}
              value={name} onChange={event => setName(event.target.value)}
              placeholder="Ex.: Ateliê Aurora" disabled={busy || existing !== false} />
          </label>
          <div className="onboarding-address"><Globe size={20} aria-hidden="true"/><div><small>Seu endereço</small><strong>{slug?storeAddress(slug,import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim()||publicStoreDomain):"suamarca."+publicStoreDomain}</strong><small>{slug&&!validStoreSlug(slug)?"Escolha outro nome: endereço reservado.":"Prévia do endereço, sujeito à disponibilidade."}</small></div></div>
          {error && <p role="alert" className="access-feedback" data-error="true">{error}</p>}
          <p className="access-feedback">Você também pode contratar primeiro e personalizar tudo depois.</p>
          <a href="/checkout" className="access-recover">Contratar sem configurar a loja agora</a>
          <RippleButton className="access-submit" type="submit" disabled={busy || existing !== false || slug.length < 3 || !validStoreSlug(slug)}>
            {busy?<><LoaderCircle size={17} className="access-spinner"/> Criando catálogo…</>:<>Escolher layout <ArrowRight size={17} aria-hidden="true"/></>}
          </RippleButton>
        </form>
      </motion.div>
    </section>
  </main>;
}
