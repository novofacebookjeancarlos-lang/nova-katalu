# Verificação de schema M09 por Session Pooler

SEG/ARQ — somente metadados, sem ativação ou alteração no banco oficial.

Projeto fixo: `kzimrbknxnmczssirguu` (região us-west-2, confirmada em metadados do Supabase). A estação administrativa deve copiar o host do painel Connect > Session pooler, porta 5432, e usar o usuário dedicado `nova_katalu_schema_readonly.kzimrbknxnmczssirguu`. O host direto oficial continua aceito com o usuário sem sufixo. Não usar postgres, service_role, porta 6543 ou outra referência de projeto. O ambiente protegido de release recebe os secrets NOVA_KATALU_SCHEMA_READONLY_DSN (URI com sslmode=verify-full, senha percent-encoded) e NOVA_KATALU_SCHEMA_CA_PEM (certificado CA oficial do painel). Nenhuma credencial deve ser copiada para logs ou chat.

O DBA deve provisionar o leitor isolado sem privilégios administrativos, sem associação a outros papéis e apenas leitura do ledger e metadados necessários; não criar ou alterar o papel por este workflow. O cliente psql usa TLS verify-full com CA temporária privada, sem PGOPTIONS de startup, e estabelece o snapshot REPEATABLE READ READ ONLY com SET LOCAL. Rejeita credenciais ou parâmetros de outro projeto. O schema/ACL deve continuar idêntico à evidência homologada. Conectividade autenticada, cadeia CA real, privilégios do leitor e fingerprint instalado permanecem verificações operacionais antes da publicação; testes sintéticos não são prova de conexão real.

Referências oficiais: https://supabase.com/docs/guides/database/psql e https://supabase.com/docs/guides/database/connecting-to-postgres.
