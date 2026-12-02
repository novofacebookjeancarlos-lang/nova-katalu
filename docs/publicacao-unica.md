# Publicação única da nova Katálu

O único Worker de produção autorizado é `nova-katalu`. A plataforma anual (katalu.com.br) não faz parte deste repositório.

- `.github/workflows/release-production.yml`: publica apenas main no Worker nova-katalu, mantendo os gates existentes.
- `.github/workflows/quality.yml`: testes e evidências locais de CI, sem publicar nenhum Worker.
- `vitrina-homologacao`: Worker histórico de homologação. O GitHub Actions não deve mais implantá-lo. Caso ainda exista uma conexão nativa de Workers Builds com GitHub, desconectá-la no painel Cloudflare antes de aposentar o Worker. Conferir rotas, dependências e bindings antes de excluir. Não excluir banco, buckets ou recursos compartilhados.

A mudança no repositório não remove uma integração nativa configurada fora dele e não exclui o Worker histórico.
