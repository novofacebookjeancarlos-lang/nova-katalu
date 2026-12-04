import { useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { categoryFromSearch } from "../../../lib/host-routing";

export function useStorefrontCategory(slug: string, preview?: boolean) {
  const navigate = useNavigate();
  const category = useRouterState({ select: state => categoryFromSearch(state.location.search.categoria) });
  const [previewCategory, setPreviewCategory] = useState("");

  function selectCategory(name: string) {
    if (preview) {
      setPreviewCategory(name);
      return;
    }
    void navigate({
      to: "/loja/$slug",
      params: { slug },
      search: { categoria: name ? "c:" + name : undefined },
    });
  }

  return [preview ? previewCategory : category, selectCategory] as const;
}
