import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "@tanstack/react-router";
import { ArrowRight, Store } from "lucide-react";
import { useSession } from "../../lib/session";
import { normalizeStoreSlug, publicStoreDomain, storeAddress, validStoreSlug } from "../../lib/host-routing";
import { BrandLink } from "../../components/brand-link";

export function FirstCatalog() {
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
      const { error: insertError } = await db.from("stores").insert({
        owner_id: session.user.id, slug, draft: { name: name.trim() },
      });
      if (insertError) throw insertError;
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

  if (!db) return <main className="access-workspace"><p role="alert">Banco indisponível.</p></main>;
  if (session === undefined || (session && existing === null && !error))
    return <main className="access-workspace"><p role="status">Preparando seu cadastro…</p></main>;
  if (!session) return <Navigate to="/acesso" search={{ modo: "entrar", admin: false }} replace />;
  if (existing) return <Navigate to="/painel" replace />;

  return <main className="access-workspace">
    <aside className="access-rail" aria-label="Apresentação da plataforma">
      <BrandLink href="/" className="access-brand" tone="dark" />
      <div className="access-rail-content">
        <p>Seu catálogo começa com a sua marca.</p>
        <div className="access-graphic" aria-hidden="true">
          <div className="access-window"><Store size={38} /></div>
          <div className="access-tile access-tile-one" />
          <div className="access-tile access-tile-two" />
        </div>
      </div>
      <a className="access-home" href="/">Voltar ao site</a>
    </aside>
    <section className="access-main">
      <nav className="access-nav" aria-label="Navegação">
        <BrandLink href="/" className="access-brand access-mobile-brand" />
        <span>Pré-configuração</span>
      </nav>
      <div className="access-content">
        <header className="access-heading">
          <span className="access-symbol"><Store aria-hidden="true" /></span>
          <h1>Comece pelo seu catálogo</h1>
          <p>Escolha o nome da sua marca. Suas configurações ficam salvas antes do pagamento e seu catálogo só será publicado depois da confirmação.</p>
        </header>
        <form className="access-fields" onSubmit={create}>
          <label>Nome da sua marca
            <input autoComplete="organization" required maxLength={100}
              value={name} onChange={event => setName(event.target.value)}
              placeholder="Ex.: Ateliê Aurora" disabled={busy || existing !== false} />
          </label>
          {slug && <p>Seu endereço: <strong>{storeAddress(slug, import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain)}</strong></p>}
          {error && <p role="alert" className="access-feedback" data-error="true">{error}</p>}
          <button className="access-submit" type="submit" disabled={busy || existing !== false || slug.length < 3 || !validStoreSlug(slug)}>
            {busy ? "Criando catálogo…" : "Continuar a configuração"} <ArrowRight size={17} aria-hidden="true" />
          </button>
        </form>
      </div>
    </section>
  </main>;
}
