export const studioMessages = {
  brief: "Preencha o segmento e a paleta em Informações da arte. Nenhum crédito foi consumido.",
  reference: "Informe o nome exato de um produto do catálogo ou anexe uma foto. Nenhum crédito foi consumido.",
  metering: "Ative a cobrança por consumo no Control para usar a Katálu IA.",
} as const;

export function studioIntent(prompt: string) {
  const text = prompt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/\b(cri[ae]\w*|faz\w*|faca|gera\w*|melhora\w*|edita\w*|ajusta\w*|arruma\w*|monta\w*|preciso|quero)\b/.test(text)) return;
  const asset=text.match(/\b(banner|logotipo|logomarca|logo)\b/)?.[1];
  if(asset)return asset==="banner"?"banner" as const:"logo" as const;
  if (/\b(foto|imagem)\b/.test(text) && /\b(produto|fundo|referencia)\b/.test(text)) return "product" as const;
}
