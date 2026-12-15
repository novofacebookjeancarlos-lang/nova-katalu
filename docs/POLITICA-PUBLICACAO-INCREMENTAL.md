# Política de publicação incremental

Decisão do proprietário — 15/12/2026.

Antes de integrar na main: build, TypeScript, testes funcionais críticos, segurança, permissões, contratos de banco e checkout devem passar conforme o escopo. Preservar a proteção de PR e a integração com a main atual; não realizar merge se houver falha crítica conhecida.

A auditoria Autoridade visual (CSS/geometria, acessibilidade, capturas e pixels) roda na main após integração ou por execução manual, independente do deploy. F02 mantém a verificação funcional de checkout e a suíte de build/tipos/unidade no PR; a comparação visual, captura, compatibilidade e sondas de overflow passam a rodar na main ou manualmente. As falhas continuam visíveis, os testes e tolerâncias não são removidos. A referência TailAdmin pode ser recapturada manualmente.

O agente com navegador deve revisar a versão publicada com conta de teste, priorizar regressões que impeçam o uso e entregar correções incrementais. Manter rollback e verificar saúde/versão publicada. Não afetar dados reais, a plataforma antiga ou serviços pagos. Não confundir auditoria informativa com aprovação visual integral.
