/** Environment authority is server configuration, never webhook body hints. */
export type MpMode = "sandbox" | "production";
export function mpMode(env: NodeJS.ProcessEnv = process.env): MpMode {
  if (env.MP_MODE === undefined || env.MP_MODE === "sandbox") return "sandbox";
  if (env.MP_MODE === "production" && env.MP_PRODUCTION_ENABLED === "true")
    return "production";
  throw new Error("Operação Mercado Pago não homologada.");
}
