# Consolidação — 03/12/2026
- Base: main c8790ef66eb06507f7c765f621d82c034814d476 (simulador v2, correção de clique e miniaturas).
- PR #88 é a referência integrada; #78/#81 e #79/#84 são alternativas de limites/Stream. Adotado contador incremental com proteção por inserção e limite de 25 MB do #78/#79, mantendo lock por loja, validação financeira, reserva, APIs e player integrados do #88. Não instalar as duas propostas de SQL nem dois adaptadores.
- PR #86 possui upgrades adicionais (domínio, IA, feed, ERP) e seu escopo não é substituir o checkout personalizado. Seu CSS corrigido já está na main.
- Nenhum SQL candidato foi aplicado ao banco hospedado; cobrança personalizada e Stream ainda são Sandbox, com flags desligadas. Não publicar #88 sem validação do banco e do fluxo financeiro.
