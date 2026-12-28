# Dados locais, backups e recuperação

## Gravação no aparelho

O [banco biptag-db](../src/db/db.ts) usa Dexie/IndexedDB e está na versão **9**. Uma conferência confirmada é gravada localmente antes de qualquer envio. O backup não faz parte do caminho que precisa terminar para liberar a próxima leitura.

O armazenamento pertence ao navegador e à origem do site. `localhost`, preview e domínio publicado têm bancos separados. Fechar o app normalmente conserva o trabalho; limpar os dados do site pode removê-lo. A proteção adicional de armazenamento persistente é solicitada pelo usuário nas configurações e depende do navegador.

| Tabelas locais | Conteúdo | Proteção adicional |
| --- | --- | --- |
| `audits`, `tagAssignments`, `effectiveTagAssignments`, `auditRecords`, `importIssues`, `knownIssues` | Auditoria, base, evidências, histórico, interpretação e erros de SmartTags | Versões de backup por auditoria |
| `registrationFarms`, `registeredTags`, `animalWatches` | Cadastro sem auditoria e animais procurados | Versões de backup do conjunto de cadastros/marcações |
| `backupStates` | Conta vinculada ao conjunto e última confirmação recebida | Metadados locais; não substituem os dados de campo |
| `backupJobs` | Última versão pendente de cada conjunto, com UUID, hashes e conteúdo | Fila persistente de envio |
| `auditTrash` | Cópia completa antes de retirar uma auditoria da lista | Recuperação local e inclusão no backup em arquivo |

As migrações anteriores continuam em `db.ts`. A versão 9 apenas acrescenta três tabelas. Os testes verificam a conservação de bancos existentes nas versões 7 e 8, sem apagar ou reclassificar leituras.

## Backup automático

[backup-controller.ts](../src/services/backup-controller.ts) acompanha alterações locais e agenda o trabalho em segundo plano. O primeiro envio é agendado após aproximadamente 3 segundos. Os ciclos seguintes respeitam um intervalo mínimo de 15 segundos, com verificação periódica de 20 segundos enquanto o app está aberto. O sistema operacional pode suspender tarefas quando o aplicativo está em segundo plano.

Com uma conta conectada, [backup-queue.ts](../src/services/backup-queue.ts) captura cada auditoria em uma transação de leitura consistente. Cadastro inicial e estrelas formam outro conjunto. Alterações ainda não confirmadas são consolidadas na fila; a fonte continua sendo o IndexedDB, inclusive se o app fechar antes da próxima captura.

Cada conjunto é vinculado à primeira conta que o protegeu. Trocar de conta não reatribui nem envia automaticamente os conjuntos já vinculados à outra conta. A tela informa essa condição. Uma restauração escolhida pelo usuário cria dados independentes e pode ser protegida pela conta atual.

O conteúdo é uma versão completa restaurável, comprimida com gzip quando suportado. Apenas conjuntos alterados geram uma nova versão. Não há envio de toda a base a cada leitura nem deduplicação destrutiva de versões antigas.

[cloud-sync.ts](../src/services/cloud-sync.ts) envia cada versão para `biptag_store_backup`. A confirmação precisa corresponder ao UUID, à conta e aos dois hashes esperados, com data recebida do servidor. Um envio sem resposta por 15 segundos permanece pendente. A repetição do mesmo UUID é idempotente.

Uma leitura ou correção feita durante o envio não é marcada como protegida pela confirmação anterior. A fila só remove o item quando seu UUID ainda é o mesmo. Os campos históricos `syncStatus` não são modificados em massa e não são mais a indicação de backup para o usuário.

As marcações de animais guardam a finalidade opcional `purpose`: `locate` (localizar) ou `no_collar` (não colocar colar). Ausência do campo mantém o comportamento antigo de localizar. A restrição de colar independe do estado de encontro e só muda por edição explícita da finalidade ou remoção. O cadastro inicial consulta essa marcação na mesma transação IndexedDB que grava o vínculo, preservando o vínculo anterior se uma correção for bloqueada. Não há migração de tabelas ou alteração do transporte Bluetooth/NFC.

Os backups preservam a finalidade. Ao restaurar o conjunto de cadastros, a fazenda recuperada recebe cópias independentes de suas marcações sob o novo nome, além da conservação dos avisos originais usados em auditorias. Um nome de recuperação já usado por marcações é evitado, sem sobrescrever ou combinar restrições existentes.

Sem internet, os dados e a fila ficam no aparelho. Ao voltar a conexão ou reabrir o app, o processamento tenta continuar. O indicador distingue envio, confirmação, pendência e falha. Confirmação de uma versão anterior não significa que alterações posteriores já chegaram ao servidor.

A mensagem não ocupa uma faixa fixa. [BackupFeedback.tsx](../src/components/BackupFeedback.tsx) oferece um aviso flutuante de aproximadamente 3,5 segundos ao puxar para baixo no topo da área de conteúdo ou usar **Opções → Fazer backup agora**, na conferência. A ação reutiliza o envio manual versionado existente; não recarrega a página, não recebe backups e não substitui dados. O horário exibido vem dos comprovantes persistidos; sem comprovação não há mensagem de backup confirmado. Conferências posteriores continuam sujeitas à fila automática.

O gesto ignora campos, controles, rolagem de listas internas, movimentos curtos/laterais, múltiplos dedos e conteúdo que já está rolado. O botão continua disponível para teclado e navegadores sem suporte ao gesto. Avisos de falta de conta, offline ou falha também desaparecem; os detalhes e os estados duradouros permanecem em Meu Perfil. Não é necessário acionar o botão após cada animal: o envio automático continua ativo.

## Proteção no servidor

A [migração protected_device_backups](../supabase/migrations/20261209132701_protected_device_backups.sql) foi aplicada ao projeto BIPTAG em 09/12/2026. Ela acrescenta:

- `biptag_backups`: versões independentes por conta, auditoria/conjunto e aparelho, sem vínculo de exclusão com as tabelas antigas de auditoria;
- `biptag_backup_catalog`: visão com `security_invoker` que lista a versão mais recente de cada conjunto/aparelho;
- `biptag_store_backup`: função `security invoker` que grava atomicamente e retorna o comprovante da versão;
- uma cópia inicial das quatro auditorias antigas, com seus 396 registros de histórico, sem modificar ou excluir as tabelas originais.

Contas autenticadas têm somente `SELECT` e `INSERT` na tabela nova, com RLS de propriedade. Não têm `UPDATE`, `DELETE` ou `TRUNCATE`. Acesso anônimo à tabela e à função foi revogado. Repetir um UUID com conteúdo diferente falha. O hash dos bytes recebidos é validado pelo banco e novamente pelo cliente ao receber uma versão.

Os testes SQL verificaram isolamento entre contas, dois dispositivos, repetição de envio, imutabilidade, rejeição de conteúdo inválido e ausência de permissão para alterar/apagar. A cópia inicial foi verificada por contagem e integridade. O diagnóstico de segurança não apontou problema nas tabelas/visão/função novas; existe um aviso anterior de configuração de proteção de senhas no Auth, fora desta alteração.

Não há descarte automático das versões. O espaço ocupado cresce com o uso; uma política futura de retenção precisa preservar pontos de recuperação e ter escopo explícito. Versões da aplicação anteriores a esta migração ainda podem escrever nas tabelas antigas, mas não têm uma rotina que sobrescreva ou apague os backups novos. Atualize os aparelhos antes de usar o fluxo novo.

## Receber e recuperar: escolha manual

Em **Configurações → Conta e backups → Escolher backup para receber**, o usuário consulta o catálogo. A consulta não escreve no banco local. Cada item informa fazenda/conjunto, aparelho, data e quantidade de registros. **Ver versões anteriores** pagina o histórico daquele conjunto/aparelho; receber um backup traz o conteúdo integral de uma única versão, sem o limite de linhas das consultas de registros antigas.

**Restaurar como cópia** verifica a integridade e pede confirmação. [backup-data.ts](../src/services/backup-data.ts) insere novos IDs e remapeia as referências internas em uma transação. A interpretação efetiva da cópia é recalculada pelo motor existente a partir das evidências, cobrindo uma captura entre a gravação física e a atualização da interpretação. A auditoria existente não é atualizada. A fazenda mantém o nome para que a busca e as marcações por brinco continuem funcionando; a lista identifica a cópia recuperada.

Cadastros recuperados entram em fazendas separadas com sufixo de recuperação, preservando vínculos existentes. Estrelas já existentes para o mesmo brinco/fazenda permanecem como estão. Backups anteriores do servidor são convertidos apenas ao selecionar sua recuperação.

Entrar na conta, abrir a tela inicial ou entrar em Revisão não baixa nem aplica dados de outro aparelho. Os recebimentos periódicos e o recebimento automático ao fazer login foram removidos.

## Lixeira e arquivo completo

**Mover para a lixeira** primeiro guarda a auditoria completa e depois retira os dados da lista, na mesma transação. Se guardar a cópia falhar, a retirada inteira é revertida. Nenhum `DELETE` é enviado à nuvem. A última versão da lixeira também pode completar seu backup pendente. Recuperar da lixeira cria uma cópia e conserva a entrada original na lixeira.

[backup-file.ts](../src/services/backup-file.ts) produz o arquivo `.json` completo, com auditorias, cadastros, estrelas e lixeira. A geração usa uma leitura consistente. A restauração verifica formato/hashes de todos os conjuntos antes de escrever e usa uma transação para a operação inteira. Falha em qualquer conjunto não deixa restauração parcial.

O Excel permanece um relatório; o arquivo JSON é a cópia restaurável. Guarde o arquivo fora do aparelho e em local seguro. Backup na nuvem só protege alterações cujo recebimento foi confirmado: sem conexão, a perda física do aparelho ainda pode retirar alterações não enviadas.

## Configuração e origens

O cliente Supabase permanece em [supabase.ts](../src/services/supabase.ts), com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Defina o par completo ao usar outro projeto; há URL e chave pública de fallback no código anterior. Variáveis `VITE_` são públicas: nunca inclua uma chave de serviço.

`.env*` é ignorado pelo Git, exceto [.env.example](../.env.example). Tokens e senhas não entram em arquivos de backup. Preferências, tela selecionada e rascunhos de digitação não equivalem a conferências confirmadas e não são uma garantia de backup.
