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

`animalWatches`, `registrationFarms` e `registeredTags` permanecem locais nesta versão. Não crie tabelas remotas para elas como parte de uma limpeza do projeto.
