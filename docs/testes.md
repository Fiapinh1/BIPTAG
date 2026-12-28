# Verificação e testes

## Testes automatizados

```sh
npm run check
```

O comando executa links locais da documentação, TypeScript, Vitest e build/PWA. Os testes estão em [tests/](../tests/). A revisão de backups acrescenta casos de fila, troca de conta, integridade, recuperação, lixeira e migração da versão 8 para a 9.

| Grupo | O que verificar |
| --- | --- |
| Auditoria e importação | Classificação, histórico, reconciliação, extras e relatórios |
| NFC e Bluetooth | Identificadores, fragmentos, zeros, permissões e erros reais |
| Apresentação dos leitores | Estados, avisos e recuperação |
| Cadastro inicial | Padrões, duplicidade, correções, exclusão e exportação |
| Animais procurados | Brinco/fazenda, estado encontrado, confirmação vigente e atualização do banco |
| PWA | Instalação, atualização e proteção de formulários em uso |
| Backups | Confirmação exata, envio interrompido, leitura em voo, conta, versões, cópias e recuperação sem sobrescrita |
| Perfil | Confirmação real de conexão, expiração, erros por operação, resposta tardia após troca de conta, cadastro e preferência de avatar offline |

Os testes de persistência usam IndexedDB em memória por meio de `fake-indexeddb`. Eles não devem consultar dados reais de uma conta. Para verificações de navegador, use um perfil temporário e bloqueie as chamadas remotas quando o objetivo for apenas interface ou dados locais.

O cadastro inicial também cobre a marcação de brinco antes da primeira tag, finalidades Localizar animal/Não colocar colar, compatibilidade de marcações antigas, rejeição atômica de vínculos e correções para brinco restrito pelos três leitores, confirmação de animal novo sem contornar a restrição, preservação de vínculos anteriores e da finalidade na renomeação/backup/restauração independente. No navegador, confira aviso enquanto informa o brinco, sem salvar; Informar outro brinco mantém a tag e o leitor pronto; Enter não grava um animal restrito; localizado exige confirmação antes de salvar e não conclui a procura sem escolha explícita. Confira ainda os três últimos vínculos em ordem de criação, edição sem sair do lançamento/preservação do próximo rascunho, bloqueio de novas leituras durante os diálogos, persistência offline das marcações, recorte da logo e ausência de rolagem horizontal em 320, 390 e 768 px.

O cadastro com lista usa o modelo fornecido de 62 animais/quatro lotes e também verifica CSV com BOM, separador por ponto e vírgula, cabeçalhos em português, XLSX com zeros formatados, identificadores longos, duplicatas, lotes conflitantes e linhas inválidas. A persistência cobre criação/importação em fazenda existente, confirmação obrigatória e vinculada ao brinco/lista atual, duplicidade, correção, exclusão, progresso, backup protegido e arquivo JSON com restauração independente. No navegador, confira os três leitores, preservação da tag ao corrigir um brinco fora da lista, bloqueio durante a confirmação, próximo NFC preparado, novos animais separados, filtro Sem tag, busca por lote, seleção de pendente, exportação somente de vínculos e recarga offline sem perder lista/lotes.

Os testes de arquivos compartilhados cobrem Excel real com nome CSV, nomes sem extensão/com sufixo, XLS antigo, CSV chamado XLSX, UTF-8/Windows-1252/UTF-16 LE e BE, acentos, zeros iniciais e identificadores longos. Confira no navegador móvel o arquivo selecionado disponível até terminar a leitura, a alternativa FileReader, nova seleção do mesmo arquivo após erro e a distinção entre falha de acesso, conteúdo ilegível e colunas inválidas. Esses casos simulam o seletor; não substituem a verificação de um arquivo específico salvo pelo WhatsApp/Excel em aparelho físico.

A revisão de linhas inválidas cobre mistura de brincos válidos, letras, campos vazios e excesso de dígitos; exclusão de todas as ocorrências com lotes conflitantes; lista inteiramente inválida e numeração original em tabela Excel deslocada/com linhas vazias. No navegador, confirme que criar/anexar a lista só é liberado após **Ignorar erros e continuar**, trocar arquivo reinicia a confirmação, os erros podem ser consultados e somente os válidos são persistidos, também offline. A escolha Sem planilha continua independente dessa revisão.

A renomeação do cadastro inicial verifica manutenção de IDs, lista/lotes, padrão manual e histórico, nome normalizado/duplicado/inválido, revisão antiga, edições concorrentes e rollback se a cópia das estrelas falhar. Avisos ativos/encontrados acompanham o novo nome sem retirar os originais usados por auditorias, e conflitos no destino não sobrescrevem observações/estados. No navegador, confira lápis/cancelamento, erro de duplicidade, preservação do próximo rascunho e alerta da estrela após renomear, exportação com nome atualizado e persistência offline em 320/390/768 px.

## Recuperação e dois aparelhos

Os testes unitários de backup cobrem envio interrompido, leitura/correção durante um envio, confirmação incorreta ou tardia, fila após reabertura, troca de conta, retorno a uma versão já confirmada, conteúdo danificado, 1.201 registros, restauração independente, lixeira sem exclusão remota e reversão completa de um arquivo cuja última entrada falha. Os testes de migração cobrem bancos já preenchidos nas versões 7 e 8.

Na verificação de navegador, use duas sessões isoladas e uma conta de teste. As verificações de interface realizadas nesta revisão interceptaram as chamadas de rede com dados fictícios; a função/permissões reais do servidor foram verificadas separadamente com transação e rollback.

1. Faça uma conferência no celular com um envio deliberadamente em andamento. A próxima leitura deve ser liberada sem esperar pela rede, e uma confirmação antiga não deve encobrir a alteração nova.
2. Abra o computador com a mesma conta. Confirme que nenhum catálogo/backup é recebido ou aplicado automaticamente.
3. Consulte o catálogo por ação manual, escolha uma versão e confirme **Restaurar como cópia**. Confira IDs independentes, base, referências do histórico e identificação da cópia na lista.
4. Mova a cópia do computador para a lixeira. A auditoria do celular e as versões no servidor precisam permanecer intactas; não deve existir requisição `DELETE`.
5. Faça outra conferência sem internet, aguarde sua entrada na fila e recarregue offline. Os dados e o UUID pendente precisam sobreviver. Reconecte e confira a confirmação sem duplicação da mesma versão.
6. Confirme que as versões anteriores continuam selecionáveis. Exporte o arquivo completo, restaure uma cópia e verifique que os dados existentes não foram substituídos.

O cenário integrado acima passou com as leituras NFC simuladas. A gravação durante o envio levou cerca de 104 ms na base pequena e 915 ms na base de 590 tags com CPU desacelerada em 4×. São medições locais, sem garantia de tempo em todos os aparelhos ou redes. O teste real com o bastão e o telefone continua recomendado na rotina de validação do produto.

## Interface mobile

O roteiro de [Meu Perfil](perfil.md) inclui criação de conta com e sem confirmação, validação da senha repetida, oito avatares, três itens de navegação com mesma largura, troca de avatar offline/reabertura/reenvio, erro de recebimento que persiste após uma checagem e saída local. As verificações de navegador interceptam o Auth e o banco com respostas simuladas; não criam contas reais nem disparam e-mails. Confira também os oito WebP no precache da PWA e ausência de rolagem horizontal em 320, 390 e 768 px.

Na versão compacta do perfil, o botão de entrar ficou visível sem rolagem em 320×650, 360×600 e 390×844. Confira ajuda da conta e de backups, preservação do e-mail/senha ao abrir e fechar a ajuda, acesso às ações de arquivo/lixeira e solicitação de armazenamento somente após expandir a seção e pressionar o botão. Não deve haver cartão de apresentação, parágrafo permanente de conexão ou resumo de nuvem sem sessão.

Nas ilustrações de Novas tags e do resumo, confira o avatar escolhido, mudança de escolha, recorte circular do menu, alternativas sem sessão e reabertura offline. Em 320, 390 e 768 px, título e imagem devem permanecer separados, sem rolagem horizontal, mantendo os quatro itens do menu da auditoria.

O aviso de backup deve aparecer apenas por solicitação e desaparecer em aproximadamente 3,5 segundos. Verifique o gesto de puxar com eventos de toque reais no topo, o atalho de nuvem em Opções, a ausência de recarga/deslocamento e a preservação do rascunho enquanto o envio fica em andamento. Campos, movimentos curtos, múltiplos dedos, listas internas e conteúdo já rolado não devem ativar o gesto. Teste sucesso com comprovante, erro de servidor com nova tentativa, falta de internet e ausência de conta, mantendo o backup automático.

Confira pelo menos larguras de 320, 360 e 390 px, uma tela baixa e uma tela maior. No aparelho, teste também teclado, safe area, instalação PWA e rolagem.

- O menu inferior precisa permanecer visível sem cobrir campos e botões.
- A confirmação do brinco e os botões de decisão não podem ser cortados; telas pequenas ou ajuda expandida podem rolar.
- A tela de adição de novas tags deve ser dedicada ao lançamento.
- No campo manual, excesso de dígitos permanece visível em vermelho; o salvamento inválido continua bloqueado.
- O cabeçalho, a logo oficial e as ilustrações devem abrir no primeiro acesso e após recarregar offline.
- Confirme as telas de configurações, nova auditoria, consulta, revisão e auditoria finalizada.
- A abertura deve aparecer antes do JavaScript, sem quadrado na logo, e desaparecer após o primeiro commit do React, sem atraso obrigatório. Confira 320 px, tela baixa, orientação horizontal e redução de movimento.
- Após o cache assumir o controle, recarregue offline e confira a logo transparente. Navegar entre telas ou voltar ao app não deve repetir a abertura. A tela nativa do Android também requer conferência em um PWA instalado, pois não é reproduzida pelo navegador desktop.

## Auditoria de referência

1. Importe uma planilha de teste, confira os avisos e confirme o padrão.
2. Leia e confirme uma tag correta; confira o retorno à próxima leitura.
3. Teste brinco diferente, tag desconhecida, tag sem animal e leitura não confirmada.
4. Faça uma releitura e uma correção; confirme o histórico e a ausência de contagem duplicada.
5. Inclua tags fora da planilha. O total lido deve incluí-las e o progresso da base deve continuar separado.
6. Pause, recarregue, retome e finalize. Depois de finalizar, confirme o bloqueio de novas leituras.
7. Exporte o Excel e confira identificação, contagens e decisões. Não envie mensagens de teste a terceiros.

## Erros de SmartTags e animais procurados

- Busque um erro por animal e por tag completa/dígitos finais. Mostre ambos antes de selecionar.
- Com vários colares no mesmo animal, exija selecionar a tag. Alterar a busca deve invalidar a escolha anterior.
- Marque um brinco na consulta, inclusive um sem tag na planilha. Recarregue e confira a estrela.
- Leia uma tag vinculada ao animal marcado, mas informe outro brinco: não deve avisar pelo animal da base.
- Informe o brinco marcado com outro colar: deve avisar antes de salvar.
- Teste corrigir o número, continuar mantendo o aviso, indicar encontrado e remover/recriar a marcação.
- Com erro de tag e estrela juntos, confira as duas informações e a ausência de ocorrências adicionais causadas pela estrela.
- Use o mesmo brinco em outra fazenda: não deve herdar a marcação.
- Confira a data/hora da confirmação vigente e a preservação das auditorias anteriores ao migrar o banco.

## Leitores físicos

Teste no ambiente HTTPS e em aparelhos compatíveis. NFC do telefone e bastão são canais diferentes; a leitura correta em um deles não comprova o outro.

No bastão, teste conexão, cancelamento, desconexão, reconexão, fragmentos, comando `+KEY=2` e uma transmissão só de zeros. Nenhum deles deve criar uma tag presumida. Uma nova leitura válida deve permitir continuar conforme o fluxo existente.

No NFC, teste autorização, ativação pelo toque, conteúdo NDEF válido, erro de leitura, reinício e saída da tela. Uma segunda leitura não pode substituir a tag ainda em conferência. O diagnóstico precisa preservar o conteúdo recebido, sem escrever na tag.

## Offline e atualização

Execute o build e abra-o com `npm run preview`. Aguarde a instalação do service worker, recarregue sob seu controle e só então simule a falta de rede. O modo `dev` não reproduz sozinho o cache de produção.

Salve, recarregue e consulte os dados offline. Verifique as imagens, os SVGs, as estrelas e os relatórios utilizados. Para atualização, mantenha um formulário em preenchimento: a versão nova não deve recarregar a tela durante a operação. Confira também `/atualizar.html`, preservando os dados locais.

Registre aparelho, navegador, versão carregada e se o leitor foi físico ou simulado. O build e os testes automatizados não comprovam a compatibilidade física com todo modelo de tag.
