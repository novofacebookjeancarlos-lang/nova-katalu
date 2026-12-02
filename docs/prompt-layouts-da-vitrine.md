# Prompt: sistema de layouts da vitrine (4 layouts)

Salve em `docs/prompt-layouts-da-vitrine.md`. Este documento complementa `AGENTS.md`, `docs/especificacao-katalu-2.md` e `docs/prompt-agente-programador.md`. Para tudo que for vitrine, layout e aparência, **este arquivo vale**.

---

## 0. Texto para colar no agente

```
Leia AGENTS.md, docs/especificacao-katalu-2.md, docs/prompt-agente-programador.md e docs/prompt-layouts-da-vitrine.md.

Tarefa: construir do zero o sistema de layouts da vitrine, com 4 layouts realmente diferentes, escolhidos
pelo lojista e configuráveis, como um tema de loja (modelo Nuvemshop).

Regra número 1: APAGUE todos os layouts que existem hoje (moda, esporte, beleza, data-layout, resolveLayout,
CSS por atributo, demos antigas). Eles não são layouts: são o mesmo componente com cores e colunas diferentes.
Não responda "já existe". Não entregue HTML solto. Tudo é código React dentro do repositório, em branch e pull request.

Ordem: fase 0 (estudar as referências), fase 1 (apagar e criar a base), fase 2 (layout 1 completo, parar e me mostrar),
depois layouts 2, 3 e 4, depois a tela de configuração do lojista, depois testes. Siga as seções deste documento.
Antes de qualquer tela abra os SKILL.md de frontend-design, ui-ux-pro-max, composition-patterns e web-design-guidelines
e escreva quais regras aplicou.
```

---

## 1. O problema atual (verificado no código)

- `src/lib/catalog.ts` define `layouts = ["moda","esporte","beleza"]` e `resolveLayout`.
- Existe **um único** componente de vitrine, `src/components/public-shop/storefront.tsx`. O "layout" é só `data-layout={layout}`, e `storefront.css` tem 36 regras como `[data-layout=moda] .vs-products { grid-template-columns:repeat(4,...) }` que mudam cor de fundo, fonte e número de colunas.
- A configuração é só `Theme = { name, segment, font, accent, logo, banner, layout, whatsapp }`. Não há configurações de layout, de botões, de preço, de seções.
- As três fontes são do sistema (`system-ui`, `Georgia`, `Palatino`).
- Consequência: trocar de "layout" só muda a pele. A estrutura da página (cabeçalho, menu, banner, cards, página do produto, sacola) é a mesma nos três.

Um layout de verdade muda a **estrutura** da página, não só a pele. Se dois layouts continuarem parecendo o mesmo ao trocar as cores, o trabalho está errado.

---

## 2. Como funciona (modelo Nuvemshop)

Pense em **três camadas independentes**:

| Camada | O que é | Muda quando o lojista troca de layout? |
|---|---|---|
| **Conteúdo** | Nome, logo, banners, WhatsApp, redes sociais, textos, produtos, categorias, fotos | **Não.** É o mesmo. |
| **Identidade (design)** | Cores, par de fontes, raio de borda, estilo de botão | **Não.** Continua igual. |
| **Layout (tema)** | Estrutura da página: cabeçalho, menu, banner, seções da home, card do produto, grade, página do produto, sacola, rodapé | **Sim.** É só isso que troca. |

Fluxo do lojista:

1. Escolhe um layout (na pré-configuração e depois em **Aparência**).
2. A loja inteira passa a usar a estrutura daquele layout: home, lista por categoria, página do produto, sacola, rodapé.
3. Ele preenche o conteúdo e a identidade uma vez. O sistema encaixa esse conteúdo nos lugares que o layout define.
4. Se trocar para outro layout, **só muda a estrutura**. Logo, banners, produtos, textos, cores e fontes continuam. Nada é perdido nem precisa ser digitado de novo.
5. Cada layout tem **suas configurações próprias** (ex.: número de colunas, estilo do menu) e há **configurações comuns** a todos (ex.: botões, preço). As configurações comuns são mantidas ao trocar. As específicas ficam guardadas por layout, então se ele voltar ao layout anterior, tudo está como deixou.
6. Antes de aplicar um layout novo, o lojista **vê a prévia** com a própria loja (os próprios produtos), e só depois clica em **Aplicar**.

---

## 3. Arquitetura

### 3.1 Pastas

```
src/features/storefront/
  config/
    schema.ts          Zod: StorefrontConfig (conteúdo, identidade, configurações)
    defaults.ts        valores padrão
    capabilities.ts    o que cada plano e modo permite (seção 5)
    resolve.ts         config + dados -> StorefrontViewModel (função pura, com testes)
  layouts/
    types.ts           LayoutDefinition, SectionId, SettingDef
    registry.ts        lista dos 4 layouts, getLayout(id)
    {layout-id}/       um por layout (seção 4)
      index.ts         definição: id, nome, descrição, seções, configurações, padrão
      shell.tsx        cabeçalho, menu, rodapé
      home.tsx         página inicial (seções)
      listing.tsx      lista e filtro por categoria e busca
      product-page.tsx página do produto
      bag.tsx          sacola
      sections/*.tsx   seções reutilizáveis só deste layout
      styles.module.css estilos isolados do layout
  shared/              só o que é realmente comum (botões, imagem, preço, seletor de variação)
  demo/                fixtures de dados para prévia e testes
```

Regras: layouts **não importam uns dos outros**. Layouts **não contêm regra de negócio**. Cada layout é carregado sob demanda (`lazy`), para a loja baixar só o layout que usa. Nada de CSS global com prefixo genérico: estilos isolados por layout (CSS Modules ou escopo equivalente).

### 3.2 O contrato do layout

```ts
type LayoutDefinition = {
  id: LayoutId;                     // "vitrine" | "editorial" | ... (nomes finais saem das referências)
  name: string;
  description: string;              // 1 frase para o lojista
  sections: SectionDef[];           // seções da home que este layout suporta, com ordem padrão
  settings: SettingDef[];           // configurações específicas deste layout (seção 6)
  defaults: LayoutSettings;
  Shell: ComponentType<LayoutProps>;
  Home: ComponentType<LayoutProps>;
  Listing: ComponentType<LayoutProps>;
  ProductPage: ComponentType<LayoutProps>;
  Bag: ComponentType<LayoutProps>;
};
```

`LayoutProps` contém **apenas** o `StorefrontViewModel`, nunca o registro cru do banco.

### 3.3 O `StorefrontViewModel` (a peça mais importante)

`resolve.ts` recebe: configuração salva, produtos e categorias, modo de venda (`catalog` ou `storefront`), plano e tela (prévia ou pública). Devolve **tudo já decidido**:

- `store`: nome, logo, banners, contato, redes, textos.
- `design`: cores (com contraste garantido), fonte, raio, estilo de botão.
- `settings`: comuns e do layout, já normalizadas.
- `capabilities`: o que está liberado.
- `purchase`: modo de compra (seção 5), com `showPrice`, `showAddButton`, `showWhatsappButton`, `showBag`, e o link do WhatsApp já montado.
- `products`, `categories`.

Os layouts **só desenham o que o view model manda**. Nunca decidem sozinhos se mostram preço, botão ou sacola. Assim nenhum layout consegue quebrar uma regra, e uma regra nova é mudada em um único lugar.

### 3.4 Onde fica guardado

A configuração continua em `stores.draft` (rascunho) e `stores.published` (publicado), mas com **schema versionado e validado com Zod**:

```jsonc
{
  "schemaVersion": 1,
  "layoutId": "editorial",
  "content":  { "name": "", "logo": "", "banners": [], "whatsapp": "", "social": {}, "texts": {} },
  "design":   { "accent": "#245EDB", "fontPair": "...", "radius": "md", "buttonStyle": "solid" },
  "settings": {
    "common":   { "purchaseMode": "...", "showPrice": true, "...": "..." },
    "byLayout": { "editorial": { "...": "..." }, "vitrine": { "...": "..." } }
  },
  "sections": { "editorial": [ { "id": "banner", "enabled": true }, ... ] }
}
```

- Salvar valida no servidor. Valor inválido ou desconhecido é descartado, nunca quebra a loja.
- Loja antiga com `layout: "moda"` etc.: uma migração converte para o layout padrão novo. Não deixe aliases de código.
- A RPC pública (`public_catalog`) devolve a configuração **já normalizada**, e omite campos que a regra de preço (seção 5) proíbe de expor.

---

## 4. Os 4 layouts

O dono vai entregar um **zip de referências** (lojas de nuvem shop e similares). Coloque em `docs/referencias/layouts/` e trabalhe a partir dele.

**Fase 0, antes de qualquer código:**

1. Para cada referência, escreva `design-system/references/{nome}.md`: cabeçalho, menu, busca, banner ou campanha, navegação por categorias, grade, **anatomia do card** (foto, selo, nome, preço, botão), filtros, página do produto (galeria, variações, botões), sacola (gaveta ou página), rodapé, tipografia, ritmo de espaçamento.
2. Escreva `design-system/layouts.md` com a **ficha dos 4 layouts**: nome, para que tipo de loja serve, qual referência inspirou cada parte, e uma tabela mostrando **o que muda entre eles** em cada área (cabeçalho, menu, banner, navegação de categorias, grade, card, página do produto, sacola, rodapé).
3. **Teste de diferença:** se dois layouts forem confundidos depois de trocar as cores e as fontes, redesenhe. Cada layout precisa ter personalidade e estrutura próprias.

Arquétipos sugeridos (as referências decidem; mude se os prints pedirem outra coisa):

| Layout | Ideia |
|---|---|
| Vitrine densa | Estilo marketplace: busca em destaque no topo, faixa de categorias, 4 a 5 colunas, cards compactos. |
| Editorial | Banner grande, cards altos com muito espaço, tipografia com personalidade, 3 a 4 colunas. |
| Minimalista | Cabeçalho limpo, 2 a 3 colunas, muito espaço, foco total na foto. |
| Departamentos | Menu de categorias lateral ou grande, filtros, alternância grade e lista, ideal para catálogos grandes. |

Cada layout implementa **todas** as telas: home, lista por categoria e busca, página do produto, sacola, rodapé, estados de carregando, vazio e erro.

Do que se copia das referências: estrutura, padrões de interação, proporções. **Não copie** logotipos, imagens, textos de marca nem código de terceiros.

---

## 5. Modo de compra, preço e plano

Esta é a regra que mais importa. O que o lojista pode escolher depende do **modo de venda** e do **plano**, e a regra vive em `capabilities.ts` e `resolve.ts`, no servidor também, nunca só na tela.

**Passo zero do agente:** descobrir no código como o plano e o modo (`sales_mode`) são guardados (veja a migração `choose_plan_during_checkout` e a tabela de assinaturas) e **relatar** que campos de plano existem. Se houver limite por plano que afete layouts ou configurações, ele entra em `capabilities.ts`. Se não houver, só o modo de venda restringe, e o sistema deve estar pronto para receber limites de plano depois sem mexer nos layouts.

### 5.1 Catálogo (WhatsApp)

O lojista escolhe o **modo de compra** da vitrine:

| Opção | O que aparece |
|---|---|
| Só botão do WhatsApp | Cada produto tem o botão que abre o WhatsApp com a mensagem do produto. Sem sacola. |
| Sacola e botão do WhatsApp | Sacola para montar o pedido e botão do WhatsApp direto. O pedido da sacola é finalizado no WhatsApp. |
| Só sacola | Sacola, e o pedido é enviado ao WhatsApp no final. (opcional; existia no sistema original) |
| Nenhum botão | Vitrine apenas para olhar. Sem sacola e sem WhatsApp no produto. |

E a opção **Mostrar preço: sim ou não**.

Quando o preço está **escondido**:
- A vitrine não mostra preço em lugar nenhum (card, página do produto, sacola, busca).
- A RPC pública **não envia** os campos de preço (esconder só na tela não basta: o preço apareceria na aba de rede do navegador).
- A mensagem do pedido para o WhatsApp lista os itens e quantidades **sem valores e sem total**. A mensagem é montada no servidor.
- Confirmar com o dono como fica o registro do pedido no painel (sugestão: o pedido guarda o preço do momento para o faturamento do lojista, mas isso não aparece para o comprador).

### 5.2 Loja virtual (pagamento online)

- **Preço sempre visível.** A opção "Mostrar preço" aparece **travada** na tela de configuração, com a explicação "Na loja virtual o preço é obrigatório para o pagamento".
- Modo de compra fixo em **sacola e checkout**. As opções "nenhum botão" e "só WhatsApp" não existem. O botão de WhatsApp pode existir só como contato para dúvidas (opcional).
- O servidor ignora qualquer tentativa de configuração que viole isso (ex.: `showPrice:false` em loja virtual vira `true` ao normalizar), e o checkout recalcula tudo no servidor (PED-01).

### 5.3 Matriz de capacidades

| Configuração | Catálogo | Loja virtual |
|---|---|---|
| Modo de compra | 4 opções | Fixo: sacola e checkout |
| Mostrar preço | Livre | Travado em sim |
| Botão do WhatsApp no produto | Conforme o modo | Opcional, só como contato |
| Sacola | Conforme o modo | Sempre |
| Desconto Pix e parcelas | Exibição opcional | Conforme pagamento da loja |

Se o lojista trocar o modo de venda, as configurações incompatíveis são **normalizadas automaticamente** (por exemplo, loja virtual força `showPrice` em sim) e a tela avisa o que mudou.

---

## 6. Configurações

Cada configuração é declarada como **dado** (`SettingDef`), e a tela de Aparência desenha os controles a partir dessas definições. Assim, adicionar uma configuração nova a um layout não exige criar tela nova.

```ts
type SettingDef = {
  key: string; label: string; help?: string;
  type: "toggle" | "select" | "segmented" | "number" | "text";
  options?: { value: string; label: string }[];
  min?: number; max?: number;
  scope: "common" | "layout";
  availableIn?: ("catalog" | "storefront")[];   // se omitido, vale para ambos
  lockedIn?: { mode: "catalog" | "storefront"; value: unknown; reason: string }[];
};
```

**Comuns (todos os layouts):** modo de compra, mostrar preço, texto do botão de adicionar (até 40 caracteres), mostrar busca, mostrar categorias no menu, barra de aviso (texto e link), botão flutuante de WhatsApp, mostrar produtos esgotados, mostrar selo de promoção, mostrar desconto Pix, mostrar parcelas.

**Do layout (exemplos, cada layout define as suas):** colunas na lista (limites próprios), estilo do card (limpo, borda, sombra), proporção da foto (quadrada, 4:5, 3:4), estilo do menu, tamanho do banner, posição das categorias, estilo da galeria do produto, mostrar produtos relacionados, estilo da sacola (gaveta ou página).

**Seções da home** (por layout): ligar e desligar e reordenar. Seções possíveis: banner, categorias em destaque, produtos em destaque, novidades, promoções, texto sobre a loja, contato e redes. Cada layout declara quais suporta e a ordem padrão.

**Identidade (iguais para todos os layouts):** cores (com contraste mínimo AA, validado), par de fontes, raio de borda, estilo de botão.

**Fontes:** trocar as três fontes de sistema por **pares de fontes curados**, hospedados no próprio projeto, carregando só o par escolhido (`font-display: swap`). Isto altera a regra de "tipografia de sistema" do `AGENTS.md` **somente para a vitrine pública**. Atualize o `AGENTS.md` e registre a decisão.

---

## 7. Tela do lojista (Aparência e pré-configuração)

Reaproveite o mesmo conjunto nos dois lugares (passo de layout, cores e fontes da pré-configuração e a tela **Aparência**):

1. **Escolher layout:** cartões dos 4 layouts, cada um com **miniatura da própria loja do lojista** (renderizada com os dados dele ou, se ainda não tiver produtos, com a demo). Botão **Ver prévia** e **Aplicar**.
2. **Identidade:** logo, banners, cores, fontes.
3. **Configurações do layout:** formulário gerado de `SettingDef`, agrupado em Compra, Exibição dos produtos, Menu e busca, Página do produto.
4. **Seções da página inicial:** lista com ligar/desligar e arrastar.
5. **Prévia ao vivo:** a vitrine **real** (mesmos componentes) alimentada pelo rascunho, alternando **celular** e **computador**, e navegando por home, lista, produto e sacola.
6. **Publicar alterações**, com aviso de alterações não publicadas.

Os controles travados mostram o motivo ao lado (por exemplo, "Na loja virtual o preço é obrigatório"). Nenhum controle some sem explicação.

---

## 8. Apagar o que existe (primeiro commit)

Apague e confirme com busca no código que **nada** restou:

- `layouts`, `Layout`, `layoutNames`, `resolveLayout` de `src/lib/catalog.ts`.
- `data-layout` e todas as regras `[data-layout=...]` de `storefront.css`.
- `src/components/storefront.tsx` e os componentes de `public-shop/` que forem do modelo antigo (reaproveite só o que for realmente comum, movendo para `features/storefront/shared`).
- `src/lib/store-demos.ts` e a barra de demonstrações. Crie fixtures novas, uma por layout, em `features/storefront/demo`, usadas só para prévia e testes.
- As três fontes de sistema da tela de Aparência e as cinco cores fixas.

Entregar no primeiro commit: o projeto compilando com um layout provisório mínimo, para nada ficar quebrado, e a migração que converte `layout: "moda" | "esporte" | "beleza"` salvos nos rascunhos para o layout padrão novo.

---

## 9. Qualidade

- Mobile primeiro (390 px) e desktop (1440 px). Sem rolagem horizontal. Imagens com tamanho definido e carregamento tardio, sem salto de layout.
- Acessibilidade: HTML semântico, foco visível, navegação por teclado (menu, sacola, seletor de variação), rótulos, contraste AA, teste com `axe-core`.
- Desempenho: layout carregado sob demanda, fonte só do par escolhido, imagens redimensionadas.
- Estados: carregando, vazio, erro e produto esgotado em todas as telas de todos os layouts.
- Arquivo com até 300 linhas. Se um `home.tsx` crescer, divida em seções.
- Textos em português do Brasil, escritos por pessoa, sem aparência genérica de IA.

**Testes obrigatórios**

1. `resolve.ts`: matriz modo de venda e configurações: loja virtual sempre com preço, catálogo sem preço não expõe preço, cada modo de compra mostra os botões certos, mensagem do WhatsApp sem valores quando o preço está escondido.
2. Contrato: todo layout do registro renderiza home, lista, produto e sacola com a fixture, sem erro, e respeita o view model.
3. Troca de layout mantém conteúdo, identidade e configurações comuns, e preserva as configurações do layout anterior.
4. Servidor: configuração inválida é normalizada; a RPC pública não envia preço quando escondido.
5. Busca no código: nenhuma referência a `moda`, `esporte`, `beleza` ou `data-layout`.
6. Capturas (Playwright) de cada layout em home, categoria, produto e sacola, em 390 e 1440 px, anexadas ao pull request.

---

## 10. Ordem de execução

| Fase | Entrega | Parar para aprovação? |
|---|---|---|
| 0 | Estudo do zip, `references/*.md`, `layouts.md` com as 4 fichas e a tabela do que muda | **Sim**, o dono aprova os 4 layouts no papel |
| 1 | Apagar o antigo, `schema`, `defaults`, `capabilities`, `resolve`, tipos, registro, migração, testes da matriz | Não |
| 2 | **Layout 1 completo** (todas as telas e configurações) com capturas | **Sim**, o dono aprova o padrão de qualidade |
| 3 | Layouts 2, 3 e 4, um por vez, cada um com capturas | Sim, a cada layout |
| 4 | Tela Aparência e passo de layout da pré-configuração, prévia ao vivo, publicar | Sim |
| 5 | Testes completos, auditoria final, atualização do `AGENTS.md` e dos documentos | Não |

Relatório de cada fase: o que foi feito, o que foi verificado e como, o que **não** foi testado, o que mudou nos documentos. Nada de "pronto" sem `check`, `test`, `build`, `check:ui` e capturas.

---

## 11. Perguntas que o agente deve fazer ao dono (uma vez, antes da fase 1)

1. Em catálogo com preço escondido, o pedido guarda o valor no painel para faturamento, ou fica sem valor?
2. Existe layout exclusivo de algum plano, ou todos os layouts valem para todos os planos?
3. O modo "só sacola" (sem botão direto de WhatsApp) entra na versão 1?
4. Autorização para trocar as fontes de sistema por pares de fontes hospedados no projeto, só na vitrine.
## Atualização de direção do proprietário

A revisão da fase 0 passa a prever cinco lojas compactas: Geral, Moda, Fitness, Tênis e Beleza. A proposta anterior de Galeria e os banners dominantes foram retirados. A plataforma original é referência de composição e comportamento, junto dos prints externos. A implementação será nova, no repositório da Nova Katálu. A matriz e as diferenças estruturais ficam em [design-system/layouts.md](../design-system/layouts.md). As cinco vitrines terão cards com destaque comercial e página de produto própria. Preço, Pix, parcelas e ação de WhatsApp obedecem ao modo de venda e às configurações da loja. As demais etapas e aprovações continuam conforme este documento.
