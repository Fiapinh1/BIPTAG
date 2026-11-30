# Dados locais e sincronização

## IndexedDB

O banco [biptag-db](../src/db/db.ts) é definido pelo Dexie e está na versão **8**. A persistência pertence ao navegador e à origem do site, não à pasta dos fontes. `localhost`, um endereço de preview e o domínio publicado têm armazenamentos distintos.

| Tabela local | Responsabilidade | Sincronização de auditorias |
| --- | --- | --- |
| `audits` | Fazenda, arquivo, estado e datas da auditoria | Sim, com conta e ambiente compatível |
| `tagAssignments` | Base importada | Sim |
| `effectiveTagAssignments` | Interpretação efetiva dos vínculos | Sim, quando a tabela remota está disponível |
| `auditRecords` | Evidências, decisões e histórico de correções | Sim |
| `importIssues` | Avisos da importação | Sim |
| `knownIssues` | Erros de SmartTags | Sim, quando a tabela remota está disponível |
| `registrationFarms` | Fazendas do cadastro inicial | Não; apenas local |
| `registeredTags` | Vínculos cadastrados sem auditoria | Não; apenas local |
| `animalWatches` | Animais procurados por fazenda e brinco | Não; apenas local |

O estado efetivo não substitui a evidência física. A reconciliação é definida em [reconciliation.ts](../src/services/reconciliation.ts) e a gravação em [audit-engine.ts](../src/services/audit-engine.ts).

## Migrações locais

As versões antigas permanecem em `db.ts` para atualizar bancos já instalados. A versão 7 acrescentou o cadastro inicial; a versão 8 acrescentou os animais procurados. As novas tabelas não exigem apagar as anteriores.

Não renomeie tabelas, altere índices únicos ou remova versões antigas como parte de uma limpeza de pastas. O [teste de atualização](../tests/animal-watches-upgrade.test.ts) verifica a preservação de dados da versão 7 ao abrir a versão 8.

## Estado de navegação e rascunhos

O app usa armazenamento do navegador para restaurar a tela e a auditoria selecionadas, além de preferências e rascunhos do cadastro. Esses dados não são um backup do IndexedDB. Alterar a pasta do código não altera o banco se a origem permanecer a mesma; alterar host, protocolo ou porta cria outro contexto de armazenamento.

## Conta e Supabase

O cliente já implementa autenticação e sincronização opcional das auditorias. A implementação está em [supabase.ts](../src/services/supabase.ts), [cloud-sync.ts](../src/services/cloud-sync.ts) e nas telas de conta em [App.tsx](../src/App.tsx). Não se trata apenas de uma funcionalidade futura, como descrito em parte do material histórico.

O cliente espera `audits`, `tag_assignments`, `effective_tag_assignments`, `audit_records`, `import_issues` e `known_issues` no ambiente remoto. Há tratamento de compatibilidade para tabelas/colunas ausentes; uma tabela não disponível não deve ser descrita como sincronizada com sucesso.

Esta documentação descreve o contrato do código. Não comprova que todo projeto remoto esteja provisionado nem que todos os registros do aparelho já tenham sido enviados. Para os arquivos SQL, veja [supabase/README.md](../supabase/README.md).

### Variáveis de configuração

| Variável | Uso |
| --- | --- |
| `VITE_SUPABASE_URL` | URL pública do projeto |
| `VITE_SUPABASE_ANON_KEY` | Chave pública/anon utilizada pelo cliente |

Os valores de exemplo estão em [.env.example](../.env.example). Variáveis `VITE_` fazem parte do código entregue ao navegador; nunca coloque uma chave de serviço ou outro segredo nelas.

O código atual contém URL e chave pública de fallback. Se uma das variáveis estiver ausente, a configuração pode combinar um valor de ambiente com um fallback. Defina o par completo para usar outro projeto. A remoção ou mudança desse comportamento exige uma tarefa própria; não foi feita na organização das pastas.

Os arquivos `.env*` são ignorados pelo Git, com exceção de `.env.example`. Não publique o conteúdo do `.env` em issues, diagnósticos ou guias.

## Conservação e recuperação

Fechar o navegador não equivale a apagar o banco. Entretanto, limpar os dados do site, usar outro navegador ou desinstalar com remoção de armazenamento pode retirar o acesso aos dados locais.

A exportação Excel é um relatório dos registros e vínculos; não é uma cópia completa restaurável do banco. A sincronização de auditorias também não cobre cadastros iniciais ou estrelas. Preserve esses limites ao orientar usuários sobre recuperação.

Mover ou remover arquivos deste repositório não deve executar operações de limpeza do armazenamento do navegador nem SQL no ambiente remoto.
