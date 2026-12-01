# Reconstrução da Vitrina

Base auditada: `fdece55`. A branch `rebuild/vitrina-foundation` parte do código já publicado. A auditoria funcional do legado permanece em `auditoria-painel.md`.

| Área | Inventário e decisão |
|---|---|
| Autenticação | `/acesso`, hook de sessão, Supabase Auth e quatro modos. A rota agora compõe a feature. A confirmação usa diálogo nativo com foco modal e fechamento por teclado. Os números fictícios foram retirados da tela de acesso. |
| Lojista | `/painel` concentra seleção de loja, onboarding, publicação e navegação. Separar etapas persistidas dos módulos produtos, pedidos, estoque, relatórios e aparência (ARQ-02, ARQ-10). |
| Conta e SaaS | `/conta`, `/checkout`, handlers de início, reconciliação e webhook em `src/routes/api.billing.*`. Reutilizar o contrato Asaas existente e verificar estados em homologação. |
| Control | `/control` consulta o backend administrativo. Validar operações com papéis separados antes de alterar a apresentação. |
| Vitrine pública | `/loja/$slug` e rota de produto usam a projeção `public_catalog`. Preservar URLs, publicação, preços, fotos, estoque e finalização por modo (DAD-07, PED-01). |
| Mídia | `/api/media`, cliente de upload e integração R2. Vídeos compráveis são uma frente separada, vinculada aos produtos do lojista. |
| Estilos | `src/styles.css`, estilos por módulo e folhas `remote-*`. Extrair componentes e tokens por fluxo. |
| Landing | `/` já tem uma implementação visual na base. A revisão comercial fica por último e deve usar capturas verificáveis. |
| Operação | TanStack Start, React, Supabase, Cloudflare R2, Asaas e CI no GitHub. Manter as integrações existentes durante o corte por etapas. |

A documentação prévia descreve a análise de 25 capturas. Nesta revisão, o ZIP de referência estava indisponível e a URL do fluxo não carregou na consulta. As decisões da primeira entrega usam a paleta registrada e uma composição própria da Vitrina. A confirmação visual com as capturas originais segue pendente.

## Referência recebida e onboarding

Conferidos os 25 PNGs. As telas 10–19 mostram progresso, campos em área central e estados de formulário. A Vitrina aplicou esses padrões ao fluxo próprio com indicação da etapa, retorno persistido, estado de salvamento e espera por uploads pendentes. As etapas e o contrato de publicação existentes permanecem compatíveis.

O progresso do formulário e da barra lateral agora vem do mesmo registro da loja. A verificação com Playwright cobre avanço, recarga, retorno e recuperação do nome do rascunho, em desktop e celular, com respostas do Supabase simuladas.
