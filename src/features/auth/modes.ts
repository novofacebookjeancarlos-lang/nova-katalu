export const modes = ["entrar", "cadastro", "recuperar", "redefinir"] as const;
export type Mode = typeof modes[number];
