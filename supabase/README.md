# Arquivos do banco remoto

Esta pasta contém o SQL já existente do projeto. A organização dos arquivos não executa SQL, não aplica migrações e não comprova o estado de um ambiente remoto.

| Caminho | Finalidade |
| --- | --- |
| [schema.sql](schema.sql) | Definição SQL versionada das tabelas e políticas do projeto |
| [migrations/](migrations/) | Alterações incrementais existentes, em ordem cronológica |
| [repair_schema.sql](repair_schema.sql) | Script de reparo para ambientes anteriores; exige análise específica |

Os nomes e conteúdos das migrações foram preservados. Não reorganize nem renumere arquivos já usados por um ambiente. Alterações futuras no schema precisam de uma tarefa própria, revisão e verificação no ambiente correspondente; publicar o frontend não aplica essas mudanças.

O Supabase mantém migrações SQL em `supabase/migrations/`, com histórico próprio de aplicação. Consulte o [guia oficial de migrações](https://supabase.com/docs/guides/deployment/database-migrations) para o fluxo da ferramenta. Este repositório não contém uma configuração completa de stack local da CLI; não presuma que basta executar comandos de reset ou push nesta pasta.

O cliente usa tabelas de auditoria e políticas baseadas no usuário. A configuração fica em [src/services/supabase.ts](../src/services/supabase.ts) e o contrato de envio/recebimento em [cloud-sync.ts](../src/services/cloud-sync.ts). Os dados locais e as limitações de sincronização estão em [docs/dados.md](../docs/dados.md).

Em 09/12/2026 foi aplicada a [migração de backups protegidos](migrations/20261209132701_protected_device_backups.sql) ao projeto BIPTAG. A tabela `biptag_backups` guarda versões completas por aparelho; `biptag_backup_catalog` lista as mais recentes; `biptag_store_backup` confirma a gravação atômica. As quatro auditorias antigas foram copiadas para versões independentes, sem alteração dos dados originais. O arquivo local foi alinhado à versão registrada no servidor.

As tabelas antigas permanecem para compatibilidade. O cliente atualizado não faz upsert nelas nem recebe/aplica seus dados automaticamente. `animalWatches`, `registrationFarms` e `registeredTags` continuam sendo usadas localmente, mas agora também entram em versões de backup. Consulte [dados e recuperação](../docs/dados.md) antes de qualquer alteração no contrato.
