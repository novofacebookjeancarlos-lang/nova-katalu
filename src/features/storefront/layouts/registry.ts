import { lazy } from "react";

export const storefrontLayouts = {
  geral: lazy(() => import("./geral")),
  colecoes: lazy(() => import("./colecoes")),
  fitness: lazy(() => import("./fitness")),
  sneakers: lazy(() => import("./sneakers")),
  rituais: lazy(() => import("./rituais")),
};
