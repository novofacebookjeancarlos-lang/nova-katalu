import { useEffect, useRef, useState } from "react";

type WidgetOptions = {
  sitekey: string;
  language: string;
  size: "flexible";
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
};

type Turnstile = {
  render: (container: HTMLElement, options: WidgetOptions) => string;
  remove: (id: string) => void;
};

export const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim();

let loading: Promise<Turnstile> | undefined;

function loadTurnstile() {
  const current = () => (window as Window & { turnstile?: Turnstile }).turnstile;
  const existing = current();
  if (existing) return Promise.resolve(existing);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    const fail = () => {
      script.remove();
      reject(new Error("Verificação de segurança indisponível."));
    };
    script.onerror = fail;
    script.onload = () => {
      const api = current();
      if (api) resolve(api);
      else fail();
    };
    document.head.append(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function TurnstileChallenge({ onToken }: { onToken: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!turnstileSiteKey || !container.current) return;
    const sitekey = turnstileSiteKey;
    const target = container.current;
    let disposed = false;
    let remove: (() => void) | undefined;
    const fail = () => {
      if (disposed) return;
      onToken("");
      setFailed(true);
    };
    void loadTurnstile().then(api => {
      if (disposed) return;
      const id = api.render(target, {
        sitekey, language: "pt-br", size: "flexible",
        callback: token => {
          if (disposed) return;
          setFailed(false);
          onToken(token);
        },
        "expired-callback": fail,
        "error-callback": fail,
      });
      remove = () => api.remove(id);
    }).catch(fail);
    return () => {
      disposed = true;
      remove?.();
    };
  }, [attempt, onToken]);

  return <div aria-label="Verificação de segurança">
    <div ref={container}/>
    {failed && <p role="status">Verificação indisponível ou expirada.{" "}
      <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>
        Refazer verificação
      </button>
    </p>}
  </div>;
}
