# Evidências de execução — EVA 01
Run https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47375342001, SHA 5681c2d57436860ce55b4707369013bdc013ff70. Conclusão: FAILURE (esperada no inventário de migrações, audit de dependências e erro SAST); nenhuma etapa de deploy. Os arquivos executáveis são os mesmos do relatório posterior, salvo futuras mudanças.
- npm ci: concluído; npm reportou 8 vulnerabilidades.
- Typecheck (tsc --noEmit): aprovado.
- Arquitetura: script executado.
- Fundação: 5/5, incluindo PGlite reconstruído com todos os SQL e teste de dois tenants, viewer, administrador AAL1/AAL2, suspensão e revogação. PGlite não é restauração real nem valida JWT/Worker; bootstrap simulado.
- Regressão: 178/178; zero falhas.
- Vite build: concluído.
- Scanner do bundle: nenhum padrão de credencial privilegiada encontrado.
- Gitleaks no histórico: sucesso; no leaks found.
- Auditor de migrações: falha deliberada por 2 versões duplicadas (4 arquivos); não corrigir em produção.
- npm audit: 8 alertas, 7 high e 1 moderate. Confirmada presença de dependências com advisories, NÃO exploração no Worker. Caminhos reportados: fflate (direta, moderada), vite (direta dev), wrangler/miniflare (dev) e sharp, undici, ws, zod transitivas. fflate GHSA-px8p-9vwx-vf98 trata unzipSync/ZIP64; importador revisado usa Unzip/UnzipInflate, verificar outras chamadas antes de confirmar alcançabilidade. Planejar atualização coordenada de fflate (0.8.3 indicada), Vite (8.4.1 indicada), Wrangler (4.171.0 indicada) e resolução transitiva, reexecutar npm audit, build, matriz e runtime. Não executar npm audit fix --force indiscriminadamente. Não alteramos pacote/lock.
- Semgrep CE 1.188.0: executado, retorno com 0 resultados e 1 erro; scan INCONCLUSIVO. JSON privado foi descartado sem exposição. Próxima revisão: repetir configs separadas e registrar apenas tipo/código de erro sanitizado; usar conjunto local de regras fixado por hash para eliminar dependência do registry. Não declarar ausência de vulnerabilidades.
- Playwright completo, backup/restore real, paridade de schema isolado Supabase, revisão integral de RPC/HTTP, configuração R2/Worker e JWT expirado: pendentes. Não executar contra produção.
- Prova local adicional: Node 22.16, 4/4 testes do auditor; hashes de blob 256a6ae49257917e5988dfe7c68ddc781abb786c e 4800eeaec79bb7e96d834f27657cf1a79e6233c6 confirmados no GitHub.
- Base release: run 47365180498 success, versão Worker publicada 60ca3895-8a4c-40d6-b6e8-4dde26161086 em 15:29:19 UTC. Versão atualmente ativa ainda precisa validação por fonte atual (aba Cloudflare anterior à publicação).
Status final: fundação validada parcialmente, bloqueios documentados. Não promover esta branch até revisão do coordenador. Sem alterações de produção.
