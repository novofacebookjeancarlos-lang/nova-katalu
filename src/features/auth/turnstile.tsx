import {useEffect,useRef,useState} from "react";
import type {Dispatch,SetStateAction} from "react";

type Turnstile = {
  render(element: HTMLElement, options: {
    sitekey: string;
    size: "flexible";
    language: "pt-br";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }): string;
  remove(widget: string): void;
};

const source = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const browser = () => window as Window & {turnstile?: Turnstile};
let loading: Promise<Turnstile> | undefined;

function loadTurnstile() {
  const existing = browser().turnstile;
  if (existing) return Promise.resolve(existing);
  if (loading) return loading;
  loading = new Promise<Turnstile>((resolve,reject) => {
    const script = document.createElement("script");
    script.src = source;
    script.async = true;
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      reject(new Error("Turnstile indisponível"));
    };
    const timeout = window.setTimeout(fail, 15000);
    script.onload = () => {
      const api = browser().turnstile;
      if (!api) return fail();
      clearTimeout(timeout);
      resolve(api);
    };
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export const authTurnstileKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || "";

export function AuthTurnstile({onToken}: {onToken: Dispatch<SetStateAction<string>>}) {
  const target = useRef<HTMLDivElement>(null);
  const [attempt,setAttempt] = useState(0);
  const [failed,setFailed] = useState(false);

  useEffect(() => {
    let mounted = true;
    let remove: (() => void) | undefined;
    onToken("");
    const fail = () => {
      if (!mounted) return;
      onToken("");
      setFailed(true);
    };
    void loadTurnstile().then(api => {
      if (!mounted || !target.current) return;
      const widget = api.render(target.current, {
        sitekey: authTurnstileKey,
        size: "flexible",
        language: "pt-br",
        callback(token) {
          if (!mounted) return;
          setFailed(false);
          onToken(token);
        },
        "expired-callback": fail,
        "error-callback": fail,
      });
      remove = () => api.remove(widget);
    }).catch(fail);
    return () => {
      mounted = false;
      remove?.();
    };
  },[attempt,onToken]);

  return <div>
    <div ref={target}/>
    {failed && <div role="alert">
      <p>Não foi possível concluir a verificação de segurança.</p>
      <button type="button" onClick={() => {setFailed(false);setAttempt(value => value+1);}}>Tentar verificação novamente</button>
    </div>}
  </div>;
}
