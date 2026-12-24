import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { StorefrontProps } from "../../shared/contracts";

// The original Fruitivo application owns all styling and motion inside its
// own document. Do not redraw it or leak its resets into other storefronts.
export function OriginalPerfumeDemo({ catalog, onOpenBag }: StorefrontProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const navigate = useNavigate();
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const action = event.data;
      if (action?.source !== "fruitivo-demo") return;
      if (action.kind === "bag") onOpenBag?.();
      if (action.kind === "product" && typeof action.id === "string" && catalog.products.some(p => p.id === action.id)) {
        void navigate({ to: "/loja/$slug/produto/$product", params: { slug: catalog.slug, product: action.id } });
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [catalog, onOpenBag, navigate]);
  return <iframe ref={frame} title="Fruitivo — demonstração original" src="/store-demos/fruitivo/index.html"
    style={{ display: "block", border: 0, width: "100%", height: "100dvh" }} />;
}
