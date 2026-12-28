# Histórico do BIPTAG Web

## 2026-12-28 — Marcação antes do vínculo e animais sem colar

- Escolha Localizar animal ou Não colocar colar na estrela, com observação opcional e compatibilidade das marcações anteriores.
- Aviso junto ao brinco antes de salvar, inclusive em correções; procura confirmada antes do cadastro, sem aviso tardio após a gravação.
- Restrição de colar verificada atomicamente na gravação local pelos três leitores, com ou sem planilha e sem liberação por confirmação de animal novo.
- Informar outro brinco mantém a tag lida para o próximo animal; a lista identifica os brincos que não devem receber colar sem contá-los como cadastrados.
- Finalidades mantidas ao renomear, nos backups e nas cópias independentes restauradas; marcas originais preservadas.

## 2026-12-22 — Renomear fazenda no cadastro de tags

- Lápis na lista Cadastros de tags para editar o nome de uma fazenda, com salvar/cancelar e proteção contra duplicidade.
- Mantidos identificador, vínculos, histórico, lista/lotes, padrão manual e rascunho da próxima tag.
- Avisos de brincos acompanham o novo nome em cópias independentes, preservando os usados por auditorias anteriores.
- Gravação atômica, proteção contra edição concorrente e conflitos de avisos, funcionamento offline e backups existentes.

## 2026-12-22 — Importação somente das linhas válidas

- Prévia com contagem de animais válidos e linhas com erro, número da linha e motivo.
- Opção explícita Ignorar erros e continuar; brincos com letras, vazios ou fora do limite não são aceitos.
- Ocorrências de brinco em lotes diferentes excluídas da seleção válida, sem atribuição automática de lote.
- Nenhuma importação quando todos os brincos são inválidos; nova confirmação ao trocar de arquivo.
- Cabeçalhos inválidos continuam bloqueando a leitura; revisão funciona no novo cadastro e em fazendas existentes.

## 2026-12-21 — Compatibilidade da lista de animais no celular

- Leitura de CSV/Excel pelo conteúdo, preservando arquivos com extensão ou MIME alterados no compartilhamento.
- Decodificação de texto UTF-8, Windows-1252 e UTF-16 com BOM, mantendo acentos e identificadores.
- Seleção de arquivo preservada até a conclusão da leitura e alternativa FileReader para navegadores sem arrayBuffer.
- Mensagens distintas para falha de acesso/conteúdo e orientações de cópia local na ajuda, sem alterar as regras do cadastro.

## 2026-12-21 — Download do modelo de brincos

- Atalho Baixar modelo junto ao seletor da lista, no novo cadastro e em fazendas existentes.
- Excel gerado offline com os 11 cabeçalhos, três exemplos fictícios e aba Como preencher.
- Orientações no ícone de ajuda e preservação do arquivo selecionado e dos cadastros.

## 2026-12-21 — Cadastro de tags com lista de animais

- Modos Sem planilha e Com planilha, com importação de brincos e lotes em CSV/Excel e prévia antes de salvar.
- Confirmação explícita de novos brincos fora da lista, preservando a tag para correção e as proteções contra duplicidade.
- Progresso da lista original separado dos novos animais, lote discreto, busca por lote e lista de animais ainda sem tag.
- Importação opcional em fazendas já existentes sem substituir vínculos ou listas previamente importadas.
- Lista/lotes incluídos nos backups locais/protegidos e recuperação independente, com compatibilidade com cadastros anteriores.
- Leitores, estrelas, últimos cadastros, auditorias e formatos de exportação preservados.

## 2026-12-14 — CSV no padrão de importação

- Exportação de Novas tags com escolha entre Excel existente e CSV no modelo fornecido.
- Seleção de TAG1, TAG2 ou TAG3 antes de baixar cada CSV; brinco em Animal number e demais campos vazios.
- Preservados os 11 cabeçalhos originais, sua ordem, o separador por vírgula e os identificadores como texto literal.
- Geração local/offline sem alteração de cadastros, leitores, auditorias ou backups.

## 2026-12-14 — Últimos cadastros e animais procurados nas novas tags

- Três últimos vínculos visíveis no lançamento, com correção direta de tag/brinco e preservação do próximo rascunho.
- Estrela discreta para marcar brincos antes da primeira tag, reutilizando as marcações por fazenda da auditoria.
- Aviso após salvar o cadastro; encontrado somente por confirmação explícita, com opções de manter o aviso ou corrigir o vínculo.
- Leituras protegidas enquanto os diálogos estão abertos, com NFC preparado ao retornar da correção rápida.
- Recorte arredondado da logo oficial no cabeçalho, sem alterar os arquivos de imagem.
- Marcações e cadastros continuam offline e nos backups existentes; nenhum schema ou formato de leitura alterado.

## 2026-12-09 — Perfil mais limpo

- Formulário de acesso em destaque, sem cartões de apresentação e orientações repetidas.
- Perfil conectado com avatar, e-mail e estado compacto; detalhes da conexão e da conta no ícone de ajuda.
- Backup com resumo compacto somente para contas conectadas, mantendo pendências e aviso de dados de outra conta.
- Arquivo, lixeira e proteção do armazenamento em seções recolhidas; ações e confirmações preservadas.
- Mensagens de sucesso do acesso desaparecem após alguns segundos; erros e instruções de confirmação de e-mail continuam disponíveis.

## 2026-12-09 — Backup sob demanda sem faixa fixa

- Removida a mensagem permanente de backup de todas as telas.
- Puxar para baixo no topo solicita o backup existente e mostra um aviso temporário, sem recarregar a página nem deslocar o conteúdo.
- Atalho de nuvem em Opções → Fazer backup agora na conferência; alternativas sem conta/offline e mensagens de falha temporárias.
- Envio automático, validação dos comprovantes, recuperação manual e lógica dos leitores preservados.

## 2026-12-09 — Avatares nas ilustrações

- Corrigido o recorte circular do avatar no menu inferior, preservando o anel de conexão.
- Avatar escolhido nas ilustrações de Novas tags e do resumo da auditoria, com composição responsiva e imagens originais como alternativa.
- Funcionamento offline, menu da auditoria, leitores e dados preservados.

## 2026-12-09 — Meu Perfil e avatares

- Terceira opção Perfil na navegação principal, com avatar e anel de conexão; menu da auditoria preservado.
- Oito avatares fornecidos, catálogo único, precache offline e preferência por conta com reenvio pendente.
- Página Meu Perfil com conta, formulário separado de cadastro/entrada, confirmação de senha e saída somente neste aparelho.
- Indicador baseado em sessão, acesso real ao banco, operações e pendências; informações de erro e nova verificação no perfil.
- Recuperação manual como cópia, fila de backups e leitura/gravação das tags preservadas; nenhum schema alterado.

## 2026-12-09 — Backups protegidos e recuperação manual

- Removido o recebimento automático ao entrar na conta, durante o uso e nas telas de início/revisão.
- Backups imutáveis por aparelho e auditoria, confirmação por UUID/hash, fila persistente, retomada e indicador de estado.
- Receber uma versão exige seleção e confirmação; recuperação sempre cria novos IDs sem substituir o trabalho existente.
- Lixeira local transacional; remover uma auditoria não apaga seus backups da conta.
- Arquivo completo restaurável com auditorias, cadastro inicial, estrelas e lixeira.
- Banco local versão 9, preservando as tabelas anteriores; migração remota aditiva com RLS e cópia protegida das auditorias antigas.
- Leitores, validação, classificação e gravação local das conferências preservados.

## 2026-11-30 — Abertura com identidade BIPTAG

- Variante transparente da logo oficial na abertura PWA, mantendo os originais e as URLs anteriores.
- Entrada com fundo claro, ondas grafite/verde e animação discreta, adaptada a telas pequenas e à preferência por redução de movimento.
- Abertura liberada assim que o React monta, sem tempo mínimo, dependência de rede ou mudança nos leitores e dados.
- Logo incluída no cache offline e documentação das diferenças entre abertura nativa e animação da página.

## 2026-11-30 — Organização e documentação

- Documentação atual em [docs/](docs/README.md), com guias de uso, arquitetura, desenvolvimento, dados, testes, publicação e identidade visual.
- Documentos anteriores preservados em [docs/arquivo/](docs/arquivo/README.md).
- Originais e prompts em [assets/](assets/README.md); recursos públicos em uso e suas URLs preservados.
- Removidas 22 exportações PNG sem uso e o utilitário de ID sem referências; originais e gerador de ID ativo mantidos.
- Estilos reunidos em `src/styles/`, com entrada única e ordem de importação preservada.
- Automações em `scripts/`, cache TypeScript fora da raiz e comandos `docs:check`, `typecheck` e `check`.
- Nenhuma mudança na lógica dos leitores, na auditoria ou nos bancos de dados.

## 2026-11-30 — Estado funcional documentado

- Cadastro inicial sem auditoria e telas dedicadas para manual, NFC e bastão.
- Tema BIPTAG, telas mobile compactas e confirmação física do brinco.
- Gravação de conferências otimizada e contagem de tags extras separada do progresso da planilha.
- Erros de SmartTags com busca por animal/tag e seleção explícita do cadastro.
- Animais procurados marcados pelo brinco/fazenda, aviso na conferência, estado encontrado e horário de confirmação.
- Banco local na versão 8; cadastros iniciais e marcações continuam apenas no aparelho.

Os itens funcionais acima já existiam antes da organização de arquivos. A versão do pacote permanece `0.3.0`.

## V0.3

- Exportacao Excel com aba `Resumo`, coluna `Sequencia` e historico cronologico.
- Campos vazios exportados como celulas vazias, sem fallback numerico.
- Pre-validacao separa tags duplicadas de animais com multiplas tags unicas.
- Registros de auditoria passam a ter `sequence`, `createdAt`, `updatedAt`, `syncedAt` e `syncStatus`.
- Schema Supabase atualizado para historico e sincronizacao V0.3.

## V0.2

## Principais mudanças

- Auditorias persistem no IndexedDB e podem ser retomadas dias depois.
- Botões de **Pausar**, **Retomar** e **Finalizar** auditoria.
- Histórico local das auditorias salvas no aparelho.
- Fluxo de campo guiado: o técnico confirma apenas o que vê fisicamente.
- Divergências não fecham mais automaticamente.
- Perguntas prontas para:
  - tag em outro animal;
  - animal fora da base;
  - tag sem vínculo;
  - tag não cadastrada;
  - leitura não confirmada.
- Removida a necessidade de observação textual no fluxo principal.
- Detecção automática de divergência recíproca como **possível troca de tags**.
- Aviso contextual quando um animal já está envolvido em ocorrência anterior.
- Releitura mantém histórico: o registro anterior não é apagado, apenas deixa de ser o registro atual.
- Números de tag e brinco maiores e interface otimizada para celular/uso com uma mão.
- `generateId()` com fallback para HTTP local, corrigindo `crypto.randomUUID is not a function`.
- Relatório Excel inclui decisão de campo, revisão e possível troca.
- Schema Supabase V0.2 preparado para backup/sincronização posterior.
