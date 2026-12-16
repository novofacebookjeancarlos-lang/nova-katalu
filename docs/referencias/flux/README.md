# Referência visual oficial — Flux Dashboard

Ordem expressa do proprietário: 15/12/2026. Aplicação exclusiva à futura reconstrução administrativa (desktop). Não iniciar reconstrução sem a especificação do Coordenador.

## Origem e integridade
- Material recebido: flux-dashboard-capturas(1).zip (originalmente referido como flux-dashboard-capturas.zip).
- Fonte declarada no LEIA-ME original: https://dashboardpack.com/live-demo-preview/?livedemo=391457
- ZIP: 11.774.636 bytes; SHA-256 `a3e28a5f6b3c82b55a31537fc44051ac3dba8b1fdfdfa92744ba691503ba0b1c`.
- CRC e decodificação JPEG conferidos: 117 capturas, 43 páginas + 74 estados, oito grupos. Índice original e arquivo LEIA-ME totalizam 119 entradas.
- Capturas desktop em janela CSS 1363 × 936 segundo o LEIA-ME; os tamanhos reais variam por arquivo, inclusive páginas completas. O próprio LEIA-ME registra que capturas 1920 × 1080, 390 × 844 e cobertura integral de todas as rotas/estados não foram comprovadas.
- Estado atual: **registro e índice versionados; transferência dos JPEGs para o GitHub ainda pendente**. O pacote local preparado contém todos os originais intactos, com SHA256SUMS individual. Não declarar arquivo ausente como já armazenado no Git.

## Localização
Branch exclusiva `referencias/flux-dashboard`, pasta `docs/referencias/flux`. Índice: [INDICE.md](INDICE.md). Destino dos JPEGs: `originais/<grupo>/<nome-original>.jpg`. Não importar nem copiar para src/, public/, bundle, build, assets servidos ou Worker. Não fazer merge da branch de referências na main; futuro registro textual na branch de implementação deve apontar para o commit de referência verificado. Não substituir os JPEGs por thumbnails, reencodes ou recortes. Manter nomes originais e hashes.

## Autoridade
Para desktop administrativo, as capturas Flux são referência obrigatória, não mera inspiração. Reproduzir tipografia e pesos, paleta, espaçamentos, alinhamentos, proporções, sombras e bordas, ícones, sidebar, cabeçalhos, cards, gráficos, tabelas, formulários, modais e hierarquia. Adaptar apenas conteúdo, marca Katálu e funcionalidades reais; não inventar funcionalidade a partir de páginas de demonstração. Não copiar ativos de marca ou código do template sem licença aplicável. Preservar tokens centralizados e separação da paleta/estrutura; não adotar autoridade paralela nem mudar regras de negócio. Referências anteriores (Remote/TailAdmin) deixam de ser autoridade estética de novas telas administrativas, mas permanecem histórico e compatibilidade dos consumidores legados. Vitrines públicas permanecem fora do escopo.

No mobile, criar experiência nativa premium inspirada na Apple, não desktop encolhido: navegação inferior flutuante com indicador animado, bottom sheets, ergonomia, safe areas, foco/teclado, microinterações e redução de movimento; toque de 44 px e contraste WCAG AA. Não há referência mobile Flux homologada no material recebido.

## Gate visual de cada futura missão
1. Identificar a captura original e estado correspondente pelo índice. Usar dados demonstrativos equivalentes, fontes carregadas, viewport e escala comparáveis. Preservar original; recortes são apenas derivados de análise.
2. Renderizar a implementação real, não mockup. Capturar em 360/390/768/1024/1440/1920 e na dimensão da referência desktop comparável; tratar imagens de página completa com a mesma região/scroll.
3. Entregar lado a lado original e candidato, diff/overlay das regiões equivalentes e análise de tipografia, geometria, cores e estados. Documentar adaptações funcionais inevitáveis e divergências. Não mascarar divergências com tolerância elevada ou recortes seletivos; não confundir dados diferentes com defeito estrutural.
4. Preservar gates funcionais, segurança, acessibilidade e catraca. A aprovação visual do Coordenador/proprietário não dispensa esses gates.

**Escopo imediato:** somente referência; sem alterações de produção, telas, tokens, dependências ou regras funcionais.